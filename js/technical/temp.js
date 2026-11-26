var tmp = {}
var temp = tmp // Proxy for tmp
var funcs = {}
var NaNalert = false;

// Tmp will not call these
var activeFunctions = [
	"startData", "onPrestige", "doReset", "update", "automate",
	"buy", "buyMax", "respec", "onPress", "onClick", "onHold", "masterButtonPress",
	"sellOne", "sellAll", "pay", "actualCostFunction", "actualEffectFunction",
	"effectDescription", "display", "fullDisplay", "effectDisplay", "rewardDisplay",
	"tabFormat", "content",
	"onComplete", "onPurchase", "onEnter", "onExit", "done",
	"getUnlocked", "getStyle", "getCanClick", "getTitle", "getDisplay"
]

var noCall = doNotCallTheseFunctionsEveryTick
for (const item in noCall) {
	activeFunctions.push(noCall[item])
}

// Add the names of classes to traverse
var traversableClasses = []

// ---------------------------------------------------------------------------------------------
// How this works
//  * Right after a load/reset (priming, and settleTemp() in game.js) EVERYTHING is recomputed in the
//    original order, repeated until stable. That is what fixes stale values like the SB11/VU12 base.
//  * During normal play each effect/base/softcap function is recomputed only every
//    TEMP_EFFECT_EVERY ticks (spread evenly, so there are no spikes).
//  * BUT whatever is on screen is kept at full speed: while you look at a layer's tab, that layer's
//    visible (unlocked) upgrades / buyables / milestones / challenges and its own effect are
//    recomputed EVERY tick, so the numbers you see update at the full frame rate. Layers you are not
//    looking at (and the tree view) are the ones that update less often.
//  * Cheap/critical keys (unlocked, canAfford, canClick...) and pointGen are always every tick.
//  * Display-only work (glow, nextAtDisp, cosmetic keys) is spread over more ticks.
//
//  TEMP_EFFECT_EVERY  : 1 = same as the original (no staggering). 2 = safe, 3 = default, 4 = fastest.
//  TEMP_VISIBLE_FIRST : true = the layer tab you are viewing updates every tick (recommended)
//  TEMP_SLOW_EVERY    : display-only work spread over this many ticks
//  TEMP_DISPLAY_EVERY : top-bar text / background refresh (1 = every tick)
//  TEMP_PROFILE       : true = log ms per section every 100 ticks to the console
// ---------------------------------------------------------------------------------------------
const TEMP_PRIME_MAX_PASSES = 10
const TEMP_EFFECT_EVERY = 1
const TEMP_VISIBLE_FIRST = true
const TEMP_SLOW_EVERY = 4
const TEMP_DISPLAY_EVERY = 1
const TEMP_LAYER_EVERY = 2   // resetGain/nextAt/canReset of layers you are not looking at (and that don't generate passively) are refreshed every N ticks.
// They are ALSO refreshed immediately whenever that layer's own points change or its base amount drops
// (that is what used to inflate U / S gain when this was > 1), so 2-4 is safe and saves time.
const TEMP_FREEZE = true     // freeze Decimals stored in tmp so Vue doesn't turn each one into a reactive object (big saving). Set false if something ever misbehaves.
// Entries of layers you are NOT looking at whose value stopped changing are re-evaluated less and less
// often (up to every TEMP_BACKOFF_MAX ticks) and go back to every tick the moment they change.
// Anything that keeps changing (and everything on the open tab) still updates every tick.
// 1 = off. A stable value only reacts to a discrete change (a purchase, a milestone) after at most
// this many ticks, which is invisible in play.
const TEMP_BACKOFF_AFTER = 2
const TEMP_BACKOFF_MAX = 12
// Extra speed knob for layers you are NOT looking at: no hidden entry is re-evaluated more often than every
// TEMP_HIDDEN_MIN_EVERY ticks, not even values that keep changing (growing effects). 1 = off (as before).
// 3 means a hidden layer's numbers can be up to 3 ticks old (about 12 ms): invisible on screen, and the open
// tab, resetGain/nextAt/canReset, pointGen and passive generation are not affected by this.
const TEMP_HIDDEN_MIN_EVERY = 3
const TEMP_LAYER_SAFETY = 8 // layers with own-points-dependent gain (static / custom bulk layers like U and S): safety refresh interval. They
// otherwise refresh the moment something they depend on changes (see below), not on a timer.
const TEMP_UNOWNED_EVERY = 8  // hidden layers: the effect of an upgrade you don't own yet is only recomputed every N ticks (every tick once owned, and always on the open tab)
// Upgrades that are locked (tmp unlocked === false) AND not owned have their `effect` skipped completely (open tab and hidden layers).
// `unlocked` itself is never skipped. The moment an upgrade is no longer locked (or the layer's tab is rebuilt after a full pass) its
// effect is evaluated on that very tick (see sk in runAdaptiveList). Owned upgrades are never skipped. false = old behaviour.
const TEMP_SKIP_LOCKED = true
const TEMP_PROFILE = false

// Points per second as of the last tick, for functions that run inside updateTemp (challenge "cp" etc.).
// getPointGen() is expensive (dozens of upgrade lookups); tmp.pointGen is that same value from the previous tick,
// which is invisible for display-type uses. Falls back to the real call while tmp.pointGen isn't filled in yet
// (startup / first priming pass).
function pointGenNow() {
	return tmp !== undefined && tmp.pointGen instanceof Decimal ? tmp.pointGen : getPointGen()
}

// Cosmetic-only keys: nothing in the game math should read these
const slowKeys = new Set([
	"style", "nodeStyle", "bgStyle", "borderStyle", "buttonStyle", "titleStyle", "componentStyles",
	"tooltip", "tooltipLocked", "color", "glowColor", "image", "symbol", "branches"
])

