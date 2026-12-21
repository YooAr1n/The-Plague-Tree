// =====================================================================================================
//  Casual buyables (91, 92, 93 = Casuals tab, 101, 102, 103 = Casual Virus tab) and the four ON/OFF toggles
//  (clickables 53, 54, 61, 62).
//
//  Needs from fatalityBuyables.js: makePricing, makePowMemo, memoByRef, affordStyle, BULK_INF
//  Load after it, above addLayer("f", ...).
//
//  In the f layer:
//      buyables:   { ..., ...fatalityCasualBuyables() }
//      clickables: { ..., ...fatalityCasualClickables() }
//  startData needs the flags:  crbauto: false, rbauto: false, iauto: false, rmultauto: false
//
//  Unlock conditions, milestone numbers and upgrade ids are copied exactly as in the old code
//  (hasFUpg(n) -> hasUpgrade("f", n), getFUpgEff(n) -> upgradeEffect("f", n)).
// =====================================================================================================

// ---------- helpers ----------------------------------------------------------------------------------

// Total price of levels d .. n-1 when every level costs far more than the one before it:
// add from the top down and stop as soon as a cheaper level no longer changes the sum.
function sumTop(costFn, d, n) {
    let i = n.sub(1)
    let total = costFn(i)
    for (let t = 0; t < 40 && i.gt(d); t++) {
        i = i.sub(1)
        const next = total.add(costFn(i))
        if (next.eq(total)) break
        total = next
    }
    return total
}

// cost(x) = base^(x^p) * start   (101, 102, 103). base can be a number/Decimal or a function returning one.
//  costAt(x)             price of the next level when you own x (memoized)
//  bulk(currency, d, cap) -> [newAmount, totalCost] or null
function makePowerPricing({ p, start, base }) {
    const start0 = new Decimal(start)
    const logStart = start0.log10()
    const baseConst = typeof base === "function" ? null : new Decimal(base)
    const getBase = baseConst ? () => baseConst : base
    const priceAt = (x, b) => Decimal.pow(b, x.pow(p)).mul(start0).floor()

    let mX = null, mB = null, mVal = null
    function costAt(x) {
        const b = getBase()
        if (mVal !== null && mX === x && sameTempValue(mB, b)) return mVal
        mVal = priceAt(x, b); mX = x; mB = b
        return mVal
    }
    function bulk(f, d, cap) {
        if (f.lt(costAt(d))) return null
        const b = getBase()
        const limit = cap != null ? d.add(cap) : null
        // closed-form estimate of the level you end up owning, then fix any rounding by one or two levels
        let n = f.log10().sub(logStart).div(b.log10()).max(0).pow(1 / p).floor().add(1)
        if (limit) n = n.min(limit)
        n = n.max(d.add(1))
        for (let t = 0; t < 6 && n.gt(d.add(1)) && priceAt(n.sub(1), b).gt(f); t++) n = n.sub(1)
        for (let t = 0; t < 6 && (!limit || n.lt(limit)) && priceAt(n, b).lte(f); t++) n = n.add(1)
        return [n, sumTop((i) => priceAt(i, b), d, n)]
    }
    return { costAt, bulk }
}

// ON/OFF flag button (50 x 50)
function makeFlagToggle(key, unlocked) {
    return {
        display() { return player.f[key] ? "<h2>ON</h2>" : "<h2>OFF</h2>" },
        canClick() { return true },
        onClick() { player.f[key] = !player.f[key] },
        unlocked,
        style: { 'height': '50px', 'min-height': '50px', 'width': '50px', 'background-color': "#3d2963" },
    }
}

const CR_HUNDRED = new Decimal(100)

// =====================================================================================================
//  91  Casual Replicate Multiplier
// =====================================================================================================
const casualRepMultPricing = makePricing({ logBase: 25, start: "1e470" })

