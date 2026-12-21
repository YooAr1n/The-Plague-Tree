// =====================================================================================================
//  Fatality layer: Casualty Dimensions (71-84), Autobuyers (41-54, 61-64) and buyables 31-34
//
//  Needs (from your Fatality Dimensions file / temp.js): sameTempValue, fdimNoScaling, fdimFree
//  Load after those, above addLayer("f", ...) in layers.js.
//
//  In the f layer:
//      buyables: {
//          rows: 10, cols: 4,
//          ...fatalityDimBuyables(),      // 11-14, 21-24  (your existing file)
//          ...fatalityOtherBuyables(),    // 31-34, 41-64, 71-84  (this file)
//      }
//  and delete the old 31, 32, 33, 34, 41-54, 61-64, 71-84 blocks.
//
//  NOTE: helper functions must NOT be properties on a buyable object. The layer compiler calls every
//  function-valued property each tick, so helpers live at module level / in closures below.
// =====================================================================================================

// ---------- small shared helpers ----------------------------------------------------------------
const BULK_INF = Decimal.dLayerMax         // was rebuilt on every call before

// cache f(x) while x is the same Decimal object (player values are replaced, never mutated)
function memoByRef(fn) {
    let k = null, v
    return (x) => { if (x !== k) { v = fn(x); k = x } return v }
}
// cache Decimal.pow(base, exp)
function makePowMemo() {
    let b = null, x = null, v = null
    return (base, exp) => {
        if (v !== null && x === exp && sameTempValue(b, base)) return v
        v = Decimal.pow(base, exp); b = base; x = exp
        return v
    }
}
const affordStyle = (id) => ({
    'height': '180px', 'width': '180px',
    "background-color"() { return tmp.f.buyables[id].canAfford ? "#3d2963" : "#bf8f8f" },
})

// The big "reset your fatality dimensions" block that was copy-pasted 4 times
const FD_RESET_KEYS = ["fPower", "points", "sac", "mult"]
const FD_RESET_BUYABLES = [11, 12, 13, 14, 21, 22, 23, 24, 31]
function fdReset() {
    const f = player.f
    for (let i = 0; i < FD_RESET_KEYS.length; i++) f[FD_RESET_KEYS[i]] = decimalZero
    f.fDimsBought = Array(8).fill(decimalZero)
    for (let i = 0; i < FD_RESET_BUYABLES.length; i++) f.buyables[FD_RESET_BUYABLES[i]] = decimalZero
    f.fMultBought = decimalZero
}

// Dimension Boosts you start with after a reset: 2 with CU14 (f84), except inside Fatality Challenge 4
const fdbStart = () => (hasUpgrade("f", 84) && !inChallenge("f", 22)) ? decimalTwo : decimalZero

// everything the casualty reset wipes: the dimensions plus the shifts and multiplier boosts
function casualtyReset() {
    const chal = player.f.activeChallenge            // doReset("f") would exit the challenge
    fdReset()                                   // fatality, fatality power, FD levels, FD multiplier (31)
    player.f.buyables[32] = fdbStart()         // Dimension Shifts / Boosts
    player.f.buyables[33] = decimalZero         // Fatality Multiplier Boosts
    player.f.resetTime = 0

    // Casualty Dimensions: power back to 0, and every dimension drops to just what you bought
    player.f.cPower = decimalZero
    player.f.casuals = decimalOne
    player.f.cboosts = decimalZero
    for (let i = 0; i < C_DIM_IDS.length; i++) {
        player.f.buyables[C_DIM_IDS[i]] = player.f.cDimsBought[i]
    }

    doReset("f", true)
    player.f.activeChallenge = chal                  // stay in the challenge
}