// Cheap or timing-critical keys: always recomputed every tick
// (unlocked / canAfford / canBuy / canClick are NOT here: they only matter on the open tab, which updates
//  everything visible every tick, and they are stable almost all the time, so hidden layers re-check them
//  with the backoff logic below)
const alwaysKeys = new Set([
	"deactivated", "layerShown", "canComplete",
	"baseAmount", "requires", "passiveGeneration", "autoPrestige", "canBuyMax", "resetsNothing",
	"cost" // buying uses it; it must never be stale or a held buy button could buy at an old price
])

// Layer-level functions that updateTempOnce already evaluates itself (once, with the right arguments),
// so the generic plan must not evaluate them a second time. Their tmp values are mirrored from the
// per-layer block instead. (getUCost/getSCost take an argument and are only ever called directly.)
const skipKeys = new Set(["getResetGain", "getNextAt", "canReset", "prestigeNotify", "getUCost", "getSCost"])

// Display-only text (descriptions, titles, button text...). Only the layer whose tab is open needs
// these, so they are skipped for every other layer (and in forced/settle passes).
const textKeys = new Set([
	"description", "requirementDescription", "rewardDescription", "challengeDescription", "title",
	"prestigeButtonText", "resetDescription",
	"fPowerEffDesc", "cPowerEffDesc", "cGainDesc", "casualsEffDesc", "casVirEffText", "multPerFDDesc",
	"bestCasMinText", "infPowerEffDesc", "infDiseaseDesc", "immunityDesc", "sevEffectDescription", "recEffectDescription"
])

// ---------------------------------------------------------------------------------------------
//  Hidden-layer cosmetic skipping (TEMP_SKIP_HIDDEN_COSMETIC)
//  Purely cosmetic UI-only keys are only read by the components that draw a layer's own tab (upgrade / buyable /
//  milestone / achievement boxes ...), so there is no point re-evaluating them while that tab can't be seen.
//    * title / description / the other textKeys: already open-tab-only (see textKeys). `display` is never evaluated by tmp.
//    * style (the key itself, and every function inside a style object, e.g. "background-color"()) and the `tooltip` of the
//      things inside a layer (NOT the layer's own tooltip: tree nodes show that while the tree is open) are skipped while
//      the layer is not player.tab / player.navTab and is not drawn inside another tab (embedLayer / layer-proxy).
//    * Everything else (effect, cost, canAfford, unlocked, gainMult, branches, nodeStyle, color, glowColor, the layer's own
//      tooltip ...) is untouched and keeps its old cadence.
//  When a tab is opened its cosmetic keys are refreshed on the next tick. Full passes (load / reset / settleTemp) still
//  refresh everything. false = exactly the old behaviour.
// ---------------------------------------------------------------------------------------------
const TEMP_SKIP_HIDDEN_COSMETIC = true
const cosmeticKeys = new Set(["style", "tooltip"])
var _cosTab = null, _cosNav = null // player.tab / player.navTab as of the last tick (a change = a tab was opened)

var _layerIds = null
var _tempPlan = null
var _tempNeedsPrime = true
var _tempChanged = false
var _tempTick = 0
var _ptsSeen = []   // per layer: the player[layer].points object the cached gain was computed from
var _baseSeen = []  // per layer: the base amount the cached gain was computed from
var _thrSeen = []   // per layer: the next-purchase cost (nextAt) at that time: the gain can only grow once the base amount reaches it
var _unstable = []  // per layer: the last refresh changed gain/nextAt/canReset (they feed each other), so refresh again until it settles
var _inSeen = []    // per layer: references of the tmp values the gain/cost formulas read (requires, gainMult, ...)
var _prof = { plan: 0, slow: 0, layers: 0, other: 0, n: 0 }
var _thingsBuf = []  // scratch array for the displayThings text built every tick (copied into tmp only when the text changed)
var _profD = { eff: {}, blk: {}, gain: {}, disp: {}, ref: {}, why: {}, g1: {}, g2: {}, g3: {} }  // per-layer detail (TEMP_PROFILE only)

function invalidateTempPlan() {
	_tempPlan = null
	_cosTab = null
	_cosNav = null
	_layerIds = null
	_ptsSeen = []
	_baseSeen = []
	_thrSeen = []
	_unstable = []
	_inSeen = []
}

// Call this after anything that replaces player data (load, import, hard reset, full reset)
function requestTempPrime() {
	_tempNeedsPrime = true
}

function setupTemp() {
	invalidateTempPlan()
	tmp = {}
	tmp.pointGen = {}
	tmp.backgroundStyle = {}
	tmp.displayThings = []
	tmp.scrolled = 0
	tmp.gameEnded = false
	funcs = {}

	setupTempData(layers, tmp, funcs)
	for (const layer in layers) {
		tmp[layer].resetGain = {}
		tmp[layer].nextAt = {}
		tmp[layer].nextAtDisp = {}
		tmp[layer].canReset = {}
		tmp[layer].notify = {}
		tmp[layer].prestigeNotify = {}
		tmp[layer].computedNodeStyle = []
		setupBuyables(layer)
		tmp[layer].trueGlowColor = []
	}

	tmp.other = {
		lastPoints: player.points || decimalZero,
		oomps: decimalZero,
		screenWidth: 0,
		screenHeight: 0,
	}

	updateWidth()

	temp = tmp
	_tempNeedsPrime = true
}

const boolNames = ["unlocked", "deactivated"]

function setupTempData(layerData, tmpData, funcsData) {
	for (const item in layerData) {
		const value = layerData[item]
		if (value == null) {
			tmpData[item] = null
		}
		else if (value instanceof Decimal)
			tmpData[item] = value
		else if (Array.isArray(value)) {
			tmpData[item] = []
			funcsData[item] = []
			setupTempData(value, tmpData[item], funcsData[item])
		}
		else if ((!!value) && (value.constructor === Object)) {
			tmpData[item] = {}
			funcsData[item] = []
			setupTempData(value, tmpData[item], funcsData[item])
		}
		else if ((!!value) && (typeof value === "object") && traversableClasses.includes(value.constructor.name)) {
			tmpData[item] = new value.constructor()
			funcsData[item] = new value.constructor()
		}
		else if (isFunction(value) && !activeFunctions.includes(item)) {
			funcsData[item] = value
			if (boolNames.includes(item))
				tmpData[item] = false
			else
				tmpData[item] = decimalOne // The safest thing to put probably?
		} else {
			tmpData[item] = value
		}
	}
}

