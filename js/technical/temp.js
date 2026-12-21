var tmp = {}
var temp = tmp // Proxy for tmp
var funcs = {}
var NaNalert = false;

// Rendered components (including embedded layers) and explicit callers invoke these
// on demand. Keep them callable in tmp, outside both gameplay and cosmetic tick lists.
const onDemandDisplayKeys = ["effectDescription", "display", "fullDisplay", "effectDisplay", "rewardDisplay"]

// Tmp will not call these
var activeFunctions = [
	"startData", "onPrestige", "doReset", "update", "automate",
	"buy", "buyMax", "respec", "onPress", "onClick", "onHold", "masterButtonPress",
	"sellOne", "sellAll", "pay", "actualCostFunction", "actualEffectFunction",
	...onDemandDisplayKeys,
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
// Prime in traversal order after load. Normal ticks evaluate all gameplay lists
// regardless of the active tab. Only display work is sliced or visibility-gated.
const TEMP_PRIME_MAX_PASSES = 10
const TEMP_SLOW_EVERY = 4
const TEMP_FREEZE = true
// Only skip an upgrade effect while it is both locked and unowned.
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

// Evaluate these keys before the per-layer effects.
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
var _prof = { plan: 0, slow: 0, layers: 0, other: 0, n: 0 }
var _thingsBuf = []  // scratch array for the displayThings text built every tick (copied into tmp only when the text changed)
var _profD = { eff: {}, blk: {}, gain: {}, disp: {}, g1: {}, g2: {}, g3: {} }  // per-layer detail (TEMP_PROFILE only)

function invalidateTempPlan() {
	_tempPlan = null
	_cosTab = null
	_cosNav = null
	_layerIds = null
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

// Keep stable constructors and built-ins local to the hot tmp comparison and freeze paths.
// Resolving them through the Node VM global on every write is costly.
const TempDecimal = Decimal
const tempIsArray = Array.isArray
const tempIsExtensible = Object.isExtensible
const tempFreeze = Object.freeze

// True when two values are identical for tmp purposes. Handles Decimals, and also plain objects and
// arrays (e.g. style objects, which style functions rebuild every call and would otherwise make Vue
// re-render every tick). Depth-limited so a weird self-referencing object can't loop forever.
function sameTempValue(a, b, depth) {
	if (a === b) return true
	if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false
	if (a instanceof TempDecimal)
		return b instanceof TempDecimal && a.sign === b.sign && a.layer === b.layer && a.mag === b.mag
	if (b instanceof TempDecimal) return false
	depth = depth || 0
	if (depth > 3) return false
	if (tempIsArray(a)) {
		if (!tempIsArray(b) || a.length !== b.length) return false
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
	if (v instanceof TempDecimal) {
		if (tempIsExtensible(v)) tempFreeze(v)
		return v
	}
	if (tempIsArray(v) && tempIsExtensible(v)) {
		for (let i = 0; i < v.length; i++) {
			const e = v[i]
			if (e instanceof TempDecimal) {
				if (e.__ob__ === undefined && tempIsExtensible(e)) tempFreeze(e)
			}
			else if (typeof e === "object" && e !== null) return v // something else inside, leave the array alone
		}
		tempFreeze(v)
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
	if (old instanceof TempDecimal) {
		if (value instanceof TempDecimal && old.sign === value.sign && old.layer === value.layer && old.mag === value.mag) return false
	}
	else if (typeof old === "object" && sameTempValue(old, value)) return false
	if (TEMP_FREEZE) value = freezeTempValue(value)
	_tempChanged = true
	// Vue 2 can't see obj[index] = value on an array, so arrays must go through Vue.set (splice)
	if (tempIsArray(obj)) Vue.set(obj, key, value)
	else obj[key] = value
	return true // the value changed
}

// Walk the layer tree once and sort every function tmp has to call into:
//   all           : everything, in the original order (used for priming / forced full updates)
//   always        : cheap or critical keys, run every tick
//   groupsByLayer : gameplay entries in traversal order, with upgrade IDs for lock checks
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
			// Purely cosmetic UI-only key (see TEMP_SKIP_HIDDEN_COSMETIC): still in `all` / `core` exactly as before, but routed
			// to the cosmetic lists, which are skipped while the layer can't be seen. A layer's own tooltip is excluded (tree nodes read it).
			const cos = TEMP_SKIP_HIDDEN_COSMETIC && !alwaysKeys.has(item) && (inStyle || cosmeticKeys.has(item)) && !(item === "tooltip" && layerData === layers[ctx.cur])
			if (cos) ctx.cosAll[ctx.cur].push(layerData, tmpData, item)
			if (slowKeys.has(item)) (cos ? ctx.cosSlow[ctx.cur] : ctx.slow).push(layerData, tmpData, item)
			else if (alwaysKeys.has(item)) {
				// Keep buyable costs in their own pass after the other always keys.
				if (item === "cost" && (layerData.lazyCost === true || (layers[ctx.cur].buyables && layers[ctx.cur].buyables[layerData.id] === layerData))) ctx.alwaysLazy[ctx.cur].push(layerData, tmpData, item)
				else ctx.always.push(layerData, tmpData, item)

			}
			else {
				const grp = (cos ? ctx.cosGroups : ctx.groupsByLayer)[ctx.cur][0]
				grp.push(layerData, tmpData, item)
				if (cos) continue
				let upId = null
				if (item === "effect") {
					const ups = layers[ctx.cur].upgrades
					if (ups !== undefined && layerData.id !== undefined && ups[layerData.id] === layerData) upId = String(layerData.id)
				}
				grp.meta.push(upId)
				grp.dependencies.push(src.tempInputs ? tempDependencyCheck(src) : null)
			}
		}
	}
}

function makeTempPlan() {
	const ctx = {
		all: [], core: [], always: [], alwaysLazy: {}, slow: [], textByLayer: {},
		groupsByLayer: {}, layerIds: Object.keys(funcs),
		cur: null,
		cosAll: {}, cosSlow: {}, cosGroups: {}
	}
	for (const L of ctx.layerIds) {
		ctx.textByLayer[L] = []
		ctx.alwaysLazy[L] = []
		ctx.groupsByLayer[L] = [[]]
		ctx.groupsByLayer[L][0].meta = []
		ctx.groupsByLayer[L][0].dependencies = []
		ctx.cosAll[L] = []
		ctx.cosSlow[L] = []
		ctx.cosGroups[L] = [[]]
	}
	for (const L of ctx.layerIds) {
		ctx.cur = L
		if (layers[L] && typeof layers[L] === "object")
			buildTempPlan(layers[L], tmp[L], funcs[L], ctx)
	}
	ctx.cosIds = ctx.layerIds.filter(L => ctx.cosAll[L].length > 0)
	ctx.embedded = collectEmbeddedLayers() // null = can't tell, so nothing is skipped
	// Preserve layer order, including empty slow lists whose index sets the cosmetic slice.
	ctx.layerExec = ctx.layerIds.map(id => ({
		id, lazy: ctx.alwaysLazy[id], groups: ctx.groupsByLayer[id],
		text: ctx.textByLayer[id],
		cosGroups: ctx.cosGroups[id], cosSlow: ctx.cosSlow[id]
	}))
	ctx.lazyExec = ctx.layerExec.filter(entry => entry.lazy.length > 0)
	ctx.cosExec = ctx.layerExec.filter(entry => ctx.cosAll[entry.id].length > 0)
	ctx.tmp = tmp
	ctx.funcs = funcs
	return ctx
}

function runTempList(list) {
	const write = setTempValue
	for (let i = 0; i < list.length; i += 3) {
		const src = list[i], key = list[i + 2]
		write(list[i + 1], key, src[key].call(src))
	}
}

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

// Opt in only pure gameplay formulas. Example: fn.tempInputs = () => [tmp.f.mult, player.f.points].
// Read inputs at the formula's original position, preserving same-tick and previous-tick reads.
// Direct calls, forced passes, costs, cosmetics and unannotated formulas always run normally.
let tempEpoch = 0
function tempDependencyCheck(fn) {
	const is = Object.is, frozen = Object.isFrozen
	const previous = []
	let epoch = -1, output
	return function evaluateTracked(src, dst, key) {
		const valid = epoch === tempEpoch && is(dst[key], output)
		epoch = -1 // A failed read or evaluation must never leave a valid entry.
		if (src[key] !== fn) return false
		const inputs = fn.tempInputs(dst)
		const count = inputs.length
		let same = valid && previous.length === count
		for (let i = 0; i < count; i++) {
			const value = inputs[i]
			const old = previous[i]
			if (value instanceof TempDecimal) {
				// Snapshot the fields, including signed zeros, even for mutable player values.
				const saved = old && typeof old === "object" ? old : (previous[i] = {})
				if (is(saved.sign, value.sign) && is(saved.layer, value.layer) && is(saved.mag, value.mag)) continue
				same = false
				saved.sign = value.sign
				saved.layer = value.layer
				saved.mag = value.mag
			} else {
				if ((value !== null && typeof value === "object") || typeof value === "function") return false
				if (!is(old, value)) same = false
				previous[i] = value
			}
		}
		if (previous.length !== count) previous.length = count
		if (same) {
			epoch = tempEpoch
			return true
		}
		setTempValue(dst, key, fn.call(src))
		output = dst[key]
		if (output === null || typeof output !== "object" || (output instanceof TempDecimal && frozen(output)))
			epoch = tempEpoch
		return true
	}
}

function runLayerGroup(list, L) {
	const write = setTempValue, meta = list.meta, dependencies = list.dependencies
	let owned = null
	for (let i = 0, e = 0; i < list.length; i += 3, e++) {
		const dst = list[i + 1], id = meta[e]
		if (TEMP_SKIP_LOCKED && id !== null && dst.unlocked === false) {
			if (owned === null) owned = ownedUpgrades(L)
			if (!owned.has(id)) continue
		}
		const src = list[i], key = list[i + 2]
		const check = dependencies[e]
		if (check !== null && check(src, dst, key)) continue
		write(dst, key, src[key].call(src))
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

// Refresh newly visible cosmetics immediately instead of waiting for the next slice.
function refreshCosmeticNow(plan, tab, nav) {
	const ids = plan.cosIds
	for (let c = 0; c < ids.length; c++) {
		const L = ids[c]
		if (L !== tab && L !== nav) continue
		runTempList(plan.cosAll[L])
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

	// 1) Effects, bases, costs...
	if (full) {
		tempEpoch++
		runTempList(prime ? plan.all : plan.core)
	}
	else {
		runTempList(plan.always)
		const lz = plan.lazyExec
		for (let i = 0; i < lz.length; i++) runTempList(lz[i].lazy)
		const cosTab = player.tab, cosNav = player.navTab
		const entries = plan.layerExec
		for (let i = 0; i < entries.length; i++) {
			const entry = entries[i], L = entry.id
			const pe = TEMP_PROFILE ? performance.now() : 0
			runLayerGroup(entry.groups[0], L)
			if (L === cosTab) runTextList(entry.text, tmp[L])
			if (cosmeticVisible(plan, L, cosTab, cosNav)) runTempList(entry.cosGroups[0])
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
		const cosmetics = plan.cosExec
		for (let c = 0; c < cosmetics.length; c++) {
			const entry = cosmetics[c], L = entry.id
			const cs = entry.cosSlow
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

		const pa = TEMP_PROFILE ? performance.now() : 0
		setTempValue(t, "resetGain", getResetGain(layer))
		const pa2 = TEMP_PROFILE ? performance.now() : 0
		if (layers[layer].getResetGain !== undefined) setTempValue(t, "getResetGain", t.resetGain)
		setTempValue(t, "nextAt", getNextAt(layer))
		if (layers[layer].getNextAt !== undefined) setTempValue(t, "getNextAt", t.nextAt)
		const pa3 = TEMP_PROFILE ? performance.now() : 0
		setTempValue(t, "canReset", canReset(layer))
		if (TEMP_PROFILE) {
			const pa4 = performance.now()
			_profD.gain[layer] = (_profD.gain[layer] || 0) + pa4 - pa
			_profD.g1[layer] = (_profD.g1[layer] || 0) + pa2 - pa
			_profD.g2[layer] = (_profD.g2[layer] || 0) + pa3 - pa2
			_profD.g3[layer] = (_profD.g3[layer] || 0) + pa4 - pa3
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
				"lazy cost:", plan.lazyExec.reduce((n, entry) => n + entry.lazy.length / 3, 0), "cosmetic:", plan.slow.length / 3,
				"| per layer (entries):", plan.layerIds.map(L => L + ":" + (plan.groupsByLayer[L][0].length + plan.cosGroups[L][0].length) / 3).join(" "))
			const ids = plan.layerIds
			const f = o => ids.filter(L => o[L]).map(L => L + ":" + (o[L] / 100).toFixed(3)).join(" ")
			console.log("[TEMP detail ms/tick] effects per layer:", f(_profD.eff),
				"\n   layer block per layer:", f(_profD.blk),
				"\n   of which gain/nextAt/canReset:", f(_profD.gain),
				"\n   gain calc (getResetGain):", f(_profD.g1), "| getNextAt:", f(_profD.g2), "| canReset+store:", f(_profD.g3),
				"\n   of which display (nextAtDisp/notify):", f(_profD.disp))
			_profD = { eff: {}, blk: {}, gain: {}, disp: {}, g1: {}, g2: {}, g3: {} }
			_prof.plan = _prof.slow = _prof.layers = _prof.other = _prof.n = 0
		}
	}
}

// updateTemp()      : normal tick (all gameplay values, visible text and scheduled cosmetics)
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
			if (b.actualEffectFunction?.tempInputs) b.effect.tempInputs = b.actualEffectFunction.tempInputs
		}
	}
}

function checkDecimalNaN(x) {
	return (x instanceof Decimal) && !x.eq(x)
}