function makeCasualRepMult() {
    const powMemo = makePowMemo()
    const free = () => hasUpgrade("f", 183)
    return {
        title: "Casual Replicate Multiplier",
        total() { return getBuyableAmount("f", 91) },
        cost(x = player.f.buyables[91]) { return casualRepMultPricing.costAt(x) },
        base() { return this.total().div(20).add(1) },
        effect() {
            const t = tmp.f.buyables[91]
            return hasUpgrade("f", 183) ? powMemo(t.base, upgradeEffect("f", 183)) : t.base
        },
        max() { return hasUpgrade("f", 183) ? BULK_INF : CR_HUNDRED },
        display() {
            if (player.tab != "f" || player.subtabs.f.mainTabs != "Casuals") return
            const t = tmp.f.buyables[91]
            return "Increase the replicate multiplier." + (t.total.gte(t.max) ? " (MAXED)" : "") +
                "\nCost: " + format(t.cost) + " casualty\nMultiplier: x" + format(t.effect) + "\nAmount: " + formatWhole(t.total)
        },
        unlocked() { return hasMilestone("f", 17) },
        canAfford() {
            const t = tmp.f.buyables[91]
            return player.f.casualty.gte(t.cost) && t.total.lt(t.max)
        },
        buy() {
            const d = player.f.buyables[91]
            const cost = casualRepMultPricing.costAt(d)
            if (player.f.casualty.lt(cost) || d.gte(tmp.f.buyables[91].max)) return
            if (!free()) player.f.casualty = player.f.casualty.sub(cost).max(0)
            player.f.buyables[91] = d.add(1)
        },
        buyMax(b) {
            const d = player.f.buyables[91]
            // the old code ignored the level cap here; this one stops at the max
            let cap = hasUpgrade("f", 183) ? null : CR_HUNDRED.sub(d)
            if (b != null) cap = cap === null ? b : Decimal.min(cap, b)
            if (cap !== null && Decimal.lte(cap, 0)) return
            const r = casualRepMultPricing.bulk(player.f.casualty, d, cap)
            if (!r) return
            if (!free()) player.f.casualty = player.f.casualty.sub(r[1]).max(0)
            player.f.buyables[91] = r[0]
        },
        style: affordStyle(91),
    }
}

// =====================================================================================================
//  92  Casual Replicate Interval
//     cost(x) = 1e15^x * 1e475                       for x < 44
//     cost(x) = 1e15^(1.1^(x-44)) * 1e1120           for x >= 44
// =====================================================================================================
const CR_1E15 = new Decimal(1e15)
const CR_E475 = new Decimal("e475")
const CR_E1120 = new Decimal("e1120")
const CR_MAX_BASE = new Decimal(0.02)
const CR_MAX_133 = new Decimal(0.001)
const CR_INTERVAL_INF = BULK_INF.pow(-1)
const CR_LOG_1_8 = Math.log10(1.8)