// ---------- pricing for "10^(k*x) * start" buyables, with optional DimScaling growth ----------------
//  costAt(x)             price of the next level when you own x (memoized)
//  bulk(currency, d, cap) -> [newAmount, totalCost] or null   (buy up to `cap` levels, real total price)
function makePricing({ logBase: k, start, offset = null, noScaling = () => false, inc = () => decimalOne, free = () => false }) {
    const base = Decimal.pow(10, k)
    const baseM1 = base.sub(1)
    const start0 = new Decimal(start)
    const logScaleStart = offset === null ? null : start0.log10().add(k * offset)
    const scaled = () => offset !== null && !noScaling()

    function priceAt(x, sc, i) {
        let c = Decimal.pow(base, x).mul(start0)
        if (sc && x.gte(offset)) { const s = x.sub(offset); c = c.mul(i.pow(s.mul(s.add(1).max(1).div(2)))) }
        return c.floor()
    }
    let mX = null, mSc = null, mInc = null, mVal = null
    function costAt(x) {
        const sc = scaled()
        const i = sc ? inc() : decimalOne
        if (mVal !== null && mX === x && mSc === sc && sameTempValue(mInc, i)) return mVal
        mVal = priceAt(x, sc, i); mX = x; mSc = sc; mInc = i
        return mVal
    }
    // total price of levels d .. n-1. Closed form before the offset; after it every level costs >= `base`
    // times the previous one, so only the last few levels matter at Decimal precision.
    function totalPrice(d, n, sc, i) {
        if (n.lte(d)) return decimalZero
        if (n.eq(d.add(1))) return costAt(d)
        const geoEnd = sc ? n.min(offset) : n
        let total = decimalZero
        if (d.lt(geoEnd)) total = Decimal.pow(base, geoEnd).sub(Decimal.pow(base, d)).div(baseM1).mul(start0)
        if (sc && n.gt(offset)) {
            let j = n.sub(1); const lo = d.max(offset)
            for (let t = 0; t < 12 && j.gte(lo); t++) { total = total.add(priceAt(j, sc, i)); j = j.sub(1) }
        }
        return total
    }
    function bulk(f, d, cap) {
        if (f.lt(costAt(d))) return null
        const sc = scaled()
        const i = sc ? inc() : decimalOne
        let n = f.div(start0).log10().div(k).floor().add(1)                  // levels owned after buying
        if (sc && n.gte(offset)) {                                            // solve the DimScaling part
            const z = i.log10()
            const s = f.log10().sub(logScaleStart)
            const y = s.mul(8).mul(z).add(z.mul(4 * k)).add(z.pow(2)).add(4 * k * k).pow(0.5).sub(z).sub(2 * k).div(z.mul(2))
            n = y.floor().max(-1).add(offset + 1)
        }
        if (cap != null) n = n.min(d.add(cap))
        n = n.max(d.add(1))
        if (free()) {
            for (let t = 0; t < 6 && n.gt(d.add(1)) && priceAt(n.sub(1), sc, i).gt(f); t++) n = n.sub(1)
            for (let t = 0; t < 6 && (cap == null || n.lt(d.add(cap))) && priceAt(n, sc, i).lte(f); t++) n = n.add(1)
            return [n, decimalZero]
        }
        let cost = totalPrice(d, n, sc, i)
        for (let t = 0; t < 6 && cost.gt(f) && n.gt(d.add(1)); t++) { n = n.sub(1); cost = totalPrice(d, n, sc, i) }
        if (cost.gt(f)) { n = d.add(1); cost = costAt(d) }
        return [n, cost]

    }
    return { costAt, bulk }
}

