var player;
var needCanvasUpdate = true;

// Don't change this
const TMT_VERSION = {
	tmtNum: "2.7",
	tmtName: "Δ"
}

function getResetGain(layer, useType = null) {
	let type = useType
	if (!useType){ 
		type = tmp[layer].type
		if (layers[layer].getResetGain !== undefined)
			return layers[layer].getResetGain()
	} 
	if(tmp[layer].type == "none")
		return new Decimal (0)
	if (tmp[layer].gainExp.eq(0)) return decimalZero
	if (type=="static") {
		if ((!tmp[layer].canBuyMax) || tmp[layer].baseAmount.lt(tmp[layer].requires)) return decimalOne
		let gain = tmp[layer].baseAmount.div(tmp[layer].requires).div(tmp[layer].gainMult).max(1).log(tmp[layer].base).times(tmp[layer].gainExp).pow(Decimal.pow(tmp[layer].exponent, -1))
		gain = softcapStaticGain(gain, layer)
		gain = gain.times(tmp[layer].directMult)
		return gain.floor().sub(player[layer].points).add(1).max(1);
	} else if (type=="normal"){
		if (tmp[layer].baseAmount.lt(tmp[layer].requires)) return decimalZero
		let gain = tmp[layer].baseAmount.div(tmp[layer].requires).pow(tmp[layer].exponent).times(tmp[layer].gainMult).pow(tmp[layer].gainExp)
		if (gain.gte(tmp[layer].softcap)) gain = gain.pow(tmp[layer].softcapPower).times(tmp[layer].softcap.pow(decimalOne.sub(tmp[layer].softcapPower)))
		gain = gain.times(tmp[layer].directMult)
		return gain.floor().max(0);
	} else if (type=="custom"){
		return layers[layer].getResetGain()
	} else {
		return decimalZero
	}
}

function getNextAt(layer, canMax=false, useType = null) {
	let type = useType
	if (!useType) {
		type = tmp[layer].type
		if (layers[layer].getNextAt !== undefined)
			return layers[layer].getNextAt(canMax)

		}
	if(tmp[layer].type == "none")
		return new Decimal (Infinity)

	if (tmp[layer].gainMult.lte(0)) return new Decimal(Infinity)
	if (tmp[layer].gainExp.lte(0)) return new Decimal(Infinity)

	if (type=="static") 
	{
		if (!tmp[layer].canBuyMax) canMax = false
		let amt = player[layer].points.plus((canMax&&tmp[layer].baseAmount.gte(tmp[layer].nextAt))?tmp[layer].resetGain:0).div(tmp[layer].directMult)
		amt = scaleStaticCost(amt, layer)
		let extraCost = Decimal.pow(tmp[layer].base, amt.pow(tmp[layer].exponent).div(tmp[layer].gainExp)).times(tmp[layer].gainMult)
		let cost = extraCost.times(tmp[layer].requires).max(tmp[layer].requires)
		if (tmp[layer].roundUpCost) cost = cost.ceil()
		return cost;
	} else if (type=="normal"){
		let next = tmp[layer].resetGain.add(1).div(tmp[layer].directMult)
		if (next.gte(tmp[layer].softcap)) next = next.div(tmp[layer].softcap.pow(decimalOne.sub(tmp[layer].softcapPower))).pow(decimalOne.div(tmp[layer].softcapPower))
		next = next.root(tmp[layer].gainExp).div(tmp[layer].gainMult).root(tmp[layer].exponent).times(tmp[layer].requires).max(tmp[layer].requires)
		if (tmp[layer].roundUpCost) next = next.ceil()
		return next;
	} else if (type=="custom"){
		return layers[layer].getNextAt(canMax)
	} else {
		return decimalZero
	}}

function softcap(value, cap, power = 0.5) {
	if (value.lte(cap)) return value
	else
		return value.pow(power).times(cap.pow(decimalOne.sub(power)))
}