function makeCasualRepInterval() {
    const priceAt = (x) => x.gte(44)
        ? Decimal.pow(CR_1E15, Decimal.pow(1.1, x.sub(44))).mul(CR_E1120).floor()
        : Decimal.pow(CR_1E15, x).mul(CR_E475).floor()
    const costOf = memoByRef(priceAt)
    const effPow = memoByRef((x) => Decimal.pow(0.9, x))
    const free = () => hasUpgrade("f", 182)

    // real total price of levels d .. n-1
    function totalPrice(d, n) {
        let total = decimalZero
        if (n.gt(44)) total = sumTop(priceAt, d.max(44), n)            // the 1.1^x part
        if (d.lt(44)) {                                                // the plain geometric part
            total = total.add(Decimal.pow(CR_1E15, n.min(44)).sub(Decimal.pow(CR_1E15, d)).div(CR_1E15.sub(1)).mul(CR_E475))
        }
        return total
    }
    function bulk(f, d, cap) {
        if (f.lt(costOf(d))) return null
        const lf = f.log10()
        let n = lf.gte(1135)
            ? lf.sub(1120).div(15).log(1.1).floor().add(45)
            : lf.sub(475).div(15).floor().add(1).min(44)
        const limit = cap != null ? d.add(cap) : null
        if (limit) n = n.min(limit)
        n = n.max(d.add(1))
        for (let t = 0; t < 6 && n.gt(d.add(1)) && priceAt(n.sub(1)).gt(f); t++) n = n.sub(1)
        for (let t = 0; t < 6 && (!limit || n.lt(limit)) && priceAt(n).lte(f); t++) n = n.add(1)
        return [n, totalPrice(d, n)]
    }

    return {
        title: "Casual Replicate Interval",
        cost(x = player.f.buyables[92]) { return costOf(x) },
        max() {
            let max = hasUpgrade("f", 182) ? CR_INTERVAL_INF : hasUpgrade("f", 133) ? CR_MAX_133 : CR_MAX_BASE
            //if (hasMilestone("ct", 0)) max = max.div(10)
            return max
        },
        total() { return getBuyableAmount("f", 92) },
        effect() {
            let eff = effPow(getBuyableAmount("f", 92))
            if (hasUpgrade("f", 131)) eff = eff.div(upgradeEffect("f", 131))
            if (hasUpgrade("f", 132)) eff = eff.div(upgradeEffect("f", 132)[0])
            //if (hasMilestone("ct", 0)) eff = eff.div(10)
            //if (hasUpgrade("Up", 73)) eff = eff.div(tmp.Up.upgrades[73].effect)
            return eff.max(tmp.f.buyables[92].max)
        },
        scale() {
            const int = tmp.f.int
            if (player.f.casuals.lte(0)) return decimalOne             // log10(0) is undefined: never compare it
            const lc = player.f.casuals.log10()                        // one log instead of building 10^int * 1.8
            if (lc.lt(int.add(CR_LOG_1_8))) return decimalOne
            const base = hasUpgrade("f", 184) ? upgradeEffect("f", 184) : CAS_BASE_DEFAULT
            return Decimal.pow(base, lc.sub(int).div(int)).mul(10)
        },
        interval() { return tmp.f.buyables[92].effect.mul(tmp.f.buyables[92].scale) },
        display() {
            if (player.tab != "f" || player.subtabs.f.mainTabs != "Casuals") return
            const t = tmp.f.buyables[92]
            return "Reduce the replicate interval." + (t.effect.lte(t.max) ? " (MAXED)" : "") +
                "\nCost: " + format(t.cost) + " casualty\nInterval: " + formatGameInterval(t.interval) + "\nAmount: " + formatWhole(t.total)
        },
        unlocked() { return hasMilestone("f", 17) },
        canAfford() {
            const t = tmp.f.buyables[92]
            return player.f.casualty.gte(t.cost) && t.effect.gt(t.max)
        },
        buy() {
            if (!tmp.f.buyables[92].canAfford) return
            const d = player.f.buyables[92]
            if (!free()) player.f.casualty = player.f.casualty.sub(costOf(d)).max(0)
            player.f.buyables[92] = d.add(1)
        },
        buyMax(b) {
            if (!tmp.f.buyables[92].canAfford) return
            const d = player.f.buyables[92]
            const r = bulk(player.f.casualty, d, b)
            if (!r) return
            if (!free()) player.f.casualty = player.f.casualty.sub(r[1]).max(0)
            player.f.buyables[92] = r[0]
        },
        style: affordStyle(92),
    }
}

// =====================================================================================================
//  93  Casual Replicated Boosts   (three cost regimes; works in log10 so nothing builds a 10^100000 Decimal)
//     x < 100        log10 cost = 25x + 2.5(x^2 + x) + 750
//     100 <= x < 600 log10 cost = 775s + 27.5(s^2 + s) + 28500          (s = x - 100)
//     x >= 600       log10 cost = 775(x' - 600)^3 + 7304750             (x' = x, or 1.0001^(x-1e5) * 1e5 past 1e5)
// =====================================================================================================
function logCost93(x) {
    let xp = x
    if (x.gte(1e5)) xp = Decimal.pow(1.0001, x.sub(1e5)).mul(1e5)
    if (xp.gte(600)) return xp.sub(600).pow(3).mul(775).add(7304750)
    if (xp.gte(100)) {
        const s = x.sub(100)
        return s.mul(775).add(s.pow(2).add(s).mul(27.5)).add(28500)
    }
    return x.mul(25).add(x.pow(2).add(x).mul(2.5)).add(750)
}
const rawCost93 = (x) => Decimal.pow(10, logCost93(x)).floor()
const cost93 = memoByRef(rawCost93)

// levels you'd own after buying, from log10(money), by inverting each regime (same formulas as the old buyMax)
function estimate93(L) {
    let n = L.mul(40).sub(26975).max(0).pow(0.5).sub(55).div(10).floor().add(1).max(1)
    if (n.gte(100)) {
        n = L.mul(440).sub(9963975).max(0).pow(0.5).sub(1605).div(110).floor().add(101).min(600)
        if (n.gte(600)) {
            n = L.sub(7304750).max(0).div(775).pow(1 / 3).floor().add(601)
            if (n.gte(1e5)) n = n.div(1e5).log(1.0001).add(100001).floor()
        }
    }
    return n
}

