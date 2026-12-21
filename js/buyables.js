// =====================================================================================================
//  buyables.js  -  one factory for every buyable in the game
//
//  Load it BEFORE layers.js (index.html: add  <script src="js/buyables.js"></script>  somewhere above
//  <script src="js/technical/loader.js"></script>).
//
//  ---- HOW TO ADD A NEW BUYABLE (this is all you need to write) --------------------------------------
//
//    14: makeBuyable("d", 14, {
//        title: "My Buyable",
//        start: "e18000",              // cost of the very first level
//        scale: 10,                    // cost multiplier base
//        exp: 1.5,                     // cost(x) = floor( start * scale ^ (x ^ exp) )
//        base() { return player.f.points.add(10).log10() },       // the "base" shown in the text
//        text: (base) => "Multiply something by " + format(base) + ".",
//        effectText: (eff) => "x" + format(eff),
//        unlocked() { return player.d.buyables[13].gte(1) },
//    }),
//
//  Everything else is optional:
//    currency:  ["s", "severity"]       what you pay with (default: that layer's points)
//    costName:  "severity"              word shown after the cost (default: the layer's resource name)
//    free():    () => hasMilestone(..)  true = buying costs nothing
//    useless(): () => inChallenge(..)   true = the effect acts as if you own 0 levels
//    extra():   free levels             (default 0) (shows extra if it is at least +1)
//    effect:    (base, total, t) => ..  (default: base ^ total)
//    members:   { distant() {..} }      extra functions that other code reads from tmp.<layer>.buyables[id]
//    cost:      (x, scale) => ..        custom cost formula (then also give `reach`, see below)
//    costDeps:  () => [a, b]            values your custom cost() reads besides `scale` (so the cache knows)
//    reach:     (budget, scale) => x    inverse of the cost: highest x with cost(x) <= budget (for buy max)
//
//  Auto-buying: call  autoBuyBuyables("d", diff, <condition>[, [ids in buy order]])  from the layer's update(diff).
// =====================================================================================================

const bkPow = (base, x) => x.sign === 0 ? decimalOne : Decimal.pow(base, x)

const _bkBuyFns = {}   // layer -> { id: buy(max) }  (used by the auto buyer)
const _bkTimers = {}