// Return true if the layer should be highlighted. By default checks for upgrades only.
function _shouldNotifyRaw(layer){
	const t = tmp[layer]
	for (const id in t.upgrades){
		if (isPlainObject(layers[layer].upgrades[id])){
			if (canAffordUpgrade(layer, id) && !hasUpgrade(layer, id) && t.upgrades[id].unlocked){
				return true
			}
		}
	}
	if (player[layer].activeChallenge && canCompleteChallenge(layer, player[layer].activeChallenge)) {
		return true
	}

	if (t.shouldNotify)
		return true

	if (isPlainObject(t.tabFormat)) {
		for (const subtab in t.tabFormat){
			if (subtabShouldNotify(layer, 'mainTabs', subtab)) {
				t.trueGlowColor = t.tabFormat[subtab].glowColor || defaultGlow

				return true
			}
		}
	}

	for (const family in t.microtabs) {
		for (const subtab in t.microtabs[family]){
			if (subtabShouldNotify(layer, family, subtab)) {
				t.trueGlowColor = t.microtabs[family][subtab].glowColor
				return true
			}
		}
	}
	 
	return false
	
}

var _notifyCache = {}
function shouldNotify(layer) {
	const now = performance.now()
	const c = _notifyCache[layer]
	if (c && now < c.until) {
		if (c.value && c.glow !== undefined) tmp[layer].trueGlowColor = c.glow
		return c.value
	}
	const value = _shouldNotifyRaw(layer)
	_notifyCache[layer] = { value, glow: tmp[layer].trueGlowColor, until: now + 100 }
	return value
}

function canReset(layer)
{	
	if (layers[layer].canReset!== undefined)
		return run(layers[layer].canReset, layers[layer])
	else if(tmp[layer].type == "normal")
		return tmp[layer].baseAmount.gte(tmp[layer].requires)
	else if(tmp[layer].type== "static")
		return tmp[layer].baseAmount.gte(tmp[layer].nextAt) 
	else 
		return false
}

function rowReset(row, layer) {
	for (const lr in ROW_LAYERS[row]){
		if(layers[lr].doReset) {
			if (!isNaN(row)) Vue.set(player[lr], "activeChallenge", null) // Exit challenges on any row reset on an equal or higher row
			run(layers[lr].doReset, layers[lr], layer)
		}
		else
			if(tmp[layer].row > tmp[lr].row && !isNaN(row)) layerDataReset(lr)
	}
}

function layerDataReset(layer, keep = []) {
	let storedData = {unlocked: player[layer].unlocked, forceTooltip: player[layer].forceTooltip, noRespecConfirm: player[layer].noRespecConfirm, prevTab:player[layer].prevTab} // Always keep these

	for (const thing in keep) {
		if (player[layer][keep[thing]] !== undefined)
			storedData[keep[thing]] = player[layer][keep[thing]]
	}

	Vue.set(player[layer], "buyables", getStartBuyables(layer))
	Vue.set(player[layer], "clickables", getStartClickables(layer))
	Vue.set(player[layer], "challenges", getStartChallenges(layer))
	Vue.set(player[layer], "grid", getStartGrid(layer))

	layOver(player[layer], getStartLayerData(layer))
	player[layer].upgrades = []
	player[layer].milestones = []
	player[layer].achievements = []

	for (const thing in storedData) {
		player[layer][thing] =storedData[thing]
	}
}



function addPoints(layer, gain) {
	player[layer].points = player[layer].points.add(gain).max(0)
	if (player[layer].best) player[layer].best = player[layer].best.max(player[layer].points)
	if (player[layer].total) player[layer].total = player[layer].total.add(gain)
}

function generatePoints(layer, diff) {
	addPoints(layer, tmp[layer].resetGain.times(getGameSpeed()).times(diff))
}

