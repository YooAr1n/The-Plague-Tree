// ---------------------------------------------------------------------------------------------
// Faster hasUpgrade / hasMilestone / hasAchievement.
// Replace these three functions in easyAccess.js with this block (everything else stays).
//
// Same result as before: array.includes() compares with SameValueZero, exactly like Set.has(), and the
// original looked for both toNumber(id) and id.toString(), which is what is done here. The only change is that the
// array is turned into a Set once and reused until the array changes (a different array, a different
// length, or a different last element), instead of scanning the whole array twice on every call.
// These are called ~470 times per tick, mostly for upgrades/milestones you do NOT own (full scans).
// ---------------------------------------------------------------------------------------------
var _upgradeSets = {}
var _milestoneSets = {}
var _achievementSets = {}

function ownedSetFor(store, layer, arr) {
	const n = arr.length
	let c = store[layer]
	if (c === undefined || c.arr !== arr || c.n !== n || c.last !== arr[n - 1]) {
		c = store[layer] = { arr: arr, n: n, last: arr[n - 1], set: new Set(arr) }
	}
	return c.set
}

function hasUpgrade(layer, id) {
	const set = ownedSetFor(_upgradeSets, layer, player[layer].upgrades)
	return ((set.has(toNumber(id)) || set.has(id.toString())) && !tmp[layer].deactivated)
}

function hasMilestone(layer, id) {
	const set = ownedSetFor(_milestoneSets, layer, player[layer].milestones)
	return ((set.has(toNumber(id)) || set.has(id.toString())) && !tmp[layer].deactivated)
}

function hasAchievement(layer, id) {
	const set = ownedSetFor(_achievementSets, layer, player[layer].achievements)
	return ((set.has(toNumber(id)) || set.has(id.toString())) && !tmp[layer].deactivated)
}

function hasChallenge(layer, id) {
	return ((player[layer].challenges[id]) && !tmp[layer].deactivated)
}

function maxedChallenge(layer, id) {
	return ((player[layer].challenges[id] >= tmp[layer].challenges[id].completionLimit) && !tmp[layer].deactivated)
}

function challengeCompletions(layer, id) {
	return (player[layer].challenges[id])
}

function canEnterChallenge(layer, id){
	return tmp[layer].challenges[id].canEnter ?? true
}

function canExitChallenge(layer, id){
	return tmp[layer].challenges[id].canExit ?? true
}

function getBuyableAmount(layer, id) {
	return (player[layer].buyables[id])
}

function setBuyableAmount(layer, id, amt) {
	player[layer].buyables[id] = amt
}

function addBuyables(layer, id, amt) {
	player[layer].buyables[id] = player[layer].buyables[id].add(amt)
}

function getClickableState(layer, id) {
	return (player[layer].clickables[id])
}

function setClickableState(layer, id, state) {
	player[layer].clickables[id] = state
}

function getGridData(layer, id) {
	return (player[layer].grid[id])
}

function setGridData(layer, id, data) {
	player[layer].grid[id] = data
}

function upgradeEffect(layer, id) {
	return (tmp[layer].upgrades[id].effect)
}

function milestoneEffect(layer, id) {
	return (tmp[layer].milestones[id].effect)
}

function challengeEffect(layer, id) {
	return (tmp[layer].challenges[id].rewardEffect)
}

function buyableEffect(layer, id) {
	return (tmp[layer].buyables[id].effect)
}

function clickableEffect(layer, id) {
	return (tmp[layer].clickables[id].effect)
}

function achievementEffect(layer, id) {
	return (tmp[layer].achievements[id].effect)
}

function gridEffect(layer, id) {
	return (gridRun(layer, 'getEffect', player[layer].grid[id], id))
}