// =====================================================================================================
//  CASUALTY DIMENSIONS  71-84
//     i         index in player.f.cDimsBought
//     logBase   log10 of the cost multiplier per level
//     start     cost of first level
//     mult      multiplier on cmultpd before cmultExp (omit for none)
//     best      unlocks when player.f.best >= this  (also unlocks once you own `own` of the buyable)
//     (71 and 72 unlock with milestone f16)
// =====================================================================================================
const CDIM_TABLE = {
    71: { i: 0, logBase: 5, start: 1e14, mult: 15 },
    72: { i: 1, logBase: 9, start: 1e15, mult: 10 },
    73: { i: 2, logBase: 13, start: 1e29, mult: 4, best: "e115000", own: 74 },  // own:74 is how your old code was
    74: { i: 3, logBase: 17, start: 1e50, mult: 2, best: "e290000", own: 74 },
    81: { i: 4, logBase: 20, start: "1e460", best: "e1600000", own: 81 },
    82: { i: 5, logBase: 25, start: "1e575", best: "e2000000", own: 82 },
    83: { i: 6, logBase: 30, start: "1e790", best: "e2830000", own: 83 },
    84: { i: 7, logBase: 40, start: "1e1800", best: "e6380000", own: 84 },
}

function makeCasualtyDim(id, c) {
    const idx = c.i
    const pricing = makePricing({ logBase: c.logBase, start: c.start, free: () => hasMilestone("f", 19) })
    const best = c.best ? new Decimal(c.best) : null      // parsed once instead of every tick
    const powMemo = makePowMemo()
    const desc = idx === 0 ? "Produces casualty power." : "Produces Casualty Dimension " + idx + "."
    const bought = () => player.f.cDimsBought[idx]
    const free = () => hasMilestone("f", 19)

    const dimension = {
        title: "Casualty Dimension " + (idx + 1),
        bought,
        total() { return getBuyableAmount("f", id) },
        base() {
            let b = tmp.f.multPerCD
            if (c.mult) b = b.mul(c.mult)
            return b.pow(tmp.f.cmultExp)
        },
        cost() { return pricing.costAt(bought()) },
        effect() {
            const t = tmp.f.buyables[id]
            return powMemo(t.base, t.bought).mul(tmp.f.cDimMult)
        },
        gain(x = player.f.buyables[id]) {
            const g = tmp.f.buyables[id].effect.mul(x)
            return idx === 0 ? g : g.div(10)
        },
        display() {
            if (player.tab != "f" || player.subtabs.f.mainTabs != "Casualty Dimensions") return
            const t = tmp.f.buyables[id]
            return desc + "\nCost: " + format(t.cost) + " casualty\nMultiplier: x" + format(t.effect) +
                "\nProduction: " + format(displayRate(t.gain)) + "/s" +
                "\nAmount: " + formatWhole(t.total) + "(" + formatWhole(t.bought) + ")"
        },
        unlocked() {
            if (!best) return hasMilestone("f", 15)
            return player.f.best.gte(best) || getBuyableAmount("f", c.own).gte(1)
        },
        canAfford() { return player.f.casualty.gte(tmp.f.buyables[id].cost) },
        buy() {
            const d = bought()
            const cost = pricing.costAt(d)
            if (player.f.casualty.lt(cost)) return
            if (!free()) player.f.casualty = player.f.casualty.sub(cost).max(0)
            player.f.cDimsBought[idx] = d.add(1)
            player.f.buyables[id] = player.f.buyables[id].add(1)
        },
        buyMax(b) {
            const d = bought()
            const r = pricing.bulk(player.f.casualty, d, b)
            if (!r) return
            if (!free()) player.f.casualty = player.f.casualty.sub(r[1]).max(0)
            player.f.cDimsBought[idx] = r[0]
            player.f.buyables[id] = player.f.buyables[id].add(r[0].sub(d))
        },
        style: affordStyle(id),
    }
    dimension.base.tempInputs = () => [tmp.f.multPerCD, tmp.f.cmultExp]
    return dimension
}

