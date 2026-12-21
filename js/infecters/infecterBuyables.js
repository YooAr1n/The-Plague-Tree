// =====================================================================================================
//  Infecter buyables (layer "in"): 11 Power Gain, 12 Infecter Base, 13 Immunity Divider,
//  21 Power Base, 22 Infecter Base^2, 23 Immunity Base, 31 Max Buyable.
//  Converted from the old "e" layer code and moved onto the shared makeBuyable factory (buyables.js).
//
//  Needs: buyables.js (makeBuyable) with the small `cap` patch, BULK_INF (fatalityBuyables.js).
//  In the "in" layer:   buyables: { rows: 3, cols: 3, ...infecterBuyables() },
//
//  Conversions from the old code
//     "e" -> "in" everywhere (player.e / tmp.e / hasUpgrade("e", n) / hasMilestone("e", n))
//     player.e.p (the currency)  -> player.in.infPower
//     hasMilestone("e", 0)       -> hasMilestone("in", 0)     unlock the buyables
//     hasMilestone("e", 3)       -> hasMilestone("in", 3)     "buyables cost nothing"  (the layer has no milestone 3 yet: edit inFree)
//     tmp.e.buyCap               -> tmp.in.buyCap             define buyCap() in the layer; until then there is no cap
//  Things 31 reads that the old e layer had (each falls back to 0 if the "in" layer doesn't define it):
//     player.in.qc, tmp.in.Neffect, tmp.in.mueff.e5
// =====================================================================================================

const IN_31_START = Decimal.pow(10, 10786e7)
const IN_BITS = Array.from({ length: 16 }, (_, i) => new Decimal(i))     // stable Decimals for cost cache keys

// constants that base()/scale()/exp() used to rebuild on every call (Decimals are never mutated, so sharing them is safe)
const IN_D_4 = new Decimal(4)
const IN_D_1_4 = new Decimal(1.4)
const IN_D_1_05 = new Decimal(1.05)
const IN_D_0_002 = new Decimal(0.002)
const IN_D_0_0005 = new Decimal(0.0005)
const IN_D_1_5 = new Decimal(1.5)

const inCap = () => tmp.in.buyCap ?? BULK_INF                            // level cap shared by every infecter buyable
const inMaxed = (id) => player.in.buyables[id].gte(inCap())
const inFree = () => hasMilestone("in", 3)
const inQC = () => {
    const qc = player.in.qc ?? decimalZero
    return qc instanceof Decimal ? qc : new Decimal(qc)
}
const inN = () => tmp.in.Neffect ?? decimalZero
const addTot = (a, b) => a.sign === 0 ? b : b.sign === 0 ? a : a.add(b)  // skip the new Decimal when one side is 0

// layers the old e code touched that may not exist in this game: never throw because of them
const hasUp = (l, id) => player[l] !== undefined && hasUpgrade(l, id)
const hasMs = (l, id) => player[l] !== undefined && hasMilestone(l, id)
const inCh = (l, id) => player[l] !== undefined && inChallenge(l, id)

// every infecter buyable is paid in infection power; the cap and "free" rules are set once here
function inBuyable(id, o) {
    const b = makeBuyable("in", id, Object.assign({
        currency: ["in", "infPower"],
        costName: "infection power",
        free: inFree,
        cap: inCap,
    }, o))
    b.style = { width: "150px", height: "150px" }
    return b
}

// ---------- 31 Max Buyable: its own cost shape --------------------------------------------------------
// log10 cost = b^x' * 1e9 + 10786e7, where x' is x after four reshaping steps (see cost / reach below)
// all 8 results of the original float arithmetic (same operation order), built once; index = e246 | e255 << 1 | e296 << 2
const IN_31_SCALES = Object.freeze(Array.from({ length: 8 }, (_, c) => {
    let s = 3.1
    if (c & 1) s -= 0.5
    if (c & 2) s -= 1
    if (c & 4) s -= 0.35
    return new Decimal(s)
}))
const in31Scale = () =>
    IN_31_SCALES[(hasUpgrade("in", 246) ? 1 : 0) | (hasUpgrade("in", 255) ? 2 : 0) | (hasUpgrade("in", 296) ? 4 : 0)]