function doReset(layer, force=false) {
	if (tmp[layer].type == "none") return
	let row = tmp[layer].row
	if (!force) {
		
		if (tmp[layer].canReset === false) return;
		
		if (tmp[layer].baseAmount.lt(tmp[layer].requires)) return;
		let gain = tmp[layer].resetGain
		if (tmp[layer].type=="static") {
			if (tmp[layer].baseAmount.lt(tmp[layer].nextAt)) return;
			gain =(tmp[layer].canBuyMax ? gain : 1)
		}

		if (layers[layer].onPrestige){
			updateMilestones(layer)
			run(layers[layer].onPrestige, layers[layer], gain)
		}
		
		addPoints(layer, gain)
		updateMilestones(layer)
		updateAchievements(layer)

		if (!player[layer].unlocked) {
			player[layer].unlocked = true;
			needCanvasUpdate = true;

			if (tmp[layer].increaseUnlockOrder){
				const lrs = tmp[layer].increaseUnlockOrder
				for (const lr in lrs)
					if (!player[lrs[lr]].unlocked) player[lrs[lr]].unlockOrder++
			}
		}
	
	}

	if (!force && run(layers[layer].resetsNothing, layers[layer])) return
	tmp[layer].baseAmount = decimalZero // quick fix


	for (const layerResetting in layers) {
		if (row >= layers[layerResetting].row && (!force || layerResetting != layer)) completeChallenge(layerResetting)
	}

	player.points = (row == 0 ? decimalZero : getStartPoints())

	for (let x = row; x >= 0; x--) rowReset(x, layer)
	for (const r in OTHER_LAYERS){
		rowReset(r, layer)
	}

	player[layer].resetTime = 0

	settleTemp()
}

// Effects depend on each other in a long chain, and one updateTemp() only moves values one step along it.
// After something big changes (a reset, entering/leaving a challenge) keep updating until the point
// generation and every layer's reset gain stop changing, so the next tick never runs on stale values.
// (This relies on temp.js keeping the same object when a value didn't change.)
function settleTemp(maxPasses = 12) {
	const ids = Object.keys(layers)
	let prev = null
	for (let pass = 0; pass < maxPasses; pass++) {
		updateTemp(true)
		const cur = [tmp.pointGen]
		let same = prev !== null && prev[0] === tmp.pointGen
		for (let i = 0; i < ids.length; i++) {
			const t = tmp[ids[i]]
			cur.push(t.resetGain, t.effect)
			if (same && (prev[2*i+1] !== t.resetGain || prev[2*i+2] !== t.effect)) same = false
		}
		if (same) break
		prev = cur
	}
}

function resetRow(row) {
	if (prompt('Are you sure you want to reset this row? It is highly recommended that you wait until the end of your current run before doing this! Type "I WANT TO RESET THIS" to confirm')!="I WANT TO RESET THIS") return
	let pre_layers = ROW_LAYERS[row-1]
	let layers = ROW_LAYERS[row]
	let post_layers = ROW_LAYERS[row+1]
	rowReset(row+1, post_layers[0])
	doReset(pre_layers[0], true)
	for (let layer in layers) {
		player[layer].unlocked = false
		if (player[layer].unlockOrder) player[layer].unlockOrder = 0
	}
	player.points = getStartPoints()
	updateTemp();
	resizeCanvas();
}

function startChallenge(layer, x) {
	let enter = false
	if (!player[layer].unlocked || !tmp[layer].challenges[x].unlocked || !canEnterChallenge(layer, x)) return

	if (player[layer].activeChallenge == x) {
		// This needs to be embedded due to how 'enter' works
		if(canExitChallenge(layer, x)){
			completeChallenge(layer, x)
			Vue.set(player[layer], "activeChallenge", null)
		}
	}
	else {
		enter = true
	}
	if(enter || canExitChallenge(layer, x)) doReset(layer, true)
	if(enter) {
		Vue.set(player[layer], "activeChallenge", x)
		run(layers[layer].challenges[x].onEnter, layers[layer].challenges[x])
	}
	updateChallengeTemp(layer)
	// The challenge is only marked active AFTER doReset's own settle, so settle again now,
	// otherwise the first few ticks run on the pre-challenge (huge) gains
	settleTemp()
}

function canCompleteChallenge(layer, x)
{
	if (x != player[layer].activeChallenge) return
	let challenge = tmp[layer].challenges[x]
	if (challenge.canComplete !== undefined) return challenge.canComplete

	if (challenge.currencyInternalName){
		let name = challenge.currencyInternalName
		if (challenge.currencyLocation){
			if (challenge.currencyLocation[name].lt) return !(challenge.currencyLocation[name].lt(challenge.goal)) 
		}
		else if (challenge.currencyLayer){
			let lr = challenge.currencyLayer
			return !(player[lr][name].lt(challenge.goal)) 
		}
		else {
			return !(player[name].lt(challenge.goal))
		}
	}
	else {
		return !(player.points.lt(challenge.goal))
	}

}