// True when two values are identical for tmp purposes. Handles Decimals, and also plain objects and
// arrays (e.g. style objects, which style functions rebuild every call and would otherwise make Vue
// re-render every tick). Depth-limited so a weird self-referencing object can't loop forever.
function sameTempValue(a, b, depth) {
	if (a === b) return true
	if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false
	if (a instanceof Decimal)
		return b instanceof Decimal && a.sign === b.sign && a.layer === b.layer && a.mag === b.mag
	if (b instanceof Decimal) return false
	depth = depth || 0
	if (depth > 3) return false
	if (Array.isArray(a)) {
		if (!Array.isArray(b) || a.length !== b.length) return false
		for (let i = 0; i < a.length; i++)
			if (!sameTempValue(a[i], b[i], depth + 1)) return false
		return true
	}
	if (a.constructor === Object && b.constructor === Object) {
		let n = 0
		for (const k in a) {
			if (!sameTempValue(a[k], b[k], depth + 1)) return false
			n++
		}
		for (const k in b) n--
		return n === 0
	}
	return false
}

// Vue 2 makes every object you store in a reactive object reactive too, and a Decimal counts as a
// plain object, so every new Decimal in tmp got three getters/setters installed (that was the
// Vue "set"/"get" time in the profile). Frozen objects are skipped by Vue. Decimals are never
// modified in place, so freezing is safe. Values that are already reactive (taken from player) are left alone.
function freezeTempValue(v) {
	if (typeof v !== "object" || v === null || v.__ob__ !== undefined) return v
	if (v instanceof Decimal) {
		if (Object.isExtensible(v)) Object.freeze(v)
		return v
	}
	if (Array.isArray(v) && Object.isExtensible(v)) {
		for (let i = 0; i < v.length; i++) {
			const e = v[i]
			if (e instanceof Decimal) {
				if (e.__ob__ === undefined && Object.isExtensible(e)) Object.freeze(e)
			}
			else if (typeof e === "object" && e !== null) return v // something else inside, leave the array alone
		}
		Object.freeze(v)
	}
	return v
}

// Write to tmp only when the value really changed (keeps Vue from re-rendering for nothing).
// Sets _tempChanged on a real change so the priming loop knows whether values have settled.
function setTempValue(obj, key, value) {
	const old = obj[key]
	if (old === undefined && !(key in obj)) {
		if (TEMP_FREEZE) value = freezeTempValue(value)
		Vue.set(obj, key, value); _tempChanged = true; return true
	}
	// Same decision as `old === value || sameTempValue(old, value)`, with the common cases inlined:
	// two Decimals are compared field by field here; other primitives can't match (they already failed ===).
	if (old === value) return false
	if (old instanceof Decimal) {
		if (value instanceof Decimal && old.sign === value.sign && old.layer === value.layer && old.mag === value.mag) return false
	}
	else if (typeof old === "object" && sameTempValue(old, value)) return false
	if (TEMP_FREEZE) value = freezeTempValue(value)
	_tempChanged = true
	// Vue 2 can't see obj[index] = value on an array, so arrays must go through Vue.set (splice)
	if (Array.isArray(obj)) Vue.set(obj, key, value)
	else obj[key] = value
	return true // the value changed
}

// Walk the layer tree once and sort every function tmp has to call into:
//   all           : everything, in the original order (used for priming / forced full updates)
//   always        : cheap or critical keys, run every tick
//   groupsByLayer : the rest, per layer, split into TEMP_EFFECT_EVERY balanced groups by owner object
//                   (all functions of one upgrade/buyable/milestone are refreshed together)
//   tabQuads      : the same entries per layer with their group number, used when that layer's tab
//                   is open (visible entries then run every tick)
//   slow          : cosmetic keys, refreshed a slice at a time
function buildTempPlan(layerData, tmpData, funcsData, ctx, inStyle) {
	for (const item in funcsData) {
		const src = layerData[item]
		if (Array.isArray(src)) {
			if (item !== "tabFormat" && item !== "content") // These are only updated when needed
				buildTempPlan(src, tmpData[item], funcsData[item], ctx, inStyle || item === "style")
		}
		else if ((!!src) && (src.constructor === Object) || (typeof src === "object") && traversableClasses.includes(src.constructor.name)) {
			buildTempPlan(src, tmpData[item], funcsData[item], ctx, inStyle || item === "style")
		}
		else if (isFunction(src)) {
			if (skipKeys.has(item) && layerData === layers[ctx.cur]) continue
			ctx.all.push(layerData, tmpData, item)
			if (textKeys.has(item)) { ctx.textByLayer[ctx.cur].push(layerData, tmpData, item); continue }
			ctx.core.push(layerData, tmpData, item)
			// Purely cosmetic UI-only key (see TEMP_SKIP_HIDDEN_COSMETIC): still in `all` / `core` / `tabQuads` exactly as before, but routed
			// to the cosmetic lists, which are skipped while the layer can't be seen. A layer's own tooltip is excluded (tree nodes read it).
			const cos = TEMP_SKIP_HIDDEN_COSMETIC && !alwaysKeys.has(item) && (inStyle || cosmeticKeys.has(item)) && !(item === "tooltip" && layerData === layers[ctx.cur])
			if (cos) ctx.cosAll[ctx.cur].push(layerData, tmpData, item)
			if (slowKeys.has(item)) (cos ? ctx.cosSlow[ctx.cur] : ctx.slow).push(layerData, tmpData, item)
			else if (alwaysKeys.has(item)) {
				// makeBuyable costs are memoized and the buy code reads the fresh cost itself (buyables.js costAt), so tmp's
				// copy only feeds canAfford / the cost text. On layers that aren't on screen it is backed off like other
				// stable entries (see runLazyList); on the open tab / nav tab it still runs every tick.
				// AFTER:
				if (item === "cost" && (layerData.lazyCost === true || (layers[ctx.cur].buyables && layers[ctx.cur].buyables[layerData.id] === layerData))) ctx.alwaysLazy[ctx.cur].push(layerData, tmpData, item)
				else ctx.always.push(layerData, tmpData, item)

			}
			else {
				let g = ctx.owners.get(layerData)
				if (g === undefined) {
					g = 0
					for (let k = 1; k < ctx.counts.length; k++)
						if (ctx.counts[k] < ctx.counts[g]) g = k
					ctx.owners.set(layerData, g)
				}
				ctx.counts[g]++
				const grp = (cos ? ctx.cosGroups : ctx.groupsByLayer)[ctx.cur][g]
				grp.push(layerData, tmpData, item)
				// effect of an upgrade: remember its id so an unowned upgrade can be refreshed less often
				let upId = null
				if (item === "effect") {
					const ups = layers[ctx.cur].upgrades
					if (ups !== undefined && layerData.id !== undefined && ups[layerData.id] === layerData) upId = String(layerData.id)
				}
				if (!cos) (grp.meta || (grp.meta = [])).push(upId)
				ctx.tabQuads[ctx.cur].push(layerData, tmpData, item, g)
				ctx.tabUp[ctx.cur].push(upId)
			}
		}
	}
}