const in31Code = () =>
    (hasUpgrade("in", 246) ? 1 : 0) | (hasUpgrade("in", 255) ? 2 : 0) | (hasUpgrade("in", 296) ? 4 : 0) | (inCh("ct", 32) ? 8 : 0)

function uuCount() {
    if (player.Uu === undefined) return 0
    const u = player.Uu.upgrades
    let n = 0
    for (let i = 0; i < u.length; i++) { const v = +u[i]; if (v > 50 && v < 60) n++ }
    return n
}

function infecterBuyables() {
    return {
        11: inBuyable(11, {
            title: "Power Gain (INB11)",
            start: 4e14, scale: 5, exp: 1.4,
            unlocked: () => hasMilestone("in", 0),
            base() {
                let base = IN_D_4
                if (hasUpgrade("in", 51)) base = base.add(1)
                if (hasUpgrade("in", 62)) base = base.add(upgradeEffect("in", 62))
                if (hasUpgrade("in", 65)) base = base.add(upgradeEffect("in", 65))
                if (hasUpgrade("in", 72)) base = base.add(upgradeEffect("in", 72))
                base = base.add(tmp.in.buyables[21].effect)
                if (hasUpgrade("in", 75)) base = base.mul(upgradeEffect("in", 75))
                return base
            },
            extra: () => addTot(tmp.in.buyables[12].total, tmp.in.buyables[13].total),
            text: (base) => "Multiply infection power gain by " + format(base) + (inMaxed(11) ? " (MAXED)" : "") + ".",
            effectText: (eff) => "x" + format(eff),
        }),

        12: inBuyable(12, {
            title: "Infecter Base (INB12)",
            start: 1e16, scale: 100, exp: 1.4,
            unlocked: () => hasMilestone("in", 0),
            base() {
                let base = IN_D_1_4
                if (hasUpgrade("in", 63)) base = base.add(0.05)
                if (hasUpgrade("in", 114)) base = base.add(0.05)
                return base.add(tmp.in.buyables[22].effect)
            },
            extra: () => tmp.in.buyables[13].total,
            text: (base) => "Multiply infecter base by " + format(base) + (inMaxed(12) ? " (MAXED)" : "") + ".",
            effectText: (eff) => "x" + format(eff),
        }),

        13: inBuyable(13, {
            title: "Immunity Divider (INB13)",
            start: 1e24, scale: 1e5, exp: 1.49,
            unlocked: () => hasMilestone("in", 0),
            base() {
                let base = IN_D_1_05
                if (hasUpgrade("in", 53)) base = base.add(0.01)
                if (hasUpgrade("in", 136)) base = base.add(upgradeEffect("in", 136))
                return base.add(tmp.in.buyables[23].effect)
            },
            effectDeps: () => [],
            effect(base, total) {
                let x = total
                if (x.gte(10)) x = x.div(10).pow(0.5).mul(10)
                if (x.gte(900)) x = Decimal.pow(10, x.div(900).log10().add(1).max(1).pow(0.3)).mul(90)
                return Decimal.pow(base, x)
            },
            text: (base) => "Divide immunity by " + format(base) + (inMaxed(13) ? " (MAXED)" : "") + ".",
            effectText: (eff, t) => "/" + format(eff) + (t.total.gte(10) ? " (softcapped)" : ""),
        }),

        21: inBuyable(21, {
            title: "Power Base (INB21)",
            start: "e47107", scale: 1e50, exp: 1.45,
            unlocked: () => hasUpgrade("in", 146),
            base() {
                let base = IN_D_4
                if (hasUpgrade("in", 41)) base = base.add(upgradeEffect("in", 41))
                if (hasUpgrade("in", 226)) base = base.mul(upgradeEffect("in", 226))
                if (hasUpgrade("in", 231)) base = base.mul(upgradeEffect("in", 231))
                return base
            },
            extra: () => addTot(tmp.in.buyables[22].total, tmp.in.buyables[23].total),
            effectDeps: () => [],
            effect: (base, total) => Decimal.mul(base, total),
            text: (base) => "Increase 'Power Gain' base by " + format(base) + (inMaxed(21) ? " (MAXED)" : "") + ".",
            effectText: (eff) => "+" + format(eff),
        }),

        22: inBuyable(22, {
            title: "Infecter Base^2 (INB22)",
            start: "e48903", scale: 1e120, exp: 1.45,
            unlocked: () => hasUpgrade("in", 146),
            base() {
                let base = IN_D_0_002
                if (hasUpgrade("in", 226)) base = base.mul(upgradeEffect("in", 226))
                if (hasUpgrade("in", 231)) base = base.mul(upgradeEffect("in", 231))
                return base
            },
            extra: () => tmp.in.buyables[23].total,
            effectDeps: () => [],
            effect: (base, total) => Decimal.mul(base, total),
            text: (base) => "Increase 'Infecter Base' base by " + format(base) + (inMaxed(22) ? " (MAXED)" : "") + ".",
            effectText: (eff) => "+" + format(eff),
        }),

        23: inBuyable(23, {
            title: "Immunity Base (INB23)",
            start: "e64377", scale: 1e250, exp: 1.53,
            unlocked: () => hasUpgrade("in", 146),
            base() {
                let base = IN_D_0_0005
                if (hasUpgrade("in", 226)) base = base.mul(upgradeEffect("in", 226))
                if (hasUpgrade("in", 231)) base = base.mul(upgradeEffect("in", 231))
                return base
            },
            effectDeps: () => [],
            effect: (base, total) => Decimal.mul(base, total),
            text: (base) => "Increase 'Immunity Divider' base by " + format(base) + (inMaxed(23) ? " (MAXED)" : "") + ".",
            effectText: (eff) => "+" + format(eff),
        }),

        31: inBuyable(31, {
            title: "Max Buyable",
            scale: in31Scale,
            unlocked: () => hasUpgrade("in", 194),
            // cost(x): reshape x, then 10^(b^x * 1e9) * 10^10786e7
            cost(x, b) {
                if (inCh("ct", 32) && x.gte(1e15)) x = x.log10().div(15).pow(1.75).mul(15).pow10()
                if (x.gte(3e3)) x = x.div(3e3).pow(3).mul(3e3)
                x = x.div(tmp.in.buyables[31].div)
                if (x.gte(6)) x = x.div(6).pow(4).mul(6)
                return Decimal.pow(10, Decimal.pow(b, x).mul(1e9)).mul(IN_31_START).floor()
            },
            costDeps: () => [tmp.in.buyables[31].div, IN_BITS[in31Code()]],
            // highest x with cost(x) <= budget: undo the four steps above in reverse
            reach(budget, b) {
                let y = budget.div(IN_31_START).log10().div(1e9).log(b)
                if (y.gte(6)) y = y.div(6).pow(0.25).mul(6)
                y = y.mul(tmp.in.buyables[31].div)
                if (y.gte(3e3)) y = y.div(3e3).pow(1 / 3).mul(3e3)
                if (inCh("ct", 32) && y.gte(1e15)) y = y.log10().div(15).root(1.75).mul(15).pow10()
                return y
            },
            members: {
                div() {
                    let div = decimalOne
                    if (hasUpgrade("in", 345)) div = div.mul(upgradeEffect("in", 345))
                    if (hasUpgrade("in", 373)) div = div.mul(upgradeEffect("in", 373))
                    return div
                },
                exp() {
                    let exp = IN_D_1_5
                    if (hasUpgrade("in", 346)) exp = exp.add(tmp.in.mueff?.e5 ?? 0)
                    if (inCh("ct", 32)) {
                        exp = exp.pow(0.35).div(1.7)
                        if (hasUp("Uu", 51)) exp = exp.add(0.05)
                        if (hasUp("Uu", 52)) exp = exp.add(0.05)
                        if (hasUp("Uu", 55)) exp = exp.mul(1.1)
                        if (hasUp("Us", 34)) exp = exp.mul(1.1)
                        if (hasUp("Us", 42)) exp = exp.mul(1.05)
                        if (exp.gte(1.155)) exp = exp.sub(1.155).div(5).add(1.155)
                        if (exp.gte(2.7)) exp = exp.sub(2.7).div(3).add(2.7)
                        if (exp.gte(8)) exp = exp.div(8).pow(0.45).mul(3).add(5)
                    }
                    return exp
                },
            },
            baseDeps: () => [inQC(), inN(), inCh("ct", 32)],
            base() {
                let qc = inQC().add(10).max(10).log10()
                if (inCh("ct", 32)) {
                    let base = qc.div(87.5).max(1).pow(3)
                    if (base.gte(2.5)) base = base.div(2.5).log10().pow(1.1).add(2.5).div(2.5).pow(0.6).mul(2.5)
                    return base.add(inN())
                }
                let base = qc.pow(0.09).div(3).max(1)
                if (base.gte(1.35)) base = base.div(1.35).pow(0.2).mul(1.35)
                return base.add(inN())
            },
            extra() {
                let e = uuCount()
                if (hasUp("Us", 42)) e += 5
                let ex = e === 0 ? decimalZero : new Decimal(e)
                if (hasMs("Us", 12)) ex = ex.add(tmp.Us.milestones[4].effect[1])
                return ex
            },
            effectDeps: t => [t.exp],
            effect: (base, total, t) => Decimal.pow(base, total.pow(t.exp)),
            text: (base, t) => "Multiply max buyable level by " + format(base) + "^x^" + format(t.exp) + " (based on UC)" +
                (inMaxed(31) ? " (MAXED)" : "") + ".",
            effectText: (eff) => format(eff) + "x",
        }),
    }
}