// =====================================================================================================
//  31  Fatality Dimension Multiplier
// =====================================================================================================
const multPricing = makePricing({
    logBase: 1, start: 1e45, offset: 955,
    noScaling: fdimNoScaling, inc: () => tmp.f.DimScaling, free: fdimFree
})
function makeFDMult() {
    const powMemo = makePowMemo()
    return {
        title: "Fatality Dimension Multiplier",
        bought() { return player.f.fMultBought },
        total() { return getBuyableAmount("f", 31) },
        multInc() { return tmp.f.DimScaling },
        cost(x = player.f.fMultBought) { return multPricing.costAt(x) },
        base() {
            let base = new Decimal(1.1)
            if (hasUpgrade("f", 63)) base = base.add(upgradeEffect("f", 63))
            if (hasUpgrade("f", 64)) base = base.add(upgradeEffect("f", 64))
            return base.mul(layers.f.buyables[33].effect())
        },
        effect() {
            const t = tmp.f.buyables[31]
            return powMemo(t.base, t.bought)
        },
        gain(x = player.f.buyables[31]) { return tmp.f.buyables[31].effect.mul(x).div(10) },
        display() {
            if (player.tab != "f" || player.subtabs.f.mainTabs != "Dimensions") return
            const t = tmp.f.buyables[31]
            return "Multiply fatality dimensions by " + format(t.base) + "\nCost: " + format(t.cost) +
                " fatality\nMultiplier: x" + format(t.effect) + "\nAmount: " + formatWhole(t.total) + "(" + formatWhole(t.bought) + ")"
        },
        unlocked() { return hasMilestone("f", 7) },
        canAfford() { return player.f.points.gte(tmp.f.buyables[31].cost) },
        buy() {
            const d = player.f.fMultBought
            const cost = multPricing.costAt(d)
            if (player.f.points.lt(cost)) return
            if (!fdimFree()) player.f.points = player.f.points.sub(cost).max(0)
            player.f.fMultBought = d.add(1)
            player.f.buyables[31] = player.f.buyables[31].add(1)
        },
        buyMax(b) {
            const d = player.f.fMultBought
            const r = multPricing.bulk(player.f.points, d, b)
            if (!r) return
            if (!fdimFree()) player.f.points = player.f.points.sub(r[1]).max(0)
            player.f.fMultBought = r[0]
            player.f.buyables[31] = player.f.buyables[31].add(r[0].sub(d))
        },
        style: { 'height': '180px', 'width': '180px' },
    }
}