function makeTempPlan() {
	const ctx = {
		all: [], core: [], always: [], alwaysLazy: {}, slow: [], textByLayer: {}, tabUp: {},
		groupsByLayer: {}, tabQuads: {}, layerIds: Object.keys(funcs),
		owners: new Map(), counts: new Array(TEMP_EFFECT_EVERY).fill(0), cur: null,
		cosAll: {}, cosSlow: {}, cosGroups: {}
	}
	for (const L of ctx.layerIds) {
		ctx.tabQuads[L] = []
		ctx.tabUp[L] = [] // per tabQuads entry: the upgrade id when the entry is an upgrade's effect, else null
		ctx.textByLayer[L] = []
		ctx.alwaysLazy[L] = []
		ctx.groupsByLayer[L] = []
		ctx.cosAll[L] = []
		ctx.cosSlow[L] = []
		ctx.cosGroups[L] = []
		for (let k = 0; k < TEMP_EFFECT_EVERY; k++) { ctx.groupsByLayer[L].push([]); ctx.cosGroups[L].push([]) }
	}
	for (const L of ctx.layerIds) {
		ctx.cur = L
		if (layers[L] && typeof layers[L] === "object")
			buildTempPlan(layers[L], tmp[L], funcs[L], ctx)
	}
	// per-entry state for the "stable values are re-evaluated less often" logic
	ctx.adaptive = []
	for (const L of ctx.layerIds) {
		for (const g of ctx.groupsByLayer[L]) {
			g.iv = new Uint8Array(g.length / 3).fill(1) // evaluate every iv ticks
			g.sk = new Uint8Array(g.length / 3).fill(1) // 1 = evaluate at once the next time the owner is not a locked, unowned upgrade (TEMP_SKIP_LOCKED)
			g.st = new Uint8Array(g.length / 3)         // consecutive unchanged evaluations
			ctx.adaptive.push(g)
		}
	}
	// same iv/st bookkeeping for the cosmetic groups (they only run while their layer can be seen), so resetBackoff covers them too
	for (const L of ctx.layerIds) {
		for (const g of ctx.cosGroups[L]) {
			g.iv = new Uint8Array(g.length / 3).fill(1)
			g.st = new Uint8Array(g.length / 3)
			ctx.adaptive.push(g)
		}
	}
	ctx.cosIds = ctx.layerIds.filter(L => ctx.cosAll[L].length > 0)
	ctx.embedded = collectEmbeddedLayers() // null = can't tell, so nothing is skipped
	// per-layer lists of back-off-able `always` entries (same iv/st bookkeeping as the groups, so resetBackoff covers them)
	ctx.lazyIds = []
	for (const L of ctx.layerIds) {
		const g = ctx.alwaysLazy[L]
		if (g.length === 0) continue
		g.iv = new Uint8Array(g.length / 3).fill(1)
		g.st = new Uint8Array(g.length / 3)
		ctx.adaptive.push(g)
		ctx.lazyIds.push(L)
	}
	ctx.tmp = tmp
	ctx.funcs = funcs
	return ctx
}

function runTempList(list) {
	for (let i = 0; i < list.length; i += 3) {
		const src = list[i], key = list[i + 2]
		setTempValue(list[i + 1], key, src[key].call(src))
	}
}

// Back-off for `always` entries of layers that are not on screen: an entry that kept returning the same value is
// re-evaluated every 2, 3, then 4 ticks and goes back to every tick the moment its value changes. Unlike
// runAdaptiveList there is no TEMP_HIDDEN_MIN_EVERY floor, so an entry that keeps changing still runs every tick.
function runLazyList(list) {
	const iv = list.iv, st = list.st
	const tick = _tempTick
	for (let i = 0, e = 0; i < list.length; i += 3, e++) {
		const step = iv[e]
		if (step > 1 && (tick + e) % step !== 0) continue
		const src = list[i], key = list[i + 2]
		if (setTempValue(list[i + 1], key, src[key].call(src))) {
			iv[e] = 1
			st[e] = 0
		}
		else {
			const s = st[e] < 250 ? ++st[e] : 250
			if (s >= TEMP_BACKOFF_AFTER) {
				const next = s - TEMP_BACKOFF_AFTER + 2
				iv[e] = next < TEMP_BACKOFF_MAX ? next : TEMP_BACKOFF_MAX
			}
		}
	}
}