//
// Disease Buyables — Infecter Layer ("in")
//
// 41: Disease Gain
// 42: Disease Boost
//
// Currency: player.in.diseases
//
// Requires your existing:
// - makeBuyable()
// - inCap()
// - inMaxed()
// - hasUp()
// - hasMs()
// - inCh()
//
// Add ...inDiseaseBuyables() to your layer's
// buyables definition.
//

const IN_42_START = Decimal.pow(10, 34772)
const IN_D_1_25 = new Decimal(1.25)
const IN_D_1_002 = new Decimal(1.002)
const IN_D_1_2 = new Decimal(1.2)

function inDiseaseBuyable(id, options) {
    const b = makeBuyable("in", id, Object.assign({
        currency: ["in", "infDisease"],
        costName: "infectious diseases",
        free: () => hasMilestone("in", 7),
    }, options))

    b.style = {
        width: "150px",
        height: "150px"
    }

    return b
}

function inDiseaseBuyables() {
    const buyables = {

        // =====================================
        // 41 — Disease Gain
        // =====================================

        41: inDiseaseBuyable(41, {
            title: "Disease Gain (IDB11)",

            scale() {
                let s = decimalOne

                if (hasUp("Us", 45)) {
                    s = s.div(15)
                }

                return s
            },

            unlocked: () => hasMilestone("in", 2),

            cost(x, b) {
                x = x.mul(b)

                if (x.gte(600)) {
                    x = x.div(600).pow(5).mul(600)
                }

                if (x.gte(30)) {
                    x = x.div(30).pow(2).mul(30)
                }

                return Decimal.pow(
                    2,
                    Decimal.pow(1.5, x)
                ).mul(5).floor()
            },

            reach(budget, b) {
                // Inverse of the cost formula.
                // Avoids binary searching through levels.

                let x = budget.div(5)
                    .log(2)
                    .log(1.5)

                // Undo the x >= 30 scaling.
                if (x.gte(30)) {
                    x = x.div(30).root(2).mul(30)
                }

                // Undo the x >= 600 scaling.
                if (x.gte(600)) {
                    x = x.div(600).root(5).mul(600)
                }

                return x.div(b)
            },

            base() {
                let base = IN_D_1_25

                if (hasUpgrade("in", 115)) {
                    base = base.add(0.025)
                }

                if (hasUpgrade("in", 134)) {
                    base = base.add(
                        upgradeEffect("in", 134)
                    )
                }

                if (hasUpgrade("in", 166)) {
                    base = base.add(
                        upgradeEffect("in", 166)
                    )
                }

                const boost = tmp.in.buyables[42].effect

                base = base.mul(boost).pow(boost)

                if (hasMs("Uu", 15)) {
                    base = base.pow(1.05)
                }

                return base
            },

            extra() {
                let extra = decimalZero

                if (hasMs("Uu", 10)) {
                    extra = extra.add(5)
                }

                if (hasMs("Uu", 11)) {
                    extra = extra.add(
                        tmp.Uu.milestones[11].effect
                    )
                }

                if (hasUp("Uu", 34)) {
                    extra = extra.add(2)
                }

                if (hasUp("Uu", 35)) {
                    extra = extra.add(2)
                }

                if (hasUp("Uu", 41)) {
                    extra = extra.add(
                        player.Uu.upgrades.filter(
                            x => x > 40 && x < 50
                        ).length
                    )
                }

                return extra
            },

            text: (base) =>
                "Multiply and raise base infectious disease gain by " +
                format(base) +
                (inMaxed(41) ? " (MAXED)" : "") +
                ".",

            effectText: (effect) =>
                "x" + format(effect) +
                ", ^" + format(effect),
        }),

        // =====================================
        // 42 — Disease Boost
        // =====================================

        42: inDiseaseBuyable(42, {
            title: "Disease Boost (IDB12)",

            scale() {
                let s = IN_D_1_2

                if (hasUpgrade("in", 185)) {
                    s = s.root(
                        upgradeEffect("in", 185)
                    )
                }

                if (hasUp("Uu", 92)) {
                    s = s.root(1.1)
                }

                return s
            },

            unlocked: () => hasUpgrade("in", 152),

            cost(x, b) {
                if (x.gte(1.5e4)) {
                    x = x.div(1.5e4).pow(4).mul(1.5e4)
                }

                return Decimal.pow(
                    2,
                    Decimal.pow(
                        2,
                        Decimal.pow(
                            b,
                            x.add(12)
                        )
                    )
                ).mul(IN_42_START).floor()
            },

            reach(budget, b) {
                // Inverse of:
                //
                // 2^(2^(b^(x + 12))) * 10^36974
                //
                // Uses three logarithms instead
                // of binary search.

                let x = budget
                    .div(IN_42_START)
                    .log(2)
                    .log(2)
                    .log(b)
                    .sub(12)

                // Reverse fourth-power scaling.
                if (x.gte(1.5e4)) {
                    x = x.div(1.5e4)
                        .root(4)
                        .mul(1.5e4)
                }

                return x
            },

            base() {
                let base = IN_D_1_002

                if (hasUpgrade("in", 45)) {
                    base = base.add(0.005)
                }

                if (hasUpgrade("in", 105)) {
                    base = base.add(0.003)
                }

                if (hasUpgrade("in", 236)) {
                    base = base.add(0.002)
                }

                if (hasUpgrade("in", 293)) {
                    base = base.add(0.003)
                }

                if (hasUpgrade("in", 314)) {
                    base = base.add(0.005)
                }

                if (hasUpgrade("in", 382)) {
                    base = base.add(0.005)
                }

                if (inCh("ct", 32)) {
                    base = base.pow(0.075)

                    if (hasUp("Uu", 75)) {
                        base = base.add(0.0005)
                    }

                    if (hasUp("Uu", 81)) {
                        base = base.add(0.00075)
                    }

                    if (hasMs("Uu", 23)) {
                        base = base.add(0.0025)
                    }

                    for (const id of [
                        82, 83, 84, 85, 52, 53
                    ]) {
                        if (hasUp("Uu", id)) {
                            base = base.add(0.0025)
                        }
                    }

                    if (hasMs("Us", 14)) {
                        base = base.add(
                            tmp.Us.milestones[14].effect
                        )
                    }

                    if (hasMs("Us", 9)) {
                        base = base.pow(1.1)
                    }

                    if (
                        hasUp("Us", 45) &&
                        player.Us.severity.gte("e14940")
                    ) {
                        base = base.pow(1.1)
                    }
                }

                return base
            },

            extra() {
                let extra = decimalZero

                if (hasUp("Uu", 75)) {
                    extra = extra.add(10)
                }

                if (hasMs("Uu", 23)) {
                    extra = extra.add(10)
                }

                if (hasMs("Us", 4)) {
                    extra = extra.add(
                        tmp.Us.milestones[4].effect[1]
                    )
                }

                if (hasUp("Uu", 51)) {
                    extra = extra.add(
                        player.Uu.upgrades.filter(
                            x => x > 50 && x < 60
                        ).length
                    )
                }

                return extra
            },

            text: (base) =>
                "Multiply and raise 'Disease Gain' base by " +
                format(base, 4) +
                (inMaxed(42) ? " (MAXED)" : "") +
                ".",

            effectText: (effect) =>
                "x" + format(effect) +
                ", ^" + format(effect),
        }),
    }
    buyables[41].base.tempInputs = () => [
        hasUpgrade("in", 115), hasUpgrade("in", 134) && upgradeEffect("in", 134),
        hasUpgrade("in", 166) && upgradeEffect("in", 166),
        tmp.in.buyables[42].effect, hasMs("Uu", 15)
    ]
    return buyables
}



