// =====================================================================================================
//  Fatality Dimensions  (needs temp.js's sameTempValue; load it after temp.js, above addLayer("f", ...))
//
//  In the f layer's buyables, replace the eight dimension blocks (11, 12, 13, 14, 21, 22, 23, 24) with:
//
//        ...fatalityDimBuyables(),
//
//  Bought levels are stored in player.f.fDimsBought[n - 1]  (startData: fDimsBought: Array(8).fill(decimalZero))
//
//  ---- HOW TO ADD A NEW DIMENSION ---------------------------------------------------------------------
//  Add one row to FDIM_TABLE (and make sure fDimsBought in startData is long enough):
//
//     31: { n: 9, logBase: 18, start: "e700", offset: 20, upgs: [111] },
//
//     n        index + 1 into player.f.fDimsBought  (n: 9 -> fDimsBought[8]), also sets the name
//     logBase  log10 of the cost multiplier per level      (3 -> every level costs x1e3)
//     start    cost of the first level
//     offset   level where the extra "DimScaling" cost growth begins
//     upgs     fatality upgrades that multiply its effect  (skipped inside challenges f61 / f62)
//     after    optional (eff) => eff  for anything special
//     unlocked / blocked   optional conditions  (default: unlocked with milestone f5, never blocked)
// =====================================================================================================

const FDIM_TABLE = {
    11: {
        n: 1, logBase: 3, start: 1e11, offset: 330, upgs: [91, 34],
        after: (eff) => inChallenge("f", 11) ? eff.div(Decimal.dNumberMax) : eff
    },
    12: { n: 2, logBase: 4, start: 1e14, offset: 247, upgs: [92] },
    13: { n: 3, logBase: 5, start: 1e15, offset: 197, upgs: [101] },
    14: { n: 4, logBase: 6, start: 1e18, offset: 164, upgs: [102] },
    21: { n: 5, logBase: 8, start: 1e21, offset: 123, upgs: [102] },
    22: { n: 6, logBase: 10, start: 1e26, offset: 98, upgs: [101] },
    23: {
        n: 7, logBase: 12, start: "e423", offset: 49, upgs: [92],
        unlocked: () => player.f.buyables[32].gte(1), blocked: () => inChallenge("f", 22)
    },
    24: {
        n: 8, logBase: 15, start: "e560", offset: 30, upgs: [91],
        after: (eff) => inChallenge("f", 61) || inChallenge("f", 62) ? eff : eff.mul(tmp.f.clickables[13].effect),
        unlocked: () => player.f.buyables[32].gte(2), blocked: () => inChallenge("f", 22)
    },
}

// "Scaling" (extra cost growth) is switched off by this upgrade, except in that challenge
const fdimNoScaling = () => false //hasUpgrade("in", 186) //&& !false /*inChallenge("ct", 32)*/
const fdimFree = () => hasMilestone("f", 9)
const fdimUpgOk = () => !inChallenge("f", 61) && !inChallenge("f", 62)