// For the layer whose tab is open: run this tick's group, plus everything that is currently visible
// (the layer's own functions and every owner that isn't hidden by unlocked === false)
function runVisibleList(q, phase, layerTmp, up, L) {
	let owned = null
	for (let i = 0; i < q.length; i += 4) {
		const dst = q[i + 1]
		if (TEMP_SKIP_LOCKED && up !== undefined) {
			const id = up[i >> 2]
			if (id !== null && dst.unlocked === false) {
				if (owned === null) owned = ownedUpgrades(L)
				if (!owned.has(id)) continue // locked and not owned: nothing on screen or in the game reads it yet
			}
		}
		if (q[i + 3] === phase || dst === layerTmp || dst.unlocked !== false) {
			const src = q[i], key = q[i + 2]
			setTempValue(dst, key, src[key].call(src))
		}
	}
}

// Like runTempList, but entries that kept returning the same value are skipped on most ticks.
// Entries are spread out by their index so there are no spikes.
var _ownCache = {}
function ownedUpgrades(L) {
	const arr = player[L] !== undefined ? player[L].upgrades : undefined
	if (arr === undefined) return _emptySet
	let c = _ownCache[L]
	if (c === undefined || c.arr !== arr || c.len !== arr.length) {
		const set = new Set()
		for (let i = 0; i < arr.length; i++) set.add(String(arr[i]))
		c = _ownCache[L] = { arr, len: arr.length, set }
	}
	return c.set
}
const _emptySet = new Set()

function runAdaptiveList(list, L) {
	const iv = list.iv, st = list.st, meta = list.meta, sk = list.sk
	const tick = _tempTick
	let owned = null
	for (let i = 0, e = 0; i < list.length; i += 3, e++) {
		// Both checks only decide whether to skip this entry, so their order doesn't change which entries run.
		// The integer step check is the cheap one and skips most entries, so it goes first.
		// Locked + unowned upgrade effect: skipped entirely (unlocked is a different entry and is never skipped).
		// The tick it is no longer locked it is evaluated immediately, bypassing the cadence checks below.
		let force = false
		if (TEMP_SKIP_LOCKED && meta !== undefined && sk !== undefined) {
			const upId = meta[e]
			if (upId !== null) {
				if (list[i + 1].unlocked === false) {
					if (owned === null) owned = ownedUpgrades(L)
					if (!owned.has(upId)) { sk[e] = 1; continue }
				}
				else if (sk[e] === 1) { sk[e] = 0; force = true }
			}
		}
		if (!force) {
			let step = iv[e]
			if (step < TEMP_HIDDEN_MIN_EVERY) step = TEMP_HIDDEN_MIN_EVERY
			if (step > 1 && (tick + e) % step !== 0) continue
			if (meta !== undefined) {
				const up = meta[e]
				if (up !== null) {
					if (owned === null) owned = ownedUpgrades(L)
					if (!owned.has(up) && (tick + e) % TEMP_UNOWNED_EVERY !== 0) continue
				}
			}
		}
		const src = list[i], key = list[i + 2]
		if (setTempValue(list[i + 1], key, src[key].call(src))) {
			iv[e] = 1
			st[e] = 0
		}
		else {
			const s = st[e] < 250 ? ++st[e] : 250
			if (s >= TEMP_BACKOFF_AFTER) {
				const next = s - TEMP_BACKOFF_AFTER + 2
				iv[e] = next < TEMP_BACKOFF_MAX ? next : TEMP_BACKOFF_MAX
			}
		}
	}
}

// After a forced / full update everything may have changed: back to every tick
function resetBackoff(plan) {
	const a = plan.adaptive
	for (let i = 0; i < a.length; i++) {
		a[i].iv.fill(1)
		a[i].st.fill(0)
		if (a[i].sk !== undefined) a[i].sk.fill(1)
	}
}

// Display text of the layer whose tab is open (skips owners that are hidden by unlocked === false)
function runTextList(list, layerTmp) {
	for (let i = 0; i < list.length; i += 3) {
		const dst = list[i + 1]
		if (dst !== layerTmp && dst.unlocked === false) continue
		const src = list[i], key = list[i + 2]
		setTempValue(dst, key, src[key].call(src))
	}
}

// Layers whose components can be drawn inside ANOTHER layer's tab (an `embedLayer` in tabFormat / microtabs, or a "layer-proxy"
// component): their cosmetic keys count as visible all the time. Returns null when that can't be worked out (a tabFormat or a
// tab's content is a function, so it can't be inspected): then nothing is skipped.
function collectEmbeddedLayers() {
	const found = new Set()
	let unknown = false
	const walk = (x, depth) => {
		if (depth > 12 || x === null || typeof x !== "object" || x instanceof Decimal) return
		if (Array.isArray(x)) {
			if (x[0] === "layer-proxy" && Array.isArray(x[1]) && typeof x[1][0] === "string") found.add(x[1][0])
			for (let i = 0; i < x.length; i++) walk(x[i], depth + 1)
			return
		}
		if (x.constructor !== Object) return
		for (const k in x) {
			const v = x[k]
			if (k === "embedLayer" && typeof v === "string") found.add(v)
			else if (k === "content" && typeof v === "function") unknown = true
			else walk(v, depth + 1)
		}
	}
	for (const L in layers) {
		const lay = layers[L]
		if (lay === null || typeof lay !== "object") continue
		if (typeof lay.tabFormat === "function") unknown = true
		else walk(lay.tabFormat, 0)
		walk(lay.microtabs, 0)
	}
	return unknown ? null : found
}

// Can the cosmetic keys of layer L be seen right now? (the open tab, the nav tab, or a layer drawn inside another tab)
function cosmeticVisible(plan, L, tab, nav) {
	return !TEMP_SKIP_HIDDEN_COSMETIC || plan.embedded === null || L === tab || L === nav || plan.embedded.has(L)
}