function bulk93(f, d, cap) {
    if (f.lt(cost93(d))) return null
    const L = f.log10()
    const limit = cap != null ? d.add(cap) : null
    let n = estimate93(L)
    if (limit) n = n.min(limit)
    n = n.max(d.add(1))
    for (let t = 0; t < 6 && n.gt(d.add(1)) && logCost93(n.sub(1)).gt(L); t++) n = n.sub(1)
    for (let t = 0; t < 6 && (!limit || n.lt(limit)) && logCost93(n).lte(L); t++) n = n.add(1)
    return [n, sumTop(rawCost93, d, n)]
}

function makeCasualRepBoosts() {
    const free = () => false//hasMilestone("ct", 20)
    return {
        title() {
            const x = getBuyableAmount("f", 93)
            return (x.gte(1e5) ? "Social Distant " : x.gte(600) ? "Distant " : "") + "Casual Replicated Boosts"
        },
        cost(x = player.f.buyables[93]) { return cost93(x) },
        total() { return getBuyableAmount("f", 93) },
        effect() { return getBuyableAmount("f", 93) },
        display() {
            if (player.tab != "f" || player.subtabs.f.mainTabs != "Casuals") return
            const t = tmp.f.buyables[93]
            return "Increase the max Replicated Boosts.\nCost: " + format(t.cost) + " casualty\nMax: " + formatWhole(t.effect) +
                "\nAmount: " + formatWhole(t.total)
        },
        unlocked() { return hasMilestone("f", 17) },
        canAfford() { return player.f.casualty.gte(tmp.f.buyables[93].cost) },
        buy() {
            const d = player.f.buyables[93]
            const cost = cost93(d)
            if (player.f.casualty.lt(cost)) return
            if (!free()) player.f.casualty = player.f.casualty.sub(cost).max(0)
            player.f.buyables[93] = d.add(1)
        },
        buyMax(b) {
            const d = player.f.buyables[93]
            const r = bulk93(player.f.casualty, d, b)
            if (!r) return
            // NOTE: the old buyMax never charged anything here; this one pays like every other buyable
            if (!free()) player.f.casualty = player.f.casualty.sub(r[1]).max(0)
            player.f.buyables[93] = r[0]
        },
        style: affordStyle(93),
    }
}

// =====================================================================================================
//  101 Virus Gain   102 Virus Exponent   103 Self Booster      (all paid in casual viruses, player.f.virus)
// =====================================================================================================
const virusGainPricing = makePowerPricing({ p: 1.2, start: 1e45, base: decimalTen })
const virusExpPricing = makePowerPricing({ p: 1.3, start: 1e55, base: 30 })
const SELF_BOOSTER_BASE = new Decimal(1e6)
const selfBoosterBase = () => {
    const b = SELF_BOOSTER_BASE
    return hasUpgrade("in", 34) ? b.div(upgradeEffect("in", 34)) : b
}
const selfBoosterPricing = makePowerPricing({ p: 1.5, start: 2.7e72, base: selfBoosterBase })

const virusFree = () => hasMilestone("in", 0)
// the four possible soft starts (100, +400 with e34, +1000 with e56), built once; index = (e34 ? 1 : 0) | (e56 ? 2 : 0)
const SELF_BOOSTER_SOFT_START = Object.freeze([new Decimal(100), new Decimal(500), new Decimal(1100), new Decimal(1500)])
const selfBoosterSoftStart = () =>
    SELF_BOOSTER_SOFT_START[(hasUpgrade("in", 34) ? 1 : 0) | (hasUpgrade("in", 56) ? 2 : 0)]

// the three virus buyables share everything except cost, base and effect
function makeVirusBuyable(id, o) {
    const free = virusFree
    return {
        title: o.title,
        cost(x = player.f.buyables[id]) { return o.pricing.costAt(x) },
        base: o.base,
        extra() { return decimalZero },
        total() {
            const b = getBuyableAmount("f", id), ex = tmp.f.buyables[id].extra
            return ex.gt(0) ? b.add(ex) : b                       // no new Decimal every tick while there are no free levels
        },
        effect: o.effect,
        display() {
            if (player.tab != "f" || player.subtabs.f.mainTabs != "Casual Virus") return
            return o.display(tmp.f.buyables[id])
        },
        unlocked: o.unlocked,
        canAfford() { return player.f.virus.gte(tmp.f.buyables[id].cost) },
        buy() {
            const d = player.f.buyables[id]
            const cost = o.pricing.costAt(d)
            if (player.f.virus.lt(cost)) return
            if (!free()) player.f.virus = player.f.virus.sub(cost).max(0)
            player.f.buyables[id] = d.add(1)
        },
        buyMax(max) {                                            // max = most levels to buy (optional)
            const d = player.f.buyables[id]
            const r = o.pricing.bulk(player.f.virus, d, max)
            if (!r) return
            if (!free()) player.f.virus = player.f.virus.sub(r[1]).max(0)
            player.f.buyables[id] = r[0]
        },
        style: affordStyle(id),
    }
}

