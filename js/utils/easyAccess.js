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

// The cache entry also keeps, built on first use, a Set of the owned ids as NUMBERS: a stored number stays
// as it is, and a stored string that is the canonical text of a number ("11", but not "011" or "11x") is
// added as that number. For a numeric id, `set.has(id) || set.has(id.toString())` is then exactly
// `nums.has(id)`: one lookup, no toString(), no toNumber(). Any other kind of id (string, Decimal, ...)
// keeps the original two-lookup path on the raw set, so every result stays the same.
function ownedEntryFor(store, layer, arr) {
	const n = arr.length
	let c = store[layer]
	if (c === undefined || c.arr !== arr || c.n !== n || c.last !== arr[n - 1]) {
		c = store[layer] = { arr: arr, n: n, last: arr[n - 1], set: new Set(arr), nums: null }
	}
	return c
}

function ownedSetFor(store, layer, arr) {
	return ownedEntryFor(store, layer, arr).set
}

function ownedNumKeys(c) {
	const nums = new Set()
	for (const v of c.set) {
		if (typeof v === "number") nums.add(v)
		else if (typeof v === "string") {
			const x = Number(v)
			if (String(x) === v) nums.add(x)
		}
	}
	return c.nums = nums
}

function ownsId(store, layer, arr, id) {
	const c = ownedEntryFor(store, layer, arr)
	if (typeof id === "number") return (c.nums !== null ? c.nums : ownedNumKeys(c)).has(id)
	return c.set.has(toNumber(id)) || c.set.has(id.toString())
}

function hasUpgrade(layer, id) {
	return (ownsId(_upgradeSets, layer, player[layer].upgrades, id) && !tmp[layer].deactivated)
}

function hasMilestone(layer, id) {
	return (ownsId(_milestoneSets, layer, player[layer].milestones, id) && !tmp[layer].deactivated)
}

function hasAchievement(layer, id) {
	return (ownsId(_achievementSets, layer, player[layer].achievements, id) && !tmp[layer].deactivated)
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