// A tab was opened: refresh every cosmetic key of the layers now on screen right away (called after this tick's other values
// are up to date) instead of waiting for their next slice, and put their back-off counters back to every tick.
function refreshCosmeticNow(plan, tab, nav) {
	const ids = plan.cosIds
	for (let c = 0; c < ids.length; c++) {
		const L = ids[c]
		if (L !== tab && L !== nav) continue
		runTempList(plan.cosAll[L])
		const groups = plan.cosGroups[L]
		for (let k = 0; k < groups.length; k++) { groups[k].iv.fill(1); groups[k].st.fill(0) }
	}
}

// One update of tmp. full = recompute everything that matters in the original order (settle / forced);
// prime = also the display text (load/startup)
function updateTempOnce(full, prime) {
	let t0 = 0
	if (TEMP_PROFILE) t0 = performance.now()

	if (_tempPlan === null || _tempPlan.tmp !== tmp || _tempPlan.funcs !== funcs)
		_tempPlan = makeTempPlan()
	const plan = _tempPlan
	const tab = TEMP_VISIBLE_FIRST ? player.tab : null

	// 1) Effects, bases, costs...
	if (full) {
		runTempList(prime ? plan.all : plan.core)
		resetBackoff(plan)
	}
	else {
		runTempList(plan.always)
		const lz = plan.lazyIds
		if (lz.length > 0) {
			const onTab = player.tab, onNav = player.navTab
			for (let i = 0; i < lz.length; i++) {
				const L = lz[i]
				if (L === onTab || L === onNav || !TEMP_VISIBLE_FIRST || TEMP_BACKOFF_MAX <= 1) runTempList(plan.alwaysLazy[L])
				else runLazyList(plan.alwaysLazy[L])
			}
		}
		const cosTab = player.tab, cosNav = player.navTab
		const phase = _tempTick % TEMP_EFFECT_EVERY
		const ids = plan.layerIds
		for (let i = 0; i < ids.length; i++) {
			const L = ids[i]
			const pe = TEMP_PROFILE ? performance.now() : 0
			if (L === tab) {
				runVisibleList(plan.tabQuads[L], phase, tmp[L], plan.tabUp[L], L)
				runTextList(plan.textByLayer[L], tmp[L])
			}
			else {
				if (TEMP_BACKOFF_MAX > 1) runAdaptiveList(plan.groupsByLayer[L][phase], L)
				else runTempList(plan.groupsByLayer[L][phase])
				// cosmetic keys (style / nested tooltip): only while this layer can be seen (nav tab, embedded; the open tab is handled above)
				if (cosmeticVisible(plan, L, cosTab, cosNav)) {
					if (TEMP_BACKOFF_MAX > 1) runAdaptiveList(plan.cosGroups[L][phase], L)
					else runTempList(plan.cosGroups[L][phase])
				}
			}
			if (TEMP_PROFILE) _profD.eff[L] = (_profD.eff[L] || 0) + performance.now() - pe
		}
	}

	let t1 = 0
	if (TEMP_PROFILE) t1 = performance.now()

	// 2) Cosmetic keys: only a slice per tick (already done above when full)
	if (!full) {
		const cosTab = player.tab, cosNav = player.navTab
		if (cosTab !== _cosTab || cosNav !== _cosNav) {
			// a tab was opened: bring its cosmetic keys up to date right now
			_cosTab = cosTab; _cosNav = cosNav
			refreshCosmeticNow(plan, cosTab, cosNav)
		}
		const slow = plan.slow
		const step = TEMP_SLOW_EVERY * 3
		for (let i = (_tempTick % TEMP_SLOW_EVERY) * 3; i < slow.length; i += step) {
			const src = slow[i], key = slow[i + 2]
			setTempValue(slow[i + 1], key, src[key].call(src))
		}
		// cosmetic slow keys (function-valued style / nested tooltip): same 1-in-TEMP_SLOW_EVERY slice, but only for layers that can be seen
		const cids = plan.cosIds
		for (let c = 0; c < cids.length; c++) {
			const L = cids[c]
			const cs = plan.cosSlow[L]
			if (cs.length === 0 || !cosmeticVisible(plan, L, cosTab, cosNav)) continue
			for (let i = ((_tempTick + c) % TEMP_SLOW_EVERY) * 3; i < cs.length; i += step) {
				const src = cs[i], key = cs[i + 2]
				setTempValue(cs[i + 1], key, src[key].call(src))
			}
		}
	}

	let t2 = 0
	if (TEMP_PROFILE) t2 = performance.now()

	// 3) Per-layer prestige info
	if (_layerIds === null) _layerIds = Object.keys(layers)
	for (let i = 0; i < _layerIds.length; i++) {
		const layer = _layerIds[i]
		const t = tmp[layer]
		const pb = TEMP_PROFILE ? performance.now() : 0
		if (t.passiveGeneration === true) t.passiveGeneration = 1 // new Decimal(true) = decimalZero

		// Reset gain / next-at / can-reset.
		//  * open tab, passively generating layers, full passes: every tick.
		//  * ordinary ("normal") layers: their gain only follows the base amount: every TEMP_LAYER_EVERY ticks
		//    (every tick if they auto-prestige, because they act on it every tick).
		//  * layers whose gain depends on their OWN points (static, or custom bulk code like U and S): the cached
		//    gain stays exactly right until something it depends on changes, so refresh only when
		//    - their points changed (a purchase), - the base amount dropped (a reset below),
		//    - the base amount reached the next-purchase cost (the gain can only grow from there),
		//    - a value the cost formulas read (requires, gainMult, ...) changed,
		//    plus a slow safety refresh every TEMP_LAYER_SAFETY ticks for anything not covered.
		const lay = layers[layer]
		const bulky = t.type === "static" || lay.getResetGain !== undefined || lay.getNextAt !== undefined || lay.canReset !== undefined
		const pl = player[layer]
		const pts = pl !== undefined ? pl.points : undefined
		const base = t.baseAmount
		let refresh = full || layer === tab || t.passiveGeneration
		if (!refresh) {
			if (!bulky) {
				refresh = t.autoPrestige || (_tempTick + i) % TEMP_LAYER_EVERY === 0
			}
			else {
				const thr = _thrSeen[i], seen = _inSeen[i]
				if (seen === undefined) refresh = true
				else if (!(thr instanceof Decimal) || !(base instanceof Decimal) || !(_baseSeen[i] instanceof Decimal)) refresh = (_tempTick + i) % TEMP_LAYER_EVERY === 0
				else refresh = _unstable[i] === true || (_tempTick + i) % TEMP_LAYER_SAFETY === 0 || pts !== _ptsSeen[i] || base.gte(thr) || base.lt(_baseSeen[i]) ||
					t.requires !== seen[0] || t.gainMult !== seen[1] || t.directMult !== seen[2] || t.gainExp !== seen[3] || t.exponent !== seen[4] ||
					t.base !== seen[5] || t.canBuyMax !== seen[6] || t.softcap !== seen[7] || t.softcapPower !== seen[8]
			}
		}
		if (refresh) {
			const pg = TEMP_PROFILE ? performance.now() : 0
			if (TEMP_PROFILE) _profD.ref[layer] = (_profD.ref[layer] || 0) + 1
			if (TEMP_PROFILE) {
				const w = _profD.why[layer] || (_profD.why[layer] = {})
				const bump = k => { w[k] = (w[k] || 0) + 1 }
				const thr0 = _thrSeen[i], seen0 = _inSeen[i]
				if (full) bump("full"); if (layer === tab) bump("tab"); if (t.passiveGeneration) bump("passive")
				if (bulky && !full && layer !== tab && !t.passiveGeneration) {
					if (seen0 === undefined) bump("first")
					else if (!(thr0 instanceof Decimal) || !(base instanceof Decimal) || !(_baseSeen[i] instanceof Decimal)) bump("nonDecimal")
					else {
						if (_unstable[i] === true) bump("unstable")
						if ((_tempTick + i) % TEMP_LAYER_SAFETY === 0) bump("safety")
						if (pts !== _ptsSeen[i]) bump("points")
						if (base.gte(thr0)) bump("base>=nextAt")
						if (base.lt(_baseSeen[i])) bump("baseDropped")
						const nm = ["requires", "gainMult", "directMult", "gainExp", "exponent", "base", "canBuyMax", "softcap", "softcapPower"]
						const cur = [t.requires, t.gainMult, t.directMult, t.gainExp, t.exponent, t.base, t.canBuyMax, t.softcap, t.softcapPower]
						for (let k = 0; k < 9; k++) if (cur[k] !== seen0[k]) bump("in:" + nm[k])
					}
				}
				else if (!bulky && !full && layer !== tab && !t.passiveGeneration) bump(t.autoPrestige ? "normalAuto" : "normalCadence")
			}
			_ptsSeen[i] = pts
			_baseSeen[i] = base
			const oldGain = t.resetGain, oldNext = t.nextAt, oldCan = t.canReset
			const needNext = full || layer === tab || layer === player.navTab || (t.type !== "custom" && !t.passiveGeneration && !oldCan) || (_tempTick + i) % TEMP_SLOW_EVERY === 0
			const pa = TEMP_PROFILE ? performance.now() : 0
			setTempValue(t, "resetGain", getResetGain(layer))
			const pa2 = TEMP_PROFILE ? performance.now() : 0
			if (layers[layer].getResetGain !== undefined) setTempValue(t, "getResetGain", t.resetGain)
			if (needNext) {
				setTempValue(t, "nextAt", getNextAt(layer))
				if (layers[layer].getNextAt !== undefined) setTempValue(t, "getNextAt", t.nextAt)
			}
			const pa3 = TEMP_PROFILE ? performance.now() : 0
			setTempValue(t, "canReset", canReset(layer))
			if (TEMP_PROFILE) {
				const pa4 = performance.now()
				_profD.g1[layer] = (_profD.g1[layer] || 0) + pa2 - pa
				_profD.g2[layer] = (_profD.g2[layer] || 0) + pa3 - pa2
				_profD.g3[layer] = (_profD.g3[layer] || 0) + pa4 - pa3
			}
			_thrSeen[i] = t.nextAt
			_unstable[i] = !(sameTempValue(oldGain, t.resetGain) && (!needNext || sameTempValue(oldNext, t.nextAt)) && oldCan === t.canReset)

			if (TEMP_PROFILE) _profD.gain[layer] = (_profD.gain[layer] || 0) + performance.now() - pg
			let seen = _inSeen[i]
			if (seen === undefined) seen = _inSeen[i] = new Array(9)
			seen[0] = t.requires; seen[1] = t.gainMult; seen[2] = t.directMult; seen[3] = t.gainExp; seen[4] = t.exponent
			seen[5] = t.base; seen[6] = t.canBuyMax; seen[7] = t.softcap; seen[8] = t.softcapPower
		}
		if (t.trueGlowColor !== t.glowColor) t.trueGlowColor = t.glowColor // same result as the plain assignment (Vue's setter ignores identical values), minus a reactive setter call per layer per tick
		const pd = TEMP_PROFILE ? performance.now() : 0

		// Display-only (notification glow, "next at" with max-buy), spread across ticks per layer
		if (full || (_tempTick + i) % TEMP_SLOW_EVERY === 0) {
			// "Max" next-at only differs for static layers that can buy max (or custom getNextAt functions)
			if (layers[layer].getNextAt !== undefined || (t.type === "static" && t.canBuyMax))
				setTempValue(t, "nextAtDisp", getNextAt(layer, true))
			else
				setTempValue(t, "nextAtDisp", t.nextAt)
			setTempValue(t, "notify", shouldNotify(layer))
			setTempValue(t, "prestigeNotify", prestigeNotify(layer))
		}
		if (TEMP_PROFILE) {
			const pn = performance.now()
			_profD.disp[layer] = (_profD.disp[layer] || 0) + pn - pd
			_profD.blk[layer] = (_profD.blk[layer] || 0) + pn - pb
		}
	}

	let t3 = 0
	if (TEMP_PROFILE) t3 = performance.now()

	setTempValue(tmp, "pointGen", getPointGen())

	if (full || _tempTick % TEMP_DISPLAY_EVERY === 0) {
		setTempValue(tmp, "backgroundStyle", readData(backgroundStyle))

		// displayThings: only replace it when the text really changed
		const things = _thingsBuf
		things.length = displayThings.length
		for (let i = 0; i < displayThings.length; i++) {
			let text = displayThings[i]
			if (isFunction(text)) text = text()
			things[i] = text
		}
		const oldThings = tmp.displayThings
		let sameThings = oldThings.length === things.length
		for (let i = 0; sameThings && i < things.length; i++)
			if (oldThings[i] !== things[i]) sameThings = false
		if (!sameThings) tmp.displayThings = things.slice()
	}

	if (TEMP_PROFILE) {
		const t4 = performance.now()
		_prof.plan += t1 - t0
		_prof.slow += t2 - t1
		_prof.layers += t3 - t2
		_prof.other += t4 - t3
		if (++_prof.n >= 100) {
			console.log("[TEMP ms/tick avg] effects:", (_prof.plan / 100).toFixed(2),
				"| cosmetic:", (_prof.slow / 100).toFixed(2),
				"| layers:", (_prof.layers / 100).toFixed(2),
				"| pointGen/display:", (_prof.other / 100).toFixed(2),
				"| open tab:", player.tab,
				"| always:", plan.always.length / 3, "by key:", JSON.stringify(plan.always.reduce((o, v, i) => { if (i % 3 === 2) o[v] = (o[v] || 0) + 1; return o }, {})),
				"lazy cost:", plan.lazyIds.reduce((n, L) => n + plan.alwaysLazy[L].length / 3, 0), "cosmetic:", plan.slow.length / 3,
				"| per layer (entries):", plan.layerIds.map(L => L + ":" + plan.tabQuads[L].length / 4).join(" "))
			const ids = plan.layerIds
			const f = o => ids.filter(L => o[L]).map(L => L + ":" + (o[L] / 100).toFixed(3)).join(" ")
			console.log("[TEMP detail ms/tick] effects per layer:", f(_profD.eff),
				"\n   layer block per layer:", f(_profD.blk),
				"\n   of which gain/nextAt/canReset:", f(_profD.gain),
				"\n   gain calc (getResetGain):", f(_profD.g1), "| getNextAt:", f(_profD.g2), "| canReset+store:", f(_profD.g3),
				"\n   of which display (nextAtDisp/notify):", f(_profD.disp),
				"\n   gain refreshes per 100 ticks:", ids.filter(L => _profD.ref[L]).map(L => L + ":" + _profD.ref[L]).join(" "),
				"\n   refresh reasons:", ids.filter(L => _profD.why[L]).map(L => L + "{" + Object.keys(_profD.why[L]).map(k => k + "=" + _profD.why[L][k]).join(",") + "}").join(" "))
			_profD = { eff: {}, blk: {}, gain: {}, disp: {}, ref: {}, why: {}, g1: {}, g2: {}, g3: {} }
			_prof.plan = _prof.slow = _prof.layers = _prof.other = _prof.n = 0
		}
	}
}