function makeBuyable(layer, id, o) {
    const curLayer = o.currency ? o.currency[0] : layer
    const curKey = o.currency ? o.currency[1] : "points"
    const getCur = () => player[curLayer][curKey]
    const setCur = (v) => { player[curLayer][curKey] = v }

    const exp = o.exp === undefined ? 1.5 : o.exp
    const start = new Decimal(o.start === undefined ? 1 : o.start)
    const getScale = typeof o.scale === "function" ? o.scale : (() => scaleConst)
    const scaleConst = typeof o.scale === "function" ? null : new Decimal(o.scale === undefined ? 2 : o.scale)
    const isFree = o.free || (() => false)

    // ---- cost: only recomputed when the owned amount (or something the formula reads) changes ----
    const costFormula = o.cost || ((x, scale) => Decimal.pow(scale, x.pow(exp)).mul(start).floor())
    let memoX = null, memoScale = null, memoDeps = null, memoVal = null
    function costAt(x) {
        if (x === undefined) x = player[layer].buyables[id]
        const scale = getScale()
        const deps = o.costDeps ? o.costDeps() : null
        if (memoVal !== null && memoX === x && sameTempValue(memoScale, scale) && sameDeps(memoDeps, deps)) return memoVal
        memoVal = costFormula(x, scale)
        memoX = x; memoScale = scale; memoDeps = deps
        return memoVal
    }
    function sameDeps(a, b) {
        if (a === b) return true
        if (!a || !b || a.length !== b.length) return false
        for (let i = 0; i < a.length; i++) if (!sameTempValue(a[i], b[i])) return false
        return true
    }

    // highest x (real number) with cost(x) <= budget; used to buy many levels in one step
    const reachFn = o.reach || ((budget, scale) =>
        Decimal.log10(budget.div(start)).div(Decimal.log10(scale)).max(0).pow(1 / exp))

    // ---- buying: up to `max` levels in one closed-form step (max == null: as many as affordable) ----
    function buyN(max) {
        const budget = getCur()
        const have = player[layer].buyables[id]
        if (budget.lt(costAt(have))) return // can't afford even one

        let newAmt = have.add(1)
        if (max == null || Decimal.gt(max, 1)) {
            const reach = reachFn(budget, getScale()).floor().add(1)
            if (reach.eq(reach)) { // skip if the inverse gave NaN
                const cap = (max == null || Decimal.gte(max, Decimal.dLayerMax)) ? reach : have.add(max)
                newAmt = reach.min(cap).max(have.add(1))
            }
        }
        if (isFree()) {
            player[layer].buyables[id] = newAmt
            return
        }
        let cost = costAt(newAmt.sub(1))
        if (cost.gt(budget)) { // floating-point guard: fall back to one level
            newAmt = have.add(1)
            cost = costAt(have)
        }
        setCur(budget.sub(cost).max(0))
        player[layer].buyables[id] = newAmt

    }
    ; (_bkBuyFns[layer] = _bkBuyFns[layer] || {})[id] = buyN

    const b = Object.assign({}, o.members || {}) // member functions first, so they are fresh when used below
    Object.assign(b, {
        title: o.title,
        scalebase() { return getScale() },
        cost: costAt,
        lazyCost: true, // temp.js: tmp's copy of this cost may back off on layers that aren't on screen (buying reads costAt itself)
        base: o.base,
        extra: o.extra || (() => decimalZero),
        total() {
            const extra = tmp[layer].buyables[id].extra
            const have = player[layer].buyables[id]
            return extra.sign === 0 ? have : have.add(extra)
        },
        effect() {
            const t = tmp[layer].buyables[id]
            const x = o.useless && o.useless() ? decimalZero : t.total
            return o.effect ? o.effect(t.base, x, t) : bkPow(t.base, x)
        },
        display() {
            if (player.tab != layer) return // only the visible tab needs the text
            const t = tmp[layer].buyables[id]
            const extra = t.extra.gte(1) ? "+" + formatWhole(t.extra) : ""
            const costName = o.costName !== undefined ? o.costName : (curKey === "points" ? tmp[curLayer].resource : curKey)
            return o.text(t.base, t) + "\nCost: " + format(t.cost) + " " + costName +
                "\nEffect: " + o.effectText(t.effect, t) +
                "\nAmount: " + formatWhole(getBuyableAmount(layer, id)) + extra
        },
        unlocked: o.unlocked,
        canAfford() { return getCur().gte(tmp[layer].buyables[id].cost) },
        buy() { buyN(1) },
        buyMax(max) { buyN(max) },
    })
    // These selectors run only in the normal temp pass. Custom effects may
    // read other layers, so they must explicitly declare their extra inputs.
    b.total.tempInputs = t => [player[layer].buyables[id], t.extra]
    if (!o.effect || o.effectDeps) {
        b.effect.tempInputs = t => {
            const inputs = [t.base, t.total]
            if (o.useless) inputs.push(o.useless())
            if (o.effectDeps) inputs.push(...o.effectDeps(t))
            return inputs
        }
    }
    if (o.baseDeps) b.base.tempInputs = o.baseDeps
    return b
}

// Buys every unlocked buyable of `layer`. Uses the layer's own bulk() and autoBuySpeed().
// `order` (optional) is the list of ids in the order they should be bought.
function autoBuyBuyables(layer, diff, enabled = true, order) {
    if (!enabled) { _bkTimers[layer] = 0; return }
    let t = (_bkTimers[layer] || 0) + diff * tmp[layer].autoBuySpeed
    if (t < 1) { _bkTimers[layer] = t; return } // nothing to do on most frames
    const ticks = Math.floor(t)
    _bkTimers[layer] = t - ticks
    const max = Decimal.mul(tmp[layer].bulk, ticks) // offline time is handled in one pass
    const fns = _bkBuyFns[layer]
    const ids = order || Object.keys(fns)
    for (let i = 0; i < ids.length; i++) {
        const id = ids[i]
        const tb = tmp[layer].buyables[id]
        if (fns[id] && tb && tb.unlocked && tb.canAfford) fns[id](max)
    }
}
