const VU13_PW_0 = new Decimal(0.5), VU13_PW_1 = new Decimal(0.8), VU13_PW_2 = new Decimal(10 / 11), VU13_PW_3 = new Decimal(5 / 6), VU13_PW_4 = new Decimal(0.8);
// Pre-allocated Decimal constants & softcap arrays (avoids per-tick string parsing & array churn)
const VU12_SC_START = Object.freeze([new Decimal("ee4"), new Decimal("ee10"), new Decimal("ee50"), new Decimal("eee3")]);
const VU13_SC_BASE = [Decimal.dNumberMax, new Decimal("e2370"), new Decimal("e25e8"), new Decimal("ee14"), new Decimal("ee50"), new Decimal("eee3")];
const VU21_SC_START = Object.freeze([new Decimal("ee5"), new Decimal("ee16"), new Decimal("ee90"), new Decimal("eee3")]);
const SC_E5E12 = new Decimal("e5e12"), SC_EE19 = new Decimal("ee19"), SC_EE24 = new Decimal("ee24"), SC_EE45 = new Decimal("ee45"), SC_EE200 = new Decimal("ee200");
const SC_EE3E20 = new Decimal("ee3e20"), SC_EEE32 = new Decimal("eee32"), SC_EEE20 = new Decimal("eee20");
// ---------- Shared constants & helpers (avoid allocating Decimals / recomputing logs every tick) ----------
const D2 = decimalTwo
const D_HALF = new Decimal(0.5)

const STATIC_SCALE_STARTS = {
    "r": function () { return new Decimal(2000) },
    "u": function () { return new Decimal(320) },
    "in": function () { return decimalTen },
    "Ur": function () { return decimalTen },
    "Uu": function () { return new Decimal(120) },
    "Us": function () { return decimalTen },
}

function scaleStaticCost(gain, layer) {
    let start = (STATIC_SCALE_STARTS[layer] ? STATIC_SCALE_STARTS[layer]() : 1);
    let g = gain
    if (gain.gte(start)) {
        if (layer == "r") gain = gain.pow(2).div(start);
        if (layer == "Ur") {
            if (g.gte(15e4)) gain = gain.div(15e4).pow(1.5).mul(15e4)
            if (g.gte(5e4)) gain = gain.div(5e4).pow(1.5).mul(5e4)
            gain = gain.pow(2).div(start)
        }
        if (layer == "u") {
            if (gain.gte(1e34)) gain = gain.div(1e34).pow(5).mul(1e34)
            gain = gain.pow(3).div(Decimal.pow(start, 2))
        }
        if (layer == "Uu") {
            if (gain.gte("ee8")) gain = powExp(gain.root(1e6).log10().root(2), 1 / 2).pow10().div(100).pow10()
            if (g.gte(1e16)) gain = gain.log10().div(16).pow(2).mul(16).pow10()
            if (g.gte(1e15)) gain = gain.log10().div(15).pow(2).mul(15).pow10()
            if (g.gte(1e14)) gain = gain.log10().div(14).pow(1.5).mul(14).pow10()
            if (g.gte(5e7)) gain = gain.div(5e7).pow(1.5).mul(5e7)
            gain = gain.pow(1.6).div(Decimal.pow(start, 0.6))
        }
        if (layer == "Us") {
            if (g.gte("e800")) gain = powExp(gain.root(800 / 9), 0.5).sub(200).pow10()
            if (g.gte(1e30)) gain = gain.log10().div(30).pow(2).mul(30).pow10()
            if (g.gte(1e25)) gain = gain.log10().div(25).pow(2).mul(25).pow10()
            if (g.gte(1e21)) gain = gain.mul(1.4).sub(1e21 * .4).div(1e21).pow(1.3).mul(1e21)
            if (g.gte(45e9)) gain = gain.mul(1.4).sub(45e9 * .4).div(45e9).pow(1.3).mul(45e9)
            if (g.gte(2e4)) gain = gain.mul(1.4).sub(8e3).div(2e4).pow(1.1).mul(2e4)
            if (g.gte(1e4)) gain = gain.mul(1.4).sub(4e3).div(1e4).pow(1.1).mul(1e4)
            if (g.gte(50)) gain = gain.mul(1.2).sub(10).div(50).pow(1.1).mul(50)
            if (g.gte(45)) gain = gain.mul(1.2).sub(9).div(45).pow(1.25).mul(45)
            if (g.gte(40)) gain = gain.mul(1.2).sub(8).div(40).pow(1.1).mul(40)
            gain = gain.pow(2).div(start)
        }
        if (layer == "in") {
            let scale = Decimal.dLayerMax//tmp.in.infScale
            let social = Decimal.dLayerMax//tmp.in.scStart
            let qu = Decimal.dLayerMax//tmp.in.qStart
            if (g.gte(tet10(qu))) g = tet10(slog10(g).log10().div(qu.log10()).root(0.5).mul(qu.log10()).pow10())
            if (g.gte(tet10(social))) g = tet10(slog10(g).div(social).root(0.7).mul(social))
            if (g.gte(tet10(10))) g = tet10(slog10(g.div(10).pow(2).mul(10)))
            if (g.gte(tet10(7))) g = tet10(slog10(g).sub(7).mul(2).add(7))
            if (g.gte(3e6)) g = Decimal.pow(1.000005, g.sub(3e6)).mul(3e6)
            if (g.gte(scale.add(1e3))) g = g.pow(5).div(Decimal.pow(scale.add(1e3), 4))
            if (g.gte(scale)) g = g.pow(3).div(Decimal.pow(scale, 2))
            if (g.gte(30)) gain = Decimal.pow(1.08, g.sub(30)).mul(30)
            gain = gain.pow(3).div(Decimal.pow(start, 2))
        };
    }
    return gain
}

function softcapStaticGain(gain, layer) {
    let start = (STATIC_SCALE_STARTS[layer] ? STATIC_SCALE_STARTS[layer]() : 1);
    if (gain.gte(start)) {
        if (layer == "r" || layer == "Ur" || layer == "Us") gain = gain.times(start).pow(1 / 2);
        if (layer == "Ur") {
            if (gain.gte(5e4)) gain = gain.div(5e4).root(1.5).mul(5e4)
            if (gain.gte(15e4)) gain = gain.div(15e4).root(1.5).mul(15e4)
        }
        if (layer == "u") {
            gain = gain.times(Decimal.pow(start, 2)).root(3)
            if (gain.gte(1e34)) gain = gain.div(1e34).pow(0.2).mul(1e34)
        }
        if (layer == "Uu") {
            gain = gain.mul(Decimal.pow(start, 0.6)).root(1.6)
            if (gain.gte(5e7)) gain = gain.div(5e7).root(1.5).mul(5e7)
            if (gain.gte(1e14)) gain = gain.log10().div(14).root(1.5).mul(14).pow10()
            if (gain.gte(1e15)) gain = gain.log10().div(15).root(2).mul(15).pow10()
            if (gain.gte(1e16)) gain = gain.log10().div(16).root(2).mul(16).pow10()
            if (gain.gte("ee8")) gain = powExp(gain.log10().mul(100).log10(), 2).pow(2).pow10().pow(1e6)
        }
        if (layer == "Us") {
            if (gain.gte(40)) gain = gain.div(40).root(1.1).mul(40).add(8).div(1.2)
            if (gain.gte(45)) gain = gain.div(45).root(1.25).mul(45).add(9).div(1.2)
            if (gain.gte(50)) gain = gain.div(50).root(1.1).mul(50).add(10).div(1.2)
            if (gain.gte(1e4)) gain = gain.div(1e4).root(1.1).mul(1e4).add(4e3).div(1.4)
            if (gain.gte(2e4)) gain = gain.div(2e4).root(1.1).mul(2e4).add(8e3).div(1.4)
            if (gain.gte(45e9)) gain = gain.div(45e9).root(1.3).mul(45e9).add(45e9 * .4).div(1.4)
            if (gain.gte(1e21)) gain = gain.div(1e21).root(1.3).mul(1e21).add(1e21 * .4).div(1.4)
            if (gain.gte(1e25)) gain = gain.log10().div(25).root(2).mul(25).pow10()
            if (gain.gte(1e30)) gain = gain.log10().div(30).root(2).mul(30).pow10()
            if (gain.gte("e800")) gain = powExp(gain.log10().add(200), 2).pow(800 / 9)
        }
        if (layer == "in") {
            let scale = Decimal.dLayerMax//tmp.in.infScale
            let social = Decimal.dLayerMax//tmp.in.scStart
            let qu = Decimal.dLayerMax//tmp.in.qStart
            gain = gain.times(Decimal.pow(start, 2)).root(3)
            if (gain.gte(30)) gain = gain.div(30).log(1.08).add(30)
            if (gain.gte(scale)) gain = gain.times(Decimal.pow(scale, 2)).root(3)
            if (gain.gte(scale.add(1e3))) gain = gain.times(Decimal.pow(scale.add(1e3), 4)).root(5)
            if (gain.gte(3e6)) gain = gain.div(3e6).log(1.000005).add(3e6)
            if (gain.gte(tet10(7))) gain = tet10(slog10(gain).sub(7).div(2).add(7))
            if (gain.gte(tet10(social))) gain = tet10(slog10(gain).div(social).pow(0.7).mul(social))
            if (gain.gte(tet10(qu))) gain = tet10(slog10(gain).log10().div(qu.log10()).pow(0.5).mul(qu.log10()).pow10())
        }
    }
    return gain;
}

// log10(cases + 1) and log10(cases + 10) are used by several upgrades.
// player.points is replaced by a new Decimal each tick, so caching by reference is safe.
let _logSrc = null, _log1 = null, _log10 = null
function refreshCasesLogs() {
    const p = player.points
    if (_logSrc !== p) {
        _logSrc = p
        _log1 = p.add(1).log10()
        _log10 = p.add(10).log10()
    }
}
function casesLog1() { refreshCasesLogs(); return _log1 }
function casesLog10() { refreshCasesLogs(); return _log10 }

// Read the current input on every call, including after changes within a tick.
function makeDecimalMemo(read, calculate) {
    const is = Object.is, finite = Number.isFinite, nan = Number.isNaN
    let lastSign, lastLayer, lastMag, cached
    return function () {
        const x = read()
        if (!(x instanceof Decimal) || !finite(x.mag)) return calculate(x)
        const { sign, layer, mag } = x
        if (cached !== undefined && !nan(sign) && !nan(layer) && is(sign, lastSign) &&
            is(layer, lastLayer) && is(mag, lastMag)) return cached

        // A pooled scratch Decimal cannot outlive the formula that produced it.
        cached = Decimal._owned(calculate(x))
        lastSign = sign
        lastLayer = layer
        lastMag = mag
        return cached
    }
}

function makeAdd10Log10Cache(read) {
    return makeDecimalMemo(read, x => x.add(10).log10())
}

const casesDoubleLog = makeAdd10Log10Cache(casesLog10)
const diseaseLog = makeAdd10Log10Cache(() => player.in.infDisease)
const diseaseDoubleLog = makeAdd10Log10Cache(diseaseLog)
const diseaseLogPower = makeDecimalMemo(diseaseDoubleLog, x => x.pow(0.1))
const inverseImmunity = makeDecimalMemo(() => tmp.in.immunity, x => x.pow(-1))

// Conservative sufficient bounds for positive normalized Decimals. Keep the
// original formulas near each crossover and outside the checked layers.
// At ee25, single logs are >= 1e25 and the double log is >= 25.
// Even 25^5 * 3333 exceeds 3e9. Challenge overrides still take priority.
const cappedDeathsEffect = new Decimal(7e4)
const cappedSeverityEffect = new Decimal(1e3)
const cappedCasesEffect = new Decimal(3e9)
const casualtyCap = new Decimal("ee25")
const challengePointCap = new Decimal(1e6)
const cappedCasualtyEffect = new Decimal(1.006)
const cappedVirusInterval = new Decimal(1.0001)
const atLeastEE25 = x => x.sign === 1 && x.layer === 2 && x.mag >= 25 && x.mag < 9e15
const casualtyDimensionBoost = makeDecimalMemo(() => player.f.casualtyTotal,
    x => atLeastEE25(x) ? casualtyCap : x.add(1).pow(15).min(casualtyCap))

// log10(log10(rate)) >= 1e10 makes challenge 11's raw gain exceed 1e46,
// hence >1e12 after softcapping. Challenge 12 exceeds its cap even after
// the sixth root. A banked 1e6 alone is insufficient for challenge 12.
function cappedInfectionRate(rate) {
    return rate.sign === 1 && rate.layer === 2 && rate.mag >= 1e10 && rate.mag < 1e12
}


const virusLog10 = makeAdd10Log10Cache(() => player.f.virus)
const casualtyLog10 = makeAdd10Log10Cache(() => player.f.casualty)
const deathsLog10 = makeAdd10Log10Cache(() => player.d.points)
const infLog10 = makeAdd10Log10Cache(() => player.i.points)
const severityLog10 = makeAdd10Log10Cache(() => player.s.severity)
const fatalityLog10 = makeAdd10Log10Cache(() => player.f.points)
const infPowerLog10 = makeAdd10Log10Cache(() => player.in.infPower)
const vPointsLog10 = makeAdd10Log10Cache(() => player.v.points)
const rPointsLog10 = makeAdd10Log10Cache(() => player.r.points)
const uPointsLog10 = makeAdd10Log10Cache(() => player.u.points)
const sPointsLog10 = makeAdd10Log10Cache(() => player.s.points)
const infPlusOneLog = makeDecimalMemo(() => player.i.points, x => x.add(1).log10())
const fPowerLog = makeAdd10Log10Cache(() => player.f.fPower)
const casualsLog = makeAdd10Log10Cache(() => player.f.casuals)
const virusDoubleLog = makeAdd10Log10Cache(virusLog10)
const casualtyDoubleLog = makeAdd10Log10Cache(casualtyLog10)
const fatalityDoubleLog = makeAdd10Log10Cache(fatalityLog10)
const infDoubleLog = makeAdd10Log10Cache(infLog10)
const infPowerDoubleLog = makeAdd10Log10Cache(infPowerLog10)
const deathsDoubleLog = makeAdd10Log10Cache(deathsLog10)

// Reuse the ownership cache's array identity, length and last-ID invalidation.
function fatalityUpgradesAbove150() {
    const owned = ownedEntryFor(_upgradeSets, "f", player.f.upgrades)
    if (owned.above150 === undefined) {
        owned.above150 = player.f.upgrades.filter(n => n > 150).length
    }
    return owned.above150
}

// ---------- Part 3B: constant Decimals used by hot f / in / s layer functions (built once; Decimals are never mutated) ----------
// f layer
const LB_F_EFF_EXP = new Decimal(15)
const LB_F_POW_EXP = new Decimal(0.6)
const LB_C_POW_DIL = new Decimal(0.8)
const LB_C_POW_EXP = new Decimal(50)
const LB_F_INT = new Decimal(308)
const LB_C_MULT_PER = new Decimal(5)
const LB_F_DIM_SCALING_C21 = new Decimal(100)
const LB_F_RESET_C31 = new Decimal("e10448")
const LB_E2E8 = new Decimal("e2e8")
const LB_EE8 = new Decimal("ee8")
const LB_E5E10 = new Decimal("e5e10")
const LB_EE66 = new Decimal("ee66")
const LB_E2E9 = new Decimal("e2e9")
const LB_EE4 = new Decimal("ee4")
const LB_F_GOAL_E4890 = new Decimal("e4890")
const LB_F_GOAL_E20000 = new Decimal("e20000")
const LB_F_GOAL_E49000 = new Decimal("e49000")
const LB_F_GOAL_E115000 = new Decimal("e115000")
const LB_F_GOAL_E14000 = new Decimal("e14000")
const LB_F_GOAL_E8700 = new Decimal("e8700")
const LB_F_GOAL_E87600 = new Decimal("e87600")
const LB_F_GOAL_E115900 = new Decimal("e115900")
const LB_F_GOAL_E266000 = new Decimal("e266000")
// in layer
const LB_IN_EFF_BASE = new Decimal(8)
const LB_IN_DISEASE_EXP = new Decimal(1e3)
const LB_IN_IMMUNITY_BASE = new Decimal(1000)
const LB_EEE25 = new Decimal("eee25")
const LB_E327 = new Decimal("e327")
// s layer
const LB_E2E6 = new Decimal("e2e6")
const LB_EEE3 = new Decimal("eee3")
const LB_EE3 = new Decimal("ee3")
const LB_E2E3 = new Decimal("e2e3")
const LB_E5E3 = new Decimal("e5e3")
const LB_E15E4 = new Decimal("e15e4")
const LB_S_SEV_EXP = new Decimal(6)
const LB_S_SU33_BASE = new Decimal(0.0002)
const LB_S_C11_EXP = new Decimal(0.3)
const LB_S11_G0 = new Decimal("e78e3"), LB_S11_G1 = new Decimal("e107500"), LB_S11_G2 = new Decimal("e285000"), LB_S11_G3 = new Decimal("e3e6"), LB_S11_G4 = new Decimal("e884e4")
const LB_S12_G0 = new Decimal("e5640"), LB_S12_G1 = new Decimal("e13600"), LB_S12_G2 = new Decimal("e86400"), LB_S12_G3 = new Decimal("e151000"), LB_S12_G4 = new Decimal("e321500")
const LB_S21_G0 = new Decimal("e7310"), LB_S21_G1 = new Decimal("e33900"), LB_S21_G2 = new Decimal("e44480"), LB_S21_G3 = new Decimal("e63800"), LB_S21_G4 = new Decimal("e87700")
const LB_S22_G0 = new Decimal("e990"), LB_S22_G1 = new Decimal("e2100"), LB_S22_G2 = new Decimal("e4640"), LB_S22_G3 = new Decimal("e5730"), LB_S22_G4 = new Decimal("e12590")

addLayer("v", {
    name: "virus", // This is optional, only used in a few places, If absent it just uses the layer id.
    symbol: "V", // This appears on the layer's node. Default is the id with the first letter capitalized
    position: 0, // Horizontal position within a row. By default it uses the layer id and sorts in alphabetical order
    startData() {
        return {
            unlocked: true,
            points: decimalZero,
            best: decimalZero,
            total: decimalZero,
        }
    },
    color: "#92868d",
    requires: new Decimal(1), // Can be a function that takes requirement increases into account
    resource: "virus points", // Name of prestige currency
    resourceSingular: "virus point",
    baseResource: "cases", // Name of resource prestige is based on
    baseResourceSingular: "case",
    baseAmount() { return player.points }, // Get the current amount of baseResource
    type: "normal", // normal: cost to gain currency depends on amount gained. static: cost depends on how much you already have
    exponent: 0.5, // Prestige currency exponent
    gainMult() { // Calculate the multiplier for main currency from bonuses
        let mult = tmp.s.sevEffect.mul(tmp.d.effect).mul(tmp.f.effect[0])
        if (hasUpgrade("v", 22)) mult = mult.mul(upgradeEffect("v", 22))
        if (hasUpgrade("v", 31)) mult = mult.mul(upgradeEffect("v", 31))
        if (hasUpgrade("i", 11)) mult = mult.mul(upgradeEffect("i", 11))
        if (hasAchievement("a", 21)) mult = mult.mul(tmp.a.effect)
        return mult
    },
    gainExp() { // Calculate the exponent on main currency from bonuses
        return decimalOne
    },
    row: 0, // Row the layer is in on the tree (0 is the first row)
    hotkeys: [
        { key: "v", description: "V: Reset for virus points", onPress() { if (canReset(this.layer)) doReset(this.layer) } },
    ],
    doReset(resettingLayer) {
        let keep = [];
        const hasI = hasMilestone("i", 0) && resettingLayer === "i"
        const hasR = hasMilestone("r", 0) && resettingLayer === "r"
        const hasA = hasAchievement("a", 31)
        if (hasI || hasR || hasA) keep.push("upgrades")
        if (layers[resettingLayer].row > this.row) layerDataReset(this.layer, keep)
    },
    passiveGeneration() { return hasMilestone("i", 1) ? 1 : 0 },
    layerShown() { return true },
    upgrades: {
        rows: 3,
        cols: 3,
        11: {
            title: "Start (VU11)",
            description: "Start gaining cases.",
            cost: new Decimal(1),
            effectDisplay() {
                return format(displayRate(tmp.pointGen)) + "/s" // already computed this tick, don't recompute
            }
        },
        12: {
            title: "Infection (VU12)",
            description: "Multiply cases gain.",
            cost: decimalTwo,
            softcapStart() { return VU12_SC_START },
            base() {
                let base = D2.add(tmp.r.effect[1]) // VU12 base is increased by R layer effect
                if (hasUpgrade("i", 21)) base = base.add(upgradeEffect("i", 21))
                if (hasUpgrade("i", 22)) base = base.add(upgradeEffect("i", 22))

                if (hasUpgrade("i", 21) && hasUpgrade("i", 31)) base = base.mul(upgradeEffect("i", 21).max(1))
                if (hasUpgrade("i", 22) && hasUpgrade("i", 32)) base = base.mul(upgradeEffect("i", 22).max(1))
                if (hasUpgrade("u", 11)) base = base.mul(upgradeEffect("u", 11))
                if (hasUpgrade("s", 24)) base = base.mul(upgradeEffect("s", 24))
                base = base.mul(buyableEffect("s", 23))
                return base
            },
            effect() {
                if (inChallenge("u", 12)) return decimalOne
                const start = tmp.v.upgrades[12].softcapStart
                const base = this.base()
                let exp = decimalOne
                if (hasUpgrade("v", 23)) exp = exp.mul(upgradeEffect("v", 23))
                if (hasUpgrade("f", 33)) exp = exp.mul(upgradeEffect("f", 33))

                let exp2 = decimalOne
                if (hasUpgrade("in", 11)) exp2 = exp2.mul(upgradeEffect("in", 11))
                if (hasUpgrade("in", 61)) exp2 = exp2.mul(upgradeEffect("in", 61))
                if (hasUpgrade("in", 111)) exp2 = exp2.mul(upgradeEffect("in", 111))
                if (hasUpgrade("in", 16)) exp2 = exp2.mul(upgradeEffect("in", 16)[1])

                let eff = base.pow(exp)
                if (eff.gte(start[0])) eff = eff.div(start[0]).log10().pow(3 / 4).pow10().mul(start[0])
                if (eff.gte(start[1])) eff = eff.div(start[1]).log10().pow(0.9).pow10().mul(start[1])
                if (eff.gte(start[2])) eff = eff.div(start[2]).log10().log10().pow(0.99).pow10().pow10().mul(start[2])
                if (eff.gte(start[3])) eff = eff.log10().pow(start[3].log10().div(start[3].log10().log10()))
                eff = eff.pow(exp2)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("v", 12)
                const start = tmp.v.upgrades[12].softcapStart
                return "x" + format(eff) + (eff.gte(start[0]) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("v", 11) }
        },
        13: {
            title: "Transmission (VU13)",
            description: "Multiply cases gain based on virus points.",
            cost: new Decimal(5),
            softcapStart() {
                const start = new Array(6)
                const mult = hasUpgrade("u", 12) ? upgradeEffect("u", 12) : null
                for (let i = 0; i < 6; i++) start[i] = mult ? VU13_SC_BASE[i].mul(mult) : VU13_SC_BASE[i]
                if (inChallenge("u", 22)) {
                    start[0] = decimalOne
                    start[1] = decimalOne
                }
                return start
            },
            softcapPower() {
                const power = [VU13_PW_0, VU13_PW_1, VU13_PW_2, VU13_PW_3, VU13_PW_4]
                if (hasChallenge("u", 22)) {
                    const rw = tmp.u.challenges[22].rewardEffect
                    power[0] = power[0].root(rw)
                    power[1] = power[1].root(rw)
                }
                return power
            },
            effect() {
                const start = tmp.v.upgrades[13].softcapStart
                const power = tmp.v.upgrades[13].softcapPower

                let exp = D_HALF
                if (hasUpgrade("i", 12)) exp = exp.mul(upgradeEffect("i", 12))
                if (hasUpgrade("d", 14)) exp = exp.mul(upgradeEffect("d", 14))
                if (hasUpgrade("s", 55)) exp = exp.mul(upgradeEffect("s", 55))
                let eff = player.v.points.add(2).pow(exp)
                if (eff.gte(start[0])) eff = eff.mul(start[0]).pow(power[0])
                if (eff.gte(start[1])) eff = eff.div(start[1]).log10().pow(power[1]).pow10().mul(start[1])
                if (eff.gte(start[2])) eff = eff.div(start[2]).log10().pow(power[2]).pow10().mul(start[2])
                if (eff.gte(start[3])) eff = eff.div(start[3]).log10().pow(power[3]).pow10().mul(start[3])
                if (eff.gte(start[4])) eff = eff.div(start[4]).log10().log10().pow(power[4]).pow10().pow10().mul(start[4])
                if (eff.gte(start[5])) eff = eff.log10().pow(start[5].log10().div(start[5].log10().log10()))
                return eff
            },
            effectDisplay() {
                const start = tmp.v.upgrades[13].softcapStart
                const eff = upgradeEffect("v", 13)
                return "x" + format(eff) + (eff.gte(start[0]) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("v", 12) }
        },
        21: {
            title: "Self-Boost (VU21)",
            description: "Multiply cases gain based on cases.",
            cost: decimalTen,
            softcapStart() { return VU21_SC_START },
            effect() {
                const base = casesLog1().sqr().add(2)
                const start = tmp.v.upgrades[21].softcapStart
                let exp = decimalOne
                if (hasUpgrade("v", 32)) exp = exp.mul(upgradeEffect("v", 32))
                if (hasUpgrade("r", 23)) exp = exp.mul(upgradeEffect("r", 23))
                let eff = base.pow(exp)
                if (eff.gte(start[0])) eff = eff.div(start[0]).log10().pow(0.8).pow10().mul(start[0])
                if (eff.gte(start[1])) eff = eff.div(start[1]).log10().pow(0.88).pow10().mul(start[1])
                if (eff.gte(start[2])) eff = eff.div(start[2]).log10().log10().pow(0.95).pow10().pow10().mul(start[2])
                if (eff.gte(start[3])) eff = eff.log10().pow(start[3].log10().div(start[3].log10().log10()))
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("v", 21)
                const start = tmp.v.upgrades[21].softcapStart
                return "x" + format(eff) + (eff.gte(start[0]) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("v", 13) }
        },
        22: {
            title: "Contaminate (VU22)",
            description: "Multiply virus point gain based on cases.",
            cost: new Decimal(20),
            effect() {
                const base = casesLog1().add(1)
                let exp = decimalOne
                if (hasUpgrade("v", 33)) exp = exp.mul(upgradeEffect("v", 33))
                if (hasUpgrade("r", 31)) exp = exp.mul(upgradeEffect("r", 31))
                return base.pow(exp)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("v", 22))
            },
            unlocked() { return hasUpgrade("v", 21) }
        },
        23: {
            title: "More Infections (VU23)",
            description: "Raise VU12 effect to the number of upgrades purchased.",
            cost: new Decimal(200),
            effect() {
                let eff = new Decimal(player.v.upgrades.length)
                if (hasUpgrade("r", 22)) eff = eff.mul(upgradeEffect("r", 22))
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("v", 23))
            },
            unlocked() { return hasUpgrade("v", 22) }
        },
        31: {
            title: "Disease (VU31)",
            description: "Multiply virus point gain based on virus points.",
            cost: new Decimal(5e3),
            effect() {
                let exponent = new Decimal(1.3)
                if (hasUpgrade("r", 12)) exponent = exponent.mul(upgradeEffect("r", 12))
                let eff = player.v.points.add(1).log10().add(1).pow(exponent)
                if (eff.gte("eee50")) eff = eff.div("eee50").log10().log10().pow(0.85).pow10().pow10().mul("eee50")
                if (eff.gte("eee4e4")) eff = eff.log10().log10().pow("2.5e39995").pow10()
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("v", 31)
                return "x" + format(eff) + (eff.gte("eee50") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("v", 23) }
        },
        32: {
            title: "BOOSTER (VU32)",
            description: "VU21 is stronger based on virus points.",
            cost: new Decimal(25e4),
            effect() {
                return vPointsLog10().pow(0.2)
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("v", 32))
            },
            unlocked() { return hasUpgrade("v", 31) }
        },
        33: {
            title: "Food Contamination (VU33)",
            description: "VU22 is stronger based on cases.",
            cost: new Decimal(5e6),
            effect() {
                return casesLog10().pow(0.15)
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("v", 33))
            },
            unlocked() { return hasUpgrade("v", 32) }
        },
    }
});


// July 1 estimates, UN World Population Prospects 2024 (medium projection).
// https://www.worldometers.info/world-population/world-population-projections/
const worldPopulationByYear = [
    8231613070, 8300678396, 8369094344, 8436618886, 8503285323, // 2025
    8569124911, 8634119333, 8698229812, 8761449081, 8823784909, // 2030
    8885210181, 8945686614, 9005152624, 9063572926, 9120928380, // 2035
    9177190203, 9232281575, 9286110371, 9338661314, 9389873693, // 2040
    9439639668, 9487889604, 9534545977, 9579536043, 9622824029, // 2045
    9664378587, 9704192304, 9742264515, 9778614614, 9813251659, // 2050
    9846237570, 9877680392, 9907637193, 9936164379, 9963337082, // 2055
    9989232292, 10013916213, 10037466600, 10059950035, 10081402737, // 2060
    10101849561, 10121317107, 10139808361, 10157301941, 10173782135, // 2065
    10189241959, 10203681568, 10217055169, 10229327824, 10240485056, // 2070
    10250496432, 10259351432, 10267045023, 10273556322, 10278887473, // 2075
    10283078028, 10286161735, 10288205050, 10289247324, 10289315244, // 2080
    10288456599, 10286708360, 10284111374, 10280704572, 10276518280, // 2085
    10271565070, 10265861714, 10259408375, 10252184759, 10244185837, // 2090
    10235403601, 10225850874, 10215549310, 10204489862, 10192689066, // 2095
    10180160751, // 2100
]

// Follow the game clock so a replay uses the same threshold throughout each tick.
function estimatedWorldPopulation(time) {
    const year = new Date(time).getUTCFullYear()
    const startYear = time < Date.UTC(year, 6, 1) ? year - 1 : year
    const index = startYear - 2025
    if (index < 0) return worldPopulationByYear[0]
    if (index >= worldPopulationByYear.length - 1) return worldPopulationByYear[worldPopulationByYear.length - 1]
    const start = Date.UTC(startYear, 6, 1)
    const fraction = (time - start) / (Date.UTC(startYear + 1, 6, 1) - start)
    const population = worldPopulationByYear[index]
    return Math.round(population + fraction * (worldPopulationByYear[index + 1] - population))
}

addLayer("i", {
    name: "infectivity", // This is optional, only used in a few places, If absent it just uses the layer id.
    symbol: "I", // This appears on the layer's node. Default is the id with the first letter capitalized
    position: 0, // Horizontal position within a row. By default it uses the layer id and sorts in alphabetical order
    startData() {
        return {
            unlocked: false,
            points: decimalZero,
            best: decimalZero,
            total: decimalZero,
        }
    },
    color: "#5a1c21",
    requires() { return new Decimal(estimatedWorldPopulation(player.time ?? Date.now())) },
    resource: "infectivity", // Name of prestige currency
    baseResource: "cases", // Name of resource prestige is based on
    baseResourceSingular: "case",
    baseAmount() { return player.points }, // Get the current amount of baseResource
    type: "normal", // normal: cost to gain currency depends on amount gained. static: cost depends on how much you already have
    exponent: 0.08, // Prestige currency exponent
    effect() {
        if (inChallenge("u", 12)) return decimalOne
        let eff = player.i.points.add(1).sqr()
        if (eff.gte("ee16")) eff = Decimal.pow(10, eff.div("ee16").log10().pow(0.88)).mul("ee16")
        if (eff.gte("ee32")) eff = Decimal.pow(10, eff.div("ee32").log10().pow(0.85)).mul("ee32")
        if (eff.gte("ee63")) eff = eff.log10().div(1e13).pow(2e61)
        return eff
    },
    effectDescription() {
        const eff = tmp.i.effect
        let dis = "which boosts cases gain by " + layerText("h2", "i", format(eff))
        if (eff.gte("ee16")) dis += " (softcapped)"
        return dis
    },
    gainMult() { // Calculate the multiplier for main currency from bonuses
        let mult = tmp.s.sevEffect.mul(tmp.d.effect).mul(tmp.u.effect[0]).mul(tmp.f.effect[0]).mul(buyableEffect("s", 12))
        if (hasUpgrade("i", 13)) mult = mult.mul(upgradeEffect("i", 13))
        if (hasUpgrade("i", 23)) mult = mult.mul(upgradeEffect("i", 23))
        if (hasAchievement("a", 31)) mult = mult.mul(tmp.a.effect)
        return mult
    },
    gainExp() { // Calculate the exponent on main currency from bonuses
        return decimalOne
    },
    row: 1, // Row the layer is in on the tree (0 is the first row)
    branches: ["v"],
    softcap: new Decimal("ee7"),
    softcapPower: 0.5,
    hotkeys: [
        { key: "i", description: "I: Reset for infectivity", onPress() { if (canReset(this.layer)) doReset(this.layer) } },
    ],
    doReset(resettingLayer) {
        let keep = [];
        const hasU = hasMilestone("u", 0) && resettingLayer === "u"
        const hasU2 = hasMilestone("u", 2) && resettingLayer === "u"
        const hasS = hasMilestone("s", 0) && resettingLayer === "s"
        const hasS2 = hasMilestone("s", 1) && resettingLayer === "s"
        const hasA41 = hasAchievement("a", 41)
        const hasAM = hasMilestone("a", 0)
        if (hasU || hasS || hasAM) keep.push("milestones")
        if (hasU2 || hasS2 || hasA41 || hasAM) keep.push("upgrades")
        if (layers[resettingLayer].row > this.row) layerDataReset(this.layer, keep)
    },
    passiveGeneration() { return hasMilestone("u", 1) ? 1 : 0 },
    layerShown() {
        let shown = player.v.total.gte(decimalOne)
        if (player.i.unlocked) shown = true
        return shown// && player.uv.tree == "normal"
    },
    milestones: {
        0: {
            requirementDescription: () => formatWhole(15) + " total infectivity",
            effectDescription: "Keep virus upgrades on reset.",
            done() { return player.i.total.gte(15) }
        },
        1: {
            requirementDescription: () => formatWhole(2e3) + " total infectivity",
            effectDescription: () => "Gain " + format(displayRate(100)) + "% of virus point gain per second.",
            done() { return player.i.total.gte(2e3) }
        }
    },
    upgrades: {
        rows: 3,
        cols: 3,
        11: {
            title: "VP Boost (IU11)",
            description: "Infectivity boosts virus point gain.",
            cost: decimalTen,
            effect() {
                if (inChallenge("u", 12)) return decimalOne
                return player.i.points.add(1)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("i", 11))
            }
        },
        12: {
            title: "Air Transmission (IU12)",
            description: "Infectivity boosts VU13.",
            cost: new Decimal(20),
            base() { return D2 },
            softcapStart() {
                let start = new Decimal(1.35)
                if (hasUpgrade("u", 21)) start = start.mul(upgradeEffect("u", 21))
                return start
            },
            effect() {
                if (inChallenge("u", 12)) return decimalOne
                const IU12_SOFTCAP_START = tmp.i.upgrades[12].softcapStart
                const IU12_SOFTCAP_START_SQ = IU12_SOFTCAP_START.sqr()
                let eff = player.i.points.add(15).mul(2).log10().pow(0.3)
                if (eff.gte(IU12_SOFTCAP_START)) eff = eff.mul(IU12_SOFTCAP_START_SQ).root(3)
                if (!hasUpgrade("u", 21)) eff = eff.min(2)
                return eff
            },
            effectDisplay() {
                const IU12_SOFTCAP_START = tmp.i.upgrades[12].softcapStart
                const eff = upgradeEffect("i", 12)
                const isHardcapped = eff.gte(2) && !hasUpgrade("u", 21)
                return "^" + format(eff) + (isHardcapped ? " (hardcapped)" : eff.gte(IU12_SOFTCAP_START) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("i", 11) }
        },
        13: {
            title: "Resistance (IU13)",
            description: "Multiply infectivity gain based on virus points.",
            cost: new Decimal(50),
            effect() {
                let exp = new Decimal(0.4)
                if (hasUpgrade("i", 33)) exp = exp.mul(upgradeEffect("i", 33))
                return vPointsLog10().pow(exp)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("i", 13))
            },
            unlocked() { return hasUpgrade("i", 12) }
        },
        21: {
            title: "Susceptible (IU21)",
            description: "Infectivity increases VU12 base.",
            cost: new Decimal(500),
            effect() {
                if (inChallenge("u", 12)) return decimalOne
                let eff = infPlusOneLog().sqrt()
                if (hasUpgrade("i", 31)) eff = eff.mul(upgradeEffect("i", 31))
                return eff
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("i", 21))
            },
            unlocked() { return hasUpgrade("i", 13) }
        },
        22: {
            title: "Drug Resistance (IU22)",
            description: "Cases increase VU12 base.",
            cost: new Decimal(5e3),
            effect() {
                let eff = casesLog1().pow(0.2)
                if (hasUpgrade("i", 32)) eff = eff.mul(upgradeEffect("i", 32))
                return eff
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("i", 22))
            },
            unlocked() { return hasUpgrade("i", 21) }
        },
        23: {
            title: "Environmental Hardening (IU23)",
            description: "Multiply infectivity gain based on cases.",
            cost: new Decimal(25e3),
            effect() {
                let exp = decimalOne
                if (hasUpgrade("i", 33)) exp = exp.mul(upgradeEffect("i", 33))
                return casesLog10().pow(0.3).mul(1.25).pow(exp)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("i", 23))
            },
            unlocked() { return hasUpgrade("i", 22) }
        },
        31: {
            title: "SUSceptible (IU31)",
            description: "IU21 is stronger based on replicators and make it add and multiply.",
            cost: new Decimal(25e59),
            effect() {
                if (inChallenge("u", 21)) return decimalOne
                return player.r.points.add(1).pow(0.78)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("i", 31))
            },
            unlocked() { return hasUpgrade("r", 32) }
        },
        32: {
            title: "Genetic Hardening (IU32)",
            description: "IU22 is stronger based on replicators and make it add and multiply.",
            cost: new Decimal(42e68),
            effect() {
                if (inChallenge("u", 21)) return decimalOne
                return player.r.points.add(1)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("i", 32))
            },
            unlocked() { return hasUpgrade("i", 31) }
        },
        33: {
            title: "Genetic ReShuffle (IU33)",
            description: "IU13 and IU23 are stronger based on infectivity.",
            cost: new Decimal(7.77e77),
            effect() {
                if (inChallenge("u", 12)) return decimalOne
                let exp = new Decimal(1 / 3)
                if (hasChallenge("u", 12)) exp = exp.mul(tmp.u.challenges[12].rewardEffect)
                let eff = infLog10().pow(exp)
                if (eff.gte(5e17)) eff = eff.div(5e17).pow(0.5).mul(5e17)
                if (eff.gte(1e130)) eff = Decimal.pow(10, eff.div(1e130).log10().pow(0.75)).mul(1e130)
                if (eff.gte("ee57")) eff = Decimal.pow(10, eff.div("ee57").log10().pow(0.9)).mul("ee57")
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("i", 33)
                return "^" + format(eff) + (eff.gte(5e17) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("i", 32) }
        },
    }
});


addLayer("r", {
    name: "replicators", // This is optional, only used in a few places, If absent it just uses the layer id.
    symbol: "R", // This appears on the layer's node. Default is the id with the first letter capitalized
    position: 1, // Horizontal position within a row. By default it uses the layer id and sorts in alphabetical order
    startData() {
        return {
            unlocked: false,
            points: decimalZero,
            best: decimalZero,
            total: decimalZero,
        }
    },
    color: "#c628be",
    requires: new Decimal(5e58), // Can be a function that takes requirement increases into account
    resource: "replicators", // Name of prestige currency
    resourceSingular: "replicator",
    baseResource: "cases", // Name of resource prestige is based on
    baseResourceSingular: "case",
    baseAmount() { return player.points }, // Get the current amount of baseResource
    type: "static", // normal: cost to gain currency depends on amount gained. static: cost depends on how much you already have
    exponent: 1.7, // Prestige currency exponent
    base: new Decimal(1e4),
    effectBase() {
        let base = new Decimal(100)
        if (hasUpgrade("r", 11)) base = base.mul(upgradeEffect("r", 11))
        if (hasUpgrade("r", 13)) base = base.mul(upgradeEffect("r", 13))
        if (hasUpgrade("u", 13)) base = base.mul(upgradeEffect("u", 13)[0])
        if (hasUpgrade("s", 15)) base = base.mul(upgradeEffect("s", 15))
        if (hasChallenge("u", 21)) base = base.mul(tmp.u.challenges[21].rewardEffect)
        return base
    },
    effect() {
        if (inChallenge("u", 21)) return [decimalOne, decimalOne]
        const x = player.r.points
        let eff = tmp.r.effectBase.pow(x)
        if (eff.gte("eee3")) eff = eff.log10().pow("e997")
        let eff2 = x.pow(0.75)
        if (hasUpgrade("r", 21)) eff2 = eff2.mul(upgradeEffect("r", 21))
        if (hasUpgrade("u", 22)) eff2 = eff2.pow(upgradeEffect("u", 22))
        return [eff, eff2]
    },
    effectDescription() {
        return "which " + pluralizeWhole(player.r.points, "boosts", "boost", true) + " cases gain by " +
            layerText("h2", "r", format(tmp.r.effect[0])) + " and " + pluralizeWhole(player.r.points, "increases", "increase", true) +
            " 'Infection' (VU12) base by " + layerText("h2", "r", format(tmp.r.effect[1]))
    },
    gainMult() { // Calculate the multiplier for main currency from bonuses
        let mult = decimalOne
        if (hasUpgrade("u", 14)) mult = mult.div(upgradeEffect("u", 14))
        return mult
    },
    gainExp() { // Calculate the exponent on main currency from bonuses
        return decimalOne
    },
    row: 1, // Row the layer is in on the tree (0 is the first row)
    branches: ["v"],
    hotkeys: [
        { key: "r", description: "R: Reset for replicators", onPress() { if (canReset(this.layer)) doReset(this.layer) } },
    ],
    doReset(resettingLayer) {
        let keep = [];
        const hasU = hasMilestone("u", 0) && resettingLayer === "u"
        const hasU2 = hasMilestone("u", 2) && resettingLayer === "u"
        const hasS = hasMilestone("s", 0) && resettingLayer === "s"
        const hasS2 = hasMilestone("s", 1) && resettingLayer === "s"
        const hasA41 = hasAchievement("a", 41)
        const hasAM = hasMilestone("a", 0)
        if (hasU || hasS || hasAM) keep.push("milestones")
        if (hasU2 || hasS2 || hasA41 || hasAM) keep.push("upgrades")
        if (layers[resettingLayer].row > this.row) layerDataReset(this.layer, keep)
    },
    layerShown() {
        let shown = player.i.total.gte(decimalOne)
        if (player.r.unlocked) shown = true
        return shown// && player.uv.tree == "normal"
    },
    autoPrestige() { return (hasMilestone("u", 3) && player.u.auto) },
    canBuyMax() { return hasMilestone("r", 1) },
    resetsNothing() { return hasMilestone("u", 4) },
    milestones: {
        0: {
            requirementDescription: () => formatWhole(5) + " replicators",
            effectDescription: "Keep virus upgrades on reset.",
            done() { return player.r.points.gte(5) }
        },
        1: {
            requirementDescription: () => formatWhole(12) + " replicators",
            effectDescription: "You can buy max replicators.",
            done() { return player.r.points.gte(12) }
        },
    },
    upgrades: {
        rows: 3,
        cols: 3,
        11: {
            title: "Replication (RU11)",
            description: "Infectivity boosts replicators' first effect base.",
            cost: new Decimal(4),
            effect() {
                if (inChallenge("u", 12)) return decimalOne
                return infLog10().pow(1.2).add(1)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("r", 11))
            }
        },
        12: {
            title: "DNA (RU12)",
            description: "Replicators boost VU31.",
            cost: new Decimal(5),
            effect() {
                if (inChallenge("u", 21)) return decimalOne
                let exp = decimalOne
                if (hasUpgrade("r", 33)) exp = exp.mul(upgradeEffect("r", 33))
                return rPointsLog10().pow(1.6).mul(1.65).add(1).pow(exp)
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("r", 12))
            },
            unlocked() { return hasUpgrade("r", 11) }
        },
        13: {
            title: "Attachment (RU13)",
            description: "Virus points boost replicators' first effect base.",
            cost: new Decimal(7),
            effect() {
                return vPointsLog10().pow(0.7).add(1)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("r", 13))
            },
            unlocked() { return hasUpgrade("r", 12) }
        },
        21: {
            title: "Entry (RU21)",
            description: "Virus points boost replicators' second effect.",
            cost: new Decimal(12),
            effect() {
                return vPointsLog10().pow(0.35).add(1)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("r", 21))
            },
            unlocked() { return hasUpgrade("r", 13) }
        },
        22: {
            title: "Uncoating (RU22)",
            description: "Cases boost VU23 effect.",
            cost: new Decimal(13),
            softcapStart() {
                let start = [new Decimal(48e5), new Decimal(3e11), new Decimal(1e55)]
                return start
            },
            effect() {
                const start = tmp.r.upgrades[22].softcapStart
                let eff = casesDoubleLog().pow(2).div(10).add(1).mul(tmp.u.effect[1])
                if (eff.gte(start[0])) eff = eff.div(start[0]).pow(0.5).mul(start[0])
                if (eff.gte(start[1])) eff = eff.div(start[1]).log10().pow(0.5).pow10().mul(start[1])
                if (eff.gte(start[2])) eff = eff.div(start[2]).log10().pow(0.75).pow10().mul(start[2])
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("r", 22)
                const start = tmp.r.upgrades[22].softcapStart
                return "x" + format(eff) + (eff.gte(start[0]) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("r", 21) }
        },
        23: {
            title: "Transcription (RU23)",
            description: "VU21 is stronger based on replicators.",
            cost: new Decimal(16),
            softcapStart() {
                let start = [new Decimal(1e25), new Decimal(1e80)]
                return start
            },
            effect() {
                if (inChallenge("u", 21)) return decimalOne
                const start = tmp.r.upgrades[23].softcapStart
                let exp = decimalOne
                if (hasUpgrade("u", 24)) exp = exp.mul(upgradeEffect("u", 24))
                let eff = rPointsLog10().pow(2.4).add(1)
                if (hasChallenge("u", 22)) eff = eff.mul(tmp.u.challenges[22].rewardEffect)
                eff = eff.pow(exp)
                if (eff.gte(start[0])) eff = eff.div(start[0]).pow(0.3).mul(start[0])
                if (eff.gte(start[1])) eff = eff.div(start[1]).log10().pow(0.75).pow10().mul(start[1])
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("r", 23)
                const start = tmp.r.upgrades[23].softcapStart
                return "^" + format(eff) + (eff.gte(start[0]) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("r", 22) }
        },
        31: {
            title: "Synthesis (RU31)",
            description: "VU22 is stronger based on replicators.",
            cost: new Decimal(20),
            effect() {
                if (inChallenge("u", 21)) return decimalOne
                return rPointsLog10().pow(3.8).add(1)
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("r", 31))
            },
            unlocked() { return hasUpgrade("r", 23) }
        },
        32: {
            title: "Virion (RU32)",
            description: "Unlock a row of infectivity upgrades.",
            cost: new Decimal(21),
            unlocked() { return hasUpgrade("r", 31) }
        },
        33: {
            title: "Release (RU33)",
            description: "Cases boost RU12 effect.",
            cost: new Decimal(26),
            effect() {
                let eff = casesDoubleLog().pow(0.4).add(1)
                if (hasUpgrade("in", 146)) eff = eff.pow(upgradeEffect("in", 146))
                if (eff.gte(1e50)) eff = eff.div(1e50).log10().pow(0.5).pow10().mul(1e50)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("r", 33)
                return "^" + format(eff) + (eff.gte(1e50) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("r", 32) }
        },
    },
});


// ---------- getResetGain memo (u / s) ----------
// Single-entry cache keyed on the exact (mag, layer, sign) of every Decimal input, so a hit returns precisely what
// the bulk search would have returned for those inputs. uCostExp / sCostExp are pure functions of the level and
// (for s) the scaling start, so nothing else can change the answer. Non-Decimal or NaN inputs never hit.
const U_GAIN_MEMO = { k: null, out: null }
const S_GAIN_MEMO = { k: null, out: null }

function gainMemoHit(m, ds) {
    const k = m.k
    if (k === null) return false
    for (let i = 0, j = 0; i < ds.length; i++, j += 3) {
        const d = ds[i]
        if (typeof d.mag !== "number" || d.mag !== k[j] || d.layer !== k[j + 1] || d.sign !== k[j + 2]) return false
    }
    return true
}

function gainMemoSet(m, ds, out) {
    const k = []
    for (let i = 0; i < ds.length; i++) {
        const d = ds[i]
        if (typeof d.mag !== "number") { m.k = null; m.out = null; return out }
        k.push(d.mag, d.layer, d.sign)
    }
    m.k = k
    m.out = out
    return out
}

addLayer("u", {
    name: "uncoaters", // This is optional, only used in a few places, If absent it just uses the layer id.
    symbol: "U", // This appears on the layer's node. Default is the id with the first letter capitalized
    position: 0, // Horizontal position within a row. By default it uses the layer id and sorts in alphabetical order
    startData() {
        return {
            unlocked: false,
            auto: false,
            points: decimalZero,
            best: decimalZero,
            total: decimalZero,
        }
    },
    color: "#17bade",
    requires: new Decimal(5e116), // Can be a function that takes requirement increases into account
    resource: "uncoaters", // Name of prestige currency
    resourceSingular: "uncoater",
    baseResource: "infectivity", // Name of resource prestige is based on
    baseAmount() { return player.i.points }, // Get the current amount of baseResource
    type: "custom", // normal: cost to gain currency depends on amount gained. static: cost depends on how much you already have
    getResetGain() {
        if ((!tmp.u.canBuyMax) || tmp.u.baseAmount.lt(tmp.u.requires))
            return decimalOne;

        const ins = [
            tmp.u.baseAmount,
            player.u.points,
            tmp.u.requires,
            tmp.u.gainMult
        ];

        if (gainMemoHit(U_GAIN_MEMO, ins))
            return U_GAIN_MEMO.out;

        return gainMemoSet(
            U_GAIN_MEMO,
            ins,
            uBulk(
                tmp.u.baseAmount,
                player.u.points,
                {
                    requires: tmp.u.requires,
                    gainMult: tmp.u.gainMult,
                }
            )
        );
    },
    getNextAt() {
        const gain = tmp.u.canBuyMax && tmp.u.canReset ? tmp.u.resetGain : 0;
        return layers.u.getUCost(player.u.points.add(gain));
    },
    getNextCost() {
        return layers.u.getUCost(player.u.points)
    },
    getUCost(x) {
        return Decimal.pow(10, uCostExp(new Decimal(x))).mul(tmp.u.requires).mul(tmp.u.gainMult)
    },
    prestigeButtonText() {
        const t = tmp.u;
        const gain = Decimal.max(t.resetGain, 1);
        const nextCost = t.nextAt;

        return `Reset for +<b>${formatWhole(gain)}</b> ${pluralizeWhole(gain, t.resourceSingular, t.resource, true)}
            <br><br>${t.baseAmount.gte(t.getNextCost) ? "Next:" : "Req:"}
            ${format(t.baseAmount)} / ${format(nextCost)} ${t.baseResource}`;
    },
    canReset() {
        return tmp.u.baseAmount.gte(tmp.u.getNextCost);
    },
    prestigeNotify() {
        return tmp.u.baseAmount.gte(tmp.u.getNextCost) && !tmp.u.autoPrestige
    },
    effectBase() {
        let base = new Decimal(30).mul(buyableEffect("s", 22))
        if (hasUpgrade("u", 13)) base = base.mul(upgradeEffect("u", 13)[1])
        if (hasUpgrade("s", 11)) base = base.mul(upgradeEffect("s", 11))
        if (hasUpgrade("s", 13)) base = base.mul(upgradeEffect("s", 13))
        if (hasUpgrade("d", 21)) base = base.mul(upgradeEffect("d", 21))
        if (hasUpgrade("f", 54)) base = base.pow(upgradeEffect("f", 54))
        return base
    },
    effect() {
        if (inChallenge("u", 11)) return [decimalOne, decimalOne]
        const x = player.u.points
        let eff = tmp.u.effectBase.pow(x)
        if (eff.gte("ee15e3")) eff = eff.log10().mul("e5e3").pow("5e14995")

        let eff2 = uPointsLog10().pow(3)
        if (hasUpgrade("s", 12)) eff2 = eff2.mul(upgradeEffect("s", 12))
        if (hasUpgrade("u", 23)) eff2 = eff2.pow(upgradeEffect("u", 23))

        if (eff2.gte("ee4")) eff2 = Decimal.pow(10, eff2.div("ee4").log10().pow(0.5)).mul("ee4")
        if (eff2.gte("eee15")) eff2 = Decimal.pow(10, eff2.div("eee15").log10().pow(0.3)).mul("eee15")
        if (eff2.gte("eee52")) eff2 = eff2.div("eee52").log10().log10().pow(0.85).pow10().pow10().mul("eee52")
        return [eff, eff2]
    },
    effectDescription() {
        return "which " + pluralizeWhole(player.u.points, "boosts", "boost", true) + " cases and infectivity gain by " +
            layerText("h2", "u", format(tmp.u.effect[0])) + " and " +
            " 'Uncoating' (RU22) by " + layerText("h2", "u", format(tmp.u.effect[1])) + (tmp.u.effect[1].gte("ee4") ? " (softcapped)" : "")
    },
    gainMult() { // Calculate the multiplier for main currency from bonuses
        let mult = decimalOne
        if (hasChallenge("u", 11)) mult = mult.div(tmp.u.challenges[11].rewardEffect)
        return mult
    },
    gainExp() { // Calculate the exponent on main currency from bonuses
        return decimalOne
    },
    row: 2, // Row the layer is in on the tree (0 is the first row)
    branches: ["i", "r"],
    hotkeys: [
        { key: "u", description: "U: Reset for uncoaters", onPress() { if (canReset(this.layer)) doReset(this.layer) } },
    ],
    doReset(resettingLayer) {
        let keep = [];
        const hasAM = hasMilestone("a", 0)
        if (resettingLayer === "d") {
            if (hasMilestone("d", 0)) {
                keep.push("milestones")
                keep.push("auto")
            }
            if (hasMilestone("d", 3)) keep.push("challenges")
            if (hasMilestone("d", 6)) keep.push("upgrades")
        }
        if (hasAM) {
            keep.push("upgrades")
            keep.push("milestones")
            keep.push("auto")
        }
        if (resettingLayer === "f") {
            if (hasMilestone("f", 1)) keep.push("challenges")
            if (hasMilestone("f", 2)) keep.push("upgrades")
        }
        if (hasMilestone("a", 1)) {
            keep.push("challenges")
        }
        if (layers[resettingLayer].row > this.row || resettingLayer === "d") layerDataReset(this.layer, keep)
    },
    layerShown() {
        let shown = hasUpgrade("i", 33)
        if (player.u.unlocked) shown = true
        return shown// && player.uv.tree == "normal"
    },
    autoPrestige() { return (hasMilestone("d", 2) && player.d.auto) },
    canBuyMax() { return hasMilestone("d", 1) },
    resetsNothing() { return hasMilestone("d", 5) },
    tabFormat: {
        "Main": {
            content: [
                function () { if (player.tab == "u") return "main-display" },
                "prestige-button",
                function () { if (player.tab == "u") return "resource-display" },
                "blank",
                "upgrades"
            ]
        },
        "Milestones": {
            content: [
                function () { if (player.tab == "u") return "main-display" },
                "prestige-button",
                function () { if (player.tab == "u") return "resource-display" },
                "blank",
                "milestones"
            ],
        },
        "Challenges": {
            content: [
                function () { if (player.tab == "u") return "main-display" },
                "prestige-button",
                function () { if (player.tab == "u") return "resource-display" },
                "blank",
                "challenges"
            ],
            unlocked() { return hasMilestone("u", 5) }
        },
    },
    milestones: {
        0: {
            requirementDescription: () => formatWhole(2) + " uncoaters",
            effectDescription: "Keep Infectivity/Replicator milestones on reset.",
            done() { return player.u.points.gte(2) }
        },
        1: {
            requirementDescription: () => formatWhole(3) + " uncoaters",
            effectDescription: () => "Gain " + format(displayRate(100)) + "% of infectivity gain per second.",
            done() { return player.u.points.gte(3) }
        },
        2: {
            requirementDescription: () => formatWhole(6) + " uncoaters",
            effectDescription: "Keep Infectivity/Replicator upgrades on reset.",
            done() { return player.u.points.gte(6) }
        },
        3: {
            requirementDescription: () => formatWhole(8) + " uncoaters",
            effectDescription: "Autobuy replicators.",
            toggles: [["u", "auto"]],
            done() { return player.u.points.gte(8) }
        },
        4: {
            requirementDescription: () => formatWhole(10) + " uncoaters",
            effectDescription: "Replicators reset nothing.",
            done() { return player.u.points.gte(10) }
        },
        5: {
            requirementDescription: () => formatWhole(15) + " uncoaters",
            effectDescription: "Unlock uncoater challenges.",
            done() { return player.u.points.gte(15) }
        },
    },
    upgrades: {
        rows: 2,
        cols: 4,
        11: {
            title: "Uncoated Infection (UU11)",
            description: "Best uncoaters boost VU12 base.",
            cost: decimalTwo,
            effect() {
                if (inChallenge("u", 11) || inChallenge("s", 21)) return decimalOne
                return player.u.best.add(1).pow(4.5)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("u", 11))
            }
        },
        12: {
            title: "Water Transmission (UU12)",
            description: "VU13 softcap starts later based on uncoaters and replicators.",
            cost: new Decimal(3),
            softcapStart() {
                let start = [new Decimal("e1500"), new Decimal("e15000"), new Decimal("ee17"),
                new Decimal("ee70"), new Decimal("eee3")]
                return start
            },
            effect() {
                if (inChallenge("u", 11) || inChallenge("u", 21) || inChallenge("s", 21)) return decimalOne
                const start = tmp.u.upgrades[12].softcapStart
                let exp = player.r.points.div(10).add(1).mul(7.5)
                let eff = tmp.u.effect[0].pow(exp)
                if (eff.gte(start[0])) eff = eff.div(start[0]).pow(0.3).mul(start[0])
                if (eff.gte(start[1])) eff = eff.div(start[1]).log10().pow(2 / 3).pow10().mul(start[1])
                if (eff.gte(start[2])) eff = eff.div(start[2]).log10().pow(0.93).pow10().mul(start[2])
                if (eff.gte(start[3])) eff = eff.div(start[3]).log10().pow(0.9).pow10().mul(start[3])
                if (eff.gte(start[4])) eff = eff.log10().pow(start[4].log10().div(start[4].log10().log10()))
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("u", 12)
                const start = tmp.u.upgrades[12].softcapStart
                return "x" + format(eff) + (eff.gte(start[0]) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("u", 11) }
        },
        13: {
            title: "Synergy (UU13)",
            description: "Uncoaters and replicators boost each other.",
            cost: new Decimal(4),
            effect() {
                let eff = player.u.points.add(1).max(1).pow(2.2)
                if (inChallenge("u", 11) || inChallenge("s", 21)) eff = decimalOne
                let eff2 = player.r.points.add(1).max(1).pow(0.63)
                if (inChallenge("u", 21) || inChallenge("s", 21)) eff2 = decimalOne
                return [eff, eff2]
            },
            effectDisplay() {
                const eff = upgradeEffect("u", 13)
                return "Replicator base: x" + format(eff[0]) + ", Uncoater base: x" + format(eff[1])
            },
            unlocked() { return hasUpgrade("u", 12) }
        },
        14: {
            title: "Genome Replication (UU14)",
            description: "Cases make replicators cheaper.",
            cost: new Decimal(6),
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                return casesLog1().pow(0.83).pow10().pow(1.536)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("u", 14))
            },
            unlocked() { return hasUpgrade("u", 13) }
        },
        21: {
            title: "Bird Transmission (UU21)",
            description: "Remove IU12 hardcap, and its softcap starts later based on cases.",
            cost: new Decimal(8),
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                return casesDoubleLog().add(10).pow(0.1).div(1.12)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("u", 21))
            },
            unlocked() { return hasUpgrade("u", 14) }
        },
        22: {
            title: "Viral Proteins (UU22)",
            description: "Infectivity boosts replicators' second effect.",
            cost: decimalTen,
            effect() {
                if (inChallenge("u", 12) || inChallenge("s", 21)) return decimalOne
                return infLog10().pow(0.26).add(0.13)
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("u", 22))
            },
            unlocked() { return hasUpgrade("u", 21) }
        },
        23: {
            title: "Viral Enzymes (UU23)",
            description: "Infectivity boosts uncoaters' second effect.",
            cost: new Decimal(11),
            softcapStart() {
                let start = [new Decimal(150), new Decimal(1e9)]
                return start
            },
            effect() {
                if (inChallenge("u", 12) || inChallenge("s", 21)) return decimalOne
                const start = tmp.u.upgrades[23].softcapStart
                let eff = infLog10().pow(0.0747)
                if (eff.gte(start[0])) eff = eff.div(start[0]).pow(0.333).mul(start[0])
                if (eff.gte(start[1])) eff = eff.div(start[1]).pow(0.2).mul(start[1])
                return eff
            },
            effectDisplay() {
                const start = tmp.u.upgrades[23].softcapStart
                const eff = upgradeEffect("u", 23)
                return "^" + format(eff) + (eff.gte(start[0]) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("u", 22) }
        },
        24: {
            title: "Endocytosis (UU24)",
            description: "RU23 is stronger based on uncoaters.",
            cost: new Decimal(13),
            effect() {
                if (inChallenge("u", 11) || inChallenge("s", 21)) return decimalOne
                let eff = uPointsLog10().pow(1.523)
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("u", 24))
            },
            unlocked() { return hasUpgrade("u", 23) }
        },
    },
    challenges: { // Order: 1x1,2x1,1x2,3x1,4x1,2x2,1x3,3x2,2x3,4x2,3x3,4x3
        rows: 2,
        cols: 2,
        11: {
            name: "Coated",
            challengeDescription: function () {
                let desc = "Uncoaters are useless."
                if (inChallenge("u", 11)) desc = desc + " (In Challenge)"
                if (challengeCompletions("u", 11) == 3) desc = desc + " (Completed)"
                desc = desc + "<br>Completed:" + challengeCompletions("u", 11) + "/" + tmp.u.challenges[11].completionLimit
                return desc
            },
            goal() {
                if (challengeCompletions("u", 11) == 0) return new Decimal("e2610");
                if (challengeCompletions("u", 11) == 1) return new Decimal("e2865");
                if (challengeCompletions("u", 11) == 2) return new Decimal("e4860");
            },
            currencyDisplayName: "cases",
            completionLimit: 3,
            rewardDescription: "Infectivity makes uncoaters cheaper.",
            rewardEffect() {
                if (inChallenge("u", 12)) return decimalOne
                let x = challengeCompletions("u", 11)
                let exp = Decimal.pow(1.2, x).mul(1.27).mul(buyableEffect("s", 13))
                let eff = infPlusOneLog().pow(0.7).pow10().pow(exp)
                return eff
            },
            rewardDisplay() { return "x" + format(tmp.u.challenges[11].rewardEffect) },
            unlocked() {
                return hasMilestone("u", 5)
            }
        },
        12: {
            name: "Disinfectant",
            challengeDescription: function () {
                let desc = "Infectivity and 'Infection' (VU12) are useless."
                if (inChallenge("u", 12)) desc = desc + " (In Challenge)"
                if (challengeCompletions("u", 12) == 3) desc = desc + " (Completed)"
                desc = desc + "<br>Completed:" + challengeCompletions("u", 12) + "/" + tmp.u.challenges[12].completionLimit
                return desc
            },
            goal() {
                if (challengeCompletions("u", 12) == 0) return new Decimal("e714");
                if (challengeCompletions("u", 12) == 1) return new Decimal("e2360");
                if (challengeCompletions("u", 12) == 2) return new Decimal("e3434");
            },
            currencyDisplayName: "cases",
            completionLimit: 3,
            rewardDescription: "Cases boost 'Genetic ReShuffle' (IU33).",
            rewardEffect() {
                let x = challengeCompletions("u", 12)
                let exp = Decimal.div(x, 20).add(0.2)
                let eff = casesDoubleLog().pow(exp)
                return eff
            },
            rewardDisplay() { return "^" + format(tmp.u.challenges[12].rewardEffect) },
            unlocked() {
                return hasChallenge("u", 11)
            }
        },
        21: {
            name: "Unreplicated",
            challengeDescription: function () {
                let desc = "Replicators are useless."
                if (inChallenge("u", 21)) desc = desc + " (In Challenge)"
                if (challengeCompletions("u", 21) == 3) desc = desc + " (Completed)"
                desc = desc + "<br>Completed:" + challengeCompletions("u", 21) + "/" + tmp.u.challenges[21].completionLimit
                return desc
            },
            goal() {
                if (challengeCompletions("u", 21) == 0) return new Decimal("e3700");
                if (challengeCompletions("u", 21) == 1) return new Decimal("e5720");
                if (challengeCompletions("u", 21) == 2) return new Decimal("e6905");
            },
            currencyDisplayName: "cases",
            completionLimit: 3,
            rewardDescription: "Cases boost replicators' 1st effect base.",
            rewardEffect() {
                let x = challengeCompletions("u", 21)
                let exp = Decimal.div(x, 2).add(0.5)
                let eff = casesLog10().pow(exp)
                return eff
            },
            rewardDisplay() { return "x" + format(tmp.u.challenges[21].rewardEffect) },
            unlocked() {
                return hasChallenge("u", 12)
            }
        },
        22: {
            name: "Masks",
            challengeDescription: function () {
                let desc = "VU13 softcap starts instantly and 'Coated' and 'Disinfectant' are applied at once. Cases gain is multiplied by " +
                    formatWhole(5) + "<sup>(total challenge completions- " + formatWhole(4) + ")</sup>."
                if (inChallenge("u", 22)) desc = desc + " (In Challenge)"
                if (challengeCompletions("u", 22) == 3) desc = desc + " (Completed)"
                desc = desc + "<br>Completed:" + challengeCompletions("u", 22) + "/" + tmp.u.challenges[22].completionLimit
                return desc
            },
            goal() {
                if (challengeCompletions("u", 22) == 0) return new Decimal(1e14);
                if (challengeCompletions("u", 22) == 1) return new Decimal(5e19);
                if (challengeCompletions("u", 22) == 2) return new Decimal(5e21);
            },
            currencyDisplayName: "cases",
            completionLimit: 3,
            countsAs: [11, 12],
            rewardDescription: "VP boosts 'Transcription' (RU23) and makes 'Transmission' (VU13) softcap weaker.",
            rewardEffect() {
                let x = challengeCompletions("u", 22)
                let exp = Decimal.div(x, 20).add(0.15)
                let eff = vPointsLog10().add(10).log10().pow(exp).div(1.15).max(1)
                return eff
            },
            rewardDisplay() { return "x" + format(tmp.u.challenges[22].rewardEffect) },
            unlocked() {
                return hasChallenge("u", 21)
            }
        },
    }
});


// =====================================================================================================
// Symptom buyables on the shared makeBuyable factory (needs buyables.js loaded first).
//
// PART 1: replace the whole old block from `const SB_IDS` down to the end of `sbBuyable(...)`
//         (everything above addLayer("s", ...)) with this.
// PART 2: replace the s layer's `buyables: { ... }` block with the one further down.
// Nothing else changes: the layer's update() can keep calling autoBuySymptomBuyables(diff),
// and sbTotOf() still works for the upgrades.
// =====================================================================================================

// ---------------------------------------- PART 1 ----------------------------------------------------

// Shared constants so nothing allocates a new Decimal every tick
const SB_B11 = decimalTwo
const SB_B12 = new Decimal(1e100)
const SB_B21 = new Decimal(1.5)
const SB_COST_BASE_22 = new Decimal(5e3)
const SB_COST_BASE_13 = new Decimal(1e5)
const SB_COST_BASE_23 = new Decimal(1e10)

// Order the autobuyer goes through them (free levels cascade, so this order matters)
const SB_ORDER = [11, 12, 21, 22, 13, 23, 31, 32, 33]

// total of another buyable (safe if that buyable doesn't exist yet)
function sbTotOf(id) {
    const b = tmp.s.buyables[id]
    return b ? b.total : decimalZero
}

function dbTotOf(id) {
    const b = tmp.d.buyables[id]
    return b ? b.total : decimalZero
}

function runTimedBuyables(layer, diff, enabled, order) {
    const t = tmp[layer]
    // Keep the shared numeric timer for ordinary ticks. Beyond safe integer
    // precision there is no fractional tick to carry, so buy in one Decimal batch.
    if (!enabled) return autoBuyBuyables(layer, 0, false, order)
    const ticks = diff.mul(t.autoBuySpeed)
    if (ticks.lte(Number.MAX_SAFE_INTEGER)) return autoBuyBuyables(layer, diff.toNumber(), true, order)
    const max = ticks.floor().mul(t.bulk)
    for (const id of order) {
        const b = t.buyables[id]
        if (b?.unlocked && b.canAfford) layers[layer].buyables[id].buyMax(max)
    }
}

function autoBuySymptomBuyables(diff) {
    // add other unlock conditions here (e.g. death layer)
    runTimedBuyables("s", diff, hasUpgrade("s", 31) || hasAchievement("a", 41), SB_ORDER)
}

// Every symptom buyable is paid in severity, is free with the 6-deaths milestone,
// and is useless inside the "Unbuyable" challenge. Set once here instead of in each one.
function sb(id, o) {
    return makeBuyable("s", id, Object.assign({
        currency: ["s", "severity"],
        costName: "severity",
        free: () => hasMilestone("d", 4),
        useless: () => inChallenge("s", 12),
    }, o))
}

addLayer("s", {
    name: "symptoms", // This is optional, only used in a few places, If absent it just uses the layer id.
    symbol: "S", // This appears on the layer's node. Default is the id with the first letter capitalized
    position: 1, // Horizontal position within a row. By default it uses the layer id and sorts in alphabetical order
    startData() {
        return {
            unlocked: false,
            auto: false,
            points: decimalZero,
            best: decimalZero,
            total: decimalZero,
            severity: decimalZero,
            recoveries: decimalZero,
        }
    },
    color: "#21cb3e",
    requires: new Decimal("e10310"), // Can be a function that takes requirement increases into account
    resource: "symptoms", // Name of prestige currency
    resourceSingular: "symptom",
    baseResource: "infectivity", // Name of resource prestige is based on
    baseAmount() { return player.i.points }, // Get the current amount of baseResource
    type: "custom", // normal: cost to gain currency depends on amount gained. static: cost depends on how much you already have
    getResetGain() {
        if (
            !tmp.s.canBuyMax ||
            tmp.s.baseAmount.lt(tmp.s.requires)
        )
            return decimalOne;

        const start = sScalingStart();

        const ins = [
            tmp.s.baseAmount,
            player.s.points,
            tmp.s.requires,
            tmp.s.gainMult,
            start
        ];

        if (gainMemoHit(S_GAIN_MEMO, ins))
            return S_GAIN_MEMO.out;

        return gainMemoSet(
            S_GAIN_MEMO,
            ins,
            sBulk(
                tmp.s.baseAmount,
                player.s.points,
                {
                    requires: tmp.s.requires,
                    gainMult: tmp.s.gainMult,
                    start,
                }
            )
        );
    },
    getNextAt() {
        const gain = tmp.s.canBuyMax && tmp.s.canReset ? tmp.s.resetGain : 0;
        return layers.s.getSCost(player.s.points.add(gain));
    },
    getNextCost() {
        return layers.s.getSCost(player.s.points)
    },
    getSCost(x) {
        return Decimal.pow(10, sCostExp(new Decimal(x), sScalingStart())).mul(tmp.s.requires).mul(tmp.s.gainMult)
    },
    prestigeButtonText() {
        const t = tmp.s;
        const gain = Decimal.max(t.resetGain, 1);
        const nextCost = t.nextAt;

        return `Reset for +<b>${formatWhole(gain)}</b> ${pluralizeWhole(gain, t.resourceSingular, t.resource, true)}
            <br><br>${t.baseAmount.gte(t.getNextCost) ? "Next:" : "Req:"}
            ${format(t.baseAmount)} / ${format(nextCost)} ${t.baseResource}`;
    },
    canReset() {
        return tmp.s.baseAmount.gte(tmp.s.getNextCost);
    },
    prestigeNotify() {
        return tmp.s.baseAmount.gte(tmp.s.getNextCost) && !tmp.s.autoPrestige
    },
    effectBase() {
        let base = buyableEffect("s", 21).mul(123)
        if (hasUpgrade("d", 11)) base = base.mul(upgradeEffect("d", 11))
        if (hasUpgrade("s", 35)) base = base.mul(upgradeEffect("s", 35))
        return base
    },
    effect() {
        const x = player.s.points
        let eff = tmp.s.effectBase.pow(x).sub(1).mul(buyableEffect("s", 11)).div(tmp.s.recoveryEff).mul(tmp.d.effect).mul(tmp.f.effect[0])
        if (hasUpgrade("s", 14)) eff = eff.mul(upgradeEffect("s", 14))
        if (hasUpgrade("s", 32)) eff = eff.mul(upgradeEffect("s", 32))
        if (hasAchievement("a", 41)) eff = eff.mul(tmp.a.effect)
        if (hasChallenge("s", 11)) eff = eff.mul(tmp.s.challenges[11].rewardEffect)

        let exp = buyableEffect("s", 33)
        let dil = decimalOne
        if (hasUpgrade("d", 42)) {
            if (hasUpgrade("d", 31)) exp = exp.mul(upgradeEffect("d", 31))
            if (hasUpgrade("d", 32)) exp = exp.mul(upgradeEffect("d", 32))
            if (hasUpgrade("s", 53)) dil = dil.mul(upgradeEffect("s", 53))
            if (hasUpgrade("s", 54)) dil = dil.mul(upgradeEffect("s", 54))
            if (hasUpgrade("d", 44)) dil = dil.mul(upgradeEffect("d", 44))
            if (hasUpgrade("f", 21)) dil = dil.mul(upgradeEffect("f", 21))
            if (hasChallenge("s", 22)) exp = exp.mul(tmp.s.challenges[22].rewardEffect)
        }

        eff = eff.pow(exp).dilate(dil)
        if (eff.gte(LB_E2E6)) eff = eff.log10().mul(5e3).pow(2e5)
        if (hasUpgrade("f", 11)) eff = eff.mul(upgradeEffect("f", 11))
        if (hasUpgrade("f", 13)) eff = eff.mul(upgradeEffect("f", 13))
        if (hasMilestone("f", 6)) eff = eff.mul(milestoneEffect("f", 6))
        eff = eff.mul(buyableEffect("d", 11))
        return eff
    },
    effectDescription() {
        const sGain = tmp.s.effect
        const speed = displayRate(decimalOne)
        let desc = "which " + pluralizeWhole(player.s.points, "produces ", "produce ", true) + layerText("h2", "s", format(sGain.mul(speed))) + " severity"
        if (sGain.gte(LB_E2E6)) desc += " (softcapped)"
        if (player.s.severity.gte(Decimal.dNumberMax) && !hasUpgrade("d", 42)) desc = desc + " and " + pluralize(tmp.s.recoveryGain.mul(speed), 'recovery', 'recoveries')
        desc = desc + " per second."
        return desc
    },
    sevEffect() {
        if (inChallenge("s", 11)) return decimalOne
        const x = player.s.severity
        let exp = LB_S_SEV_EXP
        if (hasUpgrade("s", 21)) exp = exp.mul(upgradeEffect("s", 21))
        if (hasUpgrade("s", 51)) exp = exp.mul(upgradeEffect("s", 51))
        let eff = x.add(1).pow(exp)
        if (eff.gte(LB_EEE3)) eff = eff.log10().pow("e997")
        return eff
    },
    sevEffectDescription() {
        return "You have " + layerText("h2", "s", format(player.s.severity)) + " severity, which boosts cases, VP, and infectivity gain " +
            "by " + layerText("h2", "s", format(tmp.s.sevEffect))
    },
    recEffectDescription() {
        return "You have " + pluralize(player.s.recoveries, 'recovery', 'recoveries') + ", which " + pluralize(player.s.recoveries, 'divides', 'divide', true) +
            " severity gain by " + format(tmp.s.recoveryEff)

    },
    recoveryGain() {
        if (hasUpgrade("d", 42)) return decimalZero
        let s = player.s.severity
        const ls = s.log10()
        let recov = (s.add(10).max(10)).log2().div(1024).pow(40)
        let r = player.s.recoveries.add(1).max(1)
        let exp = ls.sub(999).pow(0.3).mul(r.log10().pow(0.1))
        let exp2 = ls.div(3e6).add(0.95)
        if (s.gte(LB_EE3)) recov = recov.pow(exp)
        if (s.gte(LB_E15E4)) recov = recov.dilate(exp2)
        return recov
    },
    recoveryEff() {
        if (hasUpgrade("d", 42)) return decimalOne
        let s = player.s.severity
        const ls = s.log10()
        let recov = player.s.recoveries.add(1).log10().add(1).pow(40)
        let exp = ls.sub(999).pow(0.15).mul(recov.log10().pow(0.2))
        let exp2 = ls.sub(4999).pow(0.02)
        let exp3 = ls.div(1.5e6).add(0.9)
        if (s.gte(LB_EE3)) recov = recov.pow(exp)
        if (s.gte(LB_E2E3)) recov = recov.pow(ls.sub(1999).pow(0.12))
        if (s.gte(LB_E5E3)) recov = recov.log10().pow(exp2).pow10()
        if (s.gte(LB_E15E4)) recov = recov.log10().pow(exp3).pow10()
        if (hasUpgrade("d", 31)) recov = recov.pow(upgradeEffect("d", 31))
        if (hasUpgrade("d", 32)) recov = recov.pow(upgradeEffect("d", 32))
        if (hasChallenge("s", 22)) recov = recov.pow(challengeEffect("s", 22))
        if (hasUpgrade("s", 53)) recov = recov.dilate(upgradeEffect("s", 53))
        if (hasUpgrade("s", 54)) recov = recov.dilate(upgradeEffect("s", 54))
        return recov
    },
    gainMult() { // Calculate the multiplier for main currency from bonuses
        return decimalOne
    },
    gainExp() { // Calculate the exponent on main currency from bonuses
        return decimalOne
    },
    row: 2, // Row the layer is in on the tree (0 is the first row)
    branches: ["i", "r", "u"],
    hotkeys: [
        { key: "s", description: "S: Reset for symptoms", onPress() { if (canReset(this.layer)) doReset(this.layer) } },
    ],
    doReset(resettingLayer) {
        let keep = [];
        if (resettingLayer === "d") {
            keep.push("challenges")
            if (hasMilestone("d", 0)) keep.push("milestones")
            if (hasMilestone("d", 6)) keep.push("upgrades")
        }
        if (resettingLayer === "f") {
            if (hasMilestone("f", 2)) keep.push("upgrades")
            if (hasMilestone("f", 3)) keep.push("challenges")
        }
        if (hasMilestone("a", 1)) {
            keep.push("upgrades")
            keep.push("challenges")
            keep.push("milestones")
        }
        if (layers[resettingLayer].row > this.row || resettingLayer === "d") layerDataReset(this.layer, keep)
    },
    layerShown() {
        let shown = maxedChallenge("u", 22)
        if (player.s.unlocked) shown = true
        return shown// && player.uv.tree == "normal"
    },
    autoPrestige() { return (hasMilestone("d", 7) && player.d.autos) },
    resetsNothing() { return hasMilestone("d", 9) },
    canBuyMax() { return hasMilestone("f", 8) },
    bulk() {
        if (hasUpgrade("in", 15)) return Decimal.dLayerMax
        let buymult = decimalOne
        if (hasMilestone("a", 0)) buymult = buymult.mul(2)
        if (hasMilestone("a", 1)) buymult = buymult.mul(2)
        if (hasAchievement("a", 41)) buymult = buymult.mul(2)
        if (hasMilestone("d", 4)) buymult = buymult.mul(10)
        if (hasMilestone("f", 7)) buymult = buymult.mul(100)
        if (hasUpgrade("d", 23)) buymult = buymult.mul(2)
        if (hasUpgrade("d", 32)) buymult = buymult.mul(5)
        if (hasUpgrade("d", 33)) buymult = buymult.mul(2)
        if (hasUpgrade("s", 55)) buymult = buymult.mul(25)
        if (hasUpgrade("f", 73)) buymult = buymult.mul(1e3)
        if (hasUpgrade("f", 123)) buymult = buymult.pow(2)
        if (hasUpgrade("f", 143)) buymult = buymult.pow(10)
        return buymult
    },
    autoBuySpeed() {
        let speed = 1
        if (hasMilestone("a", 0)) speed *= 2
        if (hasMilestone("a", 1)) speed *= 2
        if (hasAchievement("a", 41)) speed *= 2
        if (hasMilestone("d", 9)) speed *= 2
        if (hasUpgrade("d", 33)) speed *= 2
        if (hasUpgrade("f", 73)) speed *= 2
        return speed
    },
    update(diff) {
        if (player.s.unlocked) player.s.severity = player.s.severity.add(tmp.s.effect.mul(diff));
        if (player.s.severity.gte(Decimal.dNumberMax)) player.s.recoveries = player.s.recoveries.add(tmp.s.recoveryGain.mul(diff));
        autoBuySymptomBuyables(diff)
    },
    tabFormat: {
        "Main": {
            content: [
                function () { if (player.tab == "s") return "main-display" },
                "prestige-button",
                function () { if (player.tab == "s") return "resource-display" },
                "blank",
                ["raw-html", function () { if (player.tab == "s") return tmp.s.sevEffectDescription }],
                ["display-text", function () { if (player.s.severity.gte(Decimal.dNumberMax) && !hasUpgrade("d", 42)) return tmp.s.recEffectDescription }],
                "blank",
                "upgrades"
            ]
        },
        "Milestones": {
            content: [
                function () { if (player.tab == "s") return "main-display" },
                "prestige-button",
                function () { if (player.tab == "s") return "resource-display" },
                "blank",
                ["raw-html", function () { if (player.tab == "s") return tmp.s.sevEffectDescription }],
                ["display-text", function () { if (player.s.severity.gte(Decimal.dNumberMax) && !hasUpgrade("d", 42)) return tmp.s.recEffectDescription }],
                "blank",
                "milestones"
            ],
        },
        "Buyables": {
            content: [
                function () { if (player.tab == "s") return "main-display" },
                "prestige-button",
                function () { if (player.tab == "s") return "resource-display" },
                "blank",
                ["raw-html", function () { if (player.tab == "s") return tmp.s.sevEffectDescription }],
                ["display-text", function () { if (player.s.severity.gte(Decimal.dNumberMax) && !hasUpgrade("d", 42)) return tmp.s.recEffectDescription }],
                "blank",
                "buyables"
            ],
            unlocked() { return hasMilestone("s", 2) }
        },
        "Challenges": {
            content: [
                function () { if (player.tab == "s") return "main-display" },
                "prestige-button",
                function () { if (player.tab == "s") return "resource-display" },
                "blank",
                ["raw-html", function () { if (player.tab == "s") return tmp.s.sevEffectDescription }],
                ["display-text", function () { if (player.s.severity.gte(Decimal.dNumberMax) && !hasUpgrade("d", 42)) return tmp.s.recEffectDescription }],
                "blank",
                "challenges"
            ],
            unlocked() { return hasMilestone("d", 8) }
        },
    },
    milestones: {
        0: {
            requirementDescription: () => formatWhole(2) + " symptoms",
            effectDescription: "Keep Infectivity/Replicator milestones on reset.",
            done() { return player.s.points.gte(2) }
        },
        1: {
            requirementDescription: () => formatWhole(3) + " symptoms",
            effectDescription: "Keep Infectivity/Replicator upgrades on reset.",
            done() { return player.s.points.gte(3) }
        },
        2: {
            requirementDescription: () => formatWhole(4) + " symptoms",
            effectDescription: "Unlock symptom buyables.",
            done() { return player.s.points.gte(4) }
        },
        3: {
            requirementDescription: () => formatWhole(10) + " symptoms",
            effectDescription: "Unlock two more symptom buyables.",
            done() { return player.s.points.gte(10) }
        },
    },
    upgrades: {
        rows: 5,
        cols: 5,
        11: {
            title: "Cough (SU11)",
            description: "Severity boosts uncoaters' first effect base.",
            cost: new Decimal(5e3),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            effect() {
                if (inChallenge("s", 11) || inChallenge("s", 21)) return decimalOne
                return severityLog10().pow(3.5).add(10)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("s", 11))
            }
        },
        12: {
            title: "Fever (SU12)",
            description: "Uncoaters' second effect is boosted by bought symptom upgrades.",
            cost: decimalTwo,
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                let x = new Decimal(player.s.upgrades.length)
                if (hasUpgrade("d", 34) && !inChallenge("s", 21)) x = x.add(player.d.upgrades.length * 2)
                return x.div(2.85).pow(0.3).mul(1.5).add(0.7)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("s", 12))
            },
            unlocked() { return hasUpgrade("s", 11) }
        },
        13: {
            title: "Tiredness (SU13)",
            description: "Symptoms boost uncoaters' first effect base.",
            cost: new Decimal(3e7),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            effect() {
                if (inChallenge("s", 11) || inChallenge("s", 21)) return decimalOne
                return player.s.points.add(1).pow(3.75)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("s", 13))
            },
            unlocked() { return hasUpgrade("s", 12) }
        },
        14: {
            title: "Pain (SU14)",
            description: "Infectivity boosts severity gain.",
            cost: new Decimal(77777777),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                let eff = player.i.points.add(1).pow(3e-4)
                if (eff.gte("e5e3")) eff = eff.div("e5e3").pow(0.1).mul("e5e3")
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("s", 14)
                return "x" + format(eff) + (eff.gte("e5e3") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("s", 13) }
        },
        15: {
            title: "Sore Throat (SU15)",
            description: "Severity boosts replicators' first effect base.",
            cost: new Decimal(15e11),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            effect() {
                if (inChallenge("s", 11) || inChallenge("s", 21)) return decimalOne
                let eff = player.s.severity.add(1).pow(0.3)
                if (eff.gte("ee45")) eff = eff.div("ee45").log10().pow(0.8).pow10().mul("ee45")
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("s", 15)
                return "x" + format(eff) + (eff.gte("ee45") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("s", 14) }
        },
        21: {
            title: "Chills (SU21)",
            description: "SU12 boosts severity effect.",
            cost: new Decimal(3e15),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                return upgradeEffect("s", 12).pow(2).add(1.8)
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("s", 21))
            },
            unlocked() { return hasUpgrade("s", 15) }
        },
        22: {
            title: "Headache (SU22)",
            description: "SB12 gives free levels to SB11.",
            cost: new Decimal(2.22e22),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            unlocked() { return hasUpgrade("s", 21) }
        },
        23: {
            title: "Diarrhea (SU23)",
            description: "SB21 gives free levels to SB11.",
            cost: new Decimal(2e39),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            unlocked() { return hasUpgrade("s", 22) }
        },
        24: {
            title: "Conjunctivitis (SU24)",
            description: "Symptoms boost VU12 base.",
            cost: new Decimal(7),
            effect() {
                if (inChallenge("s", 11) || inChallenge("s", 21)) return decimalOne
                return Decimal.pow(1e4, player.s.points)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("s", 24))
            },
            unlocked() { return hasUpgrade("s", 23) }
        },
        25: {
            title: "Taste Loss (SU25)",
            description: "SB22 gives free levels to SB12.",
            cost: new Decimal(5e58),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            unlocked() { return hasUpgrade("s", 24) }
        },
        31: {
            title: "Smell Loss (SU31)",
            description() { return "SB22 gives free levels to SB21 and autobuys buyables " + format(displayRate(1)) + " times per second." },
            cost: new Decimal(1e63),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            unlocked() { return hasUpgrade("s", 25) }
        },
        32: {
            title: "Skin Rash (SU32)",
            description: "Replicators boost severity gain.",
            cost: new Decimal(5e164),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                return Decimal.pow(1.02, player.r.points)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("s", 32))
            },
            unlocked() { return hasUpgrade("s", 31) }
        },
        33: {
            title: "Discoloration (SU33)",
            description() { return "SB11 base is increased by " + format(tmp.s.upgrades[33].base) + " per SB11 level." },
            cost: new Decimal(15e271),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            base() {
                let base = LB_S_SU33_BASE
                if (hasChallenge("s", 21)) base = base.mul(tmp.s.challenges[21].rewardEffect)
                return base
            },
            effect() {
                if (inChallenge("s", 21)) return decimalZero
                let eff = sbTotOf(11).mul(tmp.s.upgrades[33].base)
                return eff
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("s", 33))
            },
            unlocked() { return hasUpgrade("s", 32) }
        },
        34: {
            title: "Shortness of Breath (SU34)",
            description: "SB13 gives free SB12 levels.",
            cost: new Decimal("e54500"),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            unlocked() { return hasUpgrade("d", 34) }
        },
        35: {
            title: "Chest Pain (SU35)",
            description: "Cases boost symptom base.",
            cost: new Decimal("e60110"),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                return casesLog10().pow(5)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("s", 35))
            },
            unlocked() { return hasUpgrade("s", 34) }
        },
        41: {
            title: "Speech Loss (SU41)",
            description: "Deaths reduce SB13 scaling base.",
            cost: new Decimal("e70150"),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            effect() {
                if (inChallenge("s", 21)) return decimalOne
            if (atLeastEE25(player.d.points)) return cappedDeathsEffect
                return deathsLog10().pow(1.2).min(7e4)
            },
            effectDisplay() {
                return "/" + format(upgradeEffect("s", 41))
            },
            unlocked() { return hasUpgrade("s", 35) }
        },
        42: {
            title: "Movement Loss (SU42)",
            description: "Severity reduces SB22 scaling base.",
            cost: new Decimal("e88100"),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            effect() {
                if (inChallenge("s", 21)) return decimalOne
            if (atLeastEE25(player.s.severity)) return cappedSeverityEffect
                return severityLog10().pow(0.27).min(1e3)
            },
            effectDisplay() {
                return "/" + format(upgradeEffect("s", 42))
            },
            unlocked() { return hasUpgrade("s", 41) }
        },
        43: {
            title: "Pneumonia (SU43)",
            description: "Cases reduce SB23 scaling base.",
            cost: new Decimal("e133600"),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            effect() {
                if (inChallenge("s", 21)) return decimalOne
            if (atLeastEE25(player.points)) return cappedCasesEffect
                return casesDoubleLog().pow(5).mul(3333).min(3e9)
            },
            effectDisplay() {
                return "/" + format(upgradeEffect("s", 43))
            },
            unlocked() { return hasUpgrade("s", 42) }
        },
        44: {
            title: "Fatigue (SU44)",
            description: "SB23 gives free SB13 and SB22 levels.",
            cost: new Decimal("e146250"),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            unlocked() { return hasUpgrade("s", 43) }
        },
        45: {
            title: "Congestion (SU45)",
            description() { return "Each SB23 level adds " + format(1e-4) + " to SB21 base." },
            cost: new Decimal("e191300"),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                return sbTotOf(23).div(1e4)
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("s", 45))
            },
            unlocked() { return hasUpgrade("s", 44) }
        },
        51: {
            title: "Muscle Aches (SU51)",
            description: "Cases boost severity effect.",
            cost: new Decimal("e215450"),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                return casesDoubleLog()
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("s", 51))
            },
            unlocked() { return hasUpgrade("s", 45) }
        },
        52: {
            title: "Nausea (SU52)",
            description: "Infectivity boosts DU11 effect.",
            cost: new Decimal("e225400"),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                return infLog10().pow(0.23)
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("s", 52))
            },
            unlocked() { return hasUpgrade("s", 51) }
        },
        53: {
            title: "Asthma (SU53)",
            description() {
                let dis = "Uncoaters reduce recovery effect exponent."
                if (hasUpgrade("d", 42)) dis = "Uncoaters boost severity gain exponent."
                return dis
            },
            cost: new Decimal("e301850"),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                let eff = uPointsLog10().pow(-0.1)
                if (hasUpgrade("d", 42)) eff = eff.pow(-1)
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("s", 53))
            },
            unlocked() { return hasUpgrade("s", 52) }
        },
        54: {
            title: "Cancer (SU54)",
            description() {
                let dis = "Replicators reduce recovery effect exponent."
                if (hasUpgrade("d", 42)) dis = "Replicators boost severity gain exponent."
                return dis
            },
            cost: new Decimal("e435600"),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                let eff = rPointsLog10().pow(-0.05)
                if (hasUpgrade("d", 42)) eff = eff.pow(-1)
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("s", 54))
            },
            unlocked() { return hasUpgrade("s", 53) }
        },
        55: {
            title: "Heart Failure (SU55)",
            description() { return "<span style='font-size:9px;'>Severity boosts VU13, SU31 buys " + formatWhole(25) + "x more, and unlock a row of death upgrades.</span>" },
            cost: new Decimal("e545850"),
            currencyDisplayName: "severity",
            currencyInternalName: "severity",
            currencyLayer: "s",
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                return severityLog10().pow(0.12)
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("s", 55))
            },
            unlocked() { return hasUpgrade("s", 54) }
        },
    },
    buyables: {
        rows: 3,
        cols: 3,
        11: sb(11, {
            title: "Severity Gain (SB11)",
            start: 1e15, scale: 2.5, exp: 1.3,
            base() {
                let base = hasUpgrade("s", 33) ? SB_B11.add(upgradeEffect("s", 33)) : SB_B11
                base = base.mul(buyableEffect("s", 31))
                return base
            },
            extra() {
                if (inChallenge("s", 21)) return decimalZero
                let e = sbTotOf(33).add(dbTotOf(11))
                if (hasUpgrade("s", 22)) e = e.add(sbTotOf(12))
                if (hasUpgrade("s", 23)) e = e.add(sbTotOf(21))
                return e
            },
            text: (base) => "Multiply severity gain by " + format(base) + ".",
            effectText: (eff) => "x" + format(eff),
            unlocked() { return hasMilestone("s", 2) },
        }),

        12: sb(12, {
            title: "Infectivity Gain (SB12)",
            start: 1e19, scale: 10, exp: 1.29,
            base() {
                return hasUpgrade("d", 13) ? SB_B12.mul(upgradeEffect("d", 13)) : SB_B12
            },
            extra() {
                let e = sbTotOf(33).add(dbTotOf(12))
                if (!inChallenge("s", 21)) {
                    if (hasUpgrade("s", 25)) e = e.add(sbTotOf(22))
                    if (hasUpgrade("s", 34)) e = e.add(sbTotOf(13))
                }
                return e
            },
            text: (base) => "Multiply Infectivity gain by " + format(base) + ".",
            effectText: (eff) => "x" + format(eff),
            unlocked() { return player.s.buyables[11].gte(1) },
        }),

        21: sb(21, {
            title: "Symptom Base (SB21)",
            start: 1e20, scale: 65, exp: 1.35,
            base() {
                let base = hasUpgrade("s", 45) ? SB_B21.add(upgradeEffect("s", 45)) : SB_B21
                base = base.add(buyableEffect("s", 32))
                return base
            },
            extra() {
                let e = sbTotOf(33)
                if (hasUpgrade("s", 31) && !inChallenge("s", 21)) e = e.add(sbTotOf(22))
                return e
            },
            text: (base) => "Multiply the symptom base by " + format(base) + ".",
            effectText: (eff) => "x" + format(eff),
            unlocked() { return player.s.buyables[12].gte(1) },
        }),

        22: sb(22, {
            title: "Uncoater Base (SB22)",
            start: 1e37, exp: 1.5,
            scale() { return hasUpgrade("s", 42) ? SB_COST_BASE_22.div(upgradeEffect("s", 42)) : SB_COST_BASE_22 },
            base() { return casesLog10() }, // log10(cases + 10), cached once per tick
            extra() {
                let e = sbTotOf(33)
                if (hasUpgrade("s", 44) && !inChallenge("s", 21)) e = e.add(sbTotOf(23))
                return e
            },
            text: (base) => "Multiply the uncoater base by " + format(base) + " (based on cases)",
            effectText: (eff) => "x" + format(eff),
            unlocked() { return player.s.buyables[21].gte(1) },
        }),

        13: sb(13, {
            title: "'Coated' Boost (SB13)",
            start: 2e164, exp: 1.5,
            scale() { return hasUpgrade("s", 41) ? SB_COST_BASE_13.div(upgradeEffect("s", 41)) : SB_COST_BASE_13 },
            base() {
                return infPlusOneLog().add(10).log10().pow(0.8)
            },
            extra() {
                let e = sbTotOf(33).add(dbTotOf(13))
                if (hasUpgrade("s", 44) && !inChallenge("s", 21)) e = e.add(sbTotOf(23))
                return e
            },
            effect: (base, x) => Decimal.mul(base, x).add(1).max(1),
            text: (base) => "Raise 'Coated' reward to ^(" + formatWhole(1) + "+" + format(base) + "x) (based on infectivity)",
            effectText: (eff) => "^" + format(eff),
            unlocked() { return hasMilestone("s", 3) },
        }),

        23: sb(23, {
            title: "'Infection' Base (SB23)",
            start: 1e270, exp: 1.65,
            scale() { return hasUpgrade("s", 43) ? SB_COST_BASE_23.div(upgradeEffect("s", 43)) : SB_COST_BASE_23 },
            base() {
                return vPointsLog10().pow(4)
            },
            extra() { return sbTotOf(33) },
            text: (base) => "Multiply 'Infection' (VU12) base by " + format(base) + " (based on virus points)",
            effectText: (eff) => "x" + format(eff),
            unlocked() { return player.s.buyables[13].gte(1) },
        }),

        31: sb(31, {
            title: "Severity Boost (SB31)",
            start: "e34e5", scale: 1e100, exp: 2,
            base() {
                return deathsLog10().dilate(0.5).pow(0.2)
            },
            extra() { return sbTotOf(33) },
            text: (base) => "Multiply SB11 base by " + format(base) + " (based on deaths)",
            effectText: (eff) => "x" + format(eff),
            unlocked() { return hasUpgrade("f", 21) },
        }),

        32: sb(32, {
            title: "Symptom Boost (SB32)",
            start: "e3420000", scale: 1e300, exp: 2,
            base() {
                let b = player.f.points.add(10).max(10)
                let s = player.s.severity.add(10).max(10)
                b = Decimal.pow(10, b.log10().pow(1.25)).pow(0.03).pow(s.log10().pow(0.17)).div(20)
                if (b.gte(1e300)) b = b.div(1e300).pow(0.1).mul(1e300)
                if (b.gte("ee4")) b = Decimal.pow(10, b.div("ee4").log10().pow(0.8)).mul("ee4")
                return b
            },
            extra() { return sbTotOf(33) },
            effect: (base, x) => Decimal.mul(base, x),
            text: (base) => "Increase SB21 base by " + format(base) + " (based on fatality and severity)",
            effectText: (eff) => "+" + format(eff),
            unlocked() { return player.s.buyables[31].gte(1) },
        }),

        33: sb(33, {
            title: "Severity Exponent (SB33)",
            start: "e3.95e6", scale: "e500", exp: 2.2,
            base() {
                let b = player.points.add(10).max(10)
                let s = player.i.points.add(10).max(10)
                b = Decimal.pow(10, b.log10().pow(0.12)).pow(0.03).pow(s.log10().pow(0.005)).div(100)
                return b
            },
            effect: (base, x) => Decimal.mul(base, x).add(1),
            text: (base) => "Increase severity gain exponent by " + format(base) + " (based on cases and infectivity) and give free levels to all previous buyables",
            effectText: (eff) => "^" + format(eff),
            unlocked() { return player.s.buyables[31].gte(1) },
        }),
    },
    challenges: { // Order: 1x1,2x1,1x2,3x1,2x2,1x3,4x1,1x4,2x3,3x2,4x2,3x3,2x4,1x5,4x3,3x4,4x4,2x5,3x5,4x5
        rows: 2,
        cols: 2,
        11: {
            name: "Asymptomatic",
            currencyDisplayName: "cases",
            challengeDescription: function () {
                let c11 = "Symptoms and severity are useless. Cases gain is ^" + format(0.1) + "."
                if (inChallenge("s", 11)) c11 = c11 + " (In Challenge)"
                if (challengeCompletions("s", 11) == 5) c11 = c11 + " (Completed)"
                c11 = c11 + "<br>Completed:" + challengeCompletions("s", 11) + "/" + this.completionLimit
                return c11
            },
            goal() {
                const c = challengeCompletions("s", 11)
                if (c == 0) return LB_S11_G0;
                if (c == 1) return LB_S11_G1;
                if (c == 2) return LB_S11_G2;
                if (c == 3) return LB_S11_G3;
                if (c == 4) return LB_S11_G4;
            },
            completionLimit: 5,
            rewardDescription: "Cases boost severity gain.",
            rewardEffect() {
                const x = challengeCompletions("s", 11)
                let dil = Decimal.div(x, 50).add(0.38)
                let exp = LB_S_C11_EXP

                if (x >= 4) exp = Decimal.sub(0.6, Decimal.div(x, 11))
                if (x == 5) dil = dil.add(0.007)

                let eff = player.points.add(1).dilate(dil).pow(exp)
                return eff
            },
            rewardDisplay() { return "x" + format(tmp.s.challenges[11].rewardEffect) },
            unlocked() {
                return hasMilestone("d", 8)
            }
        },
        12: {
            name: "Unbuyable",
            currencyDisplayName: "cases",
            challengeDescription: function () {
                let c11 = "Symptom buyables are useless. Cases gain is ^" + format(0.01) + "."
                if (inChallenge("s", 12)) c11 = c11 + " (In Challenge)"
                if (challengeCompletions("s", 12) == 5) c11 = c11 + " (Completed)"
                c11 = c11 + "<br>Completed:" + challengeCompletions("s", 12) + "/" + this.completionLimit
                return c11
            },
            goal() {
                const c = challengeCompletions("s", 12)
                if (c == 0) return LB_S12_G0;
                if (c == 1) return LB_S12_G1;
                if (c == 2) return LB_S12_G2;
                if (c == 3) return LB_S12_G3;
                if (c == 4) return LB_S12_G4;
            },
            completionLimit: 5,
            rewardDescription: "Infectivity boosts death gain.",
            rewardEffect() {
                const x = challengeCompletions("s", 12)
                let exp = Decimal.div(x, 5).add(0.33)

                let eff = infPlusOneLog().pow(exp).div(100).add(1)
                return eff
            },
            rewardDisplay() { return "x" + format(tmp.s.challenges[12].rewardEffect) },
            unlocked() {
                return hasChallenge("s", 11)
            }
        },
        21: {
            name: "Row 3 Downgrade",
            currencyDisplayName: "cases",
            challengeDescription: function () {
                let c11 = "All upgrades in Row 3 layers are useless. Cases gain is ^" + format(0.03) + "."
                if (inChallenge("s", 21)) c11 = c11 + " (In Challenge)"
                if (challengeCompletions("s", 21) == 5) c11 = c11 + " (Completed)"
                c11 = c11 + "<br>Completed:" + challengeCompletions("s", 21) + "/" + this.completionLimit
                return c11
            },
            goal() {
                const c = challengeCompletions("s", 21)
                if (c == 0) return LB_S21_G0;
                if (c == 1) return LB_S21_G1;
                if (c == 2) return LB_S21_G2;
                if (c == 3) return LB_S21_G3;
                if (c == 4) return LB_S21_G4;
            },
            completionLimit: 5,
            rewardDescription: "Deaths boost 'Discoloration' (SU33).",
            rewardEffect() {
                const x = challengeCompletions("s", 21)
                let exp = Decimal.div(x, 15).add(0.07)

                let eff = deathsLog10().pow(exp)
                return eff
            },
            rewardDisplay() { return "x" + format(tmp.s.challenges[21].rewardEffect) },
            unlocked() {
                return hasChallenge("s", 12)
            }
        },
        22: {
            name: "Symptomless Symptoms",
            currencyDisplayName: "cases",
            challengeDescription: function () {
                let c11 = "'Asymptomatic' and 'Unbuyable' at once."
                if (inChallenge("s", 22)) c11 = c11 + " (In Challenge)"
                if (challengeCompletions("s", 22) == 5) c11 = c11 + " (Completed)"
                c11 = c11 + "<br>Completed:" + challengeCompletions("s", 22) + "/" + this.completionLimit
                return c11
            },
            goal() {
                const c = challengeCompletions("s", 22)
                if (c == 0) return LB_S22_G0;
                if (c == 1) return LB_S22_G1;
                if (c == 2) return LB_S22_G2;
                if (c == 3) return LB_S22_G3;
                if (c == 4) return LB_S22_G4;
            },
            countsAs: [11, 12],
            completionLimit: 5,
            rewardDescription() {
                let dis = "Severity reduces the recovery effect."
                if (hasUpgrade("d", 42)) dis = "Severity boosts severity gain."
                return dis
            },
            rewardEffect() {
                const x = challengeCompletions("s", 22)
                let exp = Decimal.div(x, -200).sub(0.02)
                if (hasUpgrade("d", 42)) exp = exp.neg()

                let eff = severityLog10().pow(exp)
                return eff
            },
            rewardDisplay() { return "^" + format(tmp.s.challenges[22].rewardEffect) },
            unlocked() {
                return hasChallenge("s", 21)
            }
        },
    }
});

// Shared constants so nothing allocates a new Decimal every tick
const DB_START_11 = new Decimal("e13900")
const DB_START_12 = new Decimal("e17000")
const DB_START_13 = new Decimal("e17000")
const DB_SCALE_13 = new Decimal(1.007)
const DB_DISTANT_13 = new Decimal(1e20)
const DB_SC_START_13 = new Decimal(2500)
const DB_EFF_CAP_13 = Decimal.pow(10, Decimal.pow(10, 1e21))
const DB_ORDER = [11, 12, 13]

function autoBuyDeathBuyables(diff) {
    // add other unlock conditions here (e.g. death layer)
    runTimedBuyables("d", diff, hasUpgrade("f", 25), DB_ORDER)
}

addLayer("d", {
    name: "deaths", // This is optional, only used in a few places, If absent it just uses the layer id.
    symbol: "D", // This appears on the layer's node. Default is the id with the first letter capitalized
    position: 2, // Horizontal position within a row. By default it uses the layer id and sorts in alphabetical order
    startData() {
        return {
            unlocked: false,
            auto: false,
            autos: false,
            points: decimalZero,
            best: decimalZero,
            total: decimalZero,
        }
    },
    color: "#d81d20",
    requires: Decimal.dNumberMax, // Can be a function that takes requirement increases into account
    resource: "deaths", // Name of prestige currency
    resourceSingular: "death",
    baseResource: "severity", // Name of resource prestige is based on
    baseAmount() { return player.s.severity }, // Get the current amount of baseResource
    type: "normal", // normal: cost to gain currency depends on amount gained. static: cost depends on how much you already have
    exponent: 0.0035, // Prestige currency exponent
    effect() {
        let eff = player.d.points.add(1).pow(5)
        if (eff.gte("eee3")) eff = eff.log10().pow("e997")
        return eff
    },
    effectDescription() {
        let desc = "which " + pluralizeWhole(player.d.points, "boosts ", "boost ", true) +
            " cases, VP, infectivity, and severity by " + layerText("h2", "d", format(tmp.d.effect))
        return desc
    },
    gainMult() { // Calculate the multiplier for main currency from bonuses
        if (inChallenge("f", 31)) return decimalZero
        let mult = buyableEffect("d", 12).mul(tmp.f.effect[1])
        if (hasUpgrade("d", 12)) mult = mult.mul(upgradeEffect("d", 12))
        if (hasUpgrade("d", 22)) mult = mult.mul(upgradeEffect("d", 22))
        if (hasUpgrade("d", 24)) mult = mult.mul(upgradeEffect("d", 24))
        if (hasUpgrade("f", 23)) mult = mult.mul(upgradeEffect("f", 23))
        if (hasUpgrade("f", 45)) mult = mult.mul(upgradeEffect("f", 45))
        if (hasAchievement("a", 43)) mult = mult.mul(2)
        if (hasAchievement("a", 44)) mult = mult.mul(2)
        if (hasAchievement("a", 52)) mult = mult.mul(tmp.a.effect)
        if (hasChallenge("s", 12)) mult = mult.mul(tmp.s.challenges[12].rewardEffect)
        return mult
    },
    gainExp() { // Calculate the exponent on main currency from bonuses
        return decimalOne
    },
    row: 2, // Row the layer is in on the tree (0 is the first row)
    branches: ["i", "r", "s"],
    hotkeys: [
        { key: "d", description: "D: Reset for deaths", onPress() { if (canReset(this.layer)) doReset(this.layer) } },
    ],
    doReset(resettingLayer) {
        let keep = [];
        if (resettingLayer === "f") {
            if (hasMilestone("f", 1)) keep.push("autos")
            else player.d.milestones = player.d.milestones.filter(x => x < 5)
            if (hasMilestone("f", 0)) {
                keep.push("milestones")
                keep.push("auto")
            }
            if (hasMilestone("f", 2)) keep.push("upgrades")
        }
        if (hasMilestone("a", 1)) {
            keep.push("upgrades")
            keep.push("milestones")
            keep.push("auto")
            keep.push("autos")
        }
        if (layers[resettingLayer].row > this.row) layerDataReset(this.layer, keep)
    },
    canReset() { return !hasMilestone("d", 10) },
    passiveGeneration() { return hasMilestone("d", 10) ? 0.01 : 0 },
    layerShown() {
        let shown = hasUpgrade("s", 33)
        if (player.d.unlocked) shown = true
        return shown// && player.uv.tree == "normal"
    },
    bulk() {
        if (hasUpgrade("in", 15)) return Decimal.dLayerMax
        let buymult = new Decimal(100)
        if (hasAchievement("a", 53)) buymult = buymult.mul(5)
        if (hasMilestone("f", 7)) buymult = buymult.mul(100)
        if (hasUpgrade("f", 73)) buymult = buymult.mul(1e3)
        if (hasUpgrade("f", 123)) buymult = buymult.pow(2)
        if (hasUpgrade("f", 143)) buymult = buymult.pow(10)
        return buymult
    },
    autoBuySpeed() {
        let speed = 1
        if (hasMilestone("a", 1)) speed *= 2
        if (hasAchievement("a", 53)) speed *= 2
        if (hasUpgrade("f", 73)) speed *= 2
        return speed
    },
    update(diff) {
        autoBuyDeathBuyables(diff)
    },
    tabFormat: {
        "Main": {
            content: [
                function () { if (player.tab == "d") return "main-display" },
                function () { if (!hasMilestone("d", 10)) return "prestige-button" },
                function () { if (player.tab == "d") return "resource-display" },
                "blank",
                ["display-text",
                    "Deaths reset all previous progress.",
                ],
                "upgrades"
            ]
        },
        "Milestones": {
            content: [
                function () { if (player.tab == "d") return "main-display" },
                function () { if (!hasMilestone("d", 10)) return "prestige-button" },
                function () { if (player.tab == "d") return "resource-display" },
                "blank",
                ["display-text",
                    "Deaths reset all previous progress.",
                ],
                "milestones"
            ],
        },
        "Buyables": {
            content: [
                function () { if (player.tab == "d") return "main-display" },
                function () { if (!hasMilestone("d", 10)) return "prestige-button" },
                function () { if (player.tab == "d") return "resource-display" },
                "blank",
                ["display-text",
                    "Death buyables give free levels to the Symptom buyable in the same position (row, column).",
                ],
                "buyables"
            ],
            unlocked() { return hasMilestone("f", 4) }
        },
    },
    milestones: {
        0: {
            requirementDescription: () => formatWhole(1) + " total death",
            effectDescription: "Keep uncoater/symptom milestones on reset.",
            done() { return player.d.total.gte(1) }
        },
        1: {
            requirementDescription: () => formatWhole(2) + " total deaths",
            effectDescription: "You can buy max uncoaters.",
            done() { return player.d.total.gte(2) }
        },
        2: {
            requirementDescription: () => formatWhole(3) + " total deaths",
            effectDescription: "Autobuy uncoaters and unlock upgrades.",
            toggles: [["d", "auto"]],
            done() { return player.d.total.gte(3) }
        },
        3: {
            requirementDescription: () => formatWhole(4) + " total deaths",
            effectDescription: "Keep uncoater challenge completions.",
            done() { return player.d.total.gte(4) }
        },
        4: {
            requirementDescription: () => formatWhole(6) + " total deaths",
            effectDescription: () => "'Smell Loss' (SU31) buys " + formatWhole(10) + " times more and buyables cost nothing.",
            done() { return player.d.total.gte(6) }
        },
        5: {
            requirementDescription: () => formatWhole(24) + " total deaths",
            effectDescription: "Uncoaters reset nothing.",
            done() { return player.d.total.gte(24) }
        },
        6: {
            requirementDescription: () => formatWhole(48) + " total deaths",
            effectDescription: "Keep previous upgrades on reset.",
            done() { return player.d.total.gte(48) }
        },
        7: {
            requirementDescription: () => formatWhole(96) + " total deaths",
            effectDescription: "Autobuy symptoms.",
            toggles: [["d", "autos"]],
            done() { return player.d.total.gte(96) }
        },
        8: {
            requirementDescription: () => formatWhole(2 ** 20) + " total deaths",
            effectDescription: "Unlock symptom challenges.",
            done() { return player.d.total.gte(2 ** 20) }
        },
        9: {
            requirementDescription: () => formatWhole(2 ** 32) + " total deaths",
            effectDescription: () => "Symptoms reset nothing and 'Smell Loss' (SU31) buys " + formatWhole(2) + " times more often.",
            done() { return player.d.total.gte(2 ** 32) }
        },
        10: {
            requirementDescription: () => formatWhole(Decimal.dNumberMax) + " total deaths",
            effectDescription: () => "Gain " + format(displayRate(1)) + "% of death gain per second and disable prestige.",
            done() { return player.d.total.gte(Decimal.dNumberMax) }
        },
    },
    upgrades: {
        rows: 4,
        cols: 4,
        11: {
            title: "Deadly (DU11)",
            description: "Deaths boost symptom base.",
            cost: decimalTwo,
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                let exp = decimalOne
                if (hasUpgrade("s", 52)) exp = exp.mul(upgradeEffect("s", 52))
                return deathsLog10().pow(4.5).add(1).pow(exp)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("d", 11))
            },
            unlocked() { return hasMilestone("d", 2) }
        },
        12: {
            title: "Fatal (DU12)",
            description: "Cases boost death gain.",
            cost: new Decimal(5),
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                let exp = decimalOne
                if (hasUpgrade("d", 33)) exp = exp.mul(upgradeEffect("d", 33))
                if (hasUpgrade("f", 31)) exp = exp.mul(upgradeEffect("f", 31))
                let eff = casesLog1().pow(0.1).add(1).pow(exp)

                if (eff.gte(SC_EE3E20)) eff = eff.div(SC_EE3E20).log10().log10().pow(0.95).pow10().pow10().mul(SC_EE3E20)
                if (eff.gte(SC_EEE32)) eff = eff.div(SC_EEE32).log10().log10().pow(0.9).pow10().pow10().mul(SC_EEE32)
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("d", 12))
            },
            unlocked() { return hasUpgrade("d", 11) }
        },
        13: {
            title: "Lethal (DU13)",
            description: "Deaths boost SB12 base.",
            cost: new Decimal(20),
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                let eff = player.d.points.add(1).pow(20)
                if (eff.gte(SC_EEE20)) eff = eff.div(SC_EEE20).log10().log10().pow(0.95).pow10().pow10().mul(SC_EEE20)
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("d", 13))
            },
            unlocked() { return hasUpgrade("d", 12) }
        },
        14: {
            title: "Blood Transmission (DU14)",
            description: "Deaths boost VU13.",
            cost: new Decimal(30),
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                let eff = deathsDoubleLog().pow(4)
                if (eff.gte(10)) eff = eff.div(10).pow(0.3).mul(10)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("d", 14)
                return "^" + format(eff) + (eff.gte(10) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("d", 13) }
        },
        21: {
            title: "Dangerous (DU21)",
            description: "Deaths boost uncoater first effect base.",
            cost: new Decimal(75),
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                let eff = player.d.points.add(1).pow(30)
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("d", 21))
            },
            unlocked() { return hasUpgrade("d", 14) }
        },
        22: {
            title: "Mortal (DU22)",
            description: "Double death gain per death upgrade bought.",
            cost: new Decimal(150),
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                let eff = Decimal.pow(2, player.d.upgrades.length)
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("d", 22))
            },
            unlocked() { return hasUpgrade("d", 21) }
        },
        23: {
            title: "Kill (DU23)",
            description() { return "SU31 buys " + formatWhole(2) + " times more." },
            cost: new Decimal(3e5),
            unlocked() { return hasUpgrade("d", 21) }
        },
        24: {
            title: "Dying (DU24)",
            description: "Severity boosts death gain.",
            cost: new Decimal(1e8),
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                let eff = severityLog10().pow(0.5)
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("d", 24))
            },
            unlocked() { return hasUpgrade("d", 23) }
        },
        31: {
            title: "Pass Away (DU31)",
            description() {
                let dis = "Deaths reduce recovery effect."
                if (hasUpgrade("d", 42)) dis = "Deaths boost severity gain."
                return dis
            },
            cost: new Decimal(5e13),
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                let eff = deathsLog10().pow(-0.12)
                if (hasUpgrade("d", 42)) eff = eff.pow(-1)
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("d", 31))
            },
            unlocked() { return hasUpgrade("d", 24) }
        },
        32: {
            title: "Perish (DU32)",
            description() {
                let dis = "Cases reduce recovery effect"
                if (hasUpgrade("d", 42)) dis = "Cases boost severity gain"
                dis += " and SU31 buys " + formatWhole(5) + " times more."
                return dis
            },
            cost: new Decimal(1e27),
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                let eff = casesLog10().pow(-0.018)
                if (hasUpgrade("d", 42)) eff = eff.pow(-1)
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("d", 32))
            },
            unlocked() { return hasUpgrade("d", 31) }
        },
        33: {
            title: "Expire (DU33)",
            description() { return "Virus points boost DU12, and SU31 buys " + formatWhole(2) + " times more and faster." },
            cost: new Decimal(1e46),
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                let eff = vPointsLog10().pow(0.1)
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("d", 33))
            },
            unlocked() { return hasUpgrade("d", 32) }
        },
        34: {
            title: "Decease (DU34)",
            description() { return "Bought death upgrades boost SU12 (" + formatWhole(2) + " eff. upgs per DU) and unlock more symptom upgrades." },
            cost: new Decimal(1e164),
            unlocked() { return hasUpgrade("d", 33) }
        },
        41: {
            title: "Demise (DU41)",
            description: "Deaths make symptom scaling start later",
            cost: new Decimal("e2089"),
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                let eff = deathsLog10().pow(0.3).sub(1)
                if (eff.gte(5e3)) eff = eff.div(5e3).pow(0.5).mul(5e3)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("d", 41)
                return "+" + format(eff) + (eff.gte(5e3) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("s", 55) }
        },
        42: {
            title: "Murder (DU42)",
            description: "Stop gaining recoveries and upgrades that reduce recovery effect boost severity gain.",
            cost: new Decimal("e2208"),
            unlocked() { return hasUpgrade("d", 41) }
        },
        43: {
            title: "Slain (DU43)",
            description: "Deaths boost cases gain.",
            cost: new Decimal("2e9100"),
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                let eff = deathsLog10().pow(0.025)
                if (eff.gte("ee57")) eff = eff.div("ee57").log10().pow(0.85).pow10().mul("ee57")
                if (eff.gte("eee21")) eff = eff.log10().log10().div(10).pow(5e19).pow10()
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("d", 43)
                return "^" + format(eff) + (eff.gte("ee57") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("d", 42) }
        },
        44: {
            title: "Slaughter (DU44)",
            description: "Deaths boost severity gain exponent.",
            cost: new Decimal("8e9291"),
            effect() {
                if (inChallenge("s", 21)) return decimalOne
                let eff = deathsLog10().pow(0.015)
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("d", 44))
            },
            unlocked() { return hasUpgrade("d", 43) }
        },
    },
    buyables: {
        rows: 3,
        cols: 3,
        11: makeBuyable("d", 11, {
            title: "Severity Gain (DB11)",
            start: DB_START_11, scale: 3, exp: 1.5,
            free: () => hasMilestone("f", 5),
            base() { return player.d.points.add(10).max(10).log10().pow(100) },
            text: (base) => "Multiply severity gain by " + format(base) + " after softcap (based on deaths).",
            effectText: (eff) => "x" + format(eff),
            unlocked() { return hasMilestone("f", 4) },
        }),

        12: makeBuyable("d", 12, {
            title: "Death Gain (DB12)",
            start: DB_START_12, scale: 10, exp: 1.5,
            free: () => hasMilestone("f", 5),
            base() { return player.f.points.add(10).max(10).log10().pow(3) },
            text: (base) => "Multiply death gain by " + format(base) + " (based on fatality).",
            effectText: (eff) => "x" + format(eff),
            unlocked() { return player.d.buyables[11].gte(1) },
        }),

        13: makeBuyable("d", 13, {
            title() {
                return (player.d.buyables[13].gte(tmp.d.buyables[13].distant) ? "Distant " : "") + "Cases Boost (DB13)"
            },
            // other code reads these from tmp.d.buyables[13]
            members: {
                distant() {
                    let d = DB_DISTANT_13
                    //if (hasUpgrade("in", 191)) d = d.mul(upgradeEffect("in", 191))
                    //if (hasUpgrade("in", 203)) d = d.mul(upgradeEffect("in", 203))
                    //if (hasUpgrade("in", 213)) d = d.mul(upgradeEffect("in", 213))
                    //if (hasUpgrade("in", 234)) d = d.mul(upgradeEffect("in", 234))
                    //if (hasUpgrade("in", 241)) d = d.mul(tmp.in.upgrades[241].effect)
                    return d
                },
                scStart() {
                    let sc = DB_SC_START_13.add(tmp.in.infPowerEff[1])
                    if (hasUpgrade("f", 174)) sc = sc.add(upgradeEffect("f", 174))
                    if (hasUpgrade("f", 175)) sc = sc.add(upgradeEffect("f", 175))
                    return sc
                },
            },
            free: () => hasMilestone("f", 5),
            scale() {
                return hasUpgrade("f", 142) ? DB_SCALE_13.div(upgradeEffect("f", 142)) : DB_SCALE_13
            },
            // custom cost: levels past "distant" cost much more
            cost(x, scale) {
                const d = tmp.d.buyables[13].distant
                if (x.gte(d)) x = x.div(d).pow(2.5).mul(d)
                return Decimal.pow(10, Decimal.pow(scale, x).mul(1000)).mul(DB_START_13).floor()
            },
            costDeps() { return [tmp.d.buyables[13].distant] },
            // inverse of the cost above (used by buy max):  log_scale(log10(budget / start) / 1000) = x
            reach(budget, scale) {
                let x = Decimal.log10(budget.div(DB_START_13).log10().div(1000)).div(Decimal.log10(scale))
                const d = tmp.d.buyables[13].distant
                if (x.gte(d)) x = x.div(d).pow(0.4).mul(d)
                return x
            },
            base() {
                let base = player.points.add(10).max(10)
                base = base.log10().add(10).max(10)
                base = base.log10().add(10).max(10)
                base = base.log10().pow(0.004)
                if (hasUpgrade("f", 141)) base = base.add(upgradeEffect("f", 141))
                if (hasUpgrade("f", 152)) base = base.add(upgradeEffect("f", 152))
                if (hasUpgrade("in", 15)) base = base.add(upgradeEffect("in", 15))
                //if (hasUpgrade("in", 93)) base = base.add(upgradeEffect("in", 93))
                if (hasChallenge("in", 11)) base = base.add(challengeEffect("in", 11))
                return base//.mul(tmp.in.buyables[63].effect)
            },
            extra() {
                let extra = decimalZero
                if (hasUpgrade("f", 71)) extra = extra.add(upgradeEffect("f", 71))
                if (hasUpgrade("f", 123)) extra = extra.add(upgradeEffect("f", 123))
                return extra
            },
            effect(base, x, t) {
                if (inChallenge("in", 11) || player.in.inQuarantine) return decimalOne
                let eff = Decimal.pow(base, x)
                if (x.gte(t.scStart)) eff = Decimal.pow(base, x.mul(t.scStart).pow(0.5))
                if (eff.gte(DB_EFF_CAP_13)) eff = eff.log10().log10().div(10).pow(5e19).pow10()
                return eff
            },
            text: (base) => "Raise cases gain to " + format(base) + " (based on cases).",
            effectText: (eff, t) => "^" + format(eff) + (t.total.gte(t.scStart) ? " (softcapped)" : ""),
            unlocked() { return player.d.buyables[12].gte(1) },
        }),
    },
});


const F_DIM_IDS = [11, 12, 13, 14, 21, 22, 23, 24]   // Fatality Dimensions 1-8
const C_DIM_IDS = [71, 72, 73, 74, 81, 82, 83, 84]   // Casualty Dimensions 1-8

// Dimension i adds to dimension i-1; returns what dimension 1 makes per second
function produceDims(ids, diff) {
    const f = player.f, t = tmp.f.buyables
    for (let i = ids.length - 1; i >= 1; i--) {
        const g = t[ids[i]]?.gain
        if (!g || g.lte(0)) continue
        f.buyables[ids[i - 1]] = f.buyables[ids[i - 1]].add(g.mul(diff))
    }
    return t[ids[0]]?.gain ?? decimalZero
}

// order matters: each buy uses up fatality, so earlier ids get first pick (same order as before)
const F_MAX_ALL_IDS = [11, 12, 13, 14, 21, 22, 23, 24, 31]

function fatalityMaxAll() {
    const t = tmp.f.buyables, b = layers.f.buyables
    for (let i = 0; i < F_MAX_ALL_IDS.length; i++) {
        const id = F_MAX_ALL_IDS[i]
        const bt = t[id]
        if (!bt || !bt.unlocked || !bt.canAfford) continue   // locked, blocked or can't afford even one level
        b[id].buyMax()
    }
}

function casualtyMaxAll() {
    const t = tmp.f.buyables, b = layers.f.buyables
    for (let i = 0; i < C_DIM_IDS.length; i++) {
        const id = C_DIM_IDS[i]
        const bt = t[id]
        if (!bt || !bt.unlocked || !bt.canAfford) continue   // locked, blocked or can't afford even one level
        b[id].buyMax()
    }
}

function fatalitySacEffect(value) {
    let eff = value.max(1).pow(
        hasChallenge("f", 32) ? 0.075 : 0.025
    );

    if (eff.gte("ee8")) {
        eff = eff.div("ee8").pow(0.2).mul("ee8");
    }

    return eff;
}

// Display, affordability and the temp pass all request the current sacrifice.
// Each challenge state has its own entry so a completion cannot reuse the old exponent.
const baseSacrifice = makeDecimalMemo(() => player.f.sac, x => fatalitySacEffect(x.add(1)))
const boostedSacrifice = makeDecimalMemo(() => player.f.sac, x => fatalitySacEffect(x.add(1)))

let fLastChal = null    // challenge that was active on the previous tick

// only completable if it's active, the goal is reached, and it isn't already at its completion limit
function fCompletable(chal) {
    return chal && canCompleteChallenge("f", chal) &&
        player.f.challenges[chal] < tmp.f.challenges[chal].completionLimit
}

// Finishing a challenge that is already completed doesn't run onComplete in the engine,
// so give the casualty (and reset) here
const fOrigCompleteChallenge = completeChallenge
completeChallenge = function (layer, x) {
    if (layer === "f") {
        const chal = player.f.activeChallenge
        if (chal && canCompleteChallenge("f", chal) && !fCompletable(chal)) fCasualtyGain()
    }
    return fOrigCompleteChallenge.apply(this, arguments)
}

// gain and reset time as of the last tick, i.e. what the button shows (the engine resets layers before onEnter runs)
const fSnap = { gain: decimalZero, time: 0 }
let fSnapUse = false

function fCasualtyGain(chal = false) {
    if (hasMilestone("f", 18) && !chal) return
    const t = tmp.f.clickables[12]
    if (player.f.points.gte(t.req)) {
        const gain = fSnapUse ? fSnap.gain : t.gain
        const time = fSnapUse ? fSnap.time : player.f.resetTime
        const rate = time > 0 ? gain.div(time) : decimalZero
        player.f.casualty = player.f.casualty.add(gain)
        player.f.casualtyTotal = player.f.casualtyTotal.add(gain)
        player.f.cpm = player.f.cpm.max(rate)
    }
    casualtyReset()
}

function fChallengeEnter() {
    fSnapUse = true
    try {
        const cur = player.f.activeChallenge, prev = fLastChal
        if (prev && prev != cur) {
            player.f.activeChallenge = prev
            if (fCompletable(prev)) {
                completeChallenge("f")
                player.f.activeChallenge = cur
                return
            }
            player.f.activeChallenge = cur
        }
        fCasualtyGain(true)
    } finally { fSnapUse = false }
}

const CVB_IDS = [101, 102, 103]
let cvbTimer = 0

function autoBuyCVBuyables(diff) {
    if (!hasUpgrade("f", 187)) { cvbTimer = 0; return }
    cvbTimer = diff.mul(tmp.f.autoBuySpeed).add(cvbTimer)
    if (cvbTimer.lt(1)) return
    const ticks = cvbTimer.floor()
    cvbTimer = cvbTimer.sub(ticks)
    const max = Decimal.mul(tmp.f.bulk, ticks)            // offline time is handled in one pass
    for (let i = 0; i < CVB_IDS.length; i++) {
        const id = CVB_IDS[i]
        if (tmp.f.buyables[id].unlocked && tmp.f.buyables[id].canAfford) layers.f.buyables[id].buyMax(max)
    }
}

addLayer("f", {
    name: "fatality", // This is optional, only used in a few places, If absent it just uses the layer id.
    symbol: "F", // This appears on the layer's node. Default is the id with the first letter capitalized
    position: 1, // Horizontal position within a row. By default it uses the layer id and sorts in alphabetical order
    startData() {
        return {
            unlocked: false,
            points: decimalZero,
            best: decimalZero,
            total: decimalZero,
            fPower: decimalZero, // Fatality Power
            cPower: decimalZero, // Casualty Power
            casuals: decimalOne,
            rt: decimalZero,
            rtimes: decimalZero,
            casualty: decimalZero,
            casualtyTotal: decimalZero,
            virus: decimalZero,
            cpm: decimalZero,
            sac: decimalZero,
            resetTime: 0,
            fMultBought: decimalZero,
            fDimsBought: Array(8).fill(decimalZero), // Fatality Dimensions
            cDimsBought: Array(8).fill(decimalZero), // Casualty Dimensions
            fDimAuto: Array(8).fill(false), // Fatality Dimensions auto
            crbauto: false,
            rbauto: false,
            iauto: false,
            rmultauto: false,
            cmultauto: false,
            cdauto: false,
            cboosts: decimalZero,
        }
    },
    color: "#f53d63",
    nodeStyle() {
        return {
            "background": (player.f.unlocked || canReset("f")) ? "radial-gradient(#d5a776, #f53d63)" : "#bf8f8f",
        }
    },
    componentStyles: {
        "prestige-button"() { return { "background": canReset("f") ? "radial-gradient(#d5a776, #f53d63)" : "#bf8f8f" } },
    },
    requires: new Decimal("e10448"), // Can be a function that takes requirement increases into account
    resource: "fatality", // Name of prestige currency
    baseResource: "deaths", // Name of resource prestige is based on
    baseResourceSingular: "death",
    baseAmount() { return player.d.points }, // Get the current amount of baseResource
    type: "custom", // normal: cost to gain currency depends on amount gained. static: cost depends on how much you already have
    exponent: 0.3, // Prestige currency exponent
    getResetGain() {
        let f = tmp.f.baseAmount
        if (inChallenge("f", 31)) f = LB_F_RESET_C31
        if (f.lt(tmp.f.requires)) return decimalZero
        let gain = f.div(tmp.f.requires).mul(10).log10().pow(tmp.f.exponent).pow(tmp.f.gainExp).mul(tmp.f.gainMult).pow(tmp.f.gainExp2).dilate(tmp.f.gainDil)
        return gain.floor()
    },
    getNextAt() {
        let next = tmp.f.getResetGain.add(1).max(1)
        if (next.gte(tmp.f.softcap)) next = next.div(tmp.f.softcap.pow(decimalOne.sub(tmp.f.softcapPower))).pow(decimalOne.div(tmp.f.softcapPower))
        next = Decimal.pow(10, (next.dilate(tmp.f.gainDil.recip()).root(tmp.f.gainExp2).div(tmp.f.gainMult).root(tmp.f.exponent).root(tmp.f.gainExp))).mul(tmp.f.requires).div(10).max(tmp.f.requires)
        return next;
    },
    prestigeButtonText() {
        let text = `${player.f.points.lt(1e3) ? (tmp.f.resetDescription !== undefined ? tmp.f.resetDescription : "Reset for ") : ""}+<b>${formatWhole(tmp.f.resetGain)}</b> ${tmp.f.resource} ${tmp.f.getResetGain.lt(100) && player.f.points.lt(1e3) ? `<br><br>Next at ${(tmp.f.roundUpCost ? formatWhole(tmp.f.nextAt) : format(tmp.f.nextAt))} ${tmp.f.baseResource}` : ""}` + "<br>"
        const gain = displayMeasuredRate(tmp.f.getResetGain.div(player.f.resetTime))
        if (gain.gte(10)) text += format(gain) + "/s"
        else text += format(gain.mul(60)) + "/min"
        return text
    },
    canReset() {
        return !hasMilestone("f", 8) && tmp.f.baseAmount.gte(tmp.f.requires);
    },
    prestigeNotify() {
        return !hasMilestone("f", 8) && tmp.f.baseAmount.gte(tmp.f.requires) && tmp.f.getResetGain.gte(player.f.points.div(10))
    },
    effect() {
        let x = player.f.best.add(1)
        let exp = LB_F_EFF_EXP
        let exp2 = decimalTwo
        if (hasUpgrade("f", 15)) exp = exp.mul(upgradeEffect("f", 15))
        if (hasUpgrade("f", 124)) {
            exp = exp.mul(upgradeEffect("f", 124))
            exp2 = exp2.mul(upgradeEffect("f", 124))
        }

        let eff = x.pow(x.log10().add(1).pow(1.7)).pow(exp)
        if (eff.gte(LB_E2E8)) eff = Decimal.pow(10, eff.div(LB_E2E8).log10().pow(0.85)).mul(LB_E2E8)

        let eff2 = x.pow(x.log10().add(1).pow(1.2)).pow(exp2)
        return [eff, eff2]
    },
    effectDescription() {
        const eff0 = tmp.f.effect[0]
        let desc = "which boosts cases, VP, infectivity, and severity by " + layerText("h2", "f", format(eff0))
        if (eff0.gte("e2e8")) desc += " (softcapped)"
        desc += " and death gain by " + layerText("h2", "f", format(tmp.f.effect[1]))
        desc += " (based on best)."
        return desc
    },
    fPowerEff() {
        if (inChallenge("f", 52)) return decimalOne
        let exp = LB_F_POW_EXP
        if (hasUpgrade("f", 62)) exp = exp.mul(upgradeEffect("f", 62))
        if (hasUpgrade("f", 161)) exp = exp.mul(upgradeEffect("f", 161))
        if (hasUpgrade("in", 144)) exp = exp.mul(upgradeEffect("in", 144))
        let eff = player.f.fPower.add(1).pow(exp)

        if (eff.gte(LB_EE8)) eff = Decimal.pow(10, eff.div(LB_EE8).log10().pow(0.8)).mul(LB_EE8)
        if (eff.gte(LB_E5E10)) eff = hasUpgrade("in", 141) ? Decimal.pow(10, eff.div(LB_E5E10).log10().pow(0.93)).mul(LB_E5E10) : eff.log10().div(5).pow(5e9)
        if (eff.gte(LB_EE66)) eff = Decimal.pow(10, eff.div(LB_EE66).log10().pow(0.66)).mul(LB_EE66)
        return eff
    },
    fPowerEffDesc() {
        const eff = tmp.f.fPowerEff
        let desc = "You have " + layerText("h2", "f", format(player.f.fPower)) + " fatality power, which boosts fatality gain by " + layerText("h2", "f", format(eff))
        if (eff.gte("ee8")) desc += " (softcapped)"
        return desc
    },
    cPowerEff() {
        let dil = LB_C_POW_DIL
        //if (hasUpgrade("Up", 73)) dil = new Decimal(8/9)
        let exp = LB_C_POW_EXP
        if (hasChallenge("f", 42)) exp = exp.mul(1.5)
        if (hasChallenge("f", 62)) exp = exp.mul(challengeEffect("f", 62))
        if (hasUpgrade("f", 167)) exp = exp.mul(upgradeEffect("f", 167))
        let eff = player.f.cPower.add(1).pow(exp)

        if (eff.gte(LB_E2E9)) eff = Decimal.pow(10, eff.div(LB_E2E9).log10().pow(dil)).mul(LB_E2E9)
        if (false /*inChallenge("ct", 32)*/) {
            if (eff.gte("ee24")) eff = Decimal.pow(10, eff.div("ee24").log10().pow(0.9)).mul("ee24")
            if (eff.gte("ee30")) eff = eff.log10().div(1e30).pow(0.8).mul(1e30).pow10()
            if (eff.gte("ee36")) eff = eff.log10().div(1e36).pow(0.75).mul(1e36).pow10()
        }
        return eff
    },
    cPowerEffDesc() {
        const eff = tmp.f.cPowerEff
        let desc = "You have " + colorText("h2", "#3d2963", format(player.f.cPower)) + " casualty power, which boosts Fatality Dimensions by " + colorText("h2", "#3d2963", format(eff))
        if (eff.gte("e2e9")) desc += " (softcapped)"
        return desc
    },
    cGainDesc() {
        const eff = displayRate(tmp.f.clickables[12].gain.div(100))
        let desc = "You are gaining " + colorText("h2", "#3d2963", format(eff)) + " casualty per second"
        return desc
    },
    casualsEff() {
        let eff = player.f.casuals.max(1).log10().add(1).pow(30)
        if (eff.gte(1e30)) eff = eff.div(1e30).pow(0.2).mul(1e30)
        if (hasUpgrade("f", 181)) eff = eff.add(player.f.casuals.max(1).pow(20))
        /*
    if (hasUpgrade("Up",72)) eff = eff.pow(tmp.Up.upgrades[72].effect)
    if (hasUpgrade("Us",42)) eff = eff.max(10).log10().pow(0.02)
    if (hasUpgrade("Us",101)) {
        eff = eff.max(10).log10().max(10).log10().pow(0.02)
        if (eff.gte(3)) eff = eff.add(7).log10().pow(0.5).pow10().add(2).div(4)
        if (eff.gte(1e11)) eff = eff.log10().div(11).pow(0.4).mul(11).pow10()
    }*/
        return eff
    },
    casVirGain() {
        let exp = decimalTwo
        if (hasUpgrade("f", 163)) exp = exp.add(1).max(1)
        if (hasUpgrade("f", 164)) exp = exp.add(upgradeEffect("f", 164))
        if (hasUpgrade("f", 165)) exp = exp.add(upgradeEffect("f", 165))
        if (hasUpgrade("f", 166)) exp = exp.add(upgradeEffect("f", 166))
        exp = exp.add(tmp.f.buyables[102].effect)

        let gain = player.f.casualty.div(LB_EE4).add(1).max(1).log10().pow(exp).div(10000)
        if (hasUpgrade("f", 155)) gain = gain.mul(upgradeEffect("f", 155))
        if (hasUpgrade("f", 157)) gain = gain.mul(upgradeEffect("f", 157)[0])
        if (hasUpgrade("f", 162)) gain = gain.mul(upgradeEffect("f", 162))
        if (hasUpgrade("f", 176)) gain = gain.mul(1.5)
        if (hasUpgrade("f", 181)) gain = gain.mul(upgradeEffect("f", 181))
        if (hasUpgrade("in", 12)) gain = gain.mul(upgradeEffect("in", 12))
        if (hasUpgrade("in", 125)) gain = gain.mul(upgradeEffect("in", 125))
        gain = gain.mul(tmp.f.buyables[101].effect)
        return gain
    },
    casualsEffDesc() {
        const eff = tmp.f.casualsEff
        const cas = pluralize(player.f.casuals, "casual", "casuals", true)
        let desc = "You have " + colorText("h2", "#3d2963", format(player.f.casuals)) + " " + cas + ", which boosts Casualty Dimensions by " + colorText("h2", "#3d2963", format(eff))
        return desc
    },
    casVirEffText() {
        const gain = tmp.f.casVirGain
        const cas = pluralize(player.f.virus, "virus", "viruses", true)
        let desc = "You have " + colorText("h2", "#3d2963", format(player.f.virus)) + " casual " + cas +
            " (" + colorText("h2", "#3d2963", format(displayRate(gain))) + "/s), with a limit of " + colorText("h2", "#3d2963", format(gain.mul(60))) + " casual " + pluralize(gain.mul(60), "virus", "viruses", true) +
            " (1 minute of casual virus gain)"
        return desc
    },
    int() {
        let int = LB_F_INT
        //if (hasUpgrade("in", 155)) int = int.mul(upgradeEffect("in", 155))
        return int
    },
    gainMult() { // Calculate the multiplier for main currency from bonuses
        let mult = tmp.f.fPowerEff
        if (hasUpgrade("f", 12)) mult = mult.mul(upgradeEffect("f", 12))
        if (hasUpgrade("f", 14)) mult = mult.mul(upgradeEffect("f", 14))
        if (hasUpgrade("f", 22)) mult = mult.mul(upgradeEffect("f", 22))
        if (hasUpgrade("f", 24)) mult = mult.mul(upgradeEffect("f", 24))
        return mult
    },
    gainExp() { // Calculate the exponent on main currency from bonuses
        let exp = decimalOne
        if (hasUpgrade("f", 25)) exp = exp.add(1)
        if (hasUpgrade("f", 32)) exp = exp.add(upgradeEffect("f", 32))
        if (hasUpgrade("f", 42)) exp = exp.add(upgradeEffect("f", 42))
        if (hasUpgrade("f", 51)) exp = exp.add(upgradeEffect("f", 51))
        return exp
    },
    gainExp2() {
        let exp = decimalOne
        if (inChallenge("f", 42)) exp = exp.mul(0.1)
        if (hasChallenge("f", 42)) exp = exp.mul(1.05)
        if (hasChallenge("f", 52)) exp = exp.mul(1.05)
        if (hasUpgrade("f", 171)) exp = exp.mul(upgradeEffect("f", 171))
        return exp
    },
    gainDil() {
        let exp = decimalOne
        if (inChallenge("f", 51)) exp = exp.mul(0.75)
        return exp
    },
    multPerFD() {
        if (inChallenge("f", 12)) return decimalOne
        let mult = decimalTwo
        if (hasUpgrade("f", 53)) mult = mult.add(upgradeEffect("f", 53))
        if (hasUpgrade("f", 82)) mult = mult.add(0.3)
        return mult
    },
    multPerFDDesc() {
        const eff = tmp.f.multPerFD
        let desc = "Multiplier per Fatality Dimension: " + layerText("h2", "f", format(eff))
        return desc
    },
    multPerCD() {
        return LB_C_MULT_PER
    },
    cmultExp() {
        let exp = decimalOne
        //if (hasMilestone("Up", 17)) exp = exp.mul(tmp.Up.milestones[17].effect)
        return exp
    },
    fDimMult() {
        if (inChallenge("f", 61)) return buyableEffect("f", 32)
        if (inChallenge("f", 62)) return tmp.f.cPowerEff
        let mult = buyableEffect("f", 31).mul(buyableEffect("f", 32)).mul(tmp.f.cPowerEff)
        if (hasUpgrade("f", 35)) mult = mult.mul(upgradeEffect("f", 35))
        if (hasUpgrade("f", 41)) mult = mult.mul(upgradeEffect("f", 41))
        if (hasUpgrade("f", 52)) mult = mult.mul(upgradeEffect("f", 52))
        if (hasUpgrade("f", 55)) mult = mult.mul(upgradeEffect("f", 55))
        if (hasUpgrade("f", 61)) mult = mult.mul(upgradeEffect("f", 61))
        if (hasUpgrade("f", 81)) mult = mult.mul(upgradeEffect("f", 81))
        if (hasUpgrade("f", 103)) mult = mult.mul(upgradeEffect("f", 103))
        if (hasAchievement("a", 54)) mult = mult.mul(2)
        if (hasAchievement("a", 65)) mult = mult.mul(tmp.a.effect)
        return mult
    },
    cDimMult() {
        let mult = tmp.f.casualsEff
        if (hasUpgrade("f", 153)) mult = mult.mul(upgradeEffect("f", 153))
        if (hasChallenge("f", 31)) mult = mult.mul(challengeEffect("f", 31))
        if (hasChallenge("f", 52)) mult = mult.mul(challengeEffect("f", 52))
        return mult
    },
    DimScaling() {
        if (inChallenge("f", 41)) return Decimal.dNumberMax
        if (inChallenge("f", 21)) return LB_F_DIM_SCALING_C21
        let scale = decimalTen
        if (hasUpgrade("f", 65)) scale = scale.sub(1)
        if (hasUpgrade("f", 73)) scale = scale.sub(1)
        if (hasUpgrade("f", 84)) scale = scale.sub(1)
        if (hasUpgrade("f", 111)) scale = scale.sub(1)
        if (hasUpgrade("f", 115)) scale = scale.sub(1)
        if (hasUpgrade("f", 122)) scale = scale.sub(1)
        if (hasUpgrade("f", 134)) scale = scale.sub(0.5)
        if (hasUpgrade("f", 154)) scale = scale.sub(upgradeEffect("f", 154))
        if (hasUpgrade("f", 185)) scale = scale.sub(upgradeEffect("f", 185)[0])
        if (hasChallenge("f", 41)) scale = scale.sub(1)
        if (hasUpgrade("in", 35)) scale = scale.pow(0.05)
        return scale
    },
    bestCasMinText() {
        const rate = displayMeasuredRate(player.f.cpm)
        let dis = "Best Casualty: "
        if (rate.lt(10)) dis += format(rate.mul(60)) + "/min"
        else dis += format(rate) + "/s"
        return dis
    },
    row: 3, // Row the layer is in on the tree (0 is the first row)
    branches: ["d", "u", "s"],
    hotkeys: [
        { key: "f", description: "F: Reset for fatality", onPress() { if (canReset(this.layer)) doReset(this.layer) } },
        {
            key: "m", description: "M: Buy max Fatality Dimensions",
            onPress() {
                if (hasMilestone("f", 5)) layers.f.clickables[11].onClick()
                if (hasMilestone("f", 16)) layers.f.clickables[51].onClick()
            },
            unlocked() { return hasUpgrade("f", 51) }
        },
        {
            key: "c", description: "C: Reset for casualty",
            onPress() {
                if (hasMilestone("f", 11) && tmp.f.clickables[12].canClick) layers.f.clickables[12].onClick()
            },
            unlocked() { return hasMilestone("f", 11) }
        },
    ],
    doReset(resettingLayer) {
        let keep = [];
        if (layers[resettingLayer].row > this.row) layerDataReset(this.layer, keep)
    },
    passiveGeneration() { return hasMilestone("f", 8) ? 1 : hasMilestone("f", 6) ? 0.01 : 0 },
    layerShown() {
        let shown = hasUpgrade("s", 55)
        if (player.f.unlocked) shown = true
        return shown// && player.uv.tree == "normal"
    },
    bulk() {
        let buymult = decimalOne
        if (hasUpgrade("in", 12)) buymult = buymult.mul(10)
        if (hasUpgrade("in", 23)) buymult = buymult.mul(100)
        if (hasUpgrade("in", 123)) buymult = buymult.mul(100)
        return buymult
    },
    autoBuySpeed() {
        let speed = 1
        if (hasUpgrade("in", 12)) speed *= 2
        if (hasUpgrade("in", 23)) speed *= 2
        if (hasUpgrade("in", 123)) speed *= 2
        return speed
    },
    update(diff) {
        const f = player.f, t = tmp.f
        fLastChal = f.activeChallenge
        if (!f.unlocked) return                         // the rest only matters once the layer exists

        // what the casualty button shows right now; challenge entry needs it because the engine resets before onEnter
        const casGain = t.clickables[12].gain
        fSnap.gain = casGain
        fSnap.time = f.resetTime

        // ---- production: dimensions feed each other, dimension 1 feeds the power ----
        // (produceDims always runs, but the power is only touched when something is actually produced)
        const fProd = produceDims(F_DIM_IDS, diff)
        if (fProd.sign > 0) f.fPower = f.fPower.add(fProd.mul(diff))
        const cProd = produceDims(C_DIM_IDS, diff)
        if (cProd.sign > 0) f.cPower = f.cPower.add(cProd.mul(diff))

        // ---- casual virus: grows by its gain per second, capped at one minute of gain ----
        if (hasMilestone("f", 20)) {
            const vg = t.casVirGain
            f.virus = f.virus.add(vg.mul(diff)).min(vg.mul(60))
        }

        // ---- passive casualty: CU43 plus (milestone 18) 1% of the button's gain per second, in a single add ----
        let income = hasUpgrade("f", 113) ? upgradeEffect("f", 113) : null
        if (hasMilestone("f", 18) && casGain.sign > 0) {
            const g = casGain.div(100)
            income = income === null ? g : income.add(g)
        }
        if (income !== null && income.sign > 0) {
            const add = income.mul(diff)
            f.casualty = f.casualty.add(add)
            f.casualtyTotal = f.casualtyTotal.add(add)
        }

        // casuals first: an error in an autobuyer below can no longer stop them from growing
        casualReplicate(diff)

        // ---- autobuyers (60 FPS; skip buyMax when canAfford is false) ----
        if (f.cmultauto && t.buyables[34].canAfford) layers.f.buyables[34].buyMax()
        if (f.cdauto) casualtyMaxAll()
        if (f.crbauto && t.buyables[93].canAfford) layers.f.buyables[93].buyMax()
        if (f.rbauto) {
            if (hasUpgrade("f", 181)) f.cboosts = t.buyables[93].effect
            else if (t.clickables[52].canClick) layers.f.clickables[52].onClick()
        }
        if (f.iauto && t.buyables[92].canAfford) layers.f.buyables[92].buy()
        if (f.rmultauto && t.buyables[91].canAfford) layers.f.buyables[91].buyMax()
        fatalityAutobuyers(diff)
        autoBuyCVBuyables(diff)
    },
    tabFormat: {
        "Main": {
            content: [
                function () { if (player.tab == "f") return "main-display" },
                function () { if (player.tab == "f" && !hasMilestone("f", 8)) return "prestige-button" },
                function () { if (player.tab == "f") return "resource-display" },
                "blank",
                ["display-text", function () { if (player.tab == "f" && !hasMilestone("f", 8)) return "Fatality time: " + formatTime(player.f.resetTime) }],
                "blank",
                function () { if (player.tab == "f" && player.subtabs.f.mainTabs == "Main") return ["upgrades", [1, 2, 3, 4, 5, 6, 7]] }
            ]
        },
        "Milestones": {
            content: [
                function () { if (player.tab == "f") return "main-display" },
                function () { if (player.tab == "f" && !hasMilestone("f", 8)) return "prestige-button" },
                function () { if (player.tab == "f") return "resource-display" },
                "blank",
                ["display-text", function () { if (player.tab == "f" && !hasMilestone("f", 8)) return "Fatality time: " + formatTime(player.f.resetTime) }],
                "blank",
                "milestones"
            ],
        },
        "Dimensions": {
            content: [
                function () { if (player.tab == "f") return "main-display" },
                function () { if (player.tab == "f" && !hasMilestone("f", 8)) return "prestige-button" },
                function () { if (player.tab == "f") return "resource-display" },
                "blank",
                ["display-text", function () { if (player.tab == "f" && !hasMilestone("f", 8)) return "Fatality time: " + formatTime(player.f.resetTime) }],
                ["raw-html", function () {
                    if (player.tab != "f" || player.subtabs.f.mainTabs != "Dimensions") return
                    let dis = tmp.f.fPowerEffDesc + "<br>" + tmp.f.multPerFDDesc
                    return dis
                }],
                "blank",
                ["row", [["clickable", 11], ["clickable", 13]]],
                ["buyables", [1, 2]],
                ["row", [["buyable", 31], ["buyable", 32], ["buyable", 33]]],
            ],
            unlocked() { return hasMilestone("f", 5) }
        },
        "Casualty": {
            content: [
                function () { if (player.tab == "f") return "main-display" },
                function () { if (player.tab == "f" && !hasMilestone("f", 8)) return "prestige-button" },
                function () { if (player.tab == "f") return "resource-display" },
                "blank",
                ["display-text", function () { if (player.tab == "f" && !hasMilestone("f", 8)) return "Fatality time: " + formatTime(player.f.resetTime) }],
                ["raw-html", function () { if (player.tab == "f" && player.subtabs.f.mainTabs == "Casualty") return "You have " + colorText("h2", "#3d2963", formatWhole(player.f.casualty)) + " casualty" }],
                "blank",
                function () { if (!hasMilestone("f", 18)) return ["row", [["clickable", 12]]] },
                ["display-text",
                    function () { if (hasMilestone("f", 18)) return tmp.f.cGainDesc }
                ],
                "blank",
                ["display-text",
                    function () {
                        if (player.tab == "f" && player.subtabs.f.mainTabs == "Casualty") return "You have made a total of " + formatWhole(player.f.casualtyTotal) + " casualty."
                    }
                ],
                ["display-text", function () { if (player.tab == "f" && !hasMilestone("f", 18)) return "Casualty time: " + formatTime(player.f.resetTime) }],
                ["display-text",
                    function () { if (!hasMilestone("f", 18)) return tmp.f.bestCasMinText }
                ],
                ["raw-html", "<br><h2>Casualty Upgrades</h2><br>"],
                function () { if (player.tab == "f" && player.subtabs.f.mainTabs == "Casualty") return ["upgrades", [8, 9, 10, 11, 12, 13, 14]] }
            ],
            buttonStyle: { "border-color": "#3d2963" },
            unlocked() { return hasMilestone("f", 11) }
        },
        "Multiplier": {
            content: [
                ["raw-html", function () { if (player.tab == "f" && player.subtabs.f.mainTabs == "Multiplier") return "You have " + colorText("h2", "#3d2963", formatWhole(player.f.casualty)) + " casualty" }],
                "blank",
                function () { if (!hasMilestone("f", 18)) return ["row", [["clickable", 12]]] },
                ["display-text",
                    function () { if (hasMilestone("f", 18)) return tmp.f.cGainDesc }
                ],
                "blank",
                ["display-text",
                    function () {
                        if (player.tab == "f" && player.subtabs.f.mainTabs == "Multiplier") return "You have made a total of " + formatWhole(player.f.casualtyTotal) + " casualty."
                    }
                ],
                ["display-text", function () { if (player.tab == "f" && !hasMilestone("f", 18)) return "Casualty time: " + formatTime(player.f.resetTime) }],
                ["display-text",
                    function () { if (!hasMilestone("f", 18)) return tmp.f.bestCasMinText }
                ],
                "blank",
                ["column", [["row", [["clickable", 14]]]]],
                ["row", [["buyable", 34]]],
            ],
            buttonStyle: { "border-color": "#3d2963" },
            unlocked() { return hasMilestone("f", 11) }
        },
        "Challenges": {
            content: [
                function () { if (player.tab == "f") return "main-display" },
                function () { if (player.tab == "f" && !hasMilestone("f", 8)) return "prestige-button" },
                function () { if (player.tab == "f") return "resource-display" },
                "blank",
                ["display-text", function () { if (player.tab == "f" && !hasMilestone("f", 8)) return "Fatality time: " + formatTime(player.f.resetTime) }],
                ["raw-html", function () { if (player.tab == "f" && player.subtabs.f.mainTabs == "Challenges") return "You have " + colorText("h2", "#3d2963", formatWhole(player.f.casualty)) + " casualty" }],
                "blank",
                function () { if (!hasMilestone("f", 18)) return ["row", [["clickable", 12]]] },
                ["display-text",
                    function () { if (hasMilestone("f", 18)) return tmp.f.cGainDesc }
                ],
                "blank",
                ["display-text",
                    function () {
                        if (player.tab == "f" && player.subtabs.f.mainTabs == "Challenges") return "You have made a total of " + formatWhole(player.f.casualtyTotal) + " casualty."
                    }
                ],
                ["display-text", function () { if (player.tab == "f" && !hasMilestone("f", 18)) return "Casualty time: " + formatTime(player.f.resetTime) }],
                ["display-text",
                    function () { if (!hasMilestone("f", 18)) return tmp.f.bestCasMinText }
                ],
                "blank",
                ["bar", "NextCC"],
                "challenges"
            ],
            buttonStyle: { "border-color": "#3d2963" },
            unlocked() { return hasMilestone("f", 11) }
        },
        "Autobuyers": {
            content: [
                ["raw-html", function () { if (player.tab == "f" && player.subtabs.f.mainTabs == "Autobuyers") return "You have " + colorText("h2", "#3d2963", formatWhole(player.f.casualty)) + " casualty" }],
                "blank",
                function () { if (!hasMilestone("f", 18)) return ["row", [["clickable", 12]]] },
                ["display-text",
                    function () { if (hasMilestone("f", 18)) return tmp.f.cGainDesc }
                ],
                "blank",
                ["display-text",
                    function () {
                        if (player.tab == "f" && player.subtabs.f.mainTabs == "Autobuyers") return "You have made a total of " + formatWhole(player.f.casualtyTotal) + " casualty."
                    }
                ],
                ["display-text", function () { if (player.tab == "f" && !hasMilestone("f", 18)) return "Casualty time: " + formatTime(player.f.resetTime) }],
                ["display-text",
                    function () { if (!hasMilestone("f", 18)) return tmp.f.bestCasMinText }
                ],
                "blank",
                ["row", [["column", [["buyable", 41], ["clickable", 21]]], ["column", [["buyable", 42], ["clickable", 22]]], ["column", [["buyable", 43], ["clickable", 23]]], ["column", [["buyable", 44], ["clickable", 24]]]]],
                ["row", [["column", [["buyable", 51], ["clickable", 31]]], ["column", [["buyable", 52], ["clickable", 32]]], ["column", [["buyable", 53], ["clickable", 33]]], ["column", [["buyable", 54], ["clickable", 34]]]]],
                ["row", [["column", [["buyable", 61], ["clickable", 41]]], ["column", [["buyable", 62], ["clickable", 42]]], ["column", [["buyable", 63], ["clickable", 43]]], ["column", [["buyable", 64], ["clickable", 44]]]]],
            ],
            buttonStyle: { "border-color": "#3d2963" },
            unlocked() { return hasMilestone("f", 11) }
        },
        "Casualty Dimensions": {
            content: [
                ["raw-html", function () { if (player.tab == "f" && player.subtabs.f.mainTabs == "Casualty Dimensions") return "You have " + colorText("h2", "#3d2963", formatWhole(player.f.casualty)) + " casualty" }],
                "blank",
                function () { if (!hasMilestone("f", 18)) return ["row", [["clickable", 12]]] },
                ["display-text",
                    function () { if (hasMilestone("f", 18)) return tmp.f.cGainDesc }
                ],
                "blank",
                ["display-text",
                    function () {
                        if (player.tab == "f" && player.subtabs.f.mainTabs == "Casualty Dimensions") return "You have made a total of " + formatWhole(player.f.casualtyTotal) + " casualty."
                    }
                ],
                ["display-text", function () { if (player.tab == "f" && !hasMilestone("f", 18)) return "Casualty time: " + formatTime(player.f.resetTime) }],
                ["display-text",
                    function () { if (!hasMilestone("f", 18)) return tmp.f.bestCasMinText }
                ],
                "blank",
                ["raw-html", function () {
                    if (player.tab != "f" || player.subtabs.f.mainTabs != "Casualty Dimensions") return
                    let dis = tmp.f.cPowerEffDesc
                    return dis
                }],
                ["bar", "NextCD"],
                "blank",
                ["column", [["row", [["clickable", 51]]]]],
                ["buyables", [7, 8]]
            ],
            buttonStyle: { "border-color": "#3d2963" },
            unlocked() { return hasMilestone("f", 15) }
        },
        "Casuals": {
            content: [
                ["raw-html", function () { if (player.tab == "f" && player.subtabs.f.mainTabs == "Casuals") return "You have " + colorText("h2", "#3d2963", formatWhole(player.f.casualty)) + " casualty" }],
                "blank",
                function () { if (!hasMilestone("f", 18)) return ["row", [["clickable", 12]]] },
                ["display-text",
                    function () { if (hasMilestone("f", 18)) return tmp.f.cGainDesc }
                ],
                "blank",
                ["display-text",
                    function () {
                        if (player.tab == "f" && player.subtabs.f.mainTabs == "Casuals") return "You have made a total of " + formatWhole(player.f.casualtyTotal) + " casualty."
                    }
                ],
                ["display-text", function () { if (player.tab == "f" && !hasMilestone("f", 18)) return "Casualty time: " + formatTime(player.f.resetTime) }],
                ["display-text",
                    function () { if (!hasMilestone("f", 18)) return tmp.f.bestCasMinText }
                ],
                "blank",
                ["raw-html", function () {
                    if (player.tab != "f" || player.subtabs.f.mainTabs != "Casuals") return
                    let dis = tmp.f.casualsEffDesc
                    return dis
                }],
                ["display-text",
                    function () { return "Each Replicated Boost adds " + formatWhole(5) + " effective Fatality Multiplier Boosts." }
                ],
                "blank",
                ["row", [["column", [["buyable", 91], ["clickable", 62]]], ["column", [["buyable", 92], ["clickable", 61]]], ["column", [["buyable", 93], ["clickable", 53]]]]],
                ["row", [["column", [["clickable", 52], ["clickable", 54]]]]]
            ],
            buttonStyle: { "border-color": "#3d2963" },
            unlocked() { return hasMilestone("f", 11) }
        },
        "Casual Virus": {
            content: [
                ["raw-html", function () { if (player.tab == "f" && player.subtabs.f.mainTabs == "Casual Virus") return "You have " + colorText("h2", "#3d2963", formatWhole(player.f.casualty)) + " casualty" }],
                "blank",
                function () { if (!hasMilestone("f", 18)) return ["row", [["clickable", 12]]] },
                ["display-text",
                    function () { if (hasMilestone("f", 18)) return tmp.f.cGainDesc }
                ],
                "blank",
                ["display-text",
                    function () {
                        if (player.tab == "f" && player.subtabs.f.mainTabs == "Casual Virus") return "You have made a total of " + formatWhole(player.f.casualtyTotal) + " casualty."
                    }
                ],
                ["display-text", function () { if (player.tab == "f" && !hasMilestone("f", 18)) return "Casualty time: " + formatTime(player.f.resetTime) }],
                ["display-text",
                    function () { if (!hasMilestone("f", 18)) return tmp.f.bestCasMinText }
                ],
                "blank",
                ["raw-html", function () {
                    if (player.tab != "f" || player.subtabs.f.mainTabs != "Casual Virus") return
                    let dis = tmp.f.casVirEffText
                    return dis
                }],
                "blank",
                ["upgrades", [15, 16, 17, 18]],
                ["buyables", [10]]
            ],
            buttonStyle: { "border-color": "#3d2963" },
            unlocked() { return hasMilestone("f", 20) }
        },
    },
    milestones: {
        0: {
            requirementDescription: () => formatWhole(2) + " total fatality",
            effectDescription() { return "Keep first " + formatWhole(5) + " death milestones on reset." },
            done() { return player.f.total.gte(2) }
        },
        1: {
            requirementDescription: () => formatWhole(3) + " total fatality",
            effectDescription() { return "Keep uncoater challenges and next " + formatWhole(6) + " death milestones on reset." },
            done() { return player.f.total.gte(3) }
        },
        2: {
            requirementDescription: () => formatWhole(10) + " total fatality",
            effectDescription() { return "Keep previous upgrades on reset." },
            done() { return player.f.total.gte(10) }
        },
        3: {
            requirementDescription: () => formatWhole(25) + " total fatality",
            effectDescription() { return "Keep symptom challenges on reset." },
            done() { return player.f.total.gte(25) }
        },
        4: {
            requirementDescription: () => formatWhole(15e5) + " total fatality",
            effectDescription() { return "Unlock death buyables." },
            done() { return player.f.total.gte(15e5) }
        },
        5: {
            requirementDescription: () => formatWhole(1e11) + " total fatality",
            effectDescription() { return "Unlock fatality dimensions, and death buyables cost nothing." },
            done() { return player.f.total.gte(1e11) }
        },
        6: {
            requirementDescription: () => formatWhole(1e36) + " total fatality",
            effect() {
                let exp = new Decimal(0.01)
                if (hasMilestone("f", 9)) exp = exp.mul(30)
                if (hasMilestone("f", 11)) exp = exp.mul(1.2)
                if (hasUpgrade("f", 65)) exp = exp.mul(1.2)
                if (hasUpgrade("f", 72)) exp = exp.mul(1.35)
                if (hasUpgrade("f", 74)) exp = exp.mul(1.2)
                if (hasUpgrade("f", 75)) exp = exp.mul(1.4)
                return tmp.f.effect[0].pow(exp)
            },
            effectDescription() {
                let dis = "Fatality first effect boosts severity gain after softcap at reduced rate, and gain " + format(displayRate(1)) + "% of fatality gain per second.<br>" +
                    "Currently: x" + format(milestoneEffect("f", 6))
                return dis
            },
            done() { return player.f.total.gte(1e36) }
        },
        7: {
            requirementDescription: () => formatWhole(1e49) + " total fatality",
            effectDescription() { return "Unlock Fatality Dimension Multiplier, and SU31 and FU25 buy " + formatWhole(100) + " times more." },
            done() { return player.f.total.gte(1e49) }
        },
        8: {
            requirementDescription: () => formatWhole(Decimal.dNumberMax.sqrt()) + " total fatality",
            effectDescription() { return "Gain " + format(displayRate(100)) + "% of fatality gain per second and disable prestige. You can buy max symptoms." },
            done() { return player.f.total.gte(Decimal.dNumberMax.sqrt()) }
        },
        9: {
            requirementDescription: () => formatWhole("e390") + " total fatality",
            effectDescription() { return "Raise " + formatWhole(7) + "th Fatality milestone effect to " + format(30) + ", unlock Fatality Dimension Shifts, and Fatality Dimensions cost nothing." },
            done() { return player.f.total.gte("e390") }
        },
        10: {
            requirementDescription: () => formatWhole("e1250") + " total fatality",
            effectDescription() { return "Unlock Fatality Multiplier Boosts and buy max Fatality Dimension Boosts." },
            done() { return player.f.total.gte("e1250") }
        },
        11: {
            requirementDescription: () => formatWhole("e4860") + " total fatality",
            effectDescription() { return "Raise " + formatWhole(7) + "th Fatality milestone effect to " + format(1.2) + ", unlock Casualty and buy max Fatality Multiplier Boosts." },
            done() { return player.f.total.gte("e4860") }
        },
        12: {
            requirementDescription: () => formatWhole(50) + " total casualty",
            effectDescription() { return "FMBs don't reset FDBs and unlock Auto Sacrifice." },
            done() { return player.f.casualtyTotal.gte(50) }
        },
        13: {
            requirementDescription: () => formatWhole(1e7) + " total casualty",
            effectDescription() { return "FDBs and Sacrifice reset nothing." },
            done() { return player.f.casualtyTotal.gte(1e7) }
        },
        14: {
            requirementDescription: () => formatWhole(1e12) + " total casualty",
            effectDescription() { return "FMBs reset nothing." },
            done() { return player.f.casualtyTotal.gte(1e12) }
        },
        15: {
            requirementDescription: () => formatWhole(1e14) + " total casualty",
            effectDescription() { return "Unlock Casualty Dimensions." },
            done() { return player.f.casualtyTotal.gte(1e14) }
        },
        16: {
            requirementDescription: () => formatWhole(Decimal.dNumberMax) + " total casualty",
            effectDescription() { return "Unlock Buy Max Casualty Multiplier and Casualty Dimensions." },
            done() { return player.f.casualtyTotal.gte(Decimal.dNumberMax) }
        },
        17: {
            requirementDescription: () => formatWhole("e475") + " total casualty",
            effectDescription() { return "Unlock Casuals." },
            done() { return player.f.casualtyTotal.gte("e475") }
        },
        18: {
            requirementDescription: () => formatWhole("ee3") + " total casualty",
            effectDescription() { return "Gain " + format(displayRate(1)) + "% of casualty gain per second, autobuy Casualty Multiplier, Casualty Multiplier costs nothing, and disable prestige." },
            toggles: [["f", "cmultauto"]],
            done() { return player.f.casualtyTotal.gte("ee3") }
        },
        19: {
            requirementDescription: () => formatWhole("5.555e5555") + " total casualty",
            effectDescription() { return "Autobuy Casualty Dimensions and they cost nothing." },
            toggles: [["f", "cdauto"]],
            done() { return player.f.casualtyTotal.gte("5.555e5555") }
        },
        20: {
            requirementDescription: () => formatWhole("ee4") + " total casualty",
            effectDescription() { return "Unlock Casual Virus and Replicated Boost Autobuyer." },
            done() { return player.f.casualtyTotal.gte("ee4") }
        },
        21: {
            requirementDescription: () => formatWhole("ee5") + " total casualty",
            effectDescription() { return "Unlock Casual Virus buyables." },
            done() { return player.f.casualtyTotal.gte("ee5") }
        },
    },
    upgrades: {
        rows: 18,
        cols: 7,
        11: {
            title: "Lethality (FU11)",
            description: "Symptoms boost severity after softcap at reduced effect.",
            cost: new Decimal(4),
            effect() {
                return tmp.s.effectBase.pow(player.s.points).dilate(0.75)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 11))
            },
        },
        12: {
            title: "Deadliness (FU12)",
            description: "Deaths boost fatality gain.",
            cost: new Decimal(25),
            effect() {
                let exp = new Decimal(0.2)
                if (hasUpgrade("f", 73)) exp = exp.mul(3)
                return deathsLog10().pow(exp)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 12))
            },
            unlocked() { return hasUpgrade("f", 11) }
        },
        13: {
            title: "Mortality (FU13)",
            description: "'Asymptomatic' reward is applied after softcap at reduced effect.",
            cost: new Decimal(200),
            effect() {
                let eff = challengeEffect("s", 11).pow(0.2)
                if (eff.gte(SC_E5E12)) eff = Decimal.pow(10, eff.div(SC_E5E12).log10().pow(0.9)).mul(SC_E5E12)
                if (eff.gte(SC_EE19)) eff = Decimal.pow(10, eff.div(SC_EE19).log10().pow(0.9)).mul(SC_EE19)
                if (eff.gte(SC_EE24)) eff = Decimal.pow(10, eff.div(SC_EE24).log10().pow(0.88)).mul(SC_EE24)
                if (eff.gte(SC_EE45)) eff = Decimal.pow(10, eff.div(SC_EE45).log10().pow(0.85)).mul(SC_EE45)
                if (eff.gte(SC_EE200)) eff = Decimal.pow(10, eff.div(SC_EE200).log10().pow(0.8)).mul(SC_EE200)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 13)
                return "x" + format(eff) + (eff.gte("e5e12") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("f", 12) }
        },
        14: {
            title: "Fatally (FU14)",
            description: "Cases boost fatality gain.",
            cost: new Decimal(500),
            effect() {
                let exp = new Decimal(0.075)
                if (hasUpgrade("f", 73)) exp = exp.mul(3)
                let eff = casesLog10().pow(exp)
                if (hasUpgrade("f", 143)) eff = eff.tetrate(upgradeEffect("f", 143)[0])
                if (eff.gte("ee8")) eff = Decimal.pow(10, eff.div("ee8").log10().pow(0.8)).mul("ee8")
                if (eff.gte("ee9")) eff = eff.log10().mul(10).pow(1e8)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 14)
                return "x" + format(eff) + (eff.gte("ee8") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("f", 13) }
        },
        15: {
            title: "Fatalness (FU15)",
            description: "Fatality 1st effect is stronger based on deaths.",
            cost: new Decimal(2500),
            effect() {
                return deathsDoubleLog().pow(2.5)
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("f", 15))
            },
            unlocked() { return hasUpgrade("f", 14) }
        },
        21: {
            title: "Severely (FU21)",
            description: "Fatality boosts severity gain exponent and unlock three more symptom buyables.",
            cost: new Decimal(5e3),
            effect() {
                return fatalityDoubleLog().pow(0.25)
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("f", 21))
            },
            unlocked() { return hasUpgrade("f", 15) }
        },
        22: {
            title: "Severer (FU22)",
            description: "Severity boosts fatality gain.",
            cost: new Decimal(8e3),
            effect() {
                let eff = player.s.severity.add(1).pow(3e-7)
                if (eff.gte(1e30)) eff = Decimal.pow(10, eff.div(1e30).log10().pow(0.4)).mul(1e30)
                if (eff.gte("e40000")) eff = Decimal.pow(10, eff.div("e40000").log10().pow(0.8)).mul("e40000")
                if (eff.gte("e100000")) eff = eff.log10().pow(2e4)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 22)
                return "x" + format(eff) + (eff.gte(1e30) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("f", 21) }
        },
        23: {
            title: "Deadlier (FU23)",
            description: "Fatality boosts death gain.",
            cost: new Decimal(3e4),
            effect() {
                return player.f.points.add(1).dilate(1.75).pow(15)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 23))
            },
            unlocked() { return hasUpgrade("f", 22) }
        },
        24: {
            title: "Infectious (FU24)",
            description: "Infectivity boosts fatality gain.",
            cost: new Decimal(55555),
            effect() {
                let eff = player.i.points.add(1).dilate(0.2).pow(0.005)
                if (eff.gte("ee3")) eff = Decimal.pow(10, eff.div("ee3").log10().pow(0.7)).mul("ee3")
                if (eff.gte("e30000")) eff = Decimal.pow(10, eff.div("e30000").log10().pow(0.8)).mul("e30000")
                if (eff.gte("e100000")) eff = eff.log10().pow(2e4)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 24)
                return "x" + format(eff) + (eff.gte("ee3") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("f", 23) }
        },
        25: {
            title: "More Fatal (FU25)",
            description() { return "Add " + formatWhole(1) + " to base fatality gain exponent and autobuy " + format(displayRate(100)) + " death buyables per second." },
            cost: new Decimal(3e6),
            unlocked() { return hasUpgrade("f", 24) }
        },
        31: {
            title: "Fataler (FU31)",
            description: "Infectivity boosts DU12.",
            cost: new Decimal(7e7),
            effect() {
                let eff = infLog10().pow(0.13)
                if (eff.gte("ee20")) eff = eff.div("ee20").log10().pow(0.8).pow10().mul("ee20")
                if (eff.gte("ee24")) eff = eff.div("ee24").log10().pow(0.8).pow10().mul("ee24")
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 31)
                return "^" + format(eff) + (eff.gte("ee20") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("f", 25) }
        },
        32: {
            title: "Fatalest (FU32)",
            description: "Cases add to the fatality exponent.",
            cost: new Decimal(2e8),
            effect() {
                return casesDoubleLog().pow(0.175)
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("f", 32))
            },
            unlocked() { return hasUpgrade("f", 31) }
        },
        33: {
            title: "Fatal Infection (FU33)",
            description: "Fatality power boosts VU12.",
            cost: new Decimal(1e13),
            effect() {
                return fPowerLog().pow(0.75)
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("f", 33))
            },
            unlocked() { return hasUpgrade("f", 32) }
        },
        34: {
            title: "Powerful Fatalities (FU34)",
            description: "Fatality boosts fatality power gain.",
            cost: new Decimal(3e13),
            effect() {
                let eff = player.f.points.add(1).pow(0.07)
                if (eff.gte("e15000")) eff = eff.div("e15000").pow(0.2).mul("e15000")
                if (eff.gte("ee50")) eff = Decimal.pow(10, eff.div("ee50").log10().pow(0.88)).mul("ee50")
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 34)
                return "x" + format(eff) + (eff.gte("e15000") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("f", 33) }
        },
        35: {
            title: "Death Dimension (FU35)",
            description: "Deaths boost Fatality Dimensions.",
            cost: new Decimal(1e16),
            effect() {
                return deathsLog10().pow(0.2)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 35))
            },
            unlocked() { return hasUpgrade("f", 34) }
        },
        41: {
            title: "Case Dimension (FU41)",
            description: "Cases boost Fatality Dimensions.",
            cost: new Decimal(1e22),
            effect() {
                return casesDoubleLog()
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 41))
            },
            unlocked() { return hasUpgrade("f", 35) }
        },
        42: {
            title: "Powerful Power (FU42)",
            description: "Fatality power boosts fatality gain exponent.",
            cost: new Decimal(1e32),
            effect() {
                return fPowerLog().pow(0.2)
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("f", 42))
            },
            unlocked() { return hasUpgrade("f", 41) }
        },
        43: {
            title: "Powerful Cases (FU43)",
            description: "Fatality power boosts cases gain.",
            cost: new Decimal(3.83838e38),
            effect() {
                let eff = fPowerLog().pow(0.14)
                if (eff.gte("ee24")) eff = eff.log10().mul(10).pow(4e22)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 43)
                return "^" + format(eff) + (eff.gte("ee24") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("f", 42) }
        },
        44: {
            title: "Fatal Fatalities (FU44)",
            description: "Fatality boosts cases gain.",
            cost: new Decimal(1e50),
            effect() {
                let eff = fatalityLog10().pow(0.2)
                if (eff.gte("ee24")) eff = eff.log10().mul(10).pow(4e22)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 44)
                return "^" + format(eff) + (eff.gte("ee24") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("f", 43) }
        },
        45: {
            title: "Deadly Power (FU45)",
            description: "Fatality power boosts death gain.",
            cost: new Decimal(6.06060e60),
            effect() {
                return player.f.fPower.add(1).pow(1e3)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 45))
            },
            unlocked() { return hasUpgrade("f", 44) }
        },
        51: {
            title: "Fatal Deaths (FU51)",
            description: "Deaths add to the fatality gain exponent and unlock 'Buy Max' FDs.",
            cost: new Decimal(6.76767e67),
            effect() {
                let eff = deathsLog10().pow(0.2)
                if (eff.gte(1e6)) eff = eff.log10().add(4).pow(6)
                if (eff.gte(1e10)) eff = eff.log10().pow(10)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 51)
                return "+" + format(eff) + (eff.gte(1e6) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("f", 45) }
        },
        52: {
            title: "Severity Dimension (FU52)",
            description: "Severity boosts fatality dimensions.",
            cost: new Decimal(1.58e158),
            effect() {
                return severityLog10().pow(0.6)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 52))
            },
            unlocked() { return hasUpgrade("f", 51) }
        },
        53: {
            title: "Infected Dimension (FU53)",
            description: "Infectivity increases multiplier per FD.",
            cost: new Decimal(1.98e198),
            effect() {
                return infDoubleLog().pow(0.1).div(2)
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("f", 53))
            },
            unlocked() { return hasUpgrade("f", 52) }
        },
        54: {
            title: "Uncoated Fatalities (FU54)",
            description: "Fatality boosts uncoaters' 1st effect.",
            cost: new Decimal(2.42424e242),
            effect() {
                return fatalityLog10().pow(2.35)
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("f", 54))
            },
            unlocked() { return hasUpgrade("f", 53) }
        },
        55: {
            title: "Uncoated Dimension (FU55)",
            description: "Uncoaters boost fatality dimensions.",
            cost: new Decimal(2.67e267),
            effect() {
                return player.u.points.add(1).pow(1.7)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 55))
            },
            unlocked() { return hasUpgrade("f", 54) }
        },
        61: {
            title: "Replicated Dimension (FU61)",
            description: "Replicators boost fatality dimensions.",
            cost: new Decimal(2.67e267),
            effect() {
                return player.r.points.add(1).pow(0.75)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 61))
            },
            unlocked() { return hasUpgrade("f", 55) }
        },
        62: {
            title: "Replicated Power (FU62)",
            description: "Replicators boost fatality power effect.",
            cost: new Decimal("e500"),
            effect() {
                let eff = rPointsLog10().div(7.45)
                if (eff.gte(1.2)) eff = eff.div(1.2).pow(0.5).mul(1.2)
                return eff.max(1)
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 62)
                return "^" + format(eff) + (eff.gte(1.2) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("f", 61) }
        },
        63: {
            title: "Multiplied Fatalities (FU63)",
            description: "Fatality adds to the FDM base.",
            cost: new Decimal("e710"),
            effect() {
                return fatalityLog10().pow(0.05).div(50)
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("f", 63))
            },
            unlocked() { return hasUpgrade("f", 62) }
        },
        64: {
            title: "Multiplied Cases (FU64)",
            description: "Cases add to the FDM base.",
            cost: new Decimal("e1085"),
            effect() {
                let eff = casesLog10().pow(0.07).div(930)
                if (eff.gte(0.115)) eff = eff.div(0.115).pow(0.4).mul(0.115)
                if (eff.gte(0.3)) eff = eff.div(0.3).pow(0.1).mul(0.3)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 64)
                return "+" + format(eff) + (eff.gte(0.115) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("f", 63) }
        },
        65: {
            title: "Scaling Reduction (FU65)",
            description() { return "Reduce the FD and FDB cost scaling by " + formatWhole(1) + ", and raise " + formatWhole(7) + "th F Milestone to " + format(1.2) + "." },
            cost: new Decimal("e1395"),
            unlocked() { return hasUpgrade("f", 64) }
        },
        71: {
            title: "8 Dimension Cases (FU71)",
            description() { return "Fatality Dimension " + formatWhole(8) + " gives " + formatWhole(2) + " free levels to DB13." },
            cost: new Decimal("e1600"),
            effect() {
                let eff = getBuyableAmount("f", 24).mul(2)
                if (eff.gte(1e5)) eff = eff.div(1e5).pow(0.33).mul(1e5)
                if (false /*inChallenge("ct", 32)*/) {
                    if (eff.gte(5e11)) eff = eff.div(5e11).pow(0.33).mul(5e11)
                    if (eff.gte(1e60)) eff = eff.div(1e60).pow(0.75).mul(1e60)
                    if (eff.gte(1e183)) eff = eff.div(1e183).pow(0.4).mul(1e183)
                    if (eff.gte("e415")) eff = eff.log10().div(415).pow(0.7).mul(415).pow10()
                    if (eff.gte("e967")) eff = eff.log10().div(967).pow(0.6).mul(967).pow10()
                }
                if (eff.gte("e2e5")) eff = eff.log10().div(2).pow(4e4)
                return eff.floor()
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 71)
                return "+" + formatWhole(eff) + (eff.gte(1e5) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("f", 65) }
        },
        72: {
            title: "Boosted Boosts (FU72)",
            description() { return "Double the FDB base and raise " + formatWhole(7) + "th F Milestone to " + format(1.35) + "." },
            cost: new Decimal("e1666"),
            unlocked() { return hasUpgrade("f", 71) }
        },
        73: {
            title: "BULK (FU73)",
            description() { return "Reduce the FD cost scaling by " + formatWhole(1) + ", SU31 and FU25 buy " + formatWhole(1e3) + "x more and " + formatWhole(2) + "x faster, and cube FU12 and FU14." },
            cost: new Decimal("e2266"),
            unlocked() { return hasUpgrade("f", 72) }
        },
        74: {
            title: "Boost Scaling (FU74)",
            description() { return "Reduce the FDB cost scaling by " + format(0.5) + " and raise " + formatWhole(7) + "th F Milestone to " + format(1.2) + "." },
            cost: new Decimal("e2575"),
            unlocked() { return hasUpgrade("f", 73) }
        },
        75: {
            title: "Boost Boosters (FU75)",
            description() { return "Multiply FDB base by " + formatWhole(5) + ", FMB is " + format(1.125) + "x stronger, and raise " + formatWhole(7) + "th F Milestone to " + format(1.4) + "." },
            cost: new Decimal("e2925"),
            unlocked() { return hasUpgrade("f", 74) }
        },
        81: {
            title: "Virus Dimension (CU11)",
            description: "Virus points boost fatality dimensions.",
            cost: decimalOne,
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = vPointsLog10().pow(0.5)
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 81))
            },
            unlocked() { return hasMilestone("f", 11) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 81)) {
                        let color = player.f.casualty.gte(1) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        82: {
            title: "Stronger Dimensions (CU12)",
            description() { return "Increase the multiplier per FD by " + format(0.3) + "." },
            cost: decimalOne,
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            unlocked() { return hasMilestone("f", 11) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 82)) {
                        let color = player.f.casualty.gte(1) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        83: {
            title: "Sacrificed Fatality (CU13)",
            description() { return "Unlock Fatality Dimension Sacrifice." },
            cost: new Decimal(5),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            unlocked() { return hasMilestone("f", 11) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 83)) {
                        let color = player.f.casualty.gte(5) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        84: {
            title: "Scaled (CU14)",
            description() { return "You start with " + formatWhole(2) + " FDBs. Reduce FD scaling by " + formatWhole(1) + " and FDB scaling by " + format(0.5) + "." },
            cost: new Decimal(30),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            unlocked() { return hasMilestone("f", 11) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 84)) {
                        let color = player.f.casualty.gte(30) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        85: {
            title: "Deadly Casualties (CU15)",
            description: "Deaths boost casualty gain.",
            cost: new Decimal(5e6),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = deathsLog10().pow(0.15)
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 85))
            },
            unlocked() { return hasMilestone("f", 11) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 85)) {
                        let color = player.f.casualty.gte(5e6) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        91: {
            title: "Casualty 18 (CU21)",
            description() { return "Total casualty boosts Fatality Dimension " + formatWhole(1) + " and " + formatWhole(8) + "." },
            cost: decimalOne,
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = casualtyDimensionBoost()
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 91))
            },
            unlocked() { return hasUpgrade("f", 81) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 91)) {
                        let color = player.f.casualty.gte(1) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        92: {
            title: "Casualty 27 (CU22)",
            description() { return "Total casualty boosts Fatality Dimension " + formatWhole(2) + " and " + formatWhole(7) + "." },
            cost: decimalOne,
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = casualtyDimensionBoost()
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 92))
            },
            unlocked() { return hasUpgrade("f", 82) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 92)) {
                        let color = player.f.casualty.gte(1) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        93: {
            title: "Dimension 55555 (CU23)",
            description() { return "Multiply FDB base by " + formatWhole(5) + "." },
            cost: new Decimal(7),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            unlocked() { return hasUpgrade("f", 83) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 93)) {
                        let color = player.f.casualty.gte(7) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        94: {
            title: "Powerful Casualties (CU24)",
            description() { return "Fatality power boosts casualty gain." },
            cost: new Decimal(110),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = fPowerLog().pow(0.2)
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 94))
            },
            unlocked() { return hasUpgrade("f", 84) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 94)) {
                        let color = player.f.casualty.gte(110) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        95: {
            title: "Casual Casualties (CU25)",
            description: "Casualty boosts cases gain.",
            cost: new Decimal(3e9),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = casualtyDoubleLog().pow(5)
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("f", 95))
            },
            unlocked() { return hasUpgrade("f", 85) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 95)) {
                        let color = player.f.casualty.gte(3e9) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        101: {
            title: "Casualty 36 (CU31)",
            description() { return "Total casualty boosts Fatality Dimension " + formatWhole(3) + " and " + formatWhole(6) + "." },
            cost: decimalOne,
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = casualtyDimensionBoost()
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 101))
            },
            unlocked() { return hasUpgrade("f", 91) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 101)) {
                        let color = player.f.casualty.gte(1) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        102: {
            title: "Casualty 45 (CU32)",
            description() { return "Total casualty boosts Fatality Dimension " + formatWhole(4) + " and " + formatWhole(5) + "." },
            cost: decimalOne,
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = casualtyDimensionBoost()
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 102))
            },
            unlocked() { return hasUpgrade("f", 92) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 102)) {
                        let color = player.f.casualty.gte(1) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        103: {
            title: "Casualty Boost (CU33)",
            description() { return "Casualty boosts Fatality Dimensions." },
            cost: decimalTen,
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                if (atLeastEE25(player.f.casualty)) return casualtyCap
                let eff = player.f.casualty.add(1).pow(20).min("ee25")
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 103))
            },
            unlocked() { return hasUpgrade("f", 93) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 103)) {
                        let color = player.f.casualty.gte(10) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        104: {
            title: "Casual Cases (CU34)",
            description() { return "Cases boost casualty gain." },
            cost: new Decimal(2e3),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = casesLog10().pow(0.02)
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 104))
            },
            unlocked() { return hasUpgrade("f", 94) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 104)) {
                        let color = player.f.casualty.gte(2e3) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        105: {
            title: "Casual Multipliers (CU35)",
            description: "Casualty boosts Fatality Multiplier Boosts.",
            cost: new Decimal(8e9),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = casualtyDoubleLog().pow(1.2)
                if (eff.gte(1.7)) eff = eff.div(1.7).pow(0.3).mul(1.7)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 105)
                return "x" + format(eff) + (eff.gte(1.7) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("f", 95) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 105)) {
                        let color = player.f.casualty.gte(8e9) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        111: {
            title: "Scaled Dimension (CU41)",
            description() { return "Reduce FD and FMB scaling by " + formatWhole(1) + "." },
            cost: new Decimal(3),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            unlocked() { return hasUpgrade("f", 101) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 111)) {
                        let color = player.f.casualty.gte(3) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        112: {
            title: "Stronger Multipliers (CU42)",
            description() { return "FMBs are " + format(1.3) + " times stronger." },
            cost: new Decimal(3),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            unlocked() { return hasUpgrade("f", 102) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 112)) {
                        let color = player.f.casualty.gte(3) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        113: {
            title: "Casualty Auto Gain (CU43)",
            description() { return "Gain " + formatWhole(50) + "% of best casualty/min." },
            cost: new Decimal(15),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = player.f.cpm.mul(0.5)
                return eff
            },
            effectDisplay() {
                const eff = displayRate(upgradeEffect("f", 113))
                let dis = format(eff) + "/s"
                if (eff.lt(10)) dis = format(eff.mul(60)) + "/min"
                return dis
            },
            unlocked() { return hasUpgrade("f", 103) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 113)) {
                        let color = player.f.casualty.gte(15) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        114: {
            title: "Severe Casualties (CU44)",
            description() { return "Severity boosts casualty gain." },
            cost: new Decimal(15e3),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = severityLog10().pow(0.1)
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 114))
            },
            unlocked() { return hasUpgrade("f", 104) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 114)) {
                        let color = player.f.casualty.gte(15e3) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        115: {
            title: "Casual Scaling (CU45)",
            description() { return "Reduce FD and FMB scaling by " + formatWhole(1) + "." },
            cost: new Decimal(1e11),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            unlocked() { return hasUpgrade("f", 105) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 115)) {
                        let color = player.f.casualty.gte(1e11) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        121: {
            title: "Stronger Casualties (CU51)",
            description() { return "FMBs are " + format(1.35) + " times stronger." },
            cost: new Decimal(2e15),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            unlocked() { return hasUpgrade("f", 115) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 121)) {
                        let color = player.f.casualty.gte(2e15) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        122: {
            title: "Casual Boosts (CU52)",
            description() { return "Casualty boosts FDB base, Reduce FD scaling by " + formatWhole(1) + ", FDB scaling by " + format(0.5) + "." },
            cost: new Decimal(25e24),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = casualtyLog10()
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 122))
            },
            unlocked() { return hasUpgrade("f", 121) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 122)) {
                        let color = player.f.casualty.gte(25e24) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        123: {
            title: "Case-ual Boosts (CU53)",
            description() { return "Casualty gives free DB13 levels and buyable autobuyers buy ^" + formatWhole(2) + " more." },
            cost: new Decimal(1e36),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = casualtyLog10().pow(0.3).mul(400)
                if (false /*inChallenge("ct", 32)*/) {
                    if (eff.gte(2.5e8)) eff = eff.div(2.5e8).pow(0.15).mul(2.5e8)
                    if (eff.gte(1e183)) eff = eff.div(1e183).pow(0.4).mul(1e183)
                    if (eff.gte("e415")) eff = eff.log10().div(415).pow(0.7).mul(415).pow10()
                    if (eff.gte("e967")) eff = eff.log10().div(967).pow(0.6).mul(967).pow10()
                }
                if (eff.gte("e2e5")) eff = eff.log10().div(2).pow(4e4)
                return eff.floor()
            },
            effectDisplay() {
                return "+" + formatWhole(upgradeEffect("f", 123))
            },
            unlocked() { return hasUpgrade("f", 122) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 123)) {
                        let color = player.f.casualty.gte(1e36) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        124: {
            title: "Fatal Casualties (CU54)",
            description() { return "Casualty boosts fatality effects." },
            cost: new Decimal(1e66),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = casualtyLog10()
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("f", 124))
            },
            unlocked() { return hasUpgrade("f", 123) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 124)) {
                        let color = player.f.casualty.gte(1e66) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        125: {
            title: "Case PoWeR (CU55)",
            description() { return "Casualty power boosts cases gain." },
            cost: new Decimal("e400"),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = player.f.cPower.add(10).log10().add(10).log10().pow(5).sub(1).div(15).add(1)
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("f", 125))
            },
            unlocked() { return hasUpgrade("f", 124) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 125)) {
                        let color = player.f.casualty.gte("e400") ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        131: {
            title: "Casual Replication (CU61)",
            description() { return "Casualty reduces replicate interval." },
            cost: new Decimal("e600"),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = casualtyDoubleLog()
                return eff
            },
            effectDisplay() {
                return "/" + format(upgradeEffect("f", 131))
            },
            unlocked() { return hasUpgrade("f", 125) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 131)) {
                        let color = player.f.casualty.gte("e600") ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        132: {
            title: "Replicated Replication (CU62)",
            description() { return "Replicators reduce replicate interval and boost FMBs." },
            cost: new Decimal("e620"),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let base = rPointsLog10().add(10).log10()
                let eff = base.pow(3)
                let eff2 = base.pow(0.5)
                return [eff, eff2]
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 132)
                return "Interval: /" + format(eff[0]) + ", FMBs: x" + format(eff[1])
            },
            unlocked() { return hasUpgrade("f", 131) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 132)) {
                        let color = player.f.casualty.gte("e620") ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        133: {
            title: "Distance (CU63)",
            description() { return "Divide the max interval by " + formatWhole(20) + " and Distant FMB scaling starts " + formatWhole(25) + " later." },
            cost: new Decimal("e800"),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            unlocked() { return hasUpgrade("f", 132) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 133)) {
                        let color = player.f.casualty.gte("e800") ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        134: {
            title: "Replicated Scaling (CU64)",
            description() { return "Reduce FD and FDB scaling by " + format(0.5) + "." },
            cost: new Decimal("e1035"),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            unlocked() { return hasUpgrade("f", 133) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 134)) {
                        let color = player.f.casualty.gte("e1035") ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        135: {
            title: "Casual Casual (CU65)",
            description() { return "Increase the Casualty Multiplier base by " + format(0.1) + "." },
            cost: new Decimal("e1930"),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            unlocked() { return hasUpgrade("f", 134) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 135)) {
                        let color = player.f.casualty.gte("e1930") ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        141: {
            title: "Cases MultiBoost (CU71)",
            description() { return "Each FMB increases the DB13 base by " + format(5e-7) + "." },
            cost: new Decimal("e2170"),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = getBuyableAmount("f", 33).div(2e6)
                if (eff.gte(0.003)) eff = eff.div(0.003).pow(0.25).mul(0.003)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 141)
                return "+" + format(eff) + (eff.gte(0.003) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("f", 135) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 141)) {
                        let color = player.f.casualty.gte("e2170") ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        142: {
            title: "Case Scaling (CU72)",
            description() { return "Casualty reduces DB13 cost scaling." },
            cost: new Decimal("e2395"),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                // At ee25 the innermost two logs leave at least 25; log10(35)^0.03 > 1.006.
                if (atLeastEE25(player.f.casualty)) return cappedCasualtyEffect
                let eff = casualtyDoubleLog().add(10).log10().pow(0.03).min(1.006)
                return eff
            },
            effectDisplay() {
                return "/" + format(upgradeEffect("f", 142))
            },
            unlocked() { return hasUpgrade("f", 141) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 142)) {
                        let color = player.f.casualty.gte("e2395") ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        143: {
            title: "Fatal Synergy (CU73)",
            description() { return "<span style='font-size:9px;'>Cases and FU14 boost each other, buyable autobuyers buy ^" + formatWhole(10) + " more.</span>" },
            cost: new Decimal("e3755"),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = slog10(player.points.add(10)).pow(0.35).sub(1).div(2.2).add(1).min(2)
                let eff2 = upgradeEffect("f", 14).add(10).log10().pow(0.15)
                if (eff2.gte("ee24")) eff2 = eff2.log10().mul(10).pow(4e22)
                return [eff, eff2]
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 143)
                return "<span style='font-size:9px;'>FU14: ^^" + format(eff[0]) + ", Cases: ^" + format(eff[1]) + "</span>"
            },
            unlocked() { return hasUpgrade("f", 142) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 143)) {
                        let color = player.f.casualty.gte("e3755") ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        144: {
            title: "Fatal Cases (CU74)",
            description() { return "Fatality dilates cases gain." },
            cost: new Decimal("e5600"),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = fatalityDoubleLog().add(10).log10().pow(0.07)
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("f", 144))
            },
            unlocked() { return hasUpgrade("f", 143) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 144)) {
                        let color = player.f.casualty.gte("e5600") ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        145: {
            title: "Distant Fatalities (CU75)",
            description() { return "Fatality makes Distant FMB scaling start later." },
            cost: new Decimal("e7710"),
            currencyDisplayName: "casualty",
            currencyInternalName: "casualty",
            currencyLayer: "f",
            effect() {
                let eff = fatalityLog10().pow(0.23)
                if (eff.gte(1000)) eff = eff.div(1e3).pow(0.3).mul(1e3)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 145)
                return "+" + format(eff) + (eff.gte(1e3) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("f", 144) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 145)) {
                        let color = player.f.casualty.gte("e7710") ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        151: {
            title: "MultiVirus (CVU11)",
            description() { return "Casual viruses add to Casualty Multiplier base." },
            cost: decimalOne,
            currencyDisplayName: "casual virus",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = virusLog10().pow(0.2).div(15)
                return eff
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("f", 151))
            },
            unlocked() { return hasMilestone("f", 20) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 151)) {
                        let color = player.f.virus.gte(1) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        152: {
            title: "Boosted Virus (CVU12)",
            description() { return "Casual viruses add to DB13 base." },
            cost: new Decimal(16450),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = virusDoubleLog().pow(0.5).div(7e3)
                return eff
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("f", 152))
            },
            unlocked() { return hasUpgrade("f", 151) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 152)) {
                        let color = player.f.virus.gte(16450) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        153: {
            title: "Casual Vimension (CVU13)",
            description() { return "Casual viruses boost Casualty Dimensions." },
            cost: new Decimal(164250),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = player.f.virus.add(1).pow(17)
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 153))
            },
            unlocked() { return hasUpgrade("f", 152) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 153)) {
                        let color = player.f.virus.gte(164250) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        154: {
            title: "Scaled Virus (CVU14)",
            description() { return "Casual viruses reduce FD scaling." },
            cost: new Decimal(463500),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = virusLog10().pow(0.08).div(13)
                return eff.min(0.3)
            },
            effectDisplay() {
                return "-" + format(upgradeEffect("f", 154))
            },
            unlocked() { return hasUpgrade("f", 153) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 154)) {
                        let color = player.f.virus.gte(463500) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        155: {
            title: "Case-ual Virus (CVU15)",
            description() { return "Cases boost casual virus gain." },
            cost: new Decimal(1086e3),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = casesLog10().pow(0.03)
                if (eff.gte("e3e9")) eff = Decimal.pow(10, eff.div("e3e9").log10().pow(0.85)).mul("e3e9")
                if (eff.gte("e15e14")) eff = Decimal.pow(10, eff.div("e15e14").log10().pow(0.82)).mul("e15e14")
                if (eff.gte("e18e17")) eff = Decimal.pow(10, eff.div("e18e17").log10().pow(0.78)).mul("e18e17")
                if (eff.gte("ee20")) eff = eff.log10().pow(5e18)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 155)
                return "x" + format(eff) + (eff.gte("e3e9") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("f", 154) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 155)) {
                        let color = player.f.virus.gte(1086e3) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        156: {
            title: "Case-ual Upgrades (CVU16)",
            description() { return "Raise cases gain to " + format(1.2) + " per Casual Virus upgrade." },
            cost: new Decimal(1434e6),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = Decimal.pow(1.2, fatalityUpgradesAbove150())
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("f", 156))
            },
            unlocked() { return hasUpgrade("f", 155) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 156)) {
                        let color = player.f.virus.gte(1434e6) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        157: {
            title: "Self Casual Boost (CVU17)",
            description() { return "Casual viruses boost its gain and cases gain." },
            cost: new Decimal(29e8),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                const base = virusLog10()
                const exp = tmp.f.buyables[103].effect.mul(4)
                let eff = base.pow(exp)
                let eff2 = base.add(10).log10().pow(exp)
                if (eff2.gte("eee46")) eff2 = eff2.log10().log10().mul(1e4).pow(2e44).pow10()
                return [eff, eff2]
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 157)
                return "x" + format(eff[0]) + " CV, ^" + format(eff[1]) + " cases"
            },
            unlocked() { return hasUpgrade("f", 156) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 157)) {
                        let color = player.f.virus.gte(29e8) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        161: {
            title: "Powerful Viruses (CVU21)",
            description() { return "Casual viruses boost fatality power effect." },
            cost: new Decimal(19871e10),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = virusLog10().pow(0.6)
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("f", 161))
            },
            unlocked() { return hasUpgrade("f", 157) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 161)) {
                        let color = player.f.virus.gte(19871e10) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        162: {
            title: "Fatal Virus (CVU22)",
            description() { return "Fatality boosts casual virus gain." },
            cost: new Decimal(29325e10),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = fatalityLog10().pow(0.6)
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 162))
            },
            unlocked() { return hasUpgrade("f", 161) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 162)) {
                        let color = player.f.virus.gte(29325e10) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        163: {
            title: "Virus Virus (CVU23)",
            description() { return "Add " + formatWhole(1) + " to base casual virus gain exponent." },
            cost: new Decimal(43977e16),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            unlocked() { return hasUpgrade("f", 162) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 163)) {
                        let color = player.f.virus.gte(43977e16) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        164: {
            title: "Infected Casual (CVU24)",
            description() { return "Infectivity adds to casual virus gain exponent." },
            cost: new Decimal(66495e21),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = infDoubleLog().pow(0.3).div(4)
                return eff
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("f", 164))
            },
            unlocked() { return hasUpgrade("f", 163) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 164)) {
                        let color = player.f.virus.gte(66495e21) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        165: {
            title: "Severe Casual (CVU25)",
            description() { return "Severity adds to casual virus gain exponent." },
            cost: new Decimal(14708e27),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = severityLog10().add(10).log10().pow(0.4).div(4)
                if (eff.gte(1e20)) eff = eff.div(1e20).pow(0.2).mul(1e20)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 165)
                return "+" + format(eff) + (eff.gte(1e20) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("f", 164) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 165)) {
                        let color = player.f.virus.gte(14708e27) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        166: {
            title: "Replicated Casual (CVU26)",
            description() { return "Replicators add to casual virus gain exponent." },
            cost: new Decimal(662e34),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = rPointsLog10().pow(0.25).div(2)
                return eff
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("f", 166))
            },
            unlocked() { return hasUpgrade("f", 165) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 166)) {
                        let color = player.f.virus.gte(662e34) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        167: {
            title: "Powerful Casuals (CVU27)",
            description() { return "Casual viruses boost casualty power effect." },
            cost: new Decimal(1918e40),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let exp = 0.4
                //if (inChallenge("ct",32)) exp = 0.05
                let eff = virusLog10().pow(exp)
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("f", 167))
            },
            unlocked() { return hasUpgrade("f", 166) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 167)) {
                        let color = player.f.virus.gte(1918e40) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        171: {
            title: "Fatal Casual (CVU31)",
            description() { return "Casual viruses boost fatality gain." },
            cost: new Decimal(23671e44),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = virusDoubleLog().pow(0.3)
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("f", 171))
            },
            unlocked() { return hasUpgrade("f", 167) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 171)) {
                        let color = player.f.virus.gte(23671e44) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        172: {
            title: "Casual MultiVoost (CVU32)",
            description() { return "Casual viruses boost FMBs." },
            cost: new Decimal(1451e50),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let exp = 2
                //if (inChallenge("ct",32)) exp = 0.3
                let eff = virusDoubleLog().pow(exp)
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 172))
            },
            unlocked() { return hasUpgrade("f", 171) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 172)) {
                        let color = player.f.virus.gte(1451e50) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        173: {
            title: "Case-ual Multipliers (CVU33)",
            description() { return "Cases add to CM base and unlock a buyable." },
            cost: new Decimal(63606e50),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = casesDoubleLog().pow(0.1).div(10)
                return eff
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("f", 173))
            },
            unlocked() { return hasUpgrade("f", 172) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 173)) {
                        let color = player.f.virus.gte(63606e50) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        174: {
            title: "Infected Softcaps (CVU34)",
            description() { return "Cases make DB13 softcap start later." },
            cost: new Decimal(63363e56),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = casesDoubleLog().pow(0.3).mul(100)
                return eff.floor()
            },
            effectDisplay() {
                return "+" + formatWhole(upgradeEffect("f", 174))
            },
            unlocked() { return hasUpgrade("f", 173) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 174)) {
                        let color = player.f.virus.gte(63363e56) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        175: {
            title: "Casual Softcaps (CVU35)",
            description() { return "Casual viruses make DB13 softcap start later." },
            cost: new Decimal(13946e62),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = virusDoubleLog().pow(1.5).mul(200)
                return eff.floor()
            },
            effectDisplay() {
                return "+" + formatWhole(upgradeEffect("f", 175))
            },
            unlocked() { return hasUpgrade("f", 174) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 175)) {
                        let color = player.f.virus.gte(13946e62) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        176: {
            title: "Exponent Exponent (CVU36)",
            description() { return "CVs dilate cases, gain " + format(1.5) + "x CVs, and unlock a buyable." },
            cost: new Decimal(49533e62),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = virusDoubleLog().pow(0.03)
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("f", 176))
            },
            unlocked() { return hasUpgrade("f", 175) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 176)) {
                        let color = player.f.virus.gte(49533e62) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        177: {
            title: "Casualer Virus (CVU37)",
            description() { return "Casualty adds to CVB11 base." },
            cost: new Decimal(24357e83),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = casualtyLog10().pow(0.1)
                return eff
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("f", 177))
            },
            unlocked() { return hasUpgrade("f", 176) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 177)) {
                        let color = player.f.virus.gte(24357e83) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        181: {
            title: "Unlimited Casuals (CVU41)",
            description() { return "<span style='font-size:9px;'>Remove cas. lim., its form. is better, it boosts CV gain, and RBs reset nothing.</span>" },
            cost: new Decimal(47652e146),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = player.f.casuals.add(1).dilate(0.305)
                if (hasUpgrade("in", 24)) eff = eff.pow(upgradeEffect("in", 24))
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("f", 181))
            },
            unlocked() { return hasUpgrade("f", 177) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 181)) {
                        let color = player.f.virus.gte(47652e146) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        182: {
            title: "Unlimited Interval (CVU42)",
            description() { return "Remove the interval limit, and unlock autobuy interval." },
            cost: new Decimal(2.15e215),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            unlocked() { return hasUpgrade("f", 181) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 182)) {
                        let color = player.f.virus.gte(2.15e215) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        183: {
            title: "Unlimited Multiplier (CVU43)",
            description() { return "Remove the rep mult limit, unlock auto mult, and it boosts itself." },
            cost: new Decimal(2.48e248),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = tmp.f.buyables[91].base.log10().pow(4.5).add(1)
                if (hasUpgrade("in", 24)) eff = eff.pow(upgradeEffect("in", 24))
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("f", 183))
            },
            unlocked() { return hasUpgrade("f", 182) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 183)) {
                        let color = player.f.virus.gte(2.48e248) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        184: {
            title: "Faster Replication (CVU44)",
            description() { return "Casual viruses slow interval scaling." },
            cost: new Decimal(2.56e256),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                // sqrt(1e9) / 10 > 2000, so the remaining increment is below 0.0001.
                const virus = player.f.virus
                if (virus.sign === 1 && virus.layer === 1 && virus.mag >= 1e9 && virus.mag < 9e15) return cappedVirusInterval
                let exp = 0.5
                //if (inChallenge("ct",32)) exp = 0.07
                let eff = virusLog10().pow(exp).div(10).add(1)
                eff = Decimal.div(0.2, eff).add(1).max(1)
                return eff.max(1.0001)
            },
            effectDisplay() {
                return format(1.2) + "x → " + format(upgradeEffect("f", 184), 4) + "x"
            },
            unlocked() { return hasUpgrade("f", 183) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 184)) {
                        let color = player.f.virus.gte(2.56e256) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        185: {
            title: "Slow Scaling (CVU45)",
            description() { return "Cases reduce FD scaling and Distant FMB scaling." },
            cost: new Decimal(1e286),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = casesDoubleLog().pow(0.1).div(7).min(0.4)
                let eff2 = casesDoubleLog().pow(0.15)
                return [eff, eff2]
            },
            effectDisplay() {
                const eff = upgradeEffect("f", 185)
                return "-" + format(eff[0]) + ", /" + format(eff[1])
            },
            unlocked() { return hasUpgrade("f", 184) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 185)) {
                        let color = player.f.virus.gte(1e286) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        186: {
            title: "Casualest Virus (CVU46)",
            description() { return "Each CVB11 adds 0.05 to its base." },
            cost: new Decimal(15e303),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = tmp.f.buyables[101].total.div(20)
                return eff
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("f", 186))
            },
            unlocked() { return hasUpgrade("f", 185) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 186)) {
                        let color = player.f.virus.gte(15e303) ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
        187: {
            title: "More Exponenter (CVU47)",
            description() { return "<span style='font-size:8px;'>Each CVB13 adds " + format(0.0033) + " to CVB12 base and autobuy CV buyables " + format(displayRate(1)) + " times per second.</span>" },
            cost: new Decimal("e367"),
            currencyDisplayName: "casual viruses",
            currencyInternalName: "virus",
            currencyLayer: "f",
            effect() {
                let eff = tmp.f.buyables[103].total.mul(0.0033)
                return eff
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("f", 187))
            },
            unlocked() { return hasUpgrade("f", 186) },
            style: {
                "background-color"() {
                    if (!hasUpgrade("f", 187)) {
                        let color = player.f.virus.gte("e367") ? "#3d2963" : "#bf8f8f"
                        return color
                    }
                }
            }
        },
    },
    buyables: {
        rows: 10,
        cols: 4,
        ...fatalityDimBuyables(),
        ...fatalityOtherBuyables(),
        ...fatalityAutoBuyables(),
        ...fatalityCasualBuyables(),
    },
    clickables: {
        rows: 6,
        cols: 4,
        11: {
            display() { return "<h2>Max All (M)</h2>" },
            canClick() { return true },
            onClick() { fatalityMaxAll() },
            unlocked() { return hasUpgrade("f", 51) },
            style: { 'height': '130px', 'width': '130px' },
        },
        12: {
            req: new Decimal("e4890"),
            gain() {
                let f = player.f.points.add(1).max(1)
                if (f.lt(tmp.f.clickables[12].req) && false /*inChallenge("ct", 32)*/) return decimalZero
                f = Decimal.pow(10, f.log10().div(5095).sub(1)).max(1).mul(tmp.f.clickables[12].gainmult)
                return f.floor()
            },
            next() {
                let gain = tmp.f.clickables[12].gain.add(1).max(1)
                let next = Decimal.pow(10, gain.div(tmp.f.clickables[12].gainmult).log10().add(1).max(1).mul(5095))
                return next
            },
            gainmult() {
                let mult = tmp.f.buyables[34].effect
                if (hasUpgrade("f", 94)) mult = mult.mul(upgradeEffect("f", 94))
                if (hasUpgrade("f", 104)) mult = mult.mul(upgradeEffect("f", 104))
                if (hasUpgrade("f", 114)) mult = mult.mul(upgradeEffect("f", 114))
                if (hasUpgrade("f", 85)) mult = mult.mul(upgradeEffect("f", 85))
                //if (hasMilestone("Us", 5)) return mult.mul(tmp.ct.effect)
                return mult//.mul(tmp.ct.effect).mul(tmp.Up.prpEff[0])
            },
            display() {
                const gain = tmp.f.clickables[12].gain
                let dis = "Reset Dimensions for +<h3>" + formatWhole(gain) + "</h3> casualty<br>"
                if (gain.lt(1000)) {
                    if (player.f.points.gte(tmp.f.clickables[12].req)) dis += "Next at " + format(tmp.f.clickables[12].next) + " fatality"
                    else dis += "Req: " + format(tmp.f.clickables[12].req) + " fatality"
                }
                const rate = displayMeasuredRate(gain.div(player.f.resetTime))
                if (rate.gte(10)) dis += "<br>" + format(rate) + "/s"
                else dis += "<br>" + format(rate.mul(60)) + "/min"
                return dis
            },
            canClick() {
                return player.f.points.gte(tmp.f.clickables[12].req) && !hasMilestone("f", 18)
            },
            onClick() {
                if (hasMilestone("f", 18)) return
                const chal = player.f.activeChallenge
                if (chal && canCompleteChallenge("f", chal)) {
                    if (fCompletable(chal)) { completeChallenge("f"); return }   // first completion: onComplete does the gain + reset
                    fCasualtyGain()                                              // already completed: gain + reset...
                    player.f.activeChallenge = null                              // ...then leave the challenge
                    return
                }
                fCasualtyGain()
            },
            style: {
                'height': '130px', 'width': '175px', 'font-size': '13px',
                'background-color'() {
                    let points = player.f.points
                    let color = "#bf8f8f"
                    if (points.gte(tmp.f.clickables[12].req)) color = "#3d2963"
                    return color
                }
            },
        },
        13: {
            display() {
                if (player.tab !== "f") return;

                return `<h2>Sacrifice</h2><br>
                Multiply Fatality Dimension 8 by ${format(this.effectnext().max(1))}.
                <br>Multiplier: x${format(this.effect())}`;
            },
            effect() {
                return hasChallenge("f", 32) ? boostedSacrifice() : baseSacrifice()
            },
            effectnext() {
                return fatalitySacEffect(player.f.buyables[11]).div(this.effect());
            },
            canClick() {
                return player.f.buyables[24].gte(1) &&
                    this.effectnext().gte(1);
            },
            onClick() {
                player.f.sac = player.f.sac.add(player.f.buyables[11]);

                if (!hasMilestone("f", 13)) {
                    for (const id of [11, 12, 13, 14, 21, 22, 23]) {
                        player.f.buyables[id] = decimalZero;
                    }
                }
            },
            unlocked() {
                return hasUpgrade("f", 83);
            },
            style: {
                height: "130px",
                width: "130px"
            }
        },
        14: {
            display() {
                return "<h2>Buy Max</h2>"
            },
            canClick() { return true },
            onClick() {
                layers.f.buyables[34].buyMax()
            },
            unlocked() {
                return hasMilestone("f", 16);
            },
            style: {
                'height': '130px', 'width': '130px',
                "background-color"() {
                    let color = "#3d2963"
                    return color
                }
            },
        },
        51: {
            display() { return "<h2>Max All (M)</h2>" },
            canClick() { return true },
            onClick() { casualtyMaxAll() },
            unlocked() { return hasMilestone("f", 16) },
            style: { 'height': '130px', 'width': '130px', 'background-color': "#3d2963" }
        },
        52: {
            display() {
                let dis = "Reset casuals for a Replicated Boost.<br>"
                dis += "Replicated Boosts: " + formatWhole(player.f.cboosts) + "/" + formatWhole(tmp.f.buyables[93].effect)
                return dis
            },
            canClick() { return player.f.casuals.gte(Decimal.dNumberMax) && player.f.cboosts.lt(tmp.f.buyables[93].effect) },
            onClick() {
                if (hasUpgrade("f", 181)) {
                    player.f.cboosts = tmp.f.buyables[93].effect
                }
                else {
                    player.f.casuals = decimalOne
                    player.f.cboosts = player.f.cboosts.add(1).max(1)
                }
            },
            style: {
                'height': '130px', 'width': '175px', 'font-size': '13px',
                'background-color'() {
                    let color = "#bf8f8f"
                    if (tmp.f.clickables[52].canClick) color = "#3d2963"
                    return color
                }
            }
        },
        ...fatalityAutoClickables(),
        ...fatalityCasualClickables(),
    },
    challenges: {
        rows: 6,
        cols: 2,
        11: {
            name: "Fatality Challenge 1",
            currencyDisplayName: "fatality",
            currencyInternalName: "points",
            currencyLayer: "f",
            challengeDescription: function () {
                let c11 = "Fatality power gain is divided by " + format(Decimal.dNumberMax) + "."
                if (inChallenge("f", 11)) c11 = c11 + " (In Challenge)"
                if (challengeCompletions("f", 11) == 1) c11 = c11 + " (Completed)"
                return c11
            },
            goal() {
                return LB_F_GOAL_E4890
            },
            onEnter() { fChallengeEnter() },
            onExit() { casualtyReset() },
            onComplete() { fCasualtyGain() },
            rewardDescription: "Unlock Fatality Dimension 1, 2, 3 Autobuyer.",
            unlocked() {
                return hasMilestone("f", 11)
            }
        },
        12: {
            name: "Fatality Challenge 2",
            currencyDisplayName: "fatality",
            currencyInternalName: "points",
            currencyLayer: "f",
            challengeDescription: function () {
                let c11 = "Multiplier per Fatality Dimension is " + format(1) + "."
                if (inChallenge("f", 12)) c11 = c11 + " (In Challenge)"
                if (challengeCompletions("f", 12) == 1) c11 = c11 + " (Completed)"
                return c11
            },
            goal() {
                return LB_F_GOAL_E4890
            },
            onEnter() { fChallengeEnter() },
            onExit() { casualtyReset() },
            onComplete() { fCasualtyGain() },
            rewardDescription: "Unlock Fatality Dimension 4, 5, 6 Autobuyer.",
            unlocked() {
                return hasMilestone("f", 11)
            }
        },
        21: {
            name: "Fatality Challenge 3",
            currencyDisplayName: "fatality",
            currencyInternalName: "points",
            currencyLayer: "f",
            challengeDescription: function () {
                let c11 = "Dimension cost scaling is " + format(100) + "x."
                if (inChallenge("f", 21)) c11 = c11 + " (In Challenge)"
                if (challengeCompletions("f", 21) == 1) c11 = c11 + " (Completed)"
                return c11
            },
            goal() {
                return LB_F_GOAL_E4890
            },
            onEnter() { fChallengeEnter() },
            onExit() { casualtyReset() },
            onComplete() { fCasualtyGain() },
            rewardDescription: "Unlock Fatality Dimension 7, 8, Multiplier Autobuyer.",
            unlocked() {
                return hasMilestone("f", 11)
            }
        },
        22: {
            name: "Fatality Challenge 4",
            currencyDisplayName: "fatality",
            currencyInternalName: "points",
            currencyLayer: "f",
            challengeDescription: function () {
                let c11 = "You can't buy Dimension Boosts. Multiplier Boosts cost Fatality Dimension " + formatWhole(6) + " and they are " + format(1.5) + " times stronger."
                if (inChallenge("f", 22)) c11 = c11 + " (In Challenge)"
                if (challengeCompletions("f", 22) == 1) c11 = c11 + " (Completed)"
                return c11
            },
            goal() {
                return LB_F_GOAL_E4890
            },
            onEnter() { fChallengeEnter() },
            onExit() { casualtyReset() },
            onComplete() { fCasualtyGain() },
            rewardDescription: "Unlock FDB and FMB Autobuyer.",
            unlocked() {
                return hasMilestone("f", 11)
            }
        },
        31: {
            name: "Casualty Challenge 1",
            currencyDisplayName: "fatality",
            currencyInternalName: "points",
            currencyLayer: "f",
            countsAs: [11, 12, 21, 22],
            challengeDescription: function () {
                let c11 = "All Fatality Challenges are applied at once. You can't gain deaths. Fatality gain is gain from " + format("e10,448") + " deaths."
                if (inChallenge("f", 31)) c11 = c11 + " (In Challenge)"
                if (challengeCompletions("f", 31) == 1) c11 = c11 + " (Completed)"
                return c11
            },
            goal() {
                return LB_F_GOAL_E20000
            },
            onEnter() { fChallengeEnter() },
            onExit() { casualtyReset() },
            onComplete() { fCasualtyGain() },
            rewardDescription() {
                let des = "Casualty boosts Casualty Dimensions."
                return des
            },
            rewardEffect() {
                let c12 = casualtyLog10().pow(1.5)
                return c12
            },
            rewardDisplay() { return "x" + format(this.rewardEffect()) },
            unlocked() {
                return player.f.best.gte("1e123456")
            },
            buttonColor: '#3d2963'
        },
        32: {
            name: "Casualty Challenge 2",
            currencyDisplayName: "fatality",
            currencyInternalName: "points",
            currencyLayer: "f",
            challengeDescription: function () {
                let c11 = "Fatality Multiplier Boosts are useless."
                if (inChallenge("f", 32)) c11 = c11 + " (In Challenge)"
                if (challengeCompletions("f", 32) == 1) c11 = c11 + " (Completed)"
                return c11
            },
            goal() {
                return LB_F_GOAL_E49000
            },
            onEnter() { fChallengeEnter() },
            onExit() { casualtyReset() },
            onComplete() { fCasualtyGain() },
            rewardDescription() {
                let des = "Sacrifice multiplier is cubed."
                return des
            },
            unlocked() {
                return player.f.best.gte("1e135000")
            },
            buttonColor: '#3d2963'
        },
        41: {
            name: "Casualty Challenge 3",
            currencyDisplayName: "fatality",
            currencyInternalName: "points",
            currencyLayer: "f",
            challengeDescription: function () {
                let c11 = "Fatality Dimension cost scaling is " + format(Decimal.dNumberMax) + "x."
                if (inChallenge("f", 41)) c11 = c11 + " (In Challenge)"
                if (challengeCompletions("f", 41) == 1) c11 = c11 + " (Completed)"
                return c11
            },
            goal() {
                return LB_F_GOAL_E115000
            },
            onEnter() { fChallengeEnter() },
            onExit() { casualtyReset() },
            onComplete() { fCasualtyGain() },
            rewardDescription() {
                let des = "Reduce the Fatality Dimension cost scaling by " + formatWhole(1) + "."
                return des
            },
            unlocked() {
                return player.f.best.gte("1e295000")
            },
            buttonColor: '#3d2963'
        },
        42: {
            name: "Casualty Challenge 4",
            currencyDisplayName: "fatality",
            currencyInternalName: "points",
            currencyLayer: "f",
            challengeDescription: function () {
                let c11 = "Fatality gain is ^" + format(0.1) + "."
                if (inChallenge("f", 42)) c11 = c11 + " (In Challenge)"
                if (challengeCompletions("f", 42) == 1) c11 = c11 + " (Completed)"
                return c11
            },
            goal() {
                return LB_F_GOAL_E14000
            },
            onEnter() { fChallengeEnter() },
            onExit() { casualtyReset() },
            onComplete() { fCasualtyGain() },
            rewardDescription() {
                let des = "Fatality gain is ^" + format(1.05) + " and casualty power effect is ^" + format(1.5) + "."
                return des
            },
            unlocked() {
                return player.f.best.gte("1e352000")
            },
            buttonColor: '#3d2963'
        },
        51: {
            name: "Casualty Challenge 5",
            currencyDisplayName: "fatality",
            currencyInternalName: "points",
            currencyLayer: "f",
            challengeDescription: function () {
                let c11 = "Fatality gain is dilated to " + format(0.75) + "."
                if (inChallenge("f", 51)) c11 = c11 + " (In Challenge)"
                if (challengeCompletions("f", 51) == 1) c11 = c11 + " (Completed)"
                return c11
            },
            goal() {
                return LB_F_GOAL_E8700
            },
            onEnter() { fChallengeEnter() },
            onExit() { casualtyReset() },
            onComplete() { fCasualtyGain() },
            rewardDescription() {
                let des = "FMBs are " + format(1.2) + " times stronger."
                return des
            },
            unlocked() {
                return player.f.best.gte("1e438000")
            },
            buttonColor: '#3d2963'
        },
        52: {
            name: "Casualty Challenge 6",
            currencyDisplayName: "fatality",
            currencyInternalName: "points",
            currencyLayer: "f",
            challengeDescription: function () {
                let c11 = "Fatality power is useless."
                if (inChallenge("f", 52)) c11 = c11 + " (In Challenge)"
                if (challengeCompletions("f", 52) == 1) c11 = c11 + " (Completed)"
                return c11
            },
            goal() {
                return LB_F_GOAL_E87600
            },
            onEnter() { fChallengeEnter() },
            onExit() { casualtyReset() },
            onComplete() { fCasualtyGain() },
            rewardDescription() {
                let des = "Fatality gain is ^" + format(1.05) + " and Fatality Dimension Multiplier boosts Casualty Dimensions."
                return des
            },
            rewardEffect() {
                let c12 = tmp.f.buyables[31].effect.pow(2e-4)
                return c12
            },
            rewardDisplay() { return "x" + format(this.rewardEffect()) },
            unlocked() {
                return player.f.best.gte("1e535000")
            },
            buttonColor: '#3d2963'
        },
        61: {
            name: "Casualty Challenge 7",
            currencyDisplayName: "fatality",
            currencyInternalName: "points",
            currencyLayer: "f",
            countsAs: [12],
            challengeDescription: function () {
                let c11 = "Fatality Dimension Boosts are the only thing that boosts fatality dimensions."
                if (inChallenge("f", 61)) c11 = c11 + " (In Challenge)"
                if (challengeCompletions("f", 61) == 1) c11 = c11 + " (Completed)"
                return c11
            },
            goal() {
                return LB_F_GOAL_E115900
            },
            onEnter() { fChallengeEnter() },
            onExit() { casualtyReset() },
            onComplete() { fCasualtyGain() },
            rewardDescription() {
                let des = "Fatality boosts Fatality Dimension Boosts."
                return des
            },
            rewardEffect() {
                let c12 = fatalityLog10().pow(0.7).dilate(1.2)
                return c12
            },
            rewardDisplay() { return "x" + format(this.rewardEffect()) },
            unlocked() {
                return player.f.best.gte("1e680000")
            },
            buttonColor: '#3d2963'
        },
        62: {
            name: "Casualty Challenge 8",
            currencyDisplayName: "fatality",
            currencyInternalName: "points",
            currencyLayer: "f",
            countsAs: [12],
            challengeDescription: function () {
                let c11 = "Casualty power is the only thing that boosts fatality dimensions."
                if (inChallenge("f", 62)) c11 = c11 + " (In Challenge)"
                if (challengeCompletions("f", 62) == 1) c11 = c11 + " (Completed)"
                return c11
            },
            goal() {
                return LB_F_GOAL_E266000
            },
            onEnter() { fChallengeEnter() },
            onExit() { casualtyReset() },
            onComplete() { fCasualtyGain() },
            rewardDescription() {
                let des = "Fatality boosts casualty power effect."
                return des
            },
            rewardEffect() {
                let c12 = fatalityDoubleLog().pow(0.1).sub(1).mul(0.8).add(1)
                return c12
            },
            rewardDisplay() { return "^" + format(this.rewardEffect()) },
            unlocked() {
                return player.f.best.gte("1e1010101")
            },
            buttonColor: '#3d2963'
        },
    },
    bars: {
        NextCD: makeNextBar({
            tab: "Casualty Dimensions", steps: CD_BAR_STEPS,
            unlocked: (id) => tmp.f.buyables[id].unlocked,
            goalText: "a new Dimension", doneText: "All Dimensions Unlocked"
        }),
        NextCC: makeNextBar({
            tab: "Challenges", steps: CC_BAR_STEPS,
            unlocked: (id) => tmp.f.challenges[id]?.unlocked,
            goalText: "a new Challenge", doneText: "All Challenges Unlocked"
        }),
    },
});

// Match the exact ownership and challenge checks, including deactivation.
// The two upgrade effects are read at the same position in the temp pass.
layers.f.DimScaling.tempInputs = () => [
    inChallenge("f", 41), inChallenge("f", 21),
    hasUpgrade("f", 65), hasUpgrade("f", 73), hasUpgrade("f", 84),
    hasUpgrade("f", 111), hasUpgrade("f", 115), hasUpgrade("f", 122), hasUpgrade("f", 134),
    hasUpgrade("f", 154) && upgradeEffect("f", 154),
    hasUpgrade("f", 185) && upgradeEffect("f", 185)[0],
    hasChallenge("f", 41), hasUpgrade("in", 35)
]
layers.f.buyables[33].sScale.tempInputs = () => [
    hasUpgrade("in", 54) && upgradeEffect("in", 54),
    hasUpgrade("in", 55) && upgradeEffect("in", 55)
]
layers.f.upgrades[183].effect.tempInputs = () => [
    tmp.f.buyables[91].base, hasUpgrade("in", 24) && upgradeEffect("in", 24)
]
layers.f.clickables[13].effect.tempInputs = () => [player.f.sac, hasChallenge("f", 32)]


const MUTATIONS = ["C", "CO", "COB", "COV", "COVA", "COVE", "COVO", "COVI", "COVIS", "COVIR", "COVIC", "COVIP", "COVIT", "COVIM", "COVID"]
var inRespecGrace = 0
var inChalGrace = 0

addLayer("in", {
    name: "infecters", // This is optional, only used in a few places, If absent it just uses the layer id.
    symbol: "IN", // This appears on the layer's node. Default is the id with the first letter capitalized
    position: 0, // Horizontal position within a row. By default it uses the layer id and sorts in alphabetical order
    startData() {
        return {
            unlocked: false,
            points: decimalZero,
            best: decimalZero,
            total: decimalZero,
            infPower: decimalZero,
            infDisease: decimalZero,
            rna: decimalZero,
            mrna: decimalZero,
            mmna: decimalZero,
            crna: decimalZero,
            mutations: decimalZero,
            corMutations: decimalZero,
            challPoints: [decimalZero, decimalZero], // Boostless and Logarithm challenge points
            inQuarantine: false,
            autob: false,
        }
    },
    color: "#34c29a",
    nodeStyle() {
        return { "background-color": (player.in.unlocked || canReset("in")) ? "#34c29a" : "#bf8f8f" }
    },
    requires: new Decimal(1.7e32), // Can be a function that takes requirement increases into account
    resource: "infecters", // Name of prestige currency
    resourceSingular: "infecter",
    baseResource: "uncoaters", // Name of resource prestige is based on
    baseResourceSingular: "uncoater",
    baseAmount() { return player.u.points }, // Get the current amount of baseResource
    type: "static",
    exponent: new Decimal(1.4),
    base: new Decimal(1e5),
    branches: ["u", "s", "d"],
    row: 3,
    hotkeys: [
        {
            key: "n", description: "N: Reset for infecters", onPress() {
                if (canReset(this.layer))
                    doReset(this.layer)
            }
        },
    ],
    layerShown() {
        let shown = hasUpgrade("f", 181)
        if (player.in.unlocked) shown = true
        return shown// && player.uv.tree == "normal"
    },
    tooltip() {
        //let s = player.e.points.gte(tet10(tmp.in.qStart))?" Quarantined":player.e.points.gte(tet10(tmp.in.scStart))?" Social Distant":""
        return pluralizeWhole(player.in.points, " infecter", " infecters")
    },
    doReset(resettingLayer) {
        let keep = [];
        if (layers[resettingLayer].row > this.row) layerDataReset(this.layer, keep)
    },
    effectBase() {
        let eff = LB_IN_EFF_BASE
        if (hasUpgrade("in", 22)) eff = eff.add(upgradeEffect("in", 22))
        if (hasUpgrade("in", 26)) eff = eff.add(upgradeEffect("in", 26)[1])
        eff = eff.mul(buyableEffect("in", 12))
        if (hasUpgrade("in", 66)) eff = eff.mul(upgradeEffect("in", 66))
        if (hasUpgrade("in", 73)) eff = eff.mul(upgradeEffect("in", 73))
        return eff
    },
    effect() {
        let eff = tmp.in.effectBase.pow(player.in.points).sub(1).mul(buyableEffect("in", 11))
        if (hasUpgrade("in", 14)) eff = eff.mul(upgradeEffect("in", 14)[0])
        if (hasUpgrade("in", 21)) eff = eff.mul(upgradeEffect("in", 21))
        if (hasUpgrade("in", 23)) eff = eff.mul(upgradeEffect("in", 23))
        if (hasUpgrade("in", 32)) eff = eff.mul(upgradeEffect("in", 32))
        if (hasUpgrade("in", 36)) eff = eff.mul(upgradeEffect("in", 36))
        if (hasUpgrade("in", 112)) eff = eff.mul(upgradeEffect("in", 112))
        if (hasUpgrade("in", 121)) eff = eff.mul(upgradeEffect("in", 121))
        if (hasUpgrade("in", 122)) eff = eff.mul(upgradeEffect("in", 122))
        if (hasUpgrade("in", 126)) eff = eff.mul(upgradeEffect("in", 126))
        if (hasAchievement("a", 74)) eff = eff.mul(tmp.a.achievements[74].effect)
        return eff
    },
    effectDescription() {
        return "which " + pluralizeWhole(player.in.points, 'produces ', 'produce ', true) + layerText("h2", "in", format(displayRate(tmp.in.effect))) + " infection power per second"
    },
    infPowerEff() {
        let exp = decimalOne
        if (hasUpgrade("in", 31)) exp = exp.mul(upgradeEffect("in", 31))
        if (hasUpgrade("in", 135)) exp = exp.mul(upgradeEffect("in", 135))
        let eff = player.in.infPower.add(1).dilate(0.75).pow(exp)
        if (eff.gte(LB_EEE25)) eff = eff.log10().log10().pow(4e23).pow10()

        let eff2 = player.in.infPower.add(1).log10().pow(1.5).mul(30).floor()
        return [eff, eff2]
    },
    infPowerEffDesc() {
        const eff = tmp.in.infPowerEff
        let des = "You have " + layerText("h2", "in", format(player.in.infPower)) + " infection power, which boosts cases gain by ^" +
            layerText("h2", "in", format(eff[0])) + ", and makes DB13 softcap start " + layerText("h2", "in", formatWhole(eff[1])) + " later"
        return des
    },
    infDiseaseEff() {
        let exp = LB_IN_DISEASE_EXP
        if (hasUpgrade("in", 143)) exp = exp.mul(upgradeEffect("in", 143))

        let dil = decimalOne
        if (hasUpgrade("in", 156)) dil = dil.mul(upgradeEffect("in", 156))
        if (hasUpgrade("in", 171)) dil = dil.mul(upgradeEffect("in", 171))
        if (hasUpgrade("in", 195)) dil = dil.mul(upgradeEffect("in", 195))

        let eff = player.in.infDisease.pow(exp).dilate(dil)
        return eff
    },
    infDiseaseGain() {
        if (player.in.infPower.lt(LB_E327)) return decimalZero
        const disGainEff = tmp.in.buyables[41].effect
        let eff = infPowerLog10().div(327)
        if (hasUpgrade("in", 151)) eff = eff.mul(upgradeEffect("in", 151))
        eff = eff.mul(disGainEff).pow(disGainEff)
        if (hasUpgrade("in", 113)) eff = eff.mul(upgradeEffect("in", 113))
        if (hasUpgrade("in", 116)) eff = eff.mul(upgradeEffect("in", 116))
        if (hasUpgrade("in", 124)) eff = eff.mul(upgradeEffect("in", 124))
        if (hasUpgrade("in", 142)) eff = eff.mul(upgradeEffect("in", 142))
        if (hasAchievement("a", 74)) eff = eff.mul(tmp.a.achievements[74].effect)
        if (hasChallenge("in", 12)) eff = eff.mul(27525000)
        return eff
    },
    infDiseaseDesc() {
        if (player.tab !== "in" && !(tmp.other && tmp.other.splitScreen)) return tmp.in.infDiseaseDesc || ""
        const x = player.in.infDisease
        const eff = tmp.in.infDiseaseEff
        const gain = displayRate(tmp.in.infDiseaseGain)
        let des = "You have " + layerText("h2", "in", format(x)) + " infectious " + pluralize(x, "disease", "diseases", true) + ", which " + pluralize(x, "boosts", "boost", true) + " Fatality Dimension Boosts by " +
            layerText("h2", "in", format(eff)) + "<br>"
        des += "You are gaining " + layerText("h2", "in", format(gain)) + " infectious " + pluralize(gain, "disease", "diseases", true) + " per second (starts at " + format("e327") + " infection power)"
        return des
    },
    immunity() {
        let i = LB_IN_IMMUNITY_BASE.div(buyableEffect("in", 13))
        if (hasUpgrade("in", 13)) i = i.div(upgradeEffect("in", 13))
        if (hasUpgrade("in", 25)) i = i.div(upgradeEffect("in", 25))
        if (hasUpgrade("in", 33)) i = i.div(upgradeEffect("in", 33))
        if (hasUpgrade("in", 52)) i = i.div(upgradeEffect("in", 52))
        if (hasUpgrade("in", 152)) i = i.div(upgradeEffect("in", 152))
        if (hasUpgrade("in", 56)) i = i.div(1.25)
        if (hasUpgrade("in", 14)) i = i.div(upgradeEffect("in", 14)[1])
        if (hasUpgrade("in", 16)) i = i.div(upgradeEffect("in", 16)[0])
        if (hasUpgrade("in", 26)) i = i.div(upgradeEffect("in", 26)[0])
        if (hasChallenge("in", 12)) i = i.div(challengeEffect("in", 12))
        return i
    },
    immCap() {
        let i = inverseImmunity()
        if (i.gte(0.064)) i = i.div(0.064).pow(0.4).mul(0.064)
        i = Decimal.add(3.43, i).min(1.79769e308)
        if (i.gte(3.75)) i = i.div(3.75).pow(0.3).mul(3.75)
        if (i.gte(3.85)) i = i.div(3.85).pow(0.333).mul(3.85)
        if (i.gte(3.95)) i = i.div(3.95).pow(0.2).mul(3.95)
        if (i.gte(4)) i = i.add(6).log10().pow(1.3).add(3)
        if (i.gte(4.03)) i = i.div(4.03).pow(0.45).mul(4.03)
        if (i.gte(4.046)) i = i.div(4.046).pow(0.2).mul(4.046)
        if (i.gte(4.065)) i = i.div(4.065).pow(0.05).mul(4.065)
        let cap = tet10(i)
        return cap
    },
    immunityDesc() {
        const eff = tmp.in.immCap
        let des = "You have " + layerText("h2", "in", format(tmp.in.immunity)) + " immunity, which makes cases gain (hardcapped) at " +
            layerText("h2", "in", format(eff))
        return des
    },
    buyCap() {
        let eff = buyableEffect("in", 31).mul(1e6)
        return eff.floor()
    },
    getPathsLeft() {
        let paths = 1
        if (hasUpgrade("in", 62)) paths -= 1
        if (hasUpgrade("in", 65)) paths -= 1
        if (hasUpgrade("in", 72)) paths -= 1
        if (hasUpgrade("in", 131)) paths += 1
        if (hasUpgrade("in", 145)) paths += 1
        return paths
    },
    getII() {
        const row1Total = tmp.in.buyables[11].total.add(tmp.in.buyables[12].total).add(tmp.in.buyables[13].total)
        const row2Total = tmp.in.buyables[21].total.add(tmp.in.buyables[22].total).add(tmp.in.buyables[23].total)
        return row1Total.add(row2Total.mul(10))
    },
    getIISpent() {
        if (tmp.in.deactivated) return decimalZero
        const owned = ownedEntryFor(_upgradeSets, "in", player.in.upgrades)
        // Costs in rows 5–7 are constants. A temp rebuild replaces the table.
        if (owned.iiTable === tmp.in.upgrades && owned.iiSpent !== undefined) return owned.iiSpent
        let spent = decimalZero
        for (let i = 50; i <= 80; i++) {
            if (hasUpgrade("in", i)) {
                const cost = tmp.in.upgrades[i]?.cost
                if (cost !== undefined) {
                    spent = spent.add(cost)
                }
            }
        }
        owned.iiTable = tmp.in.upgrades
        owned.iiSpent = Decimal._owned(spent)
        return owned.iiSpent
    },
    getIILeft() {
        return tmp.in.getII.sub(tmp.in.getIISpent)
    },
    getIIDesc() {
        const eff = tmp.in.getII
        const left = tmp.in.getIILeft
        let des = "You have " + layerText("h2", "in", formatWhole(left)) + " infected " + pluralize(left, "infection (", "infections (", true)
            + layerText("h2", "in", formatWhole(eff)) + " total)"
        return des
    },
    update(diff) {
        if (!player.in.unlocked) return
        if (inChalGrace > 0) {
            inChalGrace--
            player.points = getStartPoints()
        }
        if (inRespecGrace > 0) {
            inRespecGrace--
            player.in.infPower = decimalZero
            return
        }

        player.in.infPower = player.in.infPower.add(tmp.in.effect.mul(diff))
        if (hasMilestone("in", 2)) player.in.infDisease = player.in.infDisease.add(tmp.in.infDiseaseGain.mul(diff))
        if (player.in.autob) {
            const tb = tmp.in.buyables
            const bs = layers.in.buyables
            const ids = [11, 12, 13, 21, 22, 23]
            for (let i = 0; i < ids.length; i++) {
                const id = ids[i]
                if (tb[id] && tb[id].unlocked && tb[id].canAfford) bs[id].buyMax()
            }
        }
    },
    tabFormat: {
        "Main": {
            content: [
                function () { if (player.tab == "in") return "main-display" },
                function () { if (player.tab == "in") return "prestige-button" },
                function () { if (player.tab == "in") return "resource-display" },
                "blank",
                ["raw-html", function () {
                    if (player.tab != "in") return
                    let dis = tmp.in.infPowerEffDesc + "<br><br>" + tmp.in.immunityDesc
                    return dis
                }],
                "blank",
                function () { if (player.tab == "in" && player.subtabs.in.mainTabs == "Main") return ["upgrades", [1, 2, 3, 4, 19]] }
            ]
        },
        "Milestones": {
            content: [
                function () { if (player.tab == "in") return "main-display" },
                function () { if (player.tab == "in") return "prestige-button" },
                function () { if (player.tab == "in") return "resource-display" },
                "blank",
                ["raw-html", function () {
                    if (player.tab != "in") return
                    let dis = tmp.in.infPowerEffDesc + "<br><br>" + tmp.in.immunityDesc
                    return dis
                }],
                "blank",
                "milestones"
            ],
        },
        "Buyables": {
            content: [
                function () { if (player.tab == "in") return "main-display" },
                function () { if (player.tab == "in") return "prestige-button" },
                function () { if (player.tab == "in") return "resource-display" },
                "blank",
                ["raw-html", function () {
                    if (player.tab != "in") return
                    const IIDesc = hasMilestone("in", 1) ? tmp.in.getIIDesc : ""
                    let dis = tmp.in.infPowerEffDesc + "<br><br>" + tmp.in.immunityDesc + "<br><br>" + IIDesc
                    return dis
                }],
                "blank",
                ["display-text", "Each buyable gives a free level to the buyables on its left."],
                ["display-text", function () { if (hasMilestone("in", 1)) return "Each Row 1 buyable level gives " + formatWhole(1) + " infected infection." }],
                ["display-text", function () { if (hasUpgrade("in", 146)) return "Each Row 2 buyable level gives " + formatWhole(10) + " infected infections." }],
                function () { if (player.tab == "in" && player.subtabs.in.mainTabs == "Buyables") return ["buyables", [1, 2]] },
                function () { if (player.tab == "in" && player.subtabs.in.mainTabs == "Buyables") return ["buyable", 31] },
            ],
            shouldNotify() { return tmp.in.buyables[31].canAfford },
            unlocked() { return hasMilestone("in", 0) }
        },
        "Infections": {
            content: [
                function () { if (player.tab == "in") return "main-display" },
                function () { if (player.tab == "in") return "prestige-button" },
                function () { if (player.tab == "in") return "resource-display" },
                "blank",
                ["raw-html", function () {
                    if (player.tab != "in") return
                    const IIDesc = hasMilestone("in", 1) ? tmp.in.getIIDesc : ""
                    let dis = tmp.in.infPowerEffDesc + "<br><br>" + tmp.in.immunityDesc + "<br><br>" + IIDesc
                    return dis
                }],
                "blank",
                "respec-button",
                ["upgrade", 51],
                ["row", [["upgrade", 52], ["upgrade", 53]]],
                ["row", [["upgrade", 54], ["upgrade", 55]]],
                ["upgrade", 56],
                ["upgrade", 61],
                ["row", [["upgrade", 62], ["upgrade", 65], ["upgrade", 72]]],
                ["row", [["upgrade", 63], ["upgrade", 66], ["upgrade", 73]]],
                ["row", [["upgrade", 64], ["upgrade", 71], ["upgrade", 74]]],
                ["upgrade", 75],
                ["upgrade", 76],
            ],
            unlocked() { return hasMilestone("in", 1) }
        },
        "Diseases": {
            content: [
                function () { if (player.tab == "in") return "main-display" },
                function () { if (player.tab == "in") return "prestige-button" },
                function () { if (player.tab == "in") return "resource-display" },
                "blank",
                ["raw-html", function () {
                    if (player.tab != "in") return
                    let dis = tmp.in.infPowerEffDesc + "<br><br>" + tmp.in.immunityDesc + "<br><br>" + tmp.in.infDiseaseDesc
                    return dis
                }],
                "blank",
                function () { if (player.tab == "in" && player.subtabs.in.mainTabs == "Diseases") return ["upgrades", [11, 12, 13, 14, 15]] },
                function () { if (player.tab == "in" && player.subtabs.in.mainTabs == "Diseases") return ["buyables", [4]] },
            ],
            unlocked() { return hasMilestone("in", 2) }
        },
        "Challenges": {
            content: [
                function () { if (player.tab == "in") return "main-display" },
                function () { if (player.tab == "in") return "prestige-button" },
                function () { if (player.tab == "in") return "resource-display" },
                "blank",
                ["raw-html", function () {
                    if (player.tab != "in") return
                    let dis = tmp.in.infPowerEffDesc + "<br><br>" + tmp.in.immunityDesc
                    return dis
                }],
                "blank",
                "challenges"
            ],
            unlocked() { return hasMilestone("in", 3) }
        },
    },
    milestones: {
        0: {
            requirementDescription: () => formatWhole(6) + " infecters",
            effectDescription: "Unlock Buyables and Casual Virus buyables cost nothing.",
            done() { return player.in.points.gte(6) }
        },
        1: {
            requirementDescription: () => formatWhole(13) + " infecters",
            effectDescription: "Unlock Infected Infections.",
            done() { return player.in.points.gte(13) }
        },
        2: {
            requirementDescription: () => formatWhole(18) + " infecters",
            effectDescription: "Unlock Infectious Diseases and autobuy buyables.",
            toggles: [["in", "autob"]],
            done() { return player.in.points.gte(18) }
        },
        3: {
            requirementDescription: () => formatWhole(47) + " infecters",
            effectDescription: "Unlock Infection Challenges, buy max infecters, and buyables cost nothing.",
            done() { return player.in.points.gte(47) }
        },
    },
    upgrades: {
        11: {
            title: "Infected (INU11)",
            description: "Infection power boosts VU12 after softcap.",
            currencyDisplayName: "infection power",
            currencyInternalName: "infPower",
            currencyLayer: "in",
            cost: new Decimal(200),
            effect() {
                return infPowerLog10().pow(150)
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("in", 11))
            },
        },
        12: {
            title: "Infected Virus (INU12)",
            description() {
                return "Infection power boosts casual virus gain and CVU47 buys " + formatWhole(10) +
                    "x more and " + formatWhole(2) + "x faster."
            },
            currencyDisplayName: "infection power",
            currencyInternalName: "infPower",
            currencyLayer: "in",
            cost: new Decimal(250),
            effect() {
                return player.in.infPower.add(1).pow(20)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("in", 12))
            },
            unlocked() { return hasUpgrade("in", 11) }
        },
        13: {
            title: "Infected Immunity (INU13)",
            description: "Infection power divides immunity.",
            currencyDisplayName: "infection power",
            currencyInternalName: "infPower",
            currencyLayer: "in",
            cost: new Decimal(2000),
            effect() {
                return slog10(player.in.infPower.add(10)).pow(3)
            },
            effectDisplay() {
                return "/" + format(upgradeEffect("in", 13))
            },
            unlocked() { return hasUpgrade("in", 12) }
        },
        14: {
            title: "Infected Cases (INU14)",
            description: "Cases boost infection power gain and divide immunity.",
            currencyDisplayName: "infection power",
            currencyInternalName: "infPower",
            currencyLayer: "in",
            cost: new Decimal(3000),
            effect() {
                let exp = decimalTwo
                if (hasUpgrade("in", 64)) exp = exp.mul(upgradeEffect("in", 64))
                let eff = casesDoubleLog().add(10).log10().pow(exp)
                let eff2 = slog10(player.points.add(10)).pow(1.4)
                return [eff, eff2]
            },
            effectDisplay() {
                const eff = upgradeEffect("in", 14)
                return "x" + format(eff[0]) + ", /" + format(eff[1])
            },
            unlocked() { return hasUpgrade("in", 13) }
        },
        15: {
            title: "Infected Boost (INU15)",
            description: "Infecters add to DB13 base, SU31 and FU25 buy max.",
            currencyDisplayName: "infection power",
            currencyInternalName: "infPower",
            currencyLayer: "in",
            cost: new Decimal(15e3),
            effect() {
                return player.in.points.div(2e3)
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("in", 15))
            },
            unlocked() { return hasUpgrade("in", 14) }
        },
        16: {
            title: "Infect Infect (INU16)",
            description: "Infectivity divides immunity and boosts VU12 after softcap.",
            currencyDisplayName: "infection power",
            currencyInternalName: "infPower",
            currencyLayer: "in",
            cost: new Decimal(2e4),
            effect() {
                let eff = slog10(player.i.points.add(10)).pow(0.5)
                let eff2 = infLog10().pow(0.08)
                if (eff2.gte("ee21")) eff2 = Decimal.pow(10, eff2.div("ee21").log10().pow(0.8)).mul("ee21")
                return [eff, eff2]
            },
            effectDisplay() {
                const eff = upgradeEffect("in", 16)
                return "/" + format(eff[0]) + ", ^" + format(eff[1]) + (eff[1].gte("ee21") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("in", 15) }
        },
        21: {
            title: "Infected Infectivity (INU21)",
            description() {
                return "Infectivity boosts IN power gain and FD autobuyers buy " + formatWhole(1e6) +
                    "x more."
            },
            currencyDisplayName: "infection power",
            currencyInternalName: "infPower",
            currencyLayer: "in",
            cost: new Decimal(3e4),
            effect() {
                let eff = infDoubleLog().pow(0.3)
                if (hasUpgrade("in", 42)) eff = eff.pow(upgradeEffect("in", 42))
                if (eff.gte("ee10")) eff = Decimal.pow(10, eff.div("ee10").log10().pow(0.85)).mul("ee10")
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("in", 21)
                return "x" + format(eff) + (eff.gte("ee10") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("in", 16) }
        },
        22: {
            title: "Infected Infecters (INU22)",
            description: "Infection power adds to infecter base.",
            currencyDisplayName: "infection power",
            currencyInternalName: "infPower",
            currencyLayer: "in",
            cost: new Decimal(25e4),
            effect() {
                return infPowerLog10()
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("in", 22))
            },
            unlocked() { return hasUpgrade("in", 21) }
        },
        23: {
            title: "Infected Casuals (INU23)",
            description() {
                return "Casuals boost infection power gain and CVU47 buys " + formatWhole(100) +
                    "x more and " + formatWhole(2) + "x faster."
            },
            currencyDisplayName: "infection power",
            currencyInternalName: "infPower",
            currencyLayer: "in",
            cost: new Decimal(5e5),
            effect() {
                let eff = casualsLog().pow(0.2)
                if (hasUpgrade("in", 74)) eff = eff.pow(upgradeEffect("in", 74))
                if (eff.gte("ee26")) eff = eff.log10().div(10).pow(4e24)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("in", 23)
                return "x" + format(eff) + (eff.gte("ee26") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("in", 22) }
        },
        24: {
            title: "Casualer Infection (INU24)",
            description: "Infection power boosts CVU41 and CVU43.",
            currencyDisplayName: "infection power",
            currencyInternalName: "infPower",
            currencyLayer: "in",
            cost: new Decimal(4e9),
            effect() {
                return infPowerLog10().pow(0.8)
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("in", 24))
            },
            unlocked() { return hasUpgrade("in", 23) }
        },
        25: {
            title: "Casual Immunity (INU25)",
            description: "Casuals divide immunity.",
            currencyDisplayName: "infection power",
            currencyInternalName: "infPower",
            currencyLayer: "in",
            cost: new Decimal(7e9),
            effect() {
                return casualsLog().add(10).log10().div(4).max(1).min(2)
            },
            effectDisplay() {
                return "/" + format(upgradeEffect("in", 25))
            },
            unlocked() { return hasUpgrade("in", 24) }
        },
        26: {
            title: "Infected Casualty (INU26)",
            description: "Casualty divides immunity and adds to infecter base.",
            currencyDisplayName: "infection power",
            currencyInternalName: "infPower",
            currencyLayer: "in",
            cost: new Decimal(2e11),
            effect() {
                const base = casualtyDoubleLog()
                let eff = base.pow(0.5).div(2).max(1).min(2)
                let eff2 = base.pow(2).div(5)
                return [eff, eff2]
            },
            effectDisplay() {
                const eff = upgradeEffect("in", 26)
                return "/" + format(eff[0]) + ", +" + format(eff[1])
            },
            unlocked() { return hasUpgrade("in", 25) }
        },
        31: {
            title: "Powerful Infection (INU31)",
            description: "Casuals boost infection power first effect.",
            currencyDisplayName: "infection power",
            currencyInternalName: "infPower",
            currencyLayer: "in",
            cost: new Decimal(1e13),
            effect() {
                return casualsLog().pow(0.253)
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("in", 31))
            },
            unlocked() { return hasUpgrade("in", 26) }
        },
        32: {
            title: "Multiplied Infection (INU32)",
            description: "FMBs boost infection power gain.",
            currencyDisplayName: "infection power",
            currencyInternalName: "infPower",
            currencyLayer: "in",
            cost: new Decimal(5e85),
            effect() {
                return Decimal.pow(1.001, player.f.buyables[33])
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("in", 32))
            },
            unlocked() { return hasUpgrade("in", 31) }
        },
        33: {
            title: "MultiDivide Immunity (INU33)",
            description: "FMBs divide immunity.",
            currencyDisplayName: "infection power",
            currencyInternalName: "infPower",
            currencyLayer: "in",
            cost: new Decimal(1e109),
            effect() {
                let eff = Decimal.pow(1.00001, player.f.buyables[33])
                if (eff.gte(1.5)) eff = eff.div(1.5).pow(0.1).mul(1.5)
                if (eff.gte(2)) eff = eff.log(2).pow(0.2).mul(2)
                if (eff.gte(3)) eff = slog10(eff.add(7)).add(2)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("in", 33)
                return "/" + format(eff) + (eff.gte(1.5) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("in", 32) }
        },
        34: {
            title: "Self Voost (INU34)",
            description() { return "Infection power divides CVB13 scaling base and its softcap starts " + formatWhole(400) + " later." },
            currencyDisplayName: "infection power",
            currencyInternalName: "infPower",
            currencyLayer: "in",
            cost: new Decimal(4e109),
            effect() {
                let eff = infPowerDoubleLog().pow(18)
                //if (inChallenge("ct", 32)) return eff.min(5e5)
                return eff.min(900000)
            },
            effectDisplay() {
                return "/" + format(upgradeEffect("in", 34))
            },
            unlocked() { return hasUpgrade("in", 33) }
        },
        35: {
            title: "Distant Distancing (INU35)",
            description() { return "<span style='font-size:9px;'>Infection power makes Social Distant FMB scaling start later and FD scaling is ^" + format(0.05) + ".</span>" },
            currencyDisplayName: "infection power",
            currencyInternalName: "infPower",
            currencyLayer: "in",
            cost: new Decimal(1e110),
            effect() {
                let eff = infPowerDoubleLog().pow(5).mul(150)
                if (eff.gte(1e4)) eff = eff.div(1e4).pow(0.25).mul(1e4)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("in", 35)
                return "+" + format(eff) + (eff.gte(1e4) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("in", 34) }
        },
        36: {
            title: "Fataler Infection (INU36)",
            description: "Fatality power boosts infection power gain.",
            currencyDisplayName: "infection power",
            currencyInternalName: "infPower",
            currencyLayer: "in",
            cost: new Decimal(1e130),
            effect() {
                let eff = player.f.fPower.add(1).dilate(0.1).pow(0.35)
                if (eff.gte("ee11")) eff = Decimal.pow(10, eff.div("ee11").log10().pow(0.8)).mul("ee11")
                if (eff.gte("e2e16")) eff = Decimal.pow(10, eff.div("e2e16").log10().pow(0.8)).mul("e2e16")
                if (eff.gte("ee18")) eff = eff.log10().mul(100).pow(5e16)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("in", 36)
                return "x" + format(eff) + (eff.gte("ee11") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("in", 35) }
        },
        51: {
            title: "IIU11",
            description() { return "Add " + formatWhole(1) + " to INB11 base." },
            currencyDisplayName: "infected infections",
            currencyInternalName: "getIILeft",
            currencyLocation() {
                return tmp.in;
            },
            cost: new Decimal(100),
            pay() { },
            unlocked() { return hasMilestone("in", 1) }
        },
        52: {
            title: "IIU21",
            description() { return "Fatality divides immunity." },
            currencyDisplayName: "infected infections",
            currencyInternalName: "getIILeft",
            currencyLocation() {
                return tmp.in;
            },
            cost: new Decimal(50),
            canAfford() { return hasUpgrade("in", 51) },
            pay() { },
            effect() {
                let eff = fatalityDoubleLog().pow(0.04)
                if (hasUpgrade("in", 123)) eff = eff.pow(5)
                return eff.min(3)
            },
            effectDisplay() {
                return "/" + format(upgradeEffect("in", 52))
            },
            unlocked() { return hasMilestone("in", 1) }
        },
        53: {
            title: "IIU22",
            description() { return "Add " + format(0.01) + " to INB13 base." },
            currencyDisplayName: "infected infections",
            currencyInternalName: "getIILeft",
            currencyLocation() {
                return tmp.in;
            },
            cost: new Decimal(50),
            canAfford() { return hasUpgrade("in", 51) },
            pay() { },
            unlocked() { return hasMilestone("in", 1) }
        },
        54: {
            title: "IIU31",
            description() { return "Fatality makes Social Distant FMB scaling weaker." },
            currencyDisplayName: "infected infections",
            currencyInternalName: "getIILeft",
            currencyLocation() {
                return tmp.in;
            },
            cost: decimalTen,
            canAfford() { return hasUpgrade("in", 52) },
            pay() { },
            effect() {
                let eff = fatalityDoubleLog().pow(0.5)
                return eff.min(4.7)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("in", 54))
            },
            unlocked() { return hasMilestone("in", 1) }
        },
        55: {
            title: "IIU32",
            description() { return "Infection power makes Social Distant FMB scaling weaker." },
            currencyDisplayName: "infected infections",
            currencyInternalName: "getIILeft",
            currencyLocation() {
                return tmp.in;
            },
            cost: new Decimal(30),
            canAfford() { return hasUpgrade("in", 53) },
            pay() { },
            effect() {
                let eff = infPowerDoubleLog().pow(1.8)
                return eff.min(7.7)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("in", 55))
            },
            unlocked() { return hasMilestone("in", 1) }
        },
        56: {
            title: "IIU41",
            description() { return "Divide immunity by " + format(1.25) + ", and CVB13 softcap starts " + formatWhole(1e3) + " later." },
            currencyDisplayName: "infected infections",
            currencyInternalName: "getIILeft",
            canAfford() { return hasUpgrade("in", 54) || hasUpgrade("in", 55) },
            currencyLocation() {
                return tmp.in;
            },
            cost: new Decimal(16),
            pay() { },
            unlocked() { return hasMilestone("in", 1) }
        },
        61: {
            title: "IIU51",
            description() { return "VU23 is applied after softcap at reduced rate." },
            currencyDisplayName: "infected infections",
            currencyInternalName: "getIILeft",
            canAfford() { return hasUpgrade("in", 56) },
            currencyLocation() {
                return tmp.in;
            },
            cost: new Decimal(15),
            pay() { },
            effect() {
                let eff = upgradeEffect("v", 23).add(10).log10().pow(238)
                if (eff.gte("ee31")) eff = eff.div("ee31").log10().pow(0.9).pow10().mul("ee31")
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("in", 61)
                return "^" + format(eff) + (eff.gte("ee31") ? " (softcapped)" : "")
            },
            unlocked() { return hasMilestone("in", 1) }
        },
        62: {
            title: "IIU61",
            description() { return "Infection power adds to INB11 base." },
            currencyDisplayName: "infected infections",
            currencyInternalName: "getIILeft",
            currencyLocation() {
                return tmp.in;
            },
            cost: new Decimal(100),
            canAfford() { return hasUpgrade("in", 61) && tmp.in.getPathsLeft >= 1 },
            pay() { },
            effect() {
                let eff = infPowerLog10().pow(0.25)
                return eff
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("in", 62))
            },
            unlocked() { return hasMilestone("in", 1) }
        },
        63: {
            title: "IIU71",
            description() { return "Add " + format(0.05) + " to INB12 base." },
            currencyDisplayName: "infected infections",
            currencyInternalName: "getIILeft",
            currencyLocation() {
                return tmp.in;
            },
            cost: new Decimal(150),
            canAfford() { return hasUpgrade("in", 62) },
            pay() { },
            unlocked() { return hasMilestone("in", 1) }
        },
        64: {
            title: "IIU81",
            description() { return "Infection power boosts INU14 first effect." },
            currencyDisplayName: "infected infections",
            currencyInternalName: "getIILeft",
            currencyLocation() {
                return tmp.in;
            },
            cost: new Decimal(200),
            canAfford() { return hasUpgrade("in", 63) },
            pay() { },
            effect() {
                let eff = infPowerLog10().pow(0.603)
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("in", 64))
            },
            unlocked() { return hasMilestone("in", 1) }
        },
        65: {
            title: "IIU62",
            description() { return "Infectious diseases add to INB11 base." },
            currencyDisplayName: "infected infections",
            currencyInternalName: "getIILeft",
            currencyLocation() {
                return tmp.in;
            },
            cost: new Decimal(170),
            canAfford() { return hasUpgrade("in", 61) && tmp.in.getPathsLeft >= 1 },
            pay() { },
            effect() {
                let eff = diseaseLog().pow(0.55)
                return eff.min(1e3)
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("in", 65))
            },
            unlocked() { return hasMilestone("in", 1) }
        },
        66: {
            title: "IIU72",
            description() { return "Infectious diseases boost infecter base." },
            currencyDisplayName: "infected infections",
            currencyInternalName: "getIILeft",
            currencyLocation() {
                return tmp.in;
            },
            cost: new Decimal(220),
            canAfford() { return hasUpgrade("in", 65) },
            pay() { },
            effect() {
                let eff = diseaseLog().pow(2)
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("in", 66))
            },
            unlocked() { return hasMilestone("in", 1) }
        },
        71: {
            title: "IIU82",
            description() { return "Infection power boosts IDU12." },
            currencyDisplayName: "infected infections",
            currencyInternalName: "getIILeft",
            currencyLocation() {
                return tmp.in;
            },
            cost: new Decimal(280),
            canAfford() { return hasUpgrade("in", 66) },
            pay() { },
            effect() {
                let eff = infPowerLog10().pow(0.4)
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("in", 71))
            },
            unlocked() { return hasMilestone("in", 1) }
        },
        72: {
            title: "IIU63",
            description() { return "Casual viruses add to INB11 base." },
            currencyDisplayName: "infected infections",
            currencyInternalName: "getIILeft",
            currencyLocation() {
                return tmp.in;
            },
            cost: new Decimal(170),
            canAfford() { return hasUpgrade("in", 61) && tmp.in.getPathsLeft >= 1 },
            pay() { },
            effect() {
                let eff = virusLog10().pow(0.175)
                return eff
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("in", 72))
            },
            unlocked() { return hasMilestone("in", 1) }
        },
        73: {
            title: "IIU73",
            description() { return "Casual viruses boost infecter base." },
            currencyDisplayName: "infected infections",
            currencyInternalName: "getIILeft",
            currencyLocation() {
                return tmp.in;
            },
            cost: new Decimal(220),
            canAfford() { return hasUpgrade("in", 72) },
            pay() { },
            effect() {
                let eff = virusLog10().pow(0.65)
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("in", 73))
            },
            unlocked() { return hasMilestone("in", 1) }
        },
        74: {
            title: "IIU83",
            description() { return "Casual viruses boost INU23." },
            currencyDisplayName: "infected infections",
            currencyInternalName: "getIILeft",
            currencyLocation() {
                return tmp.in;
            },
            cost: new Decimal(280),
            canAfford() { return hasUpgrade("in", 73) },
            pay() { },
            effect() {
                let eff = virusLog10().pow(0.35)
                return eff
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("in", 74))
            },
            unlocked() { return hasMilestone("in", 1) }
        },
        75: {
            title: "IIU91",
            description() { return "Total infected infections boost INB11 base." },
            currencyDisplayName: "infected infections",
            currencyInternalName: "getIILeft",
            currencyLocation() {
                return tmp.in;
            },
            cost: new Decimal(800),
            canAfford() { return hasUpgrade("in", 64) || hasUpgrade("in", 71) || hasUpgrade("in", 74) },
            pay() { },
            effect() {
                let eff = tmp.in.getII.div(200).add(1)
                if (eff.gte("e1400")) eff = eff.div("e1400").log10().pow(0.5).pow10().mul("e1400")
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("in", 75)
                return "x" + format(eff) + (eff.gte("e1400") ? " (softcapped)" : "")
            },
            unlocked() { return hasMilestone("in", 1) }
        },
        76: {
            title: "IIU101",
            description() { return "CVB12 softcap is weaker." },
            currencyDisplayName: "infected infections",
            currencyInternalName: "getIILeft",
            currencyLocation() {
                return tmp.in;
            },
            cost: new Decimal(800),
            canAfford() { return hasUpgrade("in", 75) },
            pay() { },
            unlocked() { return hasMilestone("in", 1) }
        },
        111: {
            title: "Infected Disease (IDU11)",
            description: "VU31 boosts VU12 after softcap.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal(5e4),
            effect() {
                let eff = upgradeEffect("v", 31).add(10).log10().pow(10)
                if (eff.gte("ee18")) eff = Decimal.pow(10, eff.div("ee18").log10().pow(0.85)).mul("ee18")
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("in", 111)
                return "^" + format(eff) + (eff.gte("ee18") ? " (softcapped)" : "")
            },
            unlocked() { return hasMilestone("in", 2) }
        },
        112: {
            title: "Disease Power (IDU12)",
            description: "Infectious diseases boost infection power gain.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal(5e4),
            effect() {
                let exp = decimalTen
                if (hasUpgrade("in", 71)) exp = exp.mul(upgradeEffect("in", 71))
                return diseaseLog().pow(exp)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("in", 112))
            },
            unlocked() { return hasUpgrade("in", 111) }
        },
        113: {
            title: "Infectious Power (IDU13)",
            description: "Infection power boosts infectious diseases gain.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal(15e6),
            effect() {
                return infPowerLog10().pow(1.2)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("in", 113))
            },
            unlocked() { return hasUpgrade("in", 112) }
        },
        114: {
            title: "Infectious Infecters (IDU14)",
            description() { return "Add " + format(0.05) + " to INB12 base." },
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal(2.424e24),
            unlocked() { return hasUpgrade("in", 113) }
        },
        115: {
            title: "Diseaser (IDU15)",
            description() { return "Add " + format(0.025) + " to IDB11 base." },
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal(3.434e34),
            unlocked() { return hasUpgrade("in", 114) }
        },
        116: {
            title: "Disease Immunity (IDU16)",
            description: "Immunity boosts infectious disease gain.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal(2e57),
            effect() {
                return inverseImmunity().mul(1e3).pow(5)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("in", 116))
            },
            unlocked() { return hasUpgrade("in", 115) }
        },
        121: {
            title: "Infected Power (IDU21)",
            description: "Unspent infected infections boost infection power gain.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal(2e117),
            effect() {
                const x = hasUpgrade("in", 132) ? tmp.in.getII : tmp.in.getIILeft
                let eff = Decimal.pow(1.7, x)
                if (eff.gte("ee5")) eff = eff.log10().pow(2e4)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("in", 121)
                return "x" + format(eff) + (eff.gte("ee5") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("in", 116) }
        },
        122: {
            title: "Immunity Power (IDU22)",
            description: "Immunity boosts infection power gain.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal(3e128),
            effect() {
                return inverseImmunity().mul(1e3).pow(31.5)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("in", 122))
            },
            unlocked() { return hasUpgrade("in", 121) }
        },
        123: {
            title: "21 Bulck (IDU23)",
            description() { return "IIU21 effect is ^" + formatWhole(5) + " and CVU47 buys " + formatWhole(1e3) + "x more and " + formatWhole(2) + "x faster." },
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal(5e130),
            unlocked() { return hasUpgrade("in", 122) }
        },
        124: {
            title: "Infected Infectious (IDU24)",
            description: "Unspent infected infections boost infectious disease gain.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal(1e182),
            effect() {
                const x = hasUpgrade("in", 132) ? tmp.in.getII : tmp.in.getIILeft
                let eff = Decimal.pow(1.07, x)
                if (eff.gte("ee5")) eff = eff.log10().pow(2e4)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("in", 124)
                return "x" + format(eff) + (eff.gte("ee5") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("in", 123) }
        },
        125: {
            title: "Casual Disease (IDU25)",
            description: "Infectious diseases boost casual virus gain.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal(2e289),
            effect() {
                let eff = player.in.infDisease.add(1).dilate(0.75).pow(2e4)
                return eff
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("in", 125))
            },
            unlocked() { return hasUpgrade("in", 124) }
        },
        126: {
            title: "Virus Power (IDU26)",
            description: "Casual viruses boost infection power gain.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal(3e289),
            effect() {
                let eff = player.f.virus.add(1).dilate(0.75).pow(0.0011)
                if (eff.gte("ee14")) eff = eff.div("ee14").log10().pow(0.1).mul("ee14")
                //if (player.e.diseases.gte("ee18")) eff = eff.div("ee14").pow10().mul("ee14")
                if (eff.gte("ee41")) eff = eff.log10().div(10).pow(2.5e39)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("in", 126)
                return "x" + format(eff) + (eff.gte("ee14") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("in", 125) }
        },
        131: {
            title: "Ininfection (IDU31)",
            description() { return "You can pick another path in the three-way split." },
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal("e368"),
            unlocked() { return hasUpgrade("in", 126) }
        },
        132: {
            title: "Totally Infected (IDU32)",
            description() { return "Upgrades based on unspent infected infections are based on total." },
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal("e409"),
            unlocked() { return hasUpgrade("in", 131) }
        },
        133: {
            title: "Infectious Cases (IDU33)",
            description: "Infectious diseases dilate cases gain.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal("3e548"),
            effect() {
                return diseaseLogPower()
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("in", 133))
            },
            unlocked() { return hasUpgrade("in", 132) }
        },
        134: {
            title: "Disfectease (IDU34)",
            description: "Infection power increases IDB11 base.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal("3e553"),
            effect() {
                return infPowerDoubleLog().pow(0.15).div(32.91)
            },
            effectDisplay() {
                return "+" + format(upgradeEffect("in", 134))
            },
            unlocked() { return hasUpgrade("in", 133) }
        },
        135: {
            title: "Powerful Disease (IDU35)",
            description: "Infectious diseases boost infection power 1st effect.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal("2e1989"),
            effect() {
                return diseaseDoubleLog().pow(2)
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("in", 135))
            },
            unlocked() { return hasUpgrade("in", 134) }
        },
        136: {
            title: "Divided Disease (IDU36)",
            description: "Infectious diseases add to INB13 base.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal("2e1998"),
            effect() {
                let eff = diseaseLogPower().div(200)
                if (eff.gte(0.1)) eff = slog10(eff.mul(100)).div(10)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("in", 136)
                return "+" + format(eff) + (eff.gte(0.1) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("in", 135) }
        },
        141: {
            title: "Softer Power (IDU41)",
            description: "Fatality power softcap is weaker.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal("2e2009"),
            unlocked() { return hasUpgrade("in", 136) }
        },
        142: {
            title: "Fatal Disease (IDU42)",
            description: "Fatality boosts infectious disease gain.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal("5e2010"),
            effect() {
                let eff = player.f.points.add(1).dilate(0.3).pow(2e-5)
                if (eff.gte("e8e4")) eff = Decimal.pow(10, eff.div("e8e4").log10().pow(0.7)).mul("e8e4")
                if (eff.gte("ee12")) eff = Decimal.pow(10, eff.div("ee12").log10().pow(0.8)).mul("ee12")
                if (eff.gte("ee18")) eff = Decimal.pow(10, eff.div("ee18").log10().pow(0.8)).mul("ee18")
                if (eff.gte("ee26")) eff = eff.log10().div(10).pow(4e24)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("in", 142)
                return "x" + format(eff) + (eff.gte("e8e4") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("in", 141) }
        },
        143: {
            title: "Fataler Disease (IDU43)",
            description: "Fatality boosts infectious disease effect and FD autobuyers buy max.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal("e2988"),
            effect() {
                let eff = fatalityLog10().pow(0.15)
                if (eff.gte("ee3")) eff = eff.log10().pow(1e3 / 3)
                return eff
            },
            effectDisplay() {
                const eff = upgradeEffect("in", 143)
                return "^" + format(eff) + (eff.gte("ee3") ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("in", 142) }
        },
        144: {
            title: "Fatalest Disease (IDU44)",
            description: "Infectious diseases boost fatality power effect.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal("2e3284"),
            effect() {
                return diseaseDoubleLog()
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("in", 144))
            },
            unlocked() { return hasUpgrade("in", 143) }
        },
        145: {
            title: "Infrection (IDU45)",
            description() { return "You can pick all paths in the three-way split." },
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal("3e5065"),
            unlocked() { return hasUpgrade("in", 144) }
        },
        146: {
            title: "Released Diseases (IDU46)",
            description: "Infectious diseases boost RU33 and unlock a row of buyables.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal("e6886"),
            effect() {
                let eff = diseaseDoubleLog().add(10).log10().pow(3.5)
                //if (eff.gte(2.3) && inChallenge("ct", 32)) eff = eff.div(2.3).pow(0.15).mul(2.3)
                if (eff.gte(2.5)) eff = eff.div(2.5).pow(0.25).mul(2.5)
                if (eff.gte(2.7)) eff = eff.div(2.7).pow(0.15).mul(2.7)
                return eff
            },
            effectDisplay() {
                const sc = 2.5//inChallenge("ct", 32) ? 2.3 : 2.5
                const eff = upgradeEffect("in", 146)
                return "^" + format(eff) + (eff.gte(sc) ? " (softcapped)" : "")
            },
            unlocked() { return hasUpgrade("in", 145) }
        },
        151: {
            title: "Case Base (IDU51)",
            description: "Cases boost base infectious disease gain and double 'Boostless' CP gain.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal("3e10178"),
            effect() {
                return casesDoubleLog().pow(0.35)
            },
            effectDisplay() {
                return "x" + format(upgradeEffect("in", 151))
            },
            unlocked() { return hasUpgrade("in", 146) }
        },
        152: {
            title: "Diseased (IDU52)",
            description: "Infectious diseases divide immunity and unlock a disease buyable.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal("5e34836"),
            effect() {
                return diseaseDoubleLog().pow(4)
            },
            effectDisplay() {
                return "/" + format(upgradeEffect("in", 152))
            },
            unlocked() { return hasUpgrade("in", 151) }
        },
        153: {
            title: "Immune Cases (IDU53)",
            description: "Immunity dilates cases gain.",
            currencyDisplayName: "infectious diseases",
            currencyInternalName: "infDisease",
            currencyLayer: "in",
            cost: new Decimal("e85508"),
            effect() {
                return inverseImmunity().mul(1e3).add(10).log10().add(10).log10().pow(0.3)
            },
            effectDisplay() {
                return "^" + format(upgradeEffect("in", 153))
            },
            unlocked() { return hasUpgrade("in", 152) }
        },
    },
    buyables: {
        respec() {
            player.in.upgrades = player.in.upgrades.filter(n => n < 50 || n > 80)
            player.in.infPower = decimalZero          // before any settle
            casualtyReset()
            doReset(this.layer, true)
            inRespecGrace = 2
        },

        showRespec() { return player.subtabs.in.mainTabs == "Infections" },
        respecText: () => "Respec Infections",
        ...infecterBuyables(),
        ...inDiseaseBuyables(),
    },
    challenges: {
        rows: 2,
        cols: 2,
        11: {
            name: "Boostless",
            currencyDisplayName: "cases per second",
            currencyInternalName: "pointGen",
            currencyLocation() {
                return tmp;
            },
            completionLimit: Infinity,
            challengeDescription: function () {
                let c11 = "DB13 is useless."
                if (inChallenge("in", 11)) c11 = c11 + " (In Challenge)"
                if (player.in.challPoints[0].gte(1e6)) c11 = c11 + " (Completed)"
                return c11
            },
            cp() {
                const x = player.in.challPoints[0]
                const rate = pointGenNow()
                if (cappedInfectionRate(rate) && x.sign >= 0 && Number.isFinite(x.mag)) return challengePointCap
                let gain = Decimal.pow(4, rate.add(1).max(1).log10().add(1).max(1).log10().div(27e6).sub(1)).pow(1 / 5).mul(100)
                if (gain.gte(1e4)) gain = gain.div(1e4).pow(0.2).mul(1e4)
                if (hasUpgrade("in", 151)) gain = gain.mul(2)
                return gain.max(x).floor().min(1e6)
            },
            goal: new Decimal("ee27e6"),
            onEnter() { inChalGrace = 2 },
            onExit() { inChalGrace = 2 },
            onComplete() {
                player.in.challPoints[0] = tmp.in.challenges[11].cp.max(player.in.challPoints[0])
            },
            rewardDescription() {
                const x = player.in.challPoints[0]
                let cp = tmp.in.challenges[11].cp
                let dis = "Infectious Diseases add to DB13 base. <br>Challenge Points:" + formatWhole(x)
                let next = cp.max(x).div(hasUpgrade("in", 151) ? 2 : 1).floor().add(1).max(1)
                if (next.gte(1e4)) next = next.div(1e4).pow(5).mul(1e4)
                next = next.div(100).pow(5).log(4).add(1).max(1).mul(27e6).pow10().sub(1).pow10().sub(1)
                if (inChallenge("in", 11)) {
                    dis += "(+" + formatWhole(cp.sub(x).max(0).floor()) + ")"
                    dis += "<br>Next at " + format(next)
                }
                return dis
            },
            rewardEffect() {
                const x = player.in.challPoints[0]
                let eff = diseaseLogPower().div(1111).mul(x.pow(0.3))
                return eff
            },
            rewardDisplay() {
                return "+" + format(this.rewardEffect())
            },
            unlocked() {
                return hasMilestone("in", 3)
            }
        },
        12: {
            name: "Logarithm",
            currencyDisplayName: "cases per second",
            currencyInternalName: "pointGen",
            currencyLocation() {
                return tmp;
            },
            completionLimit: Infinity,
            challengeDescription: function () {
                let c12 = "Cases gain is log10(gain)."
                if (inChallenge("in", 12)) c12 = c12 + " (In Challenge)"
                if (player.in.challPoints[1].gte(1e6)) c12 = c12 + " (Completed)"
                return c12
            },
            cp() {
                const x = player.in.challPoints[1]
                const rate = pointGenNow()
                if (cappedInfectionRate(rate) && x.sign >= 0 && Number.isFinite(x.mag)) return challengePointCap
                let gain = Decimal.pow(3, rate.add(1).max(1).log10().div(27525000).sub(1)).mul(100).max(x)
                if (gain.gte(1e5)) gain = gain.div(1e5).pow(1 / 6).mul(1e5)
                return gain.floor().min(1e6)
            },
            goal: new Decimal("e27525000"),
            onEnter() { inChalGrace = 2 },
            onExit() { inChalGrace = 2 },
            onComplete() {
                player.in.challPoints[1] = tmp.in.challenges[12].cp.max(player.in.challPoints[1])
            },
            rewardDescription() {
                const x = player.in.challPoints[1]
                const cp = tmp.in.challenges[12].cp
                let dis = "Cases divide immunity and gain " + format(27525000) + "x Infectious Diseases. <br>Challenge Points:" + formatWhole(x)
                let next = cp.floor().max(x).add(1).max(1)
                if (next.gte(1e5)) next = next.div(1e5).pow(6).mul(1e5)
                next = next.div(100).log(3).add(1).max(1).mul(27525000).pow10().sub(1)
                if (inChallenge("in", 12)) {
                    dis += "(+" + formatWhole(cp.sub(x).max(0).floor()) + ")"
                    dis += "<br>Next at " + format(next)
                }
                return dis
            },
            rewardEffect() {
                const x = player.in.challPoints[1]
                let eff = casesDoubleLog().pow(0.03).div(2.3).mul(x.add(1).max(1).log10().pow(0.5))
                if (eff.gte(7)) eff = eff.add(3).log10().add(6)
                return eff.max(1)
            },
            rewardDisplay() {
                const eff = this.rewardEffect()
                return "/" + format(eff) + (eff.gte(7) ? " (softcapped)" : "")
            },
            unlocked() {
                return hasMilestone("in", 3)
            }
        },
    }
});

layers.in.upgrades[32].effect.tempInputs = () => [player.f.buyables[33]]
layers.in.upgrades[33].effect.tempInputs = () => [player.f.buyables[33]]


// KProfiles group profiles and Guinness World Records, in cm. Use midpoints for ranges.
// IDs are saved in player.stat.heightPreset and must survive menu reordering.
const customHeightId = 35
function formatHeightCm(cm) {
    if (Number.isInteger(cm)) return formatWhole(cm)
    return format(cm, Math.min(15, String(cm).split(".")[1].length))
}

const statHeightPresets = []
const statHeightGroups = [
    ["Reference", [[0, "Standard reference", 171], [customHeightId, "Custom"]]],
    ["World records · All time", [
        [36, "Chandra Bahadur Dangi", 54.6, 54.6, "Shortest man"],
        [37, "Pauline Musters", 61, 61, "Shortest woman"],
        [38, "Zeng Jinlian", 246.3, 246.3, "Tallest woman"],
        [39, "Robert Wadlow", 272, 272, "Tallest man"],
    ]],
    ["World records · Living", [
        [40, "Jyoti Amge", 62.8, 62.8, "Shortest woman"],
        [41, "Afshin Ghaderzadeh", 65.24, 65.24, "Shortest man"],
        [42, "Rumeysa Gelgi", 215.16, 215.16, "Tallest woman"],
        [43, "Sultan Kösen", 251, 251, "Tallest man"],
    ]],
    ["Oh My Girl", [
        [5, "Hyojung", 158], [6, "Mimi", 162], [1, "YooA", 159.2],
        [7, "Seunghee", 159], [8, "Yubin", 160.9], [9, "Arin", 165],
    ]],
    ["IVE", [
        [2, "Ahn Yujin", 173], [10, "Gaeul", 164], [11, "Rei", 170],
        [3, "Jang Wonyoung", 173], [4, "Liz", 171, 172], [12, "Leeseo", 165],
    ]],
    ["aespa", [
        [13, "Karina", 168], [14, "Giselle", 163, 164], [15, "Winter", 163], [16, "Ningning", 161],
    ]],
    ["BLACKPINK", [
        [17, "Jisoo", 162], [18, "Jennie", 163], [19, "Rosé", 168.7], [20, "Lisa", 166.5],
    ]],
    ["LE SSERAFIM", [
        [21, "Kim Chaewon", 164], [22, "Sakura", 163], [23, "Huh Yunjin", 172.3],
        [24, "Kazuha", 169.9], [25, "Hong Eunchae", 169],
    ]],
    ["TWICE", [
        [26, "Jihyo", 162], [27, "Nayeon", 163], [28, "Jeongyeon", 169],
        [29, "Momo", 167], [30, "Sana", 168], [31, "Mina", 163],
        [32, "Dahyun", 165], [33, "Chaeyoung", 163], [34, "Tzuyu", 170],
    ]],
].map(([label, members]) => ({
    label,
    options: members.map(([value, name, low, high = low, record]) => {
        if (value === customHeightId) return { value, label: "Custom · Your name and height" }
        const cm = (low + high) / 2
        statHeightPresets[value] = { name: value === 0 ? "the standard reference" : name, meters: cm / 100 }
        const prefix = (record ? record + " · " : "") + name + " · "
        return { value, label() {
            const height = formatHeightCm(cm) + " cm"
            if (low === high) return prefix + height
            const from = formatHeightCm(low), to = formatHeightCm(high)
            return prefix + (from === to ? height : from + "–" + to + " cm (uses " + height + ")")
        } }
    }),
}))

function statHeightReference() {
    const { heightPreset, customName, customHeightCm } = player.stat
    if (heightPreset !== customHeightId)
        return (Number.isInteger(heightPreset) && statHeightPresets[heightPreset]) || statHeightPresets[0]
    const input = String(customHeightCm ?? "").trim().replace(",", ".")
    const cm = Number(input)
    if (!/^\d+(?:\.\d+)?$/.test(input) || cm < 1 || cm >= 1000) return null
    // The comparison is rendered as HTML. Keep names from saves and inputs plain text.
    const name = (typeof customName === "string" ? customName : "").trim().slice(0, 60)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    return { name: name || "the custom reference", meters: cm / 100, cm }
}

addLayer("stat", {
    name: "Statistics", // This is optional, only used in a few places, If absent it just uses the layer id.
    symbol: "ST", // This appears on the layer's node. Default is the id with the first letter capitalized
    position: 0, // Horizontal position within a row. By default it uses the layer id and sorts in alphabetical order
    startData() {
        return {
            unlocked: true,
            points: decimalZero,
            heightPreset: 0,
            customName: "",
            customHeightCm: "171",
        }
    },
    tooltip() {
        return "Statistics"
    },
    color: "#FFFFFF",
    requires: decimalZero, // Can be a function that takes requirement increases into account
    resource: "points",
    type: "none", // normal: cost to gain currency depends on amount gained. static: cost depends on how much you already have
    exponent: 0.5, // Prestige currency exponent
    row: "side", // Row the layer is in on the tree (0 is the first row)
    layerShown() { return true },
    tabFormat: (() => {
        function row(label, value) {
            return '<div class="plague-stat-row"><span>' + label +
                '</span><span class="plague-stat-val">' + value + '</span></div>'
        }
        function group(title, rows) {
            return '<section class="plague-stat-group"><h3 class="plague-stat-title">' + title +
                '</h3>' + (rows || "No data unlocked yet.") + '</section>'
        }
        function report(title, sections) {
            return '<div class="plague-stat-report"><div class="plague-stat-banner">☣ ' +
                title + '</div>' + sections + '</div>'
        }
        function stat(label, value) {
            return value == null ? "" : row(label, format(value))
        }
        function throughput(label, layer) {
            return row(label, formatWhole(layer.bulk) + " / " +
                formatGameInterval(Decimal.div(1, layer.autoBuySpeed)) + "<br>(" +
                format(displayRate(Decimal.mul(layer.bulk, layer.autoBuySpeed))) + "/s)")
        }
        function main() {
            if (player.tab !== "stat") return ""
            let resources = row("Cases", formatWhole(player.points)) + row("Virus points", formatWhole(player.v.points))
            for (const [id, label] of [["i", "Infectivity"], ["r", "Replicators"], ["u", "Uncoaters"],
                ["s", "Symptoms"], ["d", "Deaths"], ["f", "Fatality"], ["in", "Infecters"]]) {
                if (player[id].unlocked) resources += row(label, formatWhole(player[id].points))
            }
            if (player.s.unlocked) resources += row("Severity", formatWhole(player.s.severity))
            const ct = layers.ct && player.ct
            if (ct?.unlocked && ct.points != null)
                resources += row("CTNA", formatWhole(new Decimal(ct.points)))

            let bases = "", auto = "", scaling = ""
            if (hasUpgrade("v", 12)) bases += stat("Infection (VU12) base", tmp.v.upgrades[12].base)
            if (player.r.unlocked) bases += stat("Replicator first effect base", tmp.r.effectBase)
            if (player.u.unlocked) bases += stat("Uncoater first effect base", tmp.u.effectBase)
            if (player.s.unlocked) bases += stat("Symptom base", tmp.s.effectBase)
            if (player.in.unlocked) bases += stat("Infecter base", tmp.in.effectBase)
            if (hasMilestone("f", 6)) bases += stat("Multiplier per Fatality Dimension", tmp.f.multPerFD)

            if (hasUpgrade("s", 31) || player.d.unlocked) auto += throughput("Smell Loss (SU31)", tmp.s)
            if (hasUpgrade("f", 25)) auto += throughput("More Fatal (FU25)", tmp.d)
            if (hasUpgrade("f", 187)) auto += throughput("More Exponenter (CVU47)", tmp.f)

            if (player.d.buyables[13].gte(2500)) scaling += stat("Cases Boost softcap start", tmp.d.buyables[13].scStart)
            if (player.f.total.gte("ee3")) scaling += stat("Fatality Dimension scaling", tmp.f.DimScaling)
            if (hasMilestone("f", 9)) scaling += stat("Fatality Dimension Boost scaling", tmp.f.buyables[32].scale)
            if (player.f.buyables[33].gte(100)) scaling += stat("Distant Fatality Multiplier Boost scaling start", tmp.f.buyables[33].distantStart)
            if (player.f.buyables[33].gte(1e4)) scaling += stat("Social Distant Fatality Multiplier Boost scaling start", tmp.f.buyables[33].sStart)
            if (player.in.rna?.gte("ee3")) scaling += stat("Immunity exponent", tmp.in.iexp)
            if (tmp.in.scStart != null && player.in.points.gte(tet10(40)))
                scaling += stat("Social Distant Infecter scaling start", tet10(tmp.in.scStart))
            if (tmp.in.qStart != null && player.in.points.gte(tet10(2e7)))
                scaling += stat("Quarantined Infecter scaling start", tet10(tmp.in.qStart))

            if (ct?.unlocked && tmp.ct) {
                const owned = id => Array.isArray(ct.upgrades) && ct.upgrades.includes(id)
                if (owned(22)) scaling += stat("After log exponent", tmp.in.crme)
                if (owned(145)) scaling += stat("Green exponent", tmp.ct.getGreenExp)
                if (owned(166)) bases += stat("Anti-Vaxxer base", tmp.ct.getVaxxerBase?.b1) +
                    stat("Anti-Vaxxer cost base", tmp.ct.getVaxcostBase)
                if (owned(194)) scaling += stat("Anti-Capped CTNA effect slog", tmp.ct.getAntiCapCTNA) +
                    stat("Anti-Capped CTNA total effect slog", tmp.ct.aCapCtna)
                const amount = new Decimal(ct.buyables?.[181] ?? 0)
                const gain = tmp.ct.buyables?.[181]
                if (gain && amount.gte(298)) {
                    scaling += stat("Distant UI Gain scaling start", gain.start)
                    if (gain.dbase != null) {
                        const base = new Decimal(gain.dbase)
                        scaling += row("Distant UI Gain scaling base",
                            format(base, base.lt(1.001) ? 5 : base.lt(1.01) ? 4 : 3))
                    }
                    if (amount.gte(1e4)) scaling += stat("Social Distant UI Gain scaling start", gain.sstart)
                }
                if (new Decimal(ct.Advaxxers ?? 0).gte(Decimal.pow(2, 1024)))
                    scaling += row("Adverse Vaxxer gain softcaps", [owned(575) ? tet10(1.797693e308) :
                        Decimal.pow(2, 1024), "e55e4", "e5e6", "ee28"].map(x => format(x)).join(", "))
            }
            if (layers.uv && new Decimal(player.uv?.buyables?.[101] ?? 0).gte(287))
                scaling += stat("Distant UnBoosted Virus Multiplier start", tmp.uv?.buyables?.[101]?.distantStart)

            // A loaded save can be displayed before the first simulation tick.
            const gameTime = player.timePlayed instanceof Decimal ? player.timePlayed : new Decimal(player.timePlayed || 0)
            const realTime = player.realTimePlayed ?? (gameTime.lt(1e308) ? gameTime.toNumber() : 0)
            const speed = typeof getGameSpeed === "function" ? getGameSpeed() : new Decimal(1)
            let timers = row("Real Time Played", formatTime(realTime)) +
                row("Game Time Played", formatTime(gameTime))
            if (!speed.eq(1)) timers += row("Current Time Speed", format(speed) + "x")
            return report("PATHOGEN TELEMETRY & SCALING REPORT",
                group("TIME PLAYED", timers) +
                group("CONTAINMENT & STRAIN RESOURCES", resources) +
                group("PATHOGEN BASELINES", bases) +
                group("AUTOMATION THROUGHPUT", auto) +
                group("MUTATION & SCALING THRESHOLDS", scaling))
        }

        function formatWritingTime(s) {
            if (s < 60) return format(s) + "s"
            else if (s < 3600) return formatWhole(Math.floor(s / 60)) + "m " + format(s % 60) + "s"
            else if (s < 86400) return formatWhole(Math.floor(s / 3600)) + "h " + formatWhole(Math.floor(s / 60) % 60) + "m " + format(s % 60) + "s"
            else if (s < 31536000) return formatWhole(Math.floor(s / 86400) % 365) + "d " + formatWhole(Math.floor(s / 3600) % 24) + "h " + formatWhole(Math.floor(s / 60) % 60) + "m " + format(s % 60) + "s"
            else return formatWhole(Math.floor(s / 31536000)) + "y " + formatWhole(Math.floor(s / 86400) % 365) + "d " + formatWhole(Math.floor(s / 3600) % 24) + "h " + formatWhole(Math.floor(s / 60) % 60) + "m " + format(s % 60) + "s"
        }
        function verse(x) {
            const s = slog10(new Decimal(x)).sub(Decimal.log10(9))
            let verse1 = [2,3,4,5]
            let verse2 = ["multi","meta","xeno","hyper"]
            let id = 0;
                if (s.gte(verse1[verse1.length - 1])) id = verse1.length - 1;
                else {
                    while (s.gte(verse1[id])) id++;
                    if (id > 0) id--;
                }
            let mag = tet10(slog10(x).sub(verse1[id] - 1)).div(1e9)
            return [mag,verse2[id]]
        }

        function formatTimeLong(s) {
            s = new Decimal(s)
            let years = s.div(31556952)
            let mlt = verse(years)
            let arv1 = [1,1e15,1e30,1e45,1e60,1e75,1e90,1e105,1e120,1e135]
            let arv2 = ["","mega","giga","tera","peta","exa","zetta","yotta","ronna","quetta"]
            let id = 0;
                if (mlt[0].gte(arv1[arv1.length - 1])) id = arv1.length - 1;
                else {
                    while (mlt[0].gte(arv1[id])) id++;
                    if (id > 0) id--;
                }
            let mverse = arv2[id]+(arv2[id]!=""?"-":"")+mlt[1]
            if (mlt[1]=="multi") {
                mverse = arv2[id]
                if (arv2[id]=="") mverse = "multi"
            }
            if (years.gte("6pt9")) return format(slog10(years).pow10().div(9e6)) + " omniverse " + pluralize(slog10(years).pow10().div(9e6),"age","ages")
            if (years.gte("eee56") && years.lt("eee69")) return format(years.log10().log10().div(1e56)) + " new big " + pluralize(years.log10().log10().div(1e56),"bang","bangs")
            if (years.gte("ee120") && years.lt("ee129")) return format(years.log10().div(1e120)) + " big " + pluralize(years.log10().div(1e120),"rip","rips")
            if (years.gte("ee9")) return format(mlt[0].div(arv1[id])) + " " + mverse +"verse " + pluralize(mlt[0].div(arv1[id]),"age","ages")
            let scale1 = [5.39121e-44,1e-30,1e-27,1e-24,1e-21,1e-18,1e-15,1e-12,1e-9,1e-6,0.001,1,60,3600,86400,31556952,31556952e3,31556952e9,435e15,31556952e40,31556952e100]
            let scale2 = [" Planck Times"," quectoseconds"," rontoseconds"," yoctoseconds"," zeptoseconds"," attoseconds"," femtoseconds"
            ," picoseconds"," nanoseconds"," microseconds"," milliseconds"," seconds"," minutes"
            ," hours", " days", " years", " millenia", " aeons", " universe ages", " degenerate eras", " black hole eras"]
            let scalesing = [" Planck Time"," quectosecond"," rontosecond"," yoctosecond"," zeptosecond"," attosecond"," femtosecond"
            ," picosecond"," nanosecond"," microsecond"," millisecond"," second"," minute"
            ," hour", " day", " year", " millenium", " aeon", " universe age", " degenerate era", " black hole era"]
            let id2 = 0;
                if (s.gte(scale1[scale1.length - 1])) id2 = scale1.length - 1;
                else {
                    while (s.gte(scale1[id2])) id2++;
                    if (id2 > 0) id2--;
                }
            let mag = s.div(scale1[id2])
            return format(mag) + pluralize(mag,scalesing[id2],scale2[id2])
        }
        function pluralize(n,singular,plural,round=false) {
            n = new Decimal(n)
            if ((n.eq_tolerance(1,0.0005) || (n.round().eq(1) && round==true && n.gte(1)))) return singular
            return plural
        }

        function formatSize(s) {
            s = new Decimal(s)
            let uni = s.div(8.8e26)
            let mlt = verse(uni)
            let arv1 = [1,1e15,1e30,1e45,1e60,1e75,1e90,1e105,1e120,1e135]
            let arv2 = ["","mega","giga","tera","peta","exa","zetta","yotta","ronna","quetta"]
            let arv = 0;
                if (mlt[0].gte(arv1[arv1.length - 1])) arv = arv1.length - 1;
                else {
                    while (mlt[0].gte(arv1[arv])) arv++;
                    if (arv > 0) arv--;
                }
            let mverse = arv2[arv]+(arv2[arv]!=""?"-":"")+mlt[1]
            if (mlt[1]=="multi") {
                mverse = arv2[arv]
                if (arv2[arv]=="") mverse = "multi"
            }
            if (uni.gte("6pt9")) return format(slog10(uni).pow10().div(9e6)) + pluralize(slog10(uni).pow10().div(9e6), " omniverse", " omniverses")
            if (uni.gte("ee9")) return format(mlt[0].div(arv1[arv])) + " " + mverse  + pluralize(mlt[0].div(arv1[arv]), "verse", "verses")
            let scale1 = [1.616255e-35,1e-30,1e-27,1e-24,1e-21,1e-18,1e-15,1e-12,1e-9,1e-6,0.001,0.01,1,1e3,1e6,1e9,1.495978707e11,9.46e15,8.8e26]
            let scale2 = [" Planck Lengths"," quectometers"," rontometers"," yoctometers"," zeptometers"," attometers"," femtometers"
            ," picometers"," nanometers"," micrometers"," millimeters"," centimeters"," meters"," kilometers"
            ," megameters", " gigameters", " astronomical units", " light-years", " observable universes"]
            let scalesing = [" Planck Length"," quectometer"," rontometer"," yoctometer"," zeptometer"," attometer"," femtometer"
            ," picometer"," nanometer"," micrometer"," millimeter"," centimeter"," meter"," kilometer"
            ," megameter", " gigameter", " astronomical unit", " light-year", " observable universe"]
            let id = 0;
                if (s.gte(scale1[scale1.length - 1])) id = scale1.length - 1;
                else {
                    while (s.gte(scale1[id])) id++;
                    if (id > 0) id--;
                }
            let mag = s.div(scale1[id])
            return format(mag) + pluralize(mag,scalesing[id],scale2[id])
        }

        // A custom height can move the human reference past other units.
        function closestScale(value, scales) {
            let best = 0
            for (let i = 1; i < scales.length; i++) {
                if (value.gte(scales[i]) && Decimal.gt(scales[i], scales[best])) best = i
            }
            return best
        }

        function heightComp(s, preset) {
            s = new Decimal(s)
            let scale1 = [preset.meters,10,93,828,8848,408e3,385e6,tmp.i.requires.mul(preset.meters),1.495978707e11,45e11,14e13
                ,42e15,2.62062e20,2.4001873e22,2.36518e24]
            let scale2 = [ " " + preset.name," a house"," the Statue of Liberty"," Burj Khalifa", " Mount Everest", " the distance to ISS", " the distance to the Moon", " the total human height if everyone were as tall as " + preset.name, " the distance to the Sun", " the distance to Neptune", " the farthest distance from Sedna", " the distance to Proxima Centauri"
            ," the distance to the center of the Milky Way"," the distance to Andromeda"," the distance to the Great Attractor"]
            const id = closestScale(s, scale1)
            return format(s.div(scale1[id])) + " times as tall as" + scale2[id]
        }

        function formatComp(s, preset) { // SARS-CoV-2 radius: 50 nm, Volume = 4/3(πr^3) = 5.23598e-22 m^3, 523,598 nm^3
            s = new Decimal(s)
            // Scale the original 62-liter model uniformly in three dimensions.
            const modelVolume = 0.062 * (preset.meters / statHeightPresets[0].meters) ** 3
            let scale1 = [5.23598e-22,9e-17,6.2e-11,3.555e-6,4.73176e-4,modelVolume,2.5e3,4.1887902e12,1.08e21,1.53e24,1.41e27,1.4017341e37,6.7742e60,4e80,"e10310"]
            let scale2 = [" SARS-CoV-2 viruses."," red blood cells.", " grains of sand.", " teaspoons.", " infectant bottles.", " human models as tall as " + preset.name + "."," Olympic-sized swimming pools."," Chicxulub asteroids."," Earths."
            ," Jupiters."," Suns."," Stephenson 2-18s."," Milky Ways."," observable universes.", " symptom-verses."]
            const id = closestScale(s, scale1)
            return format(s.div(scale1[id])) + scale2[id]
        }

        function eventsTime(years) { // From AD NG+++
            const s = new Decimal(years)
            let thisYear = new Date().getFullYear()
            let bc = s.sub(thisYear)
            let dates = [5388e5, 2521e5, 2013e5, 145e6, 66e6, 5.332e6, 3.5e6,  2.58e6, 7.81e5, 3.15e5,
                2.5e5,   1.95e5, 1.6e5,  1.25e5, 7e4,
                6.7e4,   5e4,   4.5e4,  4e4,   3.5e4,
                3.3e4,   3.1e4,  2.9e4,  2.8e4,  2e4,
                1.6e4,   1.5e4,  1.4e4,  11600, 1e4,
                8e3,    6e3,   5e3,   4e3,   3200,
                3000,   2600,  2500,  2300,  1800,
                1400,   1175,  800,   753,   653,
                539,    356,   200,   4,     0]
            let events = ["Cambrian Period","Triassic Period","Jurassic Period","Cretaceous Period","Cretaceous–Paleogene extinction event (Chicxulub impact)","start of Pliocene epoch", "birthdate of Lucy (typical Australopithicus afarensis female)", "Quaternary period", "Calabrian age", "Homo sapiens",
            "Homo neanderthalensis", "emergence of anatomically modern humans", "Homo sapiens idaltu", "peak of Eemian interglacial period", "earliest abstract/symbolic art",
            "Upper Paleolithic", "Late Stone Age", "European early modern humans", "first human settlement", "oldest known figurative art",
            "oldest known domesticated dog", "Last Glacial Maximum", "oldest ovens", "oldest known twisted rope", "oldest human permanent settlement (hamlet considering built of rocks and of mammoth bones)",
            "rise of Kerberan culture", "colonization of North America", "domestication of the pig", "prehistoric warfare", "Holocene",
            "death of other human breeds", "agricultural revolution", "farmers arrived in Europe", "first metal tools", "first horse",
            "Sumerian cuneiform writing system", "union of Egypt", "rise of Maya", "extinction of mammoths", "rise of Akkadian Empire",
            "first alphabetic writing", "rise of Olmec civilization", "end of bronze age", "rise of Greek city-states", "rise of Rome",
            "rise of Persian Empire", "fall of Babylonian Empire", "birth of Alexander the Great", "first paper", "birth of Jesus Christ"]
            let index = 0
            for (var i = 0; i < dates.length; i++){
                if (bc.gt(dates[i])) {
                    index = i
                    break
                }
            }
            return format(bc) + " BCE (" + format(bc.sub(dates[index])) + " years before the " + events[index] + ').'
        }

        function cases() {
            if (player.tab !== "stat") return ""
            const preset = statHeightReference()
            if (!preset) return report("CASES REPRESENTATION",
                group("CUSTOM HEIGHT", "Enter a height of at least " + formatWhole(1) + " cm and less than " + formatWhole(1000) + " cm."))
            let x = player.points.max(1e-111)
            const highlight = value => '<span class="plague-stat-val">' + value + '</span>'
            const count = "You have " + highlight(format(x)) + " cases."
            let p = 6.187e34**3*1e-21
            let height = slog10(x).floor().div(100)
            const rate = 3
            const rateText = formatWhole(rate) + " digits"
            let digits = x.log10().floor().add(1).div(rate)
            let years = digits.div(31556952)
            let unis = years.div(13.78e9)
            let size = formatSize(Decimal.div(1e-21,x.min(p)).root(3))
            let b = "If every case were the size of SARS-VoC-3, and SARS-VoC-3 is "+highlight(size)+" in diameter, you would have enough to make a SARS-CoV-2 virus."
            if (height.gte(preset.meters) || x.gte(tet10(100))) {
                b = "If every " + formatWhole(10) + " in the cases power tower were " + formatWhole(1) +
                    " centimeter tall, the power tower would be " + highlight(formatSize(height)) + " tall"
                if (height.gte(8.8e26)) b += "."
                else if (height.gte(preset.meters)) b += " (" + highlight(heightComp(height, preset)) + ")."
                else b += " (" + highlight(format(height.div(preset.meters).mul(100))) + "% of the height of " + preset.name + ")."
            }
            else if (years.gte(1e9)) {
                b = "The time needed to finish writing your full cases amount at a rate of " + rateText + " per second would span "
                if (years.gte(1e40)) b += highlight(formatTimeLong(digits)) + "."
                else if (unis.lt(1)) b+= highlight(format(unis.mul(100))) + "% of the age of the universe."
                else b+= highlight(format(unis)) + " times the age of the universe."
            }
            else if (years.gte(2022)) b = "If you wanted to finish writing out your cases amount at a rate of " + rateText + " per second, you would need to start it in " + highlight(eventsTime(years))
            else if (x.gte(Decimal.pow(10,750739887.08))) {b = "If you wrote " + rateText + " of your cases amount every second since you were born, you would "
                if (years.gte(79.3)) b += "be a ghost for " + highlight(format(years.sub(79.3).div(years).mul(100))) + "% of the session."
                else b += "waste " + highlight(format(years.div(0.793))) + "% of your projected average lifespan."
            }
            else if (x.gte("ee5")) b = "If you wrote " + rateText + " per second, it would take "+highlight(formatWritingTime(digits))+" to write down your cases."
            else if (x.gte(p)) b = "If every case were the size of SARS-VoC-3, and SARS-VoC-3 is " + formatWhole(1) + " Planck Length in diameter, you would have enough to make "+highlight(formatComp(x.mul(2.2108845e-105), preset))
            return report("CASES REPRESENTATION",
                group("CASE COUNT", count + (preset.cm ? row("Reference", preset.name + " · " + formatHeightCm(preset.cm) + " cm") : "")) +
                group("SCALE COMPARISON", b))
        }
        function boosterUnlocked() {
            return Boolean(layers.ct && layers.uv && player.ct && inChallenge("ct", 32))
        }
        function booster() {
            if (player.tab !== "stat" || !boosterUnlocked()) return ""
            if (tmp.ct?.getBoosterExp == null || tmp.ct.getBoosterSlog == null || tmp.uv?.slogCap == null ||
                typeof getPointBase !== "function" || typeof getBaseGain !== "function" ||
                typeof getGainpowSlog !== "function" || typeof getGainMultSlog !== "function" ||
                typeof slogadd !== "function") return report("BOOSTER VACCINE STATS",
                    group("CASES PER SECOND", "Booster data unavailable."))
            const base = getPointBase(), factor = getBaseGain(), exponent = getGainpowSlog()
            const gain = slog10(base).mul(factor), raised = gain.pow(exponent)
            const multiplier = getGainMultSlog().div(1e9)
            const cap = multiplier.pow(tmp.uv.slogCap).max("ee10")
            const capped = slogadd(raised, tmp.ct.getBoosterSlog).min(cap)
            const total = capped.mul(multiplier)
            return report("BOOSTER VACCINE STATS", group("CASES PER SECOND",
                stat("Base gain", base) + stat("Booster Vaccine (×" + format(factor) + ")", gain) +
                stat("After exponent (^" + format(exponent) + ")", raised) +
                stat("After slog adder (+" + format(tmp.ct.getBoosterSlog) + ")", capped) +
                stat("Base gain cap", cap) + stat("Base gain cap exponent", tmp.uv.slogCap) +
                row("After-slog multiplier", format(multiplier) + "×") + stat("Total gain", total) +
                stat("Final gain (^" + format(tmp.ct.getBoosterExp) + ")", displayRate(total.pow(tmp.ct.getBoosterExp)))))
        }
        return {
            "Main": { content: ["blank", ["raw-html", main]] },
            "Cases Representation": { content: [
                "blank",
                ["drop-down", ["heightPreset", statHeightGroups, "Comparison reference"]],
                function () {
                    if (player.stat.heightPreset !== customHeightId) return "blank"
                    return ["column", [
                        ["raw-html", '<label for="input-stat-customName">Your name</label>'],
                        ["text-input", "customName"],
                        ["raw-html", '<label for="input-stat-customHeightCm">Height (cm)</label>'],
                        ["text-input", "customHeightCm"],
                    ]]
                },
                ["raw-html", cases],
            ] },
            "Booster Vaccine Stats": {
                content: ["blank", ["raw-html", booster]],
                unlocked: boosterUnlocked
            }
        }
    })(),
});


addLayer("a", {
    name: "Achievements", // This is optional, only used in a few places, If absent it just uses the layer id.
    symbol: "A", // This appears on the layer's node. Default is the id with the first letter capitalized
    position: 2, // Horizontal position within a row. By default it uses the layer id and sorts in alphabetical order
    startData() {
        return {
            unlocked: true,
            points: decimalZero,
        }
    },
    tooltip() {
        return "Achievements"
    },
    color: "#FFFF00",
    nodeStyle() {
        return {
            "background": "radial-gradient(#FFFF00, #d5ad83)",
        }
    },
    requires: decimalZero, // Can be a function that takes requirement increases into account
    resource: "Achievement Points",
    resourceSingular: "Achievement Point",
    type: "none", // normal: cost to gain currency depends on amount gained. static: cost depends on how much you already have
    exponent: 0.5, // Prestige currency exponent
    row: "side", // Row the layer is in on the tree (0 is the first row)
    layerShown() { return true },
    achievements: {
        rows: 30,
        cols: 6,
        11: {
            name: "Start",
            tooltip: "Get 2 cases. Reward: 1 AP.",
            done() {
                return player.points.gte(2)
            },
            onComplete() {
                addPoints("a", 1)
            }
        },
        12: {
            name: "Infect",
            tooltip: "Get 10 cases. Reward: 1 AP.",
            done() {
                return player.points.gte(10)
            },
            onComplete() {
                addPoints("a", 1)
            }
        },
        13: {
            name: "Thousand Infected",
            tooltip() { return "Get " + formatWhole(1e3) + " cases. Reward: 1 AP." },
            done() {
                return player.points.gte(1000)
            },
            onComplete() {
                addPoints("a", 1)
            }
        },
        14: {
            name: "Million Infected",
            tooltip() { return "Get " + formatWhole(1e6) + " cases. Reward: 1 AP." },
            done() {
                return player.points.gte(1e6)
            },
            onComplete() {
                addPoints("a", 1)
            }
        },
        15: {
            name: "Covid 19",
            tooltip() { return "Get " + formatWhole(63154455) + " cases. Reward: 1 AP." },
            done() {
                return player.points.gte(63154455)
            },
            onComplete() {
                addPoints("a", 1)
            }
        },
        16: {
            name: "World Infected",
            tooltip() { return "Get " + formatWhole(tmp.i.requires) + " cases. Reward: 1 AP." },
            done() {
                return player.points.gte(tmp.i.requires)
            },
            onComplete() {
                addPoints("a", 1)
            }
        },
        21: {
            name: "Infected infections",
            tooltip: "Get 10 infectivity. Reward: 1 AP, AP boosts VP",
            done() {
                return player.i.points.gte(10)
            },
            onComplete() {
                addPoints("a", 1)
            }
        },
        22: {
            name: "Upgraded infections",
            tooltip: "Get 5 infectivity upgrades. Reward: 1 AP.",
            done() {
                return player.i.upgrades.length >= 5
            },
            onComplete() {
                addPoints("a", 1)
            }
        },
        23: {
            name: "Replicated",
            tooltip: "Get 1 replicator. Reward: 2 AP.",
            done() {
                return player.r.points.gte(1)
            },
            onComplete() {
                addPoints("a", 2)
            }
        },
        24: {
            name: "Infected company",
            tooltip() { return "Get " + formatWhole(1e100) + " cases. Reward: 2 AP." },
            done() {
                return player.points.gte(1e100)
            },
            onComplete() {
                addPoints("a", 2)
            }
        },
        25: {
            name: "Infinite infections",
            tooltip() { return "Get " + formatWhole(Decimal.dNumberMax) + " cases. Reward: 2 AP." },
            done() {
                return player.points.gte(Decimal.dNumberMax)
            },
            onComplete() {
                addPoints("a", 2)
            }
        },
        26: {
            name: "SUS Upgrade",
            tooltip: "Get 7 infectivity upgrades. Reward: 2 AP.",
            done() {
                return player.i.upgrades.length >= 7
            },
            onComplete() {
                addPoints("a", 2)
            }
        },
        31: {
            name: "Uncoated",
            tooltip: "Get 1 uncoater. Reward: 2 AP, AP boosts infectivity and keep virus upgrades",
            done() {
                return player.u.points.gte(1)
            },
            onComplete() {
                addPoints("a", 2)
            }
        },
        32: {
            name: "(softcapped)",
            tooltip: "Get 2 uncoater upgrades. Reward: 2 AP.",
            done() {
                return player.u.upgrades.length >= 2
            },
            onComplete() {
                addPoints("a", 2)
            }
        },
        33: {
            name: "(hardcapped)",
            tooltip: "Get 5 uncoater upgrades. Reward: 2 AP.",
            done() {
                return player.u.upgrades.length >= 5
            },
            onComplete() {
                addPoints("a", 2)
            }
        },
        34: {
            name: "Challenging",
            tooltip: "Complete an uncoater challenge. Reward: 2 AP.",
            done() {
                return challengeCompletions("u", 11) >= 1
            },
            onComplete() {
                addPoints("a", 2)
            }
        },
        35: {
            name: "Severe case",
            tooltip: "Get 1 severity. Reward: 3 AP.",
            done() {
                return player.s.severity.gte(1)
            },
            onComplete() {
                addPoints("a", 3)
            }
        },
        36: {
            name: "Auto",
            tooltip: "Get 11 symptom upgrades. Reward: 3 AP.",
            done() {
                return player.s.upgrades.length >= 11
            },
            onComplete() {
                addPoints("a", 3)
            }
        },

        41: {
            name: "Dead",
            tooltip: "Get 1 death. Reward: 3 AP, Autobuy symptom buyables, 'Smell Loss' buys 2x more and faster, AP boosts severity, Keep I/R upgrades",
            done() {
                return player.d.points.gte(1)
            },
            onComplete() {
                addPoints("a", 3)
            }
        },
        42: {
            name: "Automated",
            tooltip: "Get 8 death milestones. Reward: 3 AP, AP formula is better",
            done() {
                return hasMilestone("d", 7)
            },
            onComplete() {
                addPoints("a", 3)
            }
        },
        43: {
            name: "Corona Death",
            tooltip() { return "Get " + formatWhole(1466925) + " deaths. Reward: 3 AP, Double death gain" },
            done() {
                return player.d.points.gte(1466925)
            },
            onComplete() {
                addPoints("a", 3)
            }
        },
        44: {
            name: "Coffin",
            tooltip() { return "Get " + formatWhole(1e30) + " deaths. Reward: 3 AP, Double death gain" },
            done() {
                return player.d.points.gte(1e30)
            },
            onComplete() {
                addPoints("a", 3)
            }
        },
        45: {
            name: "Coffin Dance",
            tooltip() { return "Get " + formatWhole(1e100) + " deaths. Reward: 4 AP." },
            done() {
                return player.d.points.gte(1e100)
            },
            onComplete() {
                addPoints("a", 4)
            }
        },
        46: {
            name: "Coughin Dance",
            tooltip: "Get 14 death upgrades. Reward: 4 AP.",
            done() {
                return player.d.upgrades.length >= 14
            },
            onComplete() {
                addPoints("a", 4)
            }
        },
        51: {
            name: "Mortal Kombat",
            tooltip: "Get 1 fatality. Reward: 4 AP.",
            done() {
                return player.f.points.gte(1)
            },
            onComplete() {
                addPoints("a", 4)
            }
        },
        52: {
            name: "Kortal Mombat",
            tooltip: "Get 2 fatality upgrades. Reward: 4 AP, AP boosts death gain",
            done() {
                return player.f.upgrades.length >= 2
            },
            onComplete() {
                addPoints("a", 4)
            }
        },
        53: {
            name: "DIMENSIONS??",
            tooltip: "Get 6 fatality milestones. Reward: 4 AP, 'More Fatal' buys 5x more and 2x faster",
            done() {
                return player.f.milestones.length >= 6
            },
            onComplete() {
                addPoints("a", 4)
            }
        },
        54: {
            name: "NG+++ INFECTED",
            tooltip() { return "Get " + formatWhole("ee18") + " cases. Reward: 4 AP, Double Fatality Dimensions" },
            done() {
                return player.points.gte("ee18")
            },
            onComplete() {
                addPoints("a", 4)
            }
        },
        55: {
            name: "PPOOWWEERR!",
            tooltip() { return "Get " + formatWhole("ee3") + " fatality power. Reward: 4 AP." },
            done() {
                return player.f.fPower.gte("ee3")
            },
            onComplete() {
                addPoints("a", 4)
            }
        },
        56: {
            name: "The 9th Dimension is a lie",
            tooltip: "Get exactly 99 8th Dimensions. Reward: 5 AP.",
            done() {
                return player.f.buyables[24].eq(99)
            },
            onComplete() {
                addPoints("a", 5)
            }
        },
        61: {
            name: "Casual",
            tooltip: "Get 1 casualty. Reward: 5 AP.",
            done() {
                return player.f.casualty.gte(1)
            },
            onComplete() {
                addPoints("a", 5)
            }
        },
        62: {
            name: "Fatally Challenged",
            tooltip: "Complete 4 Fatality Challenges. Reward: 5 AP.",
            done() {
                return hasChallenge("f", 11) && hasChallenge("f", 12) && hasChallenge("f", 21) && hasChallenge("f", 22)
            },
            onComplete() {
                addPoints("a", 5)
            }
        },
        63: {
            name: "Zero Deaths",
            tooltip() { return "Get " + formatWhole("ee4") + " fatality without Dimension and Multiplier Boosts. Reward: 5 AP." },
            done() {
                return player.f.points.gte("ee4") && player.f.buyables[32].eq(0) && player.f.buyables[33].eq(0)
            },
            onComplete() {
                addPoints("a", 5)
            }
        },
        64: {
            name: "REPLICANTI",
            tooltip: "Unlock Casuals. Reward: 5 AP.",
            done() {
                return hasMilestone("f", 17)
            },
            onComplete() {
                addPoints("a", 5)
            }
        },
        65: {
            name: "'ZERO' Deaths",
            tooltip() { return "Get " + formatWhole("6e666666") + " fatality without Dimension and Multiplier Boosts in Casualty Challenge 1. Reward: 5 AP, AP boosts fatality dimensions" },
            done() {
                return player.f.points.gte("6e666666") && player.f.buyables[32].eq(0) && player.f.buyables[33].eq(0) && inChallenge("f", 31)
            },
            onComplete() {
                addPoints("a", 5)
            }
        },
        66: {
            name: "0 cases from Casualty",
            tooltip: "Get 1 Casualty Dimension 8. Reward: 5 AP.",
            done() {
                return player.f.buyables[84].gte(1)
            },
            onComplete() {
                addPoints("a", 5)
            }
        },
        71: {
            name: "GoogolPlex",
            tooltip() { return "Get " + formatWhole("ee100") + " cases. Reward: 5 AP." },
            done() {
                return player.points.gte("ee100")
            },
            onComplete() {
                addPoints("a", 5)
            }
        },
        72: {
            name: "When will it be enough?",
            tooltip() { return "Get " + formatWhole("e30000") + " casuals. Reward: 5 AP." },
            done() {
                return player.f.casuals.gte("e30000")
            },
            onComplete() {
                addPoints("a", 5)
            }
        },
        73: {
            name: "GAS",
            tooltip() { return "Get " + formatWhole("eee3") + " cases. Reward: 6 AP." },
            done() {
                return player.points.gte("eee3")
            },
            onComplete() {
                addPoints("a", 6)
            }
        },
        74: {
            name: "Corona GAS",
            tooltip() {
                let a = "Get " + formatWhole("eee6") + " cases. Reward: 6 AP, multiply infection power and infectious disease gain (decreases with more IDs, starts at 5e285 IDs)"
                let b = "<br>Currently: " + format(tmp.a.achievements[74].effect) + "x"
                return a + b
            },
            done() {
                return player.points.gte("eee6")
            },
            effect() {
                if (player.in.infDisease.lt(5e285)) return decimalOne
                return player.in.infDisease.div(5e284).max(10).log10().pow(-0.275).mul(6).add(1)
            },
            onComplete() {
                addPoints("a", 6)
            }
        },
        75: {
            name: "Infected Challenge",
            tooltip: "Complete all Infecter Challenges. Reward: 6 AP.",
            done() {
                return player.in.challPoints[0].gte(1e6) && player.in.challPoints[1].gte(1e6)
            },
            onComplete() {
                addPoints("a", 6)
            }
        },
        76: {
            name: "Unimmune",
            tooltip: "Get 1 'Immunity Base'. Reward: 6 AP.",
            done() {
                return player.in.buyables[23].gte(1)
            },
            onComplete() {
                addPoints("a", 6)
            }
        },
        81: {
            name: "Diseased Diseases",
            tooltip: "Get 1 'Disease Boost'. Reward: 7 AP.",
            done() {
                return player.in.buyables[42].gte(1)
            },
            onComplete() {
                addPoints("a", 7)
            }
        },/*
        82: {
            name: "Quarantined",
            tooltip: "Get 1 Unquarantined Infection. Reward: 7 AP.",
            done() {
                return player.e.qt.gte(1)
            },
            onComplete() {
                addPoints("a",7)
            }
        },
        83: {
            name: "E-World Quarantine",
            tooltip() {return "Get "+format(tmp.i.requires.pow10())+" cases in Quarantine. Reward: 8 AP."},
            done() {
                return player.e.inC && player.points.gte(tmp.i.requires.pow10())
            },
            onComplete() {
                addPoints("a",8)
            }
        },
        84: {
            name: "Unquarantined Quarantine",
            tooltip: "Get Unquarantined Infections out of Quarantine. Reward: 8 AP.",
            done() {
                return hasUpgrade("in", 162)
            },
            onComplete() {
                addPoints("a",8)
            }
        },
        85: {
            name: "GAS GAS",
            tooltip() {return "Get "+format("eee20")+" cases. Reward: 8 AP."},
            done() {
                return player.points.gte("eee20")
            },
            onComplete() {
                addPoints("a",8)
            }
        },
        86: {
            name: "Multi-Million",
            tooltip: "Get 1,000,000 Multiplier Boosts. Reward: 8 AP.",
            done() {
                return player.f.buyables[33].gte(1e6)
            },
            onComplete() {
                addPoints("a",8)
            }
        },
        91: {
            name: "Cased GAS",
            tooltip() {return "Get "+format(Decimal.pow(Math.E,Decimal.pow(Math.E,Decimal.pow(Math.E,79))))+" cases. Reward: 9 AP."},
            done() {
                return player.points.gte(Decimal.pow(Math.E,Decimal.pow(Math.E,Decimal.pow(Math.E,79))))
            },
            onComplete() {
                addPoints("a",9)
            }
        },
        92: {
            name: "Atomic Virus",
            tooltip: "Get 1 Atom. Reward: 9 AP.",
            done() {
                return player.e.h.gte(1)
            },
            onComplete() {
                addPoints("a",9)
            }
        },
        93: {
            name: "Molecular Virus",
            tooltip: "Get 1 Molecule. Reward: 9 AP.",
            done() {
                return player.e.ad.gte(1) || player.e.ur.gte(1)
            },
            onComplete() {
                addPoints("a",9)
            }
        },
        94: {
            name: "Phosphate",
            tooltip: "Get 1 Phosphorus. Reward: 9 AP.",
            done() {
                return player.e.ph.gte(1)
            },
            onComplete() {
                addPoints("a",9)
            }
        },
        95: {
            name: "Phosphate Virus",
            tooltip: "Get 1 Ribose-Phosphate. Reward: 9 AP.",
            done() {
                return player.e.rp.gte(1)
            },
            onComplete() {
                addPoints("a",9)
            }
        },
        96: {
            name: "mRNA Virus",
            tooltip: "Get 1 mRNA. Reward: 10 AP.",
            done() {
                return player.e.mrna.gte(1)
            },
            onComplete() {
                addPoints("a",10)
            }
        },
        101: {
            name: "Corona GAS GAS",
            tooltip() {return "Get "+format("eee1000")+" cases. Reward: 10 AP."},
            done() {
                return player.points.gte("eee1000")
            },
            onComplete() {
                addPoints("a",10)
            }
        },
        102: {
            name: "Automatic Diseases",
            tooltip: "Get 8 Infecter milestones. Reward: 10 AP.",
            done() {
                return player.e.points.gte(2e4)
            },
            onComplete() {
                addPoints("a",10)
            }
        },
        103: {
            name: "Mutated",
            tooltip: "Get 1 MMNA. Reward: 10 AP.",
            done() {
                return player.e.mm.gte(1)
            },
            onComplete() {
                addPoints("a",10)
            }
        },
        104: {
            name: "Infecterrr",
            tooltip: "Get 10 Infecter milestones. Reward: 10 AP.",
            done() {
                return player.e.points.gte(5e4)
            },
            onComplete() {
                addPoints("a",10)
            }
        },
        105: {
            name: "In'F'ected",
            tooltip() {return "Get "+format(tet10(5))+" cases. Reward: 10 AP."},
            done() {
                return player.points.gte(Decimal.tetrate(10,5))
            },
            onComplete() {
                addPoints("a",10)
            }
        },
        106: {
            name: "COV",
            tooltip: "Get 3 Corona Mutations. Reward: 10 AP.",
            done() {
                return player.e.mu2.gte(3)
            },
            onComplete() {
                addPoints("a",10)
            }
        },
        111: {
            name: "Mutant",
            tooltip: "Get 300 Mutations. Reward: 15 AP.",
            done() {
                return player.e.mu.gte(300)
            },
            onComplete() {
                addPoints("a",15)
            }
        },
        112: {
            name: "CO.RO.NA.",
            tooltip: "Get 1 CRNA. Reward: 15 AP.",
            done() {
                return player.e.crna.gte(1)
            },
            onComplete() {
                addPoints("a",15)
            }
        },
        113: {
            name: "COVI",
            tooltip: "Get 7 Corona Mutations. Reward: 15 AP.",
            done() {
                return player.e.mu2.gte(7)
            },
            onComplete() {
                addPoints("a",15)
            }
        },
        114: {
            name: "Mutated Mutations",
            tooltip: "Get 1,000 Mutations. Reward: 15 AP.",
            done() {
                return player.e.mu.gte(1e3)
            },
            onComplete() {
                addPoints("a",15)
            }
        },
        115: {
            name: "CoTona",
            tooltip: "Get 1 CTNA. Reward: 15 AP.",
            done() {
                return player.ct.total.gte(1)
            },
            onComplete() {
                addPoints("a",15)
            }
        },
        116: {
            name: "CoMutated",
            tooltip: "Get 20 Corona Mutations. Reward: 15 AP.",
            done() {
                return player.e.mu2.gte(20)
            },
            onComplete() {
                addPoints("a",15)
            }
        },
        121: {
            name: "CRPonent",
            tooltip: "Get 1 'CRNA Exponent'. Reward: 15 AP.",
            done() {
                return player.ct.buyables[11].gte(1)
            },
            onComplete() {
                addPoints("a",15)
            }
        },
        122: {
            name: "CorVutated",
            tooltip: "Get 100 Corona Mutations. Reward: 15 AP.",
            done() {
                return player.e.mu2.gte(100)
            },
            onComplete() {
                addPoints("a",15)
            }
        },
        123: {
            name: "CrowBird 19",
            tooltip: "Get 1 CorVid. Reward: 20 AP.",
            done() {
                return player.ct.CorVid.gte(1)
            },
            onComplete() {
                addPoints("a",20)
            }
        },
        124: {
            name: "UnLogged",
            tooltip: "Get less than 0 log. Reward: 20 AP.",
            done() {
                return tmp.in.crlog.lt(0)
            },
            onComplete() {
                addPoints("a",20)
            }
        },
        125: {
            name: "VoCiMutation",
            tooltip: "Get 30,000 Corona Mutations. Reward: 20 AP.",
            done() {
                return player.e.mu2.gte(3e4)
            },
            onComplete() {
                addPoints("a",20)
            }
        },
        126: {
            name: "Outside",
            tooltip() {return "Get "+format(1e100)+" LaBas. Reward: 20 AP."},
            done() {
                return player.ct.LaBas.gte(1e100)
            },
            onComplete() {
                addPoints("a",20)
            }
        },
        131: {
            name: "Crowna Mutater",
            tooltip: "Get 1,000,000 Corona Mutations. Reward: 25 AP.",
            done() {
                return player.e.mu2.gte(1e6)
            },
            onComplete() {
                addPoints("a",25)
            }
        },
        132: {
            name: "CrowBirder",
            tooltip: "Get 1 'CorVid Gain'. Reward: 25 AP.",
            done() {
                return player.ct.buyables[61].gte(1)
            },
            onComplete() {
                addPoints("a",25)
            }
        },
        133: {
            name: "Milestone Booster",
            tooltip: "Get 20 CTNA Milestones. Reward: 25 AP.",
            done() {
                return player.ct.milestones.length>=20
            },
            onComplete() {
                addPoints("a",25)
            }
        },
        134: {
            name: "CrowBird '19'",
            tooltip() {return "Get "+format(1e19)+" CorVids. Reward: 25 AP."},
            done() {
                return player.ct.CorVid.gte(1e19)
            },
            onComplete() {
                addPoints("a",25)
            }
        },
        135: {
            name: "Mask^-1",
            tooltip: "Get 1 Anti-Masker. Reward: 25 AP.",
            done() {
                return player.ct.Am.gte(1)
            },
            onComplete() {
                addPoints("a",25)
            }
        },
        136: {
            name: "No Maskers",
            tooltip: "Get 100 Anti-Maskers. Reward: 25 AP.",
            done() {
                return player.ct.Am.gte(100)
            },
            onComplete() {
                addPoints("a",25)
            }
        },
        141: {
            name: "Anti-Gambler",
            tooltip: "Unlock Anti-Roulette. Reward: 25 AP.",
            done() {
                return hasUpgrade("ct",113)
            },
            onComplete() {
                addPoints("a",25)
            }
        },
        142: {
            name: "Anti-House",
            tooltip: "Get an Edge. Reward: 25 AP.",
            done() {
                return hasUpgrade("ct",114)
            },
            onComplete() {
                addPoints("a",25)
            }
        },
        143: {
            name: "Lucky Player",
            tooltip: "Win 5 times in a row (After getting 'Streak Multiplier'). Reward: 30 AP.",
            done() {
                return player.ct.winstreak>4
            },
            onComplete() {
                addPoints("a",30)
            }
        },
        144: {
            name: "Rigging the wheel",
            tooltip: "Get more than 50% Win Chance. Reward: 30 AP.",
            done() {
                return hasUpgrade("ct",125)
            },
            onComplete() {
                addPoints("a",30)
            }
        },
        145: {
            name: "Roller",
            tooltip: "Unlock Auto-Roll. Reward: 30 AP, double Bet Amount",
            done() {
                return hasUpgrade("ct",131)
            },
            onComplete() {
                addPoints("a",30)
            }
        },
        146: {
            name: "Unlucky Player",
            tooltip: "Lose 5 times in a row with at least 60% Win Chance. Reward: 30 AP, double Bet Amount",
            done() {
                return player.ct.losestreak>4 && tmp.ct.getWinChance>=0.6
            },
            onComplete() {
                addPoints("a",30)
            }
        },
        151: {
            name: "Best Bets",
            tooltip: "Get 3 'Better Bets'. Reward: 30 AP, 5x Bet Amount",
            done() {
                return tmp.ct.getIter>3
            },
            onComplete() {
                addPoints("a",30)
            }
        },
        152: {
            name: "Green Roller",
            tooltip: "Win on Green. Reward: 30 AP, AP boosts Bet Amount",
            done() {
                return player.ct.gwinstreak>0
            },
            onComplete() {
                addPoints("a",30)
            }
        },
        153: {
            name: "Anti-Maskest",
            tooltip: "Get 1 'AM Booster'. Reward: 30 AP.",
            done() {
                return player.ct.buyables[83].gte(1)
            },
            onComplete() {
                addPoints("a",30)
            }
        },
        154: {
            name: "Luckier Player",
            tooltip: "Win 15 times in a row. Reward: 30 AP.",
            done() {
                return player.ct.winstreak>14
            },
            onComplete() {
                addPoints("a",30)
            }
        },
        155: {
            name: "Lucky Greens",
            tooltip: "Win 2 times in a row on Green. Reward: 30 AP.",
            done() {
                return player.ct.gwinstreak>1
            },
            onComplete() {
                addPoints("a",30)
            }
        },
        156: {
            name: "Unluckier Player",
            tooltip: "Lose 4 times in a row with at least 75% Win Chance. Reward: 30 AP, Green Exponent is 10",
            done() {
                return player.ct.losestreak>3 && tmp.ct.getWinChance>=0.75
            },
            onComplete() {
                addPoints("a",30)
            }
        },
        161: {
            name: "Vaccination Opposer",
            tooltip: "Get 1 Anti-Vaxxer. Reward: 50 AP.",
            done() {
                return player.ct.Avaxxers.gte(1)
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        162: {
            name: "Luckiest Player",
            tooltip: "Win 1,000 times in a row. Reward: 50 AP.",
            done() {
                return Decimal.gte(player.ct.winstreak,1e3)
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        163: {
            name: "Green=EVEN",
            tooltip: "Get 18/37 Green Chance. Reward: 50 AP, AP boosts Anti-Vaccine gain",
            done() {
                return hasUpgrade("ct",182)
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        164: {
            name: "Luckier Greens",
            tooltip: "Win 100 times in a row on Green. Reward: 50 AP.",
            done() {
                return Decimal.gte(player.ct.gwinstreak,100)
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        165: {
            name: "Capped↑↑10",
            tooltip() {return "Get "+format(tet10(10))+" cases. Reward: 50 AP."},
            done() {
                return player.points.gte(tet10(10))
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        166: {
            name: "Adverse Event",
            tooltip: "Get 1 Side Effect. Reward: 50 AP.",
            done() {
                return player.ct.SideEff.gte(1)
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        171: {
            name: "Harmful Effects",
            tooltip: "Get 1 'Side Boost'. Reward: 50 AP.",
            done() {
                return player.ct.buyables[153].gte(1)
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        172: {
            name: "Adverser Event",
            tooltip: "Get 1 Adverse Effect. Reward: 50 AP.",
            done() {
                return player.ct.AdEff.gte(1)
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        173: {
            name: "CASED GAS GAS",
            tooltip() {return "Get "+format(tet10(20))+" cases. Reward: 50 AP."},
            done() {
                return player.points.gte(tet10(20))
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        174: {
            name: "Difficulties",
            tooltip: "Get 1 Adversity. Reward: 50 AP.",
            done() {
                return player.ct.Adversity.gte(1)
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        175: {
            name: "Adverse Difficulties",
            tooltip: "Get 1 'Adversity Gain'. Reward: 50 AP.",
            done() {
                return player.ct.buyables[163].gte(1)
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        176: {
            name: "Giggol Infected",
            tooltip() {return "Get "+format(tet10(100))+" cases. Reward: 50 AP."},
            done() {
                return player.points.gte(tet10(100))
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        181: {
            name: "Difficult Difficulties",
            tooltip: "Get 1 'Adversity Gain 2'. Reward: 50 AP.",
            done() {
                return player.ct.buyables[164].gte(1)
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        182: {
            name: "In'F'inite CASES",
            tooltip() {return "Get "+format(tet10(Decimal.pow(2,1024).log10()))+" cases. Reward: 50 AP."},
            done() {
                return player.points.gte(tet10(Decimal.pow(2,1024).log10()))
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        183: {
            name: "Anti-Anti-AntiVaxxed",
            tooltip: "Get 1 Unvaccinated Vaxxer. Reward: 50 AP, buy max 'Adverse Boost'",
            done() {
                return player.ct.Uv.gte(1)
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        184: {
            name: "Anti-Vaxxed Giggol",
            tooltip() {return "Get "+format(tet10(100))+" cases in Vaccination. Reward: 50 AP."},
            done() {
                return player.points.gte(tet10(100)) && player.ct.inC
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        185: {
            name: "Anti-Vaxxed Adversity",
            tooltip: "Get 1 'Adversity Gain 2' in Vaccination. Reward: 50 AP.",
            done() {
                return player.ct.buyables[164].gte(1) && player.ct.inC
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        186: {
            name: "In'F'inite ANTI-VAX",
            tooltip() {return "Get "+format(tet10(Decimal.pow(2,1024).log10()))+" cases in Vaccination. Reward: 50 AP."},
            done() {
                return player.points.gte(tet10(Decimal.pow(2,1024).log10())) && player.ct.inC
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        191: {
            name: "Harmful-Vaxxer",
            tooltip: "Get 1 Adverse Vaxxer. Reward: 50 AP, Double UV gain per Adverse Vaxxer upgrade",
            done() {
                return player.ct.Advaxxers.gte(1)
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        192: {
            name: "Harmfuler-Vaxxer",
            tooltip: "Get 2 Adverse Vaxxer Upgrades. Reward: 50 AP, Double UV and Adverse Vaxxer gain, Start with 1e50 UV",
            done() {
                return player.ct.upgrades.filter(x=>x>340).length>=2
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        193: {
            name: "Upgraded Vaxxer",
            tooltip: "Get 5 Adverse Vaxxer Upgrades. Reward: 50 AP, Double Adverse Vaxxer gain",
            done() {
                return player.ct.upgrades.filter(x=>x>340).length>=5
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        194: {
            name: "Million In'F'ected",
            tooltip() {return "Get "+format(tet10(1e6))+" cases. Reward: 50 AP, AP boosts UI gain."},
            done() {
                return player.points.gte(tet10(1e6))
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        195: {
            name: "Anti-Ribonucleic",
            tooltip: "Get 2,022 aRNA Vaccines. Reward: 50 AP, Double Adverse Vaxxer gain and log10(UV) boosts UV gain.",
            done() {
                return player.ct.arna.gte(2022)
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        196: {
            name: "Anti-Adenovirus",
            tooltip: "Get 2,023 AAV Vaccines. Reward: 50 AP, Double Adverse Vaxxer gain and log10(UV) boosts UV gain.",
            done() {
                return player.ct.aav.gte(2023)
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        201: {
            name: "Anti-Inactivated",
            tooltip: "Get 2,024 AIV Vaccines. Reward: 50 AP, log10(Adverse Vaxxer) boosts Adverse Vaxxer gain and log10(UV) boosts UV gain.",
            done() {
                return player.ct.aiv.gte(2024)
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        202: {
            name: "Anti-Subunit",
            tooltip: "Get 2,025 ASV Vaccines. Reward: 50 AP, log10(Adverse Vaxxer) boosts Adverse Vaxxer gain and log10(UV) boosts UV gain.",
            done() {
                return player.ct.asv.gte(2025)
            },
            onComplete() {
                addPoints("a",50)
            }
        },
        203: {
            name: "UnVaxxed Covid",// worldometer
            tooltip() {
                let a = "Get 590,362,339 cases in 'Booster Vaccine'. Reward: 100 AP, Adverse Vaxxer gain is multiplied by 1.01 per AP."
                let b = "<br>Currently: "+format(tmp.a.achievements[203].effect)+"x"
                return  a+b
            },
            done() {
                return player.points.gte(590362339) && inChallenge("ct",32)
            },
            effect() {
                return Decimal.pow(1.01,player.a.points)
            },
            onComplete() {
                addPoints("a",100)
            }
        },
        204: {
            name: "World In'F'ected",
            tooltip() {return "Get "+format(tet10(tmp.i.requires))+" cases. Reward: 100 AP, AP boosts cases gain after slog."},
            done() {
                return player.points.gte(tet10(tmp.i.requires))
            },
            onComplete() {
                addPoints("a",100)
            }
        },
        205: {
            name: "UnBoostered Virus",
            tooltip: "Get 1 symptom in 'Booster Vaccine'. Reward: 100 AP, AP boosts base cases gain at 1 symptom and remove AP effect hardcap in 'Booster Vaccine'.",
            done() {
                return player.s.points.gte(1) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",100)
            }
        },
        206: {
            name: "TriTri",
            tooltip() {return "Get "+format(Decimal.pentate(3,3))+" cases. Reward: 100 AP."},
            done() {
                return player.points.gte(Decimal.pentate(3,3))
            },
            onComplete() {
                addPoints("a",100)
            }
        },
        211: {
            name: "F-World Vaccination",
            tooltip() {return "Get "+format(tet10(tmp.i.requires))+" cases in Vaccination. Reward: 100 AP."},
            done() {
                return player.points.gte(tet10(tmp.i.requires)) && player.ct.inC
            },
            onComplete() {
                addPoints("a",100)
            }
        },
        212: {
            name: "Deadly Boosters",
            tooltip: "Get 1 death in 'Booster Vaccine'. Reward: 100 AP, AP boosts base cases gain at 1 death.",
            done() {
                return player.d.points.gte(1) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",100)
            }
        },
        213: {
            name: "Coffin Boosters", //worldometer
            tooltip: "Get 6,470,055 deaths in 'Booster Vaccine'. Reward: 100 AP.",
            done() {
                return player.d.points.gte(6470055) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",100)
            }
        },
        214: {
            name: "Booster Coughin' Dance!", 
            tooltip() {return "Get "+format(Decimal.pow(2,1024))+" deaths in 'Booster Vaccine'. Reward: 100 AP, AP boosts Anti-Booster gain."},
            done() {
                return player.d.points.gte(Decimal.pow(2,1024)) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",100)
            }
        },
        215: {
            name: "Failure!", 
            tooltip: "Fail a challenge. Reward: 100 AP.",
            done() {
                return player.Up.fail==1
            },
            onComplete() {
                addPoints("a",100)
            }
        },
        216: {
            name: "Fatal Boosters",
            tooltip: "Get 1 fatality in 'Booster Vaccine'. Reward: 100 AP, AP boosts base cases gain at 1 fatality.",
            done() {
                return player.f.points.gte(1) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",100)
            }
        },
        221: {
            name: "GAS GAS GAS",
            tooltip() {return "Get "+format(tet10(1e20))+" cases. Reward: 100 AP, replicant interval is 2x faster."},
            done() {
                return player.points.gte(tet10(1e20))
            },
            onComplete() {
                addPoints("a",100)
            }
        },
        222: {
            name: "Booster Dimension",
            tooltip: "Get a Fatality Dimension in 'Booster Vaccine'. Reward: 100 AP, fatality and unvaxxed prion gain exponent+0.2 at 1 misfolded protein.",
            done() {
                return player.f.buyables[11].gte(1) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",100)
            }
        },
        223: {
            name: "Casual Booster",
            tooltip: "Get 1 casualty in 'Booster Vaccine'. Reward: 100 AP.",
            done() {
                return player.f.casualty.gte(1) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",100)
            }
        },
        224: {
            name: "'23R0' D34TH5",
            tooltip() {return "Get "+formatWhole("e111111")+" fatality without Dimension and Multiplier Boosts in Casualty Challenge 1 and 'Booster Vaccine'. Reward: 150 AP, Fatality exponent*1.01."},
            done() {
                return player.f.points.gte("e111111") && player.f.buyables[32].eq(0) && player.f.buyables[33].eq(0) && inChallenge("f",31) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",150)
            }
        },
        225: {
            name: "'23R0' R3PD34TH5",
            tooltip() {return "Get "+formatWhole("e1111111")+" fatality without Unvaxxed Replicator upgrades, Dimension and Multiplier Boosts in Casualty Challenge 1 and 'Booster Vaccine'. Reward: 150 AP, Fatality exponent*1.02."},
            done() {
                return player.f.points.gte("e1111111") && player.f.buyables[32].eq(0) && player.f.buyables[33].eq(0) && player.Ur.upgrades.length==0 && inChallenge("f",31) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",150)
            }
        },
        226: {
            name: "Infected Booster",
            tooltip: "Get 1 infecter in 'Booster Vaccine'. Reward: 150 AP.",
            done() {
                return player.e.points.gte(1) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",150)
            }
        },
        231: {
            name: "Diseased Booster",
            tooltip: "Get 1 infectious disease in 'Booster Vaccine'. Reward: 150 AP.",
            done() {
                return player.in.infDisease.gte(1) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",150)
            }
        },
        232: {
            name: "Booster GAS",
            tooltip() { return "Get "+format("eee6")+" cases in 'Booster Vaccine'. Reward: 150 AP."},
            done() {
                return player.points.gte("eee6") && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",150)
            }
        },
        233: {
            name: "Anti-Containment",
            tooltip() { return "Reduce the distancing to "+distShort(1)+". Reward: 150 AP."},
            done() {
                return tmp.ct.getDist.lt(1)
            },
            onComplete() {
                addPoints("a",150)
            }
        },
        234: {
            name: "Unquarantined Booster",
            tooltip() { return "Get "+format(1e45)+" unquarantined cases in 'Booster Vaccine'. Reward: 150 AP."},
            done() {
                return player.e.qc.gte(1e45) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",150)
            }
        },
        235: {
            name: "Crowded",
            tooltip() { return "Reduce the distancing to "+distShort(0.3048)+". Reward: 150 AP."},
            done() {
                return tmp.ct.getDist.lt(0.3048)
            },
            onComplete() {
                addPoints("a",150)
            }
        },
        236: {
            name: "Atomic Booster",
            tooltip() { return "Get 1 atom in 'Booster Vaccine'. Reward: 150 AP."},
            done() {
                return player.e.h.gte(1) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",150)
            }
        },
        241: {
            name: "BoosterCased GAS",
            tooltip() { return "Get "+format(Decimal.pow(Math.E,Decimal.pow(Math.E,Decimal.pow(Math.E,79))))+" cases in 'Booster Vaccine'. Reward: 150 AP."},
            done() {
                return player.points.gte(Decimal.pow(Math.E,Decimal.pow(Math.E,Decimal.pow(Math.E,79)))) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",150)
            }
        },
        242: {
            name: "Phosphate Booster",
            tooltip() { return "Get 1 Phosphorus in 'Booster Vaccine'. Reward: 150 AP."},
            done() {
                return player.e.ph.gte(1) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",150)
            }
        },
        243: {
            name: "CentiCrowd",
            tooltip() { return "Reduce the distancing to "+distShort(0.01)+". Reward: 150 AP."},
            done() {
                return tmp.ct.getDist.lt(0.01)
            },
            onComplete() {
                addPoints("a",150)
            }
        },
        244: {
            name: "mRNA Booster",
            tooltip() { return "Get 1 mRNA in 'Booster Vaccine'. Reward: 150 AP, atom exp+0.05."},
            done() {
                return player.e.mrna.gte(1) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",150)
            }
        },
        245: {
            name: "Microscopic",
            tooltip() { return "Reduce the distancing to "+distShort(1e-4)+". Reward: 150 AP."},
            done() {
                return tmp.ct.getDist.lt(1e-4)
            },
            onComplete() {
                addPoints("a",150)
            }
        },
        246: {
            name: "Covid Pandemic",
            tooltip() { return "Play for "+formatTime(tmp.a.achievements[246].days/1000)+" in this Adverse Vaxxer reset. Reward: 150 AP."},
            days() {
                let date1 = new Date("11/17/2019"); //1st case of COVID-19
                let date2 = new Date().getTime()
                return date2-date1
            },
            done() {
                let days = tmp.a.achievements[246].days/1000
                return player.ct.AdvTime>=days
            },
            onComplete() {
                addPoints("a",150)
            }
        },
        251: {
            name: "In'F'ected Booster",
            tooltip() {return "Get "+format(tet10(5))+" cases in 'Booster Vaccine'. Reward: 150 AP."},
            done() {
                return player.points.gte(Decimal.tetrate(10,5)) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",150)
            }
        },
        252: {
            name() {return "COV-"+new Date().getFullYear()},
            tooltip() { 
                let a = "Play for "+formatTimeLong(tmp.a.achievements[252].days)+" in this Adverse Vaxxer reset. Reward: 200 AP, Adverse Vaxxer reset time boosts base anti-distance gain."
                let b = "<br>Currently: "+format(tmp.a.achievements[252].effect)+"x"
                return a+b
            },
            effect() {
                let eff = Decimal.add(player.ct.AdvTime,1).pow(0.06)
                return eff
            },
            days() {
                let date = new Date().getFullYear()*31556952
                return date
            },
            done() {
                let days = tmp.a.achievements[252].days
                return player.ct.AdvTime>=days
            },
            onComplete() {
                addPoints("a",200)
            }
        },
        253: {
            name: "Crowded Virus",
            tooltip() { return "Reduce the distancing to "+distShort(1e-7)+". Reward: 200 AP."},
            done() {
                return tmp.ct.getDist.lt(1e-7)
            },
            onComplete() {
                addPoints("a",200)
            }
        },
        254: {
            name: "CO.RO.NA Booster",
            tooltip() { return "Get 1 CRNA in 'Booster Vaccine'. Reward: 200 AP."},
            done() {
                return player.e.crna.gte(1) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",200)
            }
        },
        255: {
            name: "Crowded Atoms",
            tooltip() { return "Reduce the distancing to "+distShort(1e-10)+". Reward: 200 AP, AP/1,000+1 boosts Anti-Distance gain.<br>Currently: "+format(tmp.a.achievements[255].effect)+"x"},
            effect() {
                let eff = player.a.points.div(1e3).add(1)
                return eff
            },
            done() {
                return tmp.ct.getDist.lt(1e-10)
            },
            onComplete() {
                addPoints("a",200)
            }
        },
        256: {
            name: "Covid Unidemic",
            tooltip() { 
                let a = "Play for "+formatTimeLong(tmp.a.achievements[256].days)+" in this Adverse Vaxxer reset. Reward: 200 AP."
                return a
            },
            days() {
                let date = new Decimal(435e15)
                return date
            },
            done() {
                let days = tmp.a.achievements[256].days
                return Decimal.gte(player.ct.AdvTime,days)
            },
            onComplete() {
                addPoints("a",200)
            }
        },
        261: {
            name: "Unvaxxed Coughin' Dance!", //worldometer 6/26/2023
            tooltip() { return "Get 6,894,285 unvaxxed deaths in 'Booster Vaccine'. Reward: 200 AP, AP/1,000+1 boosts UnBoosted Virus gain at 6,894,285 unvaxxed deaths.<br>Currently: "+format(tmp.a.achievements[261].effect)+"x."},
            effect() {
                if (player.Ud.points.lt(6894285)) return decimalOne
                let eff = player.a.points.div(1e3).add(1)
                return eff
            },
            done() {
                return player.Ud.points.gte(6894285) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",200)
            }
        },
        262: {
            name: "CoTona Booster",
            tooltip() { return "Get 1 CTNA in 'Booster Vaccine'. Reward: 200 AP."},
            done() {
                return player.ct.points.gte(1) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",200)
            }
        },
        263: {
            name: "Anti-Distanced Distances",
            tooltip() { 
                let eff = tmp.a.achievements[263].effect
                return "Have anti-distance exceed distance. Reward: 200 AP, distance boosts anti-distance gain, anti-distance effects^1.01.<br>Currently: "+format(eff)+"x."},
            effect() {
                let eff = player.ct.a263
                return eff
            },
            done() {
                return tmp.ct.getAntiDist.gt(tmp.ct.getDist)
            },
            onComplete() {
                addPoints("a",200)
            }
        },
        264: {
            name: "Anti-Microscopic",
            tooltip() { return "Increase the anti-distancing to "+distShort(1e-4)+". Reward: 200 AP."},
            done() {
                return tmp.ct.getAntiDist.gte(1e-4)
            },
            onComplete() {
                addPoints("a",200)
            }
        },
        265: {
            name: "UnBoosted Company",
            tooltip() { return "Get "+format(1e100)+" UnBoosted Viruses. Reward: 200 AP, raise UBV milestone 13 effect to 10/3."},
            done() {
                return player.uv.virus.gte(1e100)
            },
            onComplete() {
                addPoints("a",200)
            }
        },
        266: {
            name: "Anti-Distanced People",
            tooltip() {return "Increase the anti-distancing to "+distShort(1.8288)+". Reward: 250 AP."},
            done() {
                return tmp.ct.getAntiDist.gte(1.8288) //6 ft
            },
            onComplete() {
                addPoints("a",250)
            }
        },
        271: {
            name: "Booster GAS GAS",
            tooltip() {return "Get "+format(tet10(6))+" cases in 'Booster Vaccine'. Reward: 250 AP, time speed*6, UBV gain exponent+0.05, AP/10 adds to UBV effect exp at "+format(tet10(6))+" cases."},
            done() {
                return player.points.gte(Decimal.tetrate(10,6)) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",250)
            }
        },
        272: {
            name: "Coronaster",
            tooltip() {return "Get 1 Corona in 'Booster Vaccine'. Reward: 250 AP."},
            done() {
                return player.ct.corona.gte(1) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",250)
            }
        },
        273: {
            name: "Anti-Proxima",
            tooltip() {return "Increase the anti-distancing to "+distShort(4e16)+". Reward: 250 AP."},
            done() {
                return tmp.ct.getAntiDist.gte(4e16)
            },
            onComplete() {
                addPoints("a",250)
            }
        },
        274: {
            name: "CrowBooster",
            tooltip() {return "Get 1 CorVid in 'Booster Vaccine'. Reward: 250 AP."},
            done() {
                return player.ct.CorVid.gte(1) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",250)
            }
        },
        275: {
            name: "Cr0wB00st-19",
            tooltip() {return "Get 19 CorVids in 'Booster Vaccine'. Reward: 250 AP."},
            done() {
                return player.ct.CorVid.gte(19) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",250)
            }
        },
        276: {
            name: "'Crow'Bird 19",
            tooltip() {return "Get "+format(1e19)+" Deadly Crows. Reward: 250 AP."},
            done() {
                return player.Ud.crows.gte(1e19)
            },
            onComplete() {
                addPoints("a",250)
            }
        },
        281: {
            name: "Anti-Universe",
            tooltip() {
                let a = "Increase the anti-distancing to "+distShort(8.8e26)+". Reward: 250 AP, Anti-Distance gain is multiplied by 1.01 per AP after 9,000."
                let b = "<br>Currently: "+format(tmp.a.achievements[281].effect)+"x"
                return  a+b
            },
            done() {
                return tmp.ct.getAntiDist.gte(8.8e26)
            },
            effect() {
                return Decimal.pow(1.01,player.a.points.sub(9000).max(0))
            },
            onComplete() {
                addPoints("a",250)
            }
        },
        282: {
            name: "Unfini-Boosted",
            tooltip() {return "Get "+format(Decimal.pow(2,1024))+" UnBoosted Viruses. Reward: 250 AP, UnBoosted Viruses boost time speed.<br>Currently: "+format(tmp.a.achievements[282].effect)+"x"},
            done() {
                return player.uv.virus.gte(Decimal.pow(2,1024))
            },
            effect() {
                return Decimal.pow(2,player.uv.virus.div(Decimal.pow(2,1024)).max(1).log2().pow(0.2))
            },
            onComplete() {
                addPoints("a",250)
            }
        },
        283: {
            name: "Anti-CTNA",
            tooltip() {return "Get 1 AnTNA. Reward: 250 AP."},
            done() {
                return player.ct.AnTNA.gte(1)
            },
            onComplete() {
                addPoints("a",250)
            }
        },
        284: {
            name: "'Cr0wB1rd' 19",
            tooltip() {return "Get 19 Deadly CrowBirds. Reward: 250 AP."},
            done() {
                return player.Ud.crowBirds.gte(19)
            },
            onComplete() {
                addPoints("a",250)
            }
        },
        285: {
            name: "Cr0wV1d-19",
            tooltip() {return "Get 19 extra CorVids in 'Booster Vaccine'. Reward: 250 AP, Deadly Crow birth rate*19 at 19 extra CorVids."},
            done() {
                return player.ct.CorVid.sub(player.ct.buyables[41]).gte(19) && inChallenge("ct",32)
            },
            onComplete() {
                addPoints("a",250)
            }
        },
        286: {
            name: "AnT-Electron",
            tooltip() {return "Get "+formatMass(1.78266192e-33)+" of AnT-Black Hole mass. Reward: 300 AP."},
            done() {
                return player.ct.AnTBH.gte(1.78266192e-33)
            },
            onComplete() {
                addPoints("a",300)
            }
        },
        291: {
            name: "AnTomic",
            tooltip() {return "Get "+formatMass(1.6605390666e-24)+" of AnT-Black Hole mass. Reward: 300 AP."},
            done() {
                return player.ct.AnTBH.gte(1.6605390666e-24)
            },
            onComplete() {
                addPoints("a",300)
            }
        },*/
    },
    effect() {
        let eff = player.a.points
        //if (inChallenge("ct",32) && !hasAchievement("a",205)) eff = eff.min(2300)

        const guanineEffect = decimalZero//tmp.in.Gueffect
        let x = Decimal.add(1.2, guanineEffect)
        let exp = new Decimal(1.5)

        //if (hasUpgrade("in", 276)) exp = exp.add(upgradeEffect("in", 276))
        if (hasAchievement("a", 42)) eff = Decimal.pow(x, eff.pow(exp))
        else eff = Decimal.pow(1.07, eff)
        return eff
    },
    effectDescription() {
        return "which " + pluralizeWhole(player.a.points, 'boosts', 'boost', true) + " cases gain by " + layerText("h2", "a", format(tmp.a.effect))
    },
    tabFormat: {
        "Achievements": {
            content: ["main-display",
                "achievements"]
        },
        "Milestones": {
            content: ["milestones"]
        }
    },
    milestones: {
        0: {
            requirementDescription() { return formatWhole(50) + " Achievement Points" },
            effectDescription() { return "Keep I, R, U upgrades and milestones, and SU31 autobuys " + formatWhole(2) + "x more and faster." },
            done() { return player.a.points.gte(50) }
        },
        1: {
            requirementDescription() { return formatWhole(115) + " Achievement Points" },
            effectDescription() { return "Keep U, S, D upgrades, milestones and challenges, and SU31 and FU25 autobuys " + formatWhole(2) + "x more and faster." },
            done() { return player.a.points.gte(115) }
        }
    },
})

layers.a.effect.tempInputs = () => [player.a.points, hasAchievement("a", 42)]