// =====================================================================================================
//  32  Fatality Dimension Shift / Boost
// =====================================================================================================
function shiftTarget(cap) {            // how many shifts a buy / buy max gives
    const t = tmp.f.buyables[32]
    const total = getBuyableAmount("f", 32)
    if (total.lt(2)) return decimalOne
    let max = getBuyableAmount("f", 24).sub(10).div(t.scale).add(3)
    if (max.gte(1e18)) max = max.div(1e18).pow(0.5).mul(1e18)
    max = max.floor()
    if (cap != null) max = max.min(cap)
    return max.sub(total).max(1)
}
function makeFDShift() {
    const powMemo = makePowMemo()
    return {
        title() { return getBuyableAmount("f", 32).gte(2) ? "Fatality Dimension Boost" : "Fatality Dimension Shift" },
        total() { return getBuyableAmount("f", 32) },
        scale() {
            let s = 4
            if (hasUpgrade("f", 65)) s -= 1
            if (hasUpgrade("f", 74)) s -= 0.5
            if (hasUpgrade("f", 84)) s -= 0.5
            if (hasUpgrade("f", 122)) s -= 0.5
            if (hasUpgrade("f", 134)) s -= 0.5
            return new Decimal(s)
        },
        cost() {
            let x = getBuyableAmount("f", 32)
            if (x.gte(1e18)) x = x.div(1e18).pow(2).mul(1e18)
            if (x.gte(2)) return Decimal.add(10, x.sub(2).mul(tmp.f.buyables[32].scale)).floor()
            return x.gte(1) ? decimalTen : new Decimal(40)
        },
        base() {
            let m = 1
            if (hasUpgrade("f", 72)) m *= 2
            if (hasUpgrade("f", 75)) m *= 5
            if (hasUpgrade("f", 93)) m *= 5
            let base = decimalTen.mul(m)
            if (hasUpgrade("f", 122)) base = base.mul(upgradeEffect("f", 122))
            if (hasChallenge("f", 61)) base = base.mul(challengeEffect("f", 61))
            base = base.mul(tmp.in.infDiseaseEff)
            //if (hasUpgrade("Up", 54)) base = base.pow(tmp.Up.upgrades[54].effect)
            return base
        },
        effect() {
            const t = tmp.f.buyables[32]
            return powMemo(t.base, t.total)
        },
        display() {
            if (player.tab != "f" || player.subtabs.f.mainTabs != "Dimensions") return
            const t = tmp.f.buyables[32]
            const req = Decimal.add(6, t.total).min(8)
            const dim = t.total.gte(2) ? "Multiply fatality dimensions by " : "Unlock a new Dimension, and multiply fatality dimensions by "
            return dim + format(t.base) + ".\nRequires: " + formatWhole(t.cost) + " Fatality Dimension " + formatWhole(req) +
                "\nMultiplier: x" + format(t.effect) + "\nAmount: " + formatWhole(t.total)
        },
        unlocked() { return hasMilestone("f", 9) },
        canAfford() {
            const tot = getBuyableAmount("f", 32)
            const req = getBuyableAmount("f", tot.gte(2) ? 24 : tot.gte(1) ? 23 : 22)
            return req.gte(layers.f.buyables[32].cost()) && !inChallenge("f", 22)
        },
        buy() {
            if (!tmp.f.buyables[32].canAfford) return
            const diff = shiftTarget()
            if (!hasMilestone("f", 13)) fdReset()
            const add = hasMilestone("f", 10) ? diff : decimalOne
            player.f.buyables[32] = player.f.buyables[32].add(add)
        },
        buyMax(b) {
            if (!tmp.f.buyables[32].canAfford) return
            const diff = shiftTarget(b)
            if (!hasMilestone("f", 13)) fdReset()
            player.f.buyables[32] = player.f.buyables[32].add(diff)
        },
        style: { 'height': '180px', 'width': '180px' },
    }
}