function makeFatalityDim(id, c) {
    const idx = c.n - 1                         // position in player.f.fDimsBought
    const k = c.logBase
    const base = Decimal.pow(10, k)             // cost multiplier per level
    const baseMinus1 = base.sub(1)
    const start = new Decimal(c.start)
    // log10 of the cost of the first level that has extra scaling (used by buy max)
    const logScalingStart = start.log10().add(k * c.offset)
    const upgs = c.upgs || []
    const unlocked = c.unlocked || (() => hasMilestone("f", 5))
    const blocked = c.blocked || (() => false)
    const desc = c.n === 1 ? "Produces fatality power." : "Produces Fatality Dimension " + (c.n - 1) + "."
    const bought = () => player.f.fDimsBought[idx]

    // ---- price of the level you buy when you own x of them ----
    function priceAt(x, noSc, inc) {
        let cost = Decimal.pow(base, x).mul(start)
        if (!noSc && x.gte(c.offset)) { // same as "cost >= 1e1000" for every dimension in the table
            const sc = x.sub(c.offset)
            cost = cost.mul(inc.pow(sc.mul(sc.add(1).max(1).div(2))))
        }
        return cost.floor()
    }
    // memoized: only recomputed when levels bought / scaling change
    let mX = null, mInc = null, mNo = null, mVal = null
    function costAt(x) {
        const noSc = fdimNoScaling()
        const inc = tmp.f.DimScaling
        if (mVal !== null && mX === x && mNo === noSc && sameTempValue(mInc, inc)) return mVal
        mVal = priceAt(x, noSc, inc)
        mX = x; mInc = inc; mNo = noSc
        return mVal
    }

    // Real total price of levels d, d+1, ..., n-1 (scaling included).
    // Below the offset prices form a plain geometric series (closed form). Past it each level costs at least
    // `base` (>= 1e3) times the one before, so only the last few levels matter at Decimal precision.
    function totalPrice(d, n) {
        if (n.lte(d)) return decimalZero
        if (n.eq(d.add(1))) return costAt(d)
        const noSc = fdimNoScaling()
        const inc = tmp.f.DimScaling
        const geoEnd = noSc ? n : n.min(c.offset)
        let total = decimalZero
        if (d.lt(geoEnd)) total = Decimal.pow(base, geoEnd).sub(Decimal.pow(base, d)).div(baseMinus1).mul(start)
        if (!noSc && n.gt(c.offset)) {
            const lo = d.max(c.offset)
            let j = n.sub(1)
            for (let i = 0; i < 12 && j.gte(lo); i++) { total = total.add(priceAt(j, noSc, inc)); j = j.sub(1) }
        }
        return total
    }

    // ---- base^bought, memoized (base and bought rarely change) ----
    let pB = null, pX = null, pVal = null
    function basePow(b, x) {
        if (pVal !== null && pX === x && sameTempValue(pB, b)) return pVal
        pVal = Decimal.pow(b, x)
        pB = b; pX = x
        return pVal
    }

    return {
        title: "Fatality Dimension " + c.n,
        bought,
        total() { return getBuyableAmount("f", id) },
        base() { return tmp.f.multPerFD },
        multInc() { return tmp.f.DimScaling },
        cost() { return costAt(bought()) },
        effect() {
            const t = tmp.f.buyables[id]
            let eff = basePow(t.base, t.bought).mul(tmp.f.fDimMult)
            if (upgs.length && fdimUpgOk()) {
                for (let i = 0; i < upgs.length; i++) if (hasUpgrade("f", upgs[i])) eff = eff.mul(upgradeEffect("f", upgs[i]))
            }
            return c.after ? c.after(eff) : eff
        },
        // production per second of what this dimension makes (uses the effect already computed this tick)
        gain(x = player.f.buyables[id]) {
            const g = tmp.f.buyables[id].effect.mul(x)
            return c.n === 1 ? g : g.div(10)
        },
        display() {
            if (player.tab != "f" || player.subtabs.f.mainTabs != "Dimensions") return
            const t = tmp.f.buyables[id]
            return desc + "\nCost: " + format(t.cost) + " fatality\nMultiplier: x" + format(t.effect) +
                "\nProduction: " + format(displayRate(t.gain)) + "/s" +
                "\nAmount: " + formatWhole(t.total) + "(" + formatWhole(t.bought) + ")"
        },
        unlocked,
        canAfford() { return player.f.points.gte(tmp.f.buyables[id].cost) && !blocked() },
        buy() {
            const d = bought()
            const cost = costAt(d)
            if (blocked() || player.f.points.lt(cost)) return
            if (!fdimFree()) player.f.points = player.f.points.sub(cost).max(0)
            player.f.fDimsBought[idx] = d.add(1)
            player.f.buyables[id] = player.f.buyables[id].add(1)
        },
        // Buys up to `b` levels in one step (b undefined = as many as possible).
        // You pay the real price of every level bought, DimScaling growth included.
        buyMax(b) {
            const d = bought()
            const f = player.f.points
            if (blocked() || f.lt(costAt(d))) return // can't afford even one level

            // levels reachable while the price is still a plain geometric series
            let max = f.div(start).max(10).log10().div(k).floor().add(1)
            if (!fdimNoScaling()) {
                max = max.min(c.offset)
                if (max.gte(c.offset)) {
                    // past the offset the price also grows by DimScaling^(y(y+1)/2): solve for the extra levels y
                    const z = tmp.f.DimScaling.log10()
                    const s = f.log10().sub(logScalingStart)
                    const y = s.mul(2).add(k).mul(4).mul(z).add(z.pow(2)).add(4 * k * k).pow(0.5).sub(z).sub(2 * k).div(z.mul(2))
                    max = max.add(y).floor().add(1)
                }
            }
            let diff = max.sub(d)
            if (b != null) diff = diff.min(b)
            if (diff.lte(0)) return
            // The real total (every level at its real price) can be a hair above the last level's price,
            // so step down until the whole purchase is affordable
            let newAmt = d.add(diff)
            if (fdimFree()) {
                const noSc = fdimNoScaling(), inc = tmp.f.DimScaling
                for (let i = 0; i < 6 && newAmt.gt(d.add(1)) && priceAt(newAmt.sub(1), noSc, inc).gt(f); i++) newAmt = newAmt.sub(1)
            } else {
                let cost = totalPrice(d, newAmt)
                for (let i = 0; i < 6 && cost.gt(f) && newAmt.gt(d.add(1)); i++) {
                    newAmt = newAmt.sub(1)
                    cost = totalPrice(d, newAmt)
                }
                if (cost.gt(f)) { newAmt = d.add(1); cost = costAt(d) }
                player.f.points = f.sub(cost).max(0)
            }
            player.f.fDimsBought[idx] = newAmt
            player.f.buyables[id] = player.f.buyables[id].add(newAmt.sub(d))

        },
        style: { 'height': '180px', 'width': '180px' },
    }
}

// All the dimensions as an object you can spread into the layer's `buyables`
function fatalityDimBuyables() {
    const out = {}
    for (const id in FDIM_TABLE) out[id] = makeFatalityDim(Number(id), FDIM_TABLE[id])
    return out
}