function completeChallenge(layer, x) {
	var x = player[layer].activeChallenge
	if (!x) return
	
	let completions = canCompleteChallenge(layer, x)
	if (!completions){
		Vue.set(player[layer], "activeChallenge", null)
		run(layers[layer].challenges[x].onExit, layers[layer].challenges[x])
		return
	}
	if (player[layer].challenges[x] < tmp[layer].challenges[x].completionLimit) {
		needCanvasUpdate = true
		player[layer].challenges[x] += completions
		player[layer].challenges[x] = Math.min(player[layer].challenges[x], tmp[layer].challenges[x].completionLimit)
		if (layers[layer].challenges[x].onComplete) run(layers[layer].challenges[x].onComplete, layers[layer].challenges[x])
	}
	Vue.set(player[layer], "activeChallenge", null)
	run(layers[layer].challenges[x].onExit, layers[layer].challenges[x])
	updateChallengeTemp(layer)
}

VERSION.withoutName = "v" + VERSION.num + (VERSION.pre ? " Pre-Release " + VERSION.pre : VERSION.pre ? " Beta " + VERSION.beta : "")
VERSION.withName = VERSION.withoutName + (VERSION.name ? ": " + VERSION.name : "")


const autoUpgradeIds = new WeakMap()
function autobuyUpgrades(layer){
	const table = tmp[layer].upgrades
	if (!table) return
	let ids = autoUpgradeIds.get(table)
	if (!ids) {
		ids = Object.keys(table).filter(id => isPlainObject(table[id]))
		autoUpgradeIds.set(table, ids)
	}
	const upgrades = player[layer].upgrades
	if (upgrades.length === ids.length) {
		// Match buyUpg's exact string IDs even for duplicate or legacy saves.
		const owned = ownedEntryFor(_upgradeSets, layer, upgrades)
		if (owned.checkedIds !== ids) {
			owned.allBought = ids.every(id => owned.set.has(id))
			owned.checkedIds = ids
		}
		if (owned.allBought) return
	}
	for (const id in tmp[layer].upgrades)
		if (isPlainObject(tmp[layer].upgrades[id]) && (layers[layer].upgrades[id].canAfford === undefined || layers[layer].upgrades[id].canAfford() === true))
			buyUpg(layer, id) 
}

// Layers that have milestones / achievements never change at runtime, so find them once
// instead of scanning every layer on every tick.
var _milestoneLayers = null
var _achievementLayers = null
function cacheFeatureLayers() {
	_milestoneLayers = []
	_achievementLayers = []
	for (const l in layers) {
		if (layers[l].milestones) _milestoneLayers.push(l)
		if (layers[l].achievements) _achievementLayers.push(l)
	}
}

const baseGameSpeed = new Decimal(1)
function normalizeDevSpeed(p) {
	if (p.devSpeed == null) return
	const speed = p.devSpeed instanceof Decimal ? p.devSpeed : new Decimal(p.devSpeed)
	if (!speed.gt(0) || !Number.isFinite(speed.mag) || !Number.isFinite(speed.layer)) p.devSpeed = null
	else if (speed !== p.devSpeed) p.devSpeed = speed
}

function getGameSpeed() {
	if (!player || player.devSpeed == null) return baseGameSpeed
	normalizeDevSpeed(player)
	return player.devSpeed ? baseGameSpeed.mul(player.devSpeed) : baseGameSpeed
}

// Production formulas use game seconds. Sampled growth and reset timers use real seconds.
function displayRate(rate) {
	return options.gameTimeRates ? rate : Decimal.mul(rate, getGameSpeed())
}

function displayMeasuredRate(rate) {
	return options.gameTimeRates ? Decimal.div(rate, getGameSpeed()) : rate
}

// Intervals are stored in game seconds. Keep tiny durations in seconds
// so the selected notation can show their full exponent.
function formatGameInterval(seconds) {
	const duration = options.gameTimeRates ? seconds : Decimal.div(seconds, getGameSpeed())
	return formatTime(duration, duration.eq(1) ? 0 : 3)
}