let previousInfectionDebug = null

function traceInfectionChanges() {
    const gain = tmp.in.effect

    if (previousInfectionDebug !== null) {
        const logChange = gain.log10().sub(
            previousInfectionDebug.gain.log10()
        ).abs()

        if (logChange.gte(10)) {
            console.log("MAJOR INFECTION GAIN CHANGE", {
                previousGain:
                    previousInfectionDebug.gain.toString(),

                currentGain: gain.toString(),

                previousPower:
                    previousInfectionDebug.power.toString(),

                currentPower:
                    player.in.infPower.toString(),

                previousImmunity:
                    previousInfectionDebug.immunity.toString(),

                currentImmunity:
                    tmp.in.immunity.toString(),

                previousII:
                    previousInfectionDebug.ii.toString(),

                currentII:
                    tmp.in.getIILeft.toString()
            })
        }
    }

    previousInfectionDebug = {
        gain,
        power: player.in.infPower,
        immunity: tmp.in.immunity,
        ii: tmp.in.getIILeft
    }
}


function debugInfectionConsistency() {
    const ids = [
        14, 21, 23, 32, 36,
        112, 121, 122, 126
    ]

    let calculated = tmp.in.effectBase
        .pow(player.in.points)
        .sub(1)
        .mul(buyableEffect("in", 11))

    for (const id of ids) {
        if (!hasUpgrade("in", id)) continue

        const effect = upgradeEffect("in", id)

        calculated = calculated.mul(
            id === 14 ? effect[0] : effect
        )
    }

    if (hasAchievement("a", 74)) {
        calculated = calculated.mul(
            tmp.a.achievements[74].effect
        )
    }

    const cached = tmp.in.effect

    console.table({
        cachedGain: cached.toString(),
        recalculatedGain: calculated.toString(),
        ratio: calculated.div(cached).toString(),
        logDifference:
            calculated.log10()
                .sub(cached.log10())
                .toString()
    })
}