function makeVirusGain() {
    const powMemo = makePowMemo()
    return makeVirusBuyable(101, {
        title: "Virus Gain (CVB11)",
        pricing: virusGainPricing,
        unlocked() { return hasMilestone("f", 21) },
        base() {
            let base = decimalTen
            if (hasUpgrade("f", 177)) base = base.add(upgradeEffect("f", 177))
            if (hasUpgrade("f", 186)) base = base.add(upgradeEffect("f", 186))
            return base
        },
        effect() {
            const t = tmp.f.buyables[101]
            return powMemo(t.base, t.total)
        },
        display(t) {
            return "Multiply Casual Virus gain by " + format(t.base) + ".\nCost: " + format(t.cost) +
                " casual viruses\nEffect: x" + format(t.effect) + "\nAmount: " + formatWhole(getBuyableAmount("f", 101))
        },
    })
}

const VIRUS_EXP_BASE = new Decimal(0.15)

function makeVirusExponent() {
    return makeVirusBuyable(102, {
        title: "Virus Exponent (CVB12)",
        pricing: virusExpPricing,
        unlocked() { return hasUpgrade("f", 173) },
        base() {
            let base = VIRUS_EXP_BASE
            if (hasUpgrade("f", 187)) base = base.add(upgradeEffect("f", 187))
            return base
        },
        effect() {
            const t = tmp.f.buyables[102]
            let eff = Decimal.mul(t.base, t.total)
            if (eff.gte(250)) eff = eff.div(250).pow(hasUpgrade("in", 76) ? 0.55 : 0.2).mul(250)    // 0.2, +0.35 with e76
            return eff
        },
        display(t) {
            return "Increase Casual Virus gain exponent by " + format(t.base) + ".\nCost: " + format(t.cost) +
                " casual viruses\nEffect: +" + format(t.effect) + (t.effect.gte(250) ? " (softcapped)" : "") +
                "\nAmount: " + formatWhole(getBuyableAmount("f", 102))
        },
    })
}

function makeSelfBooster() {
    return makeVirusBuyable(103, {
        title: "Self Booster (CVB13)",
        pricing: selfBoosterPricing,
        unlocked() { return hasUpgrade("f", 176) },
        base() {
            // log10(log10(virus + 10) + 10) / 10
            let base = player.f.virus.add(10).max(10)
            base = base.log10().add(10).max(10)
            return base.log10().div(10)
        },
        effect() {
            const t = tmp.f.buyables[103]
            let x = t.total
            const s = selfBoosterSoftStart()
            if (x.gte(s) && !hasUpgrade("in", 154)) x = x.div(s).pow(0.3).mul(s)
            return Decimal.mul(t.base, x).add(1).max(1)
        },
        display(t) {
            const soft = t.total.gte(selfBoosterSoftStart()) && !hasUpgrade("in", 154)
            return "Raise CVU17 effect to (1+" + format(t.base) + "x) (based on Casual Viruses).\nCost: " + format(t.cost) +
                " casual viruses\nEffect: ^" + format(t.effect) + (soft ? " (softcapped)" : "") +
                "\nAmount: " + formatWhole(getBuyableAmount("f", 103))
        },
    })
}

// =====================================================================================================
//  Everything as spreadable objects
// =====================================================================================================
function fatalityCasualBuyables() {
    return {
        91: makeCasualRepMult(),
        92: makeCasualRepInterval(),
        93: makeCasualRepBoosts(),
        101: makeVirusGain(),
        102: makeVirusExponent(),
        103: makeSelfBooster(),
    }
}