// Normalize fresh and legacy players before the first tick or snapshot.
function ensurePlayerTimes(p) {
	normalizeDevSpeed(p)
	if (!(p.timePlayed instanceof Decimal)) p.timePlayed = new Decimal(p.timePlayed || 0)
	if (p.realTimePlayed == null) {
		const elapsed = p.timePlayed.lt(1e308) ? p.timePlayed.toNumber() : 0
		if (p.__ob__ && typeof Vue !== "undefined") Vue.set(p, "realTimePlayed", elapsed)
		else p.realTimePlayed = elapsed
	}
}

function gameLoop(diff, trueDiff = diff) {
	const doAutoUpg = due("autoUpgrade", 50)

	if (isEndgame() || tmp.gameEnded){
		tmp.gameEnded = true
		clearParticles()
	}

	if (!Number.isFinite(diff) || diff < 0) diff = 0
	if (tmp.gameEnded && !player.keepGoing) {
		diff = trueDiff = 0
		//player.tab = "tmp.gameEnded"
		clearParticles()
	}

	if (maxTickLength) {
		let limit = maxTickLength()
		if(diff > limit)
			diff = limit
	}
	ensurePlayerTimes(player)
	const speed = getGameSpeed()
	const gameDiff = speed.mul(diff)
	if (Number.isFinite(trueDiff) && trueDiff > 0) player.realTimePlayed += trueDiff
	player.timePlayed = player.timePlayed.add(gameDiff)
	player.points = player.points.add(tmp.pointGen.times(speed).times(diff)).max(0)

	for (let x = 0; x <= maxRow; x++){
		const row = TREE_LAYERS[x]
		for (let i = 0; i < row.length; i++) {
			const layer = row[i]
			player[layer].resetTime += diff
			if (tmp[layer].passiveGeneration) generatePoints(layer, diff*tmp[layer].passiveGeneration);
			if (layers[layer].update) layers[layer].update(gameDiff);
		}
	}

	for (const r in OTHER_LAYERS){
		const row = OTHER_LAYERS[r]
		for (let i = 0; i < row.length; i++) {
			const layer = row[i]
			player[layer].resetTime += diff
			if (tmp[layer].passiveGeneration) generatePoints(layer, diff*tmp[layer].passiveGeneration);
			if (layers[layer].update) layers[layer].update(gameDiff);
		}
	}	

	for (let x = maxRow; x >= 0; x--){
		const row = TREE_LAYERS[x]
		for (let i = 0; i < row.length; i++) {
			const layer = row[i]
			if (tmp[layer].autoPrestige && tmp[layer].canReset) doReset(layer);
			if (layers[layer].automate) layers[layer].automate();
			if (doAutoUpg && tmp[layer].autoUpgrade) autobuyUpgrades(layer)
		}
	}

	for (const r in OTHER_LAYERS){
		const row = OTHER_LAYERS[r]
		for (let i = 0; i < row.length; i++) {
			const layer = row[i]
			if (tmp[layer].autoPrestige && tmp[layer].canReset) doReset(layer);
			if (layers[layer].automate) layers[layer].automate();
				player[layer].best = player[layer].best.max(player[layer].points)
			if (doAutoUpg && tmp[layer].autoUpgrade) autobuyUpgrades(layer)
		}
	}

	if (due("milestones", 100)) {
		if (_milestoneLayers === null) cacheFeatureLayers()
		for (let i = 0; i < _milestoneLayers.length; i++) updateMilestones(_milestoneLayers[i])
		for (let i = 0; i < _achievementLayers.length; i++) updateAchievements(_achievementLayers[i])
	}
}

function hardReset(resetOptions) {
	if (!confirm("Are you sure you want to do this? You will lose all your progress!")) return
	player = null
	if(resetOptions) options = null
	save(true);
	window.location.reload();
}

var ticking = false
var frameCount = 0

// Store the last 10 tick durations
var lastTenTicks = []

function recordTickTime(ms) {
    lastTenTicks.push(ms)

    if (lastTenTicks.length > 10) {
        lastTenTicks.shift()
    }
}

var _dueAt = {}
function due(name, ms) {
	const now = performance.now()
	const next = _dueAt[name]
	if (next === undefined) { _dueAt[name] = now + Math.random() * ms; return true }
	if (now < next) return false
	_dueAt[name] = now + ms
	return true
}
var _scrolled = false