// updateTemp()      : normal tick (staggered, open tab at full speed)
// updateTemp(true)  : recompute everything now (used by settleTemp after resets / challenge changes)
function updateTemp(force) {
	if (tmp === undefined)
		setupTemp()

	_tempTick++

	if (_tempNeedsPrime) {
		// Startup / after load: repeat until values stop changing (runs once, not every tick)
		_tempNeedsPrime = false
		for (let pass = 0; pass < TEMP_PRIME_MAX_PASSES; pass++) {
			_tempChanged = false
			updateTempOnce(true, true)
			if (!_tempChanged) break
		}
	}
	else {
		updateTempOnce(force === true)
	}
}

// Generic version (used for challenges, buyables, clickables, ...)
function updateTempData(layerData, tmpData, funcsData, useThis) {
	for (const item in funcsData) {
		const src = layerData[item]
		if (Array.isArray(src)) {
			if (item !== "tabFormat" && item !== "content") // These are only updated when needed
				updateTempData(src, tmpData[item], funcsData[item], useThis)
		}
		else if ((!!src) && (src.constructor === Object) || (typeof src === "object") && traversableClasses.includes(src.constructor.name)) {
			updateTempData(src, tmpData[item], funcsData[item], useThis)
		}
		else if (isFunction(src) && !isFunction(tmpData[item])) {
			let value

			if (useThis !== undefined) value = src.bind(useThis)()
			else value = src.call(layerData)
			setTempValue(tmpData, item, value)
		}
	}
}

function updateChallengeTemp(layer) {
	updateTempData(layers[layer].challenges, tmp[layer].challenges, funcs[layer].challenges)
}


function updateBuyableTemp(layer) {
	updateTempData(layers[layer].buyables, tmp[layer].buyables, funcs[layer].buyables)
}

function updateClickableTemp(layer) {
	updateTempData(layers[layer].clickables, tmp[layer].clickables, funcs[layer].clickables)
}

function setupBuyables(layer) {
	for (const id in layers[layer].buyables) {
		if (isPlainObject(layers[layer].buyables[id])) {
			let b = layers[layer].buyables[id]
			b.actualCostFunction = b.cost
			b.cost = function (x) {
				x = (x === undefined ? player[this.layer].buyables[this.id] : x)
				return layers[this.layer].buyables[this.id].actualCostFunction(x)
			}
			b.actualEffectFunction = b.effect
			b.effect = function (x) {
				x = (x === undefined ? player[this.layer].buyables[this.id] : x)
				return layers[this.layer].buyables[this.id].actualEffectFunction(x)
			}
		}
	}
}

function checkDecimalNaN(x) {
	return (x instanceof Decimal) && !x.eq(x)
}