function fatalityCasualClickables() {
    return {
        53: makeFlagToggle("crbauto", () => hasMilestone("f", 20)),
        54: makeFlagToggle("rbauto", () => hasMilestone("f", 20)),
        61: makeFlagToggle("iauto", () => hasUpgrade("f", 182)),
        62: makeFlagToggle("rmultauto", () => hasUpgrade("f", 183)),
    }
}

// =====================================================================================================
//  Casual replication (the block that grows player.f.casuals every tick)
//
//  Needs: BULK_INF (fatalityBuyables.js), sameTempValue.
//  In the f layer:   update(diff) { ...; casualReplicate(diff) }
//  startData needs:  casuals: decimalOne, rt: decimalZero, rtimes: decimalZero
//
//  Replication modes:
//    - upgrade 92's effect >= 0.1:  one replication (casuals x multiplier) every `interval` seconds
//    - otherwise:                   continuous growth, multiplier ^ (1 / interval) per second, with the
//                                   same two special cases around the "interval cap"
//    - casuals never drops below 1, and is limited to Decimal.dNumberMax unless upgrade 181 (effectively no limit)
// =====================================================================================================

const CAS_LIMIT = new Decimal(Decimal.dNumberMax)       // was rebuilt every tick
const CAS_DISCRETE_AT = new Decimal(0.1)
const CAS_BASE_DEFAULT = new Decimal(1.2)

// The two cap values only depend on the multiplier, the interval effect, the base and `int`,
// so they are worked out once and reused until one of those changes.
//   c1: log10 of the level at which growth snaps back          (old: 10^(log10(m)/e * 1e4  log base  * int))
//   c2: the casuals value it snaps back to                     (old: 10^(log10(m)/e * 1e-4 (min 1)  log base  * int))
let casCaps = null
function casualCaps(eff91, eff92, base, int) {
    if (casCaps !== null && sameTempValue(casCaps.e91, eff91) && sameTempValue(casCaps.e92, eff92) &&
        sameTempValue(casCaps.base, base) && sameTempValue(casCaps.int, int)) return casCaps
    const lr = eff91.log10().div(eff92)
    casCaps = {
        e91: eff91, e92: eff92, base, int,
        c1: lr.mul(1e4).log(base).mul(int),
        c2: Decimal.pow(10, lr.mul(1e-4).max(1).log(base).mul(int)),
    }
    return casCaps
}

function casualReplicate(diff) {
    const f = player.f
    const t91 = tmp.f.buyables[91], t92 = tmp.f.buyables[92]
    const eff91 = t91.effect, eff92 = t92.effect
    const limit = hasUpgrade("f", 181) ? BULK_INF : CAS_LIMIT       // was Decimal.tetrate(10, 1.79e308) every tick

    if (f.casuals.lte(0)) f.casuals = decimalOne                    // log10(0) is undefined; it would end up at 1 anyway

    if (!hasMilestone("f", 17)) {
        f.rt = decimalZero
        return
    }
    const interval = t92.interval
    if (!interval.gt(0)) return
    if (eff92.gte(CAS_DISCRETE_AT)) {
        // Use this tick's interval and multiplier for every completed replication.
        const elapsed = f.rt.add(diff)
        if (elapsed.lt(interval)) { f.rt = elapsed; return }
        const count = elapsed.div(interval).floor()
        f.rtimes = elapsed
        // Subtracting two huge, rounded durations can invent a huge remainder.
        f.rt = count.gte(Number.MAX_SAFE_INTEGER)
            ? (f.rt.lt(interval) ? f.rt : decimalZero)
            : elapsed.sub(interval.mul(count)).max(0)
        const factor = count.eq(1) ? eff91 : eff91.pow(count)
        f.casuals = f.casuals.mul(factor).min(limit)
    } else {
        // ---- continuous growth ----
        // old: m = eff91^diff, then m^(1/interval): three pows. Same thing as one:
        const grown = f.casuals.mul(eff91.pow(f.rt.add(diff).div(interval)))
        f.rt = decimalZero
        const base = hasUpgrade("f", 184) ? upgradeEffect("f", 184) : CAS_BASE_DEFAULT
        const caps = casualCaps(eff91, eff92, base, tmp.f.int)
        // compare in log space instead of building 10^c1 (a huge Decimal) every tick
        if (grown.log10().gte(caps.c1)) f.casuals = caps.c2
        else f.casuals = grown.min(limit)
    }
    f.casuals = f.casuals.max(1)
}