// =====================================================================================================
//  33  Fatality Multiplier Boost (Distant / Social Distant)
// =====================================================================================================
function boostTarget(cap) {
    const t = tmp.f.buyables[33]
    const chal = inChallenge("f", 22)
    const d8 = getBuyableAmount("f", chal ? 22 : 24)
    const sub = chal ? 100 : 42
    const d = t.distantStart, b = t.distantScale, s = t.scale, ss = t.sStart
    let max = d8.sub(sub).div(s).add(1).max(1).floor()
    if (max.gte(d)) max = b.pow(2).mul(s.pow(2)).add(d8.mul(2).sub(s.mul(2).mul(d)).add(s).sub(90).mul(b.mul(2))).add(1).max(1).pow(0.5).sub(b.mul(s)).add(d.mul(2)).sub(1).div(2).add(1).max(1).floor()
    if (max.gte(ss)) max = max.div(ss).log(t.sScale).add(ss.add(1).max(1)).floor()
    if (cap != null) max = max.min(cap)
    return max.sub(t.total).max(1)
}
function boostReset() {
    if (hasMilestone("f", 14)) return
    fdReset()
    if (!hasMilestone("f", 12)) player.f.buyables[32] = fdbStart()
}
function makeFMultBoost() {
    const powMemo = makePowMemo()
    return {
        title() {
            const t = getBuyableAmount("f", 33)
            if (t.gte(this.sStart())) return "Social Distant Multiplier Boost"
            if (t.gte(this.distantStart())) return "Distant Fatality Multiplier Boost"
            return "Fatality Multiplier Boost"
        },
        total() { return getBuyableAmount("f", 33) },
        scale() {
            let s = inChallenge("f", 22) ? 11 : 7
            if (hasUpgrade("f", 111)) s -= 1
            if (hasUpgrade("f", 115)) s -= 1
            return new Decimal(s)
        },
        sStart() {
            let s = new Decimal(10000)
            if (hasUpgrade("in", 35)) s = s.add(upgradeEffect("in", 35))
            return s
        },
        distantStart() {
            let d = new Decimal(100)
            if (hasUpgrade("f", 133)) d = d.add(25)
            if (hasUpgrade("f", 145)) d = d.add(upgradeEffect("f", 145))
            return d.min(this.sStart())
        },
        distantScale() {
            let d = decimalTen
            if (hasUpgrade("f", 185)) d = d.mul(upgradeEffect("f", 185)[1])
            return d
        },
        sScale() {
            let s = new Decimal(1.001)
            if (hasUpgrade("in", 54)) s = s.root(upgradeEffect("in", 54))
            if (hasUpgrade("in", 55)) s = s.root(upgradeEffect("in", 55))
            return s
        },
        cost() {
            let x = getBuyableAmount("f", 33)
            const distant = this.distantStart(), ss = this.sStart()
            if (x.gte(ss)) x = Decimal.pow(this.sScale(), x.sub(ss)).mul(ss)
            let cost = new Decimal(inChallenge("f", 22) ? 100 : 42).add(x.mul(this.scale()))
            if (x.gte(distant)) cost = cost.add(x.sub(distant).pow(2).add(x).sub(distant).div(this.distantScale()))
            return cost.floor()
        },
        base() {
            if (inChallenge("f", 32)) return decimalOne
            // one pow at the end instead of up to 9 chained Decimal.pow calls
            let e = decimalOne
            if (hasUpgrade("f", 75)) e = e.mul(1.125)
            if (hasUpgrade("f", 112)) e = e.mul(1.3)
            if (hasUpgrade("f", 105)) e = e.mul(upgradeEffect("f", 105))
            if (hasUpgrade("f", 172)) e = e.mul(upgradeEffect("f", 172))
            if (hasUpgrade("f", 121)) e = e.mul(1.35)
            if (hasUpgrade("f", 132)) e = e.mul(upgradeEffect("f", 132)[1])
            //if (hasUpgrade("Up", 52)) e = e.mul(tmp.Up.upgrades[52].effect)
            if (hasChallenge("f", 51)) e = e.mul(1.2)
            if (inChallenge("f", 22)) e = e.mul(1.5)
            return Decimal.pow(1.032, e)
        },
        effect() {
            const t = tmp.f.buyables[33]
            return powMemo(t.base, t.total.add(player.f.cboosts.mul(5)))
        },
        display() {
            if (player.tab != "f" || player.subtabs.f.mainTabs != "Dimensions") return
            const t = tmp.f.buyables[33]
            return "Reset Dimension Boosts, and multiply Fatality Dimension Multiplier base by " + format(t.base) +
                ".\nRequires: " + formatWhole(t.cost) + " Fatality Dimension " + (inChallenge("f", 22) ? "6" : "8") +
                "\nMultiplier: x" + format(t.effect) + "\nAmount: " + formatWhole(t.total)
        },
        unlocked() { return hasMilestone("f", 10) },
        canAfford() {
            const req = getBuyableAmount("f", inChallenge("f", 22) ? 22 : 24)
            return req.gte(tmp.f.buyables[33].cost)
        },
        buy() {
            if (!tmp.f.buyables[33].canAfford) return
            const diff = boostTarget()
            boostReset()
            player.f.buyables[33] = player.f.buyables[33].add(hasMilestone("f", 11) ? diff : decimalOne)
        },
        buyMax(m) {
            if (!tmp.f.buyables[33].canAfford) return
            if (!hasMilestone("f", 11)) return          // old code reset everything here and gave nothing
            const diff = boostTarget(m)
            boostReset()
            player.f.buyables[33] = player.f.buyables[33].add(diff)
        },
        style: { 'height': '180px', 'width': '180px' },
    }
}