// One full game tick (logic + temp update + UI bookkeeping).
function tick() {
	if (player===undefined||tmp===undefined) return;
	// save.js halts the game on NaN by calling clearInterval(interval), which no longer
	// stops the requestAnimationFrame loop, so check the flag here too.
	if (typeof NaNalert !== "undefined" && NaNalert) return;
	if (ticking) return;
	if (tmp.gameEnded&&!player.keepGoing) return;
	ticking = true
	const tickStart = performance.now()

	try {
		let now = Date.now()
		const elapsed = (now - player.time) / 1e3
		const trueDiff = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0
		let diff = trueDiff
		if (player.offTime !== undefined) {
			if (player.offTime.remain > modInfo.offlineLimit * 3600) player.offTime.remain = modInfo.offlineLimit * 3600
			if (player.offTime.remain > 0) {
				let offlineDiff = Math.max(player.offTime.remain / 10, diff)
				player.offTime.remain -= offlineDiff
				diff += offlineDiff
			}
			if (!options.offlineProd || player.offTime.remain <= 0) player.offTime = undefined
		}
		player.time = now
		if (needCanvasUpdate){ resizeCanvas();
			needCanvasUpdate = false;
		}
		// Reading scrollTop forces a layout flush, so only do it ~7x/sec
		if (due("scroll", 150)) {
			const el = document.getElementById('treeTab')
			_scrolled = !!el && el.scrollTop > 30
		}
		tmp.scrolled = _scrolled
		updateTemp();
		updateOomps(diff);
		if (due("width", 100)) updateWidth()
		updateTabFormats()   // showTab/showNavTab still call it immediately
		gameLoop(diff, trueDiff)
		if (due("nan", 250)) fixNaNs()                   // full-player scan, no need for it every frame
		adjustPopupTime(trueDiff)
		updateParticles(trueDiff)
		frameCount++
	} finally {
		// Always release the lock, so one error can't freeze the whole game
		recordTickTime(performance.now() - tickStart)
		ticking = false
	}
}

// Display rate only. The simulation always targets 60 updates per second.
const MIN_UPDATE_RATE = 10
const MAX_UPDATE_RATE = 60

function getUpdateRate(settings = typeof options !== "undefined" && options) {
	let rate = Number(settings?.updateRate)
	if (!isFinite(rate)) rate = MAX_UPDATE_RATE
	return Math.min(MAX_UPDATE_RATE, Math.max(MIN_UPDATE_RATE, rate))
}

function setUpdateRate(value) {
	let rate = Math.round(Number(value))
	if (!isFinite(rate)) rate = MAX_UPDATE_RATE
	rate = Math.min(MAX_UPDATE_RATE, Math.max(MIN_UPDATE_RATE, rate))
	// Vue.set keeps the option reactive even if old saves don't have it yet
	Vue.set(options, "updateRate", rate)
}

// Visible tab: run the simulation independently of presentation.
// Retain fractional frame time so high-refresh displays do not run below the target rate.
var lastFrameStamp = 0
var updateAccumulator = 0
// Installed only when Vue shares the main-thread simulation's reactive state.
var runDisplayTick
function frameLoop(stamp) {
	requestAnimationFrame(frameLoop)
	if (document.hidden) return
	updateAccumulator += Math.max(0, stamp - lastFrameStamp)
	lastFrameStamp = stamp
	const interval = 1000 / MAX_UPDATE_RATE
	// 1 ms tolerance because frame timestamps jitter slightly
	if (updateAccumulator >= interval - 1) {
		// Keep only fractional remainder; missed whole intervals still produce at most one tick per frame.
		updateAccumulator -= interval
		if (updateAccumulator < 0) updateAccumulator = 0
		else if (updateAccumulator >= interval) updateAccumulator %= interval
		if (runDisplayTick) runDisplayTick()
		else tick()
	}
}
requestAnimationFrame(frameLoop)

// Hidden tab: requestAnimationFrame stops, so keep the game progressing at a low rate.
var interval = setInterval(function() {
	if (document.hidden) tick()
}, 50)

setInterval(function() {needCanvasUpdate = true}, 500)