// =====================================================================================================
//  34  Casualty Multiplier
// =====================================================================================================
function makeCasualtyMult() {
    const powMemo = makePowMemo()
    const costOf = memoByRef((x) => {
        if (x.gte(1e35)) x = x.div(1e35).pow(3).mul(1e35)
        return Decimal.pow(10, x).mul(5).floor()
    })
    return {
        title() { return (getBuyableAmount("f", 34).gte(1e35) ? "Distant " : "") + "Casualty Multiplier" },
        total() { return getBuyableAmount("f", 34) },
        cost(x = getBuyableAmount("f", 34)) { return costOf(x) },
        base() {
            let b = 2
            if (hasUpgrade("f", 135)) b += 0.1
            let base = new Decimal(b)
            if (hasUpgrade("f", 151)) base = base.add(upgradeEffect("f", 151))
            if (hasUpgrade("f", 173)) base = base.add(upgradeEffect("f", 173))
            return base
        },
        effect() {
            const t = tmp.f.buyables[34]
            return powMemo(t.base, t.total)
        },
        display() {
            if (player.tab != "f" || player.subtabs.f.mainTabs != "Multiplier") return
            const t = tmp.f.buyables[34]
            return "Multiply Casualty gain by " + format(t.base) + "\nCost: " + format(t.cost) +
                " casualty\nMultiplier: x" + format(t.effect) + "\nAmount: " + formatWhole(t.total)
        },
        unlocked() { return hasMilestone("f", 8) },
        canAfford() { return player.f.casualty.gte(tmp.f.buyables[34].cost) },
        buy() {
            const cost = costOf(getBuyableAmount("f", 34))
            if (player.f.casualty.lt(cost)) return
            if (!hasMilestone("f", 18)) player.f.casualty = player.f.casualty.sub(cost).max(0)
            player.f.buyables[34] = player.f.buyables[34].add(1)
        },

        buyMax() {
            if (!tmp.f.buyables[34].canAfford) return

            const d = getBuyableAmount("f", 34)
            const c = player.f.casualty
            const free = hasMilestone("f", 18)
            let diff

            if (d.lt(1e35) && !free) {
                // Inverse geometric series: S = a(10^n - 1) / 9
                const a = costOf(d)
                diff = c.mul(9).div(a).add(1).log10().floor()

                // Don't cross the 1e35 cost scaling threshold
                diff = diff.min(Decimal.sub(1e35, d))
            } else {
                // Original inverse cost formula
                let max = c.max(1).div(5).log10()
                if (max.gte(1e35)) {
                    max = max.div(1e35).pow(1 / 3).mul(1e35)
                }
                diff = max.floor().add(1).sub(d)

                if (d.lt(1e35)) {
                    diff = diff.min(Decimal.sub(1e35, d))
                }
            }

            if (diff.lte(0)) return

            if (!free) {
                const cost = Decimal.pow(10, diff).sub(1)
                    .div(9).mul(costOf(d))

                player.f.casualty = c.sub(cost).max(0)
            }

            player.f.buyables[34] = d.add(diff)
        },

        style: affordStyle(34),
    }
}

// =====================================================================================================
//  Everything above as one spreadable object
// =====================================================================================================
function fatalityOtherBuyables() {
    const out = {
        31: makeFDMult(),
        32: makeFDShift(),
        33: makeFMultBoost(),
        34: makeCasualtyMult(),
    }
    out[33].effect.tempInputs = t => [t.base, t.total, player.f.cboosts]
    out[33].distantStart.tempInputs = () => [
        hasUpgrade("f", 133), hasUpgrade("f", 145) && upgradeEffect("f", 145),
        hasUpgrade("in", 35) && upgradeEffect("in", 35)
    ]
    for (const id in CDIM_TABLE) out[id] = makeCasualtyDim(Number(id), CDIM_TABLE[id])
    return out
}
