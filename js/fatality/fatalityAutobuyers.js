// =====================================================================================================
//  Fatality Autobuyers
//
//  Needs from fatalityBuyables.js: memoByRef, affordStyle, BULK_INF
//  REMOVE from fatalityBuyables.js: FAUTO_TABLE, makeAutobuyer, and the
//      `for (const id in FAUTO_TABLE) ...` line in fatalityOtherBuyables()
//
//  In the f layer:
//      buyables:   { ...fatalityDimBuyables(), ...fatalityOtherBuyables(), ...fatalityAutoBuyables() }
//      clickables: { ...,  ...fatalityAutoClickables() }          // the ON/OFF toggles (ids 21-24, 31-34, 41-44)
//      update(diff) { ...; fatalityAutobuyers(diff) }
//
//  startData needs:   fDimAuto: Array(8).fill(false),  multauto: false, boostauto: false, multbauto: false, sacauto: false
//
//  Table fields
//     dim      index into player.f.fDimAuto (Fatality Dimension autobuyers)          } one of these
//     on       key in player.f for the on/off flag (all the other autobuyers)        }
//     target   buyable the autobuyer buys (omit for sacrifice)
//     act      "max" (default, buyMax with the Bulk amount) | "buy" | "sac"
//     kind     "dim" (default): max 15 levels, shows Bulk   |  "speed": maxed when interval hits 10/s
//     click    id of the ON/OFF toggle clickable shown under the buyable
//     div      interval divisor (higher = slower base speed)
// =====================================================================================================

const FAUTO_TABLE = {
    41: { title: "Fatality Dimension 1 Autobuyer", desc: "Autobuys Fatality Dimension 1.", short: "FD1", dim: 0, target: 11, div: 1.25, click: 21, unlocked: () => hasChallenge("f", 11) },
    42: { title: "Fatality Dimension 2 Autobuyer", desc: "Autobuys Fatality Dimension 2.", short: "FD2", dim: 1, target: 12, div: 1.5, click: 22, unlocked: () => hasChallenge("f", 11) },
    43: { title: "Fatality Dimension 3 Autobuyer", desc: "Autobuys Fatality Dimension 3.", short: "FD3", dim: 2, target: 13, div: 1.75, click: 23, unlocked: () => hasChallenge("f", 11) },
    44: { title: "Fatality Dimension 4 Autobuyer", desc: "Autobuys Fatality Dimension 4.", short: "FD4", dim: 3, target: 14, div: 2, click: 24, unlocked: () => hasChallenge("f", 12) },
    51: { title: "Fatality Dimension 5 Autobuyer", desc: "Autobuys Fatality Dimension 5.", short: "FD5", dim: 4, target: 21, div: 2.25, click: 31, unlocked: () => hasChallenge("f", 12) },
    52: { title: "Fatality Dimension 6 Autobuyer", desc: "Autobuys Fatality Dimension 6.", short: "FD6", dim: 5, target: 22, div: 2.5, click: 32, unlocked: () => hasChallenge("f", 12) },
    53: { title: "Fatality Dimension 7 Autobuyer", desc: "Autobuys Fatality Dimension 7.", short: "FD7", dim: 6, target: 23, div: 2.75, click: 33, unlocked: () => hasChallenge("f", 21) },
    54: { title: "Fatality Dimension 8 Autobuyer", desc: "Autobuys Fatality Dimension 8.", short: "FD8", dim: 7, target: 24, div: 3, click: 34, unlocked: () => hasChallenge("f", 21) },
    61: {
        title: "Fatality Dimension Multiplier Autobuyer", desc: "Autobuys Fatality Dimension Multiplier.", short: "Multiplier",
        on: "multauto", target: 31, div: 1.5, click: 41, unlocked: () => hasChallenge("f", 21)
    },
    62: {
        title: "Fatality Dimension Boost Autobuyer", desc: "Autobuys Fatality Dimension Boost.", short: "Dim Boost",
        on: "boostauto", target: 32, act: "buy", kind: "speed", costBase: 3.5, speedBase: 1.8, div: 15, click: 42, unlocked: () => hasChallenge("f", 22)
    },
    63: {
        title: "Fatality Multiplier Boost Autobuyer", desc: "Autobuys Fatality Multiplier Boost.", short: "Mult Boost",
        on: "multbauto", target: 33, act: "buy", kind: "speed", costBase: 3.5, speedBase: 1.7, div: 60, click: 43, unlocked: () => hasChallenge("f", 22)
    },
    64: {
        title: "Automatic Sacrifice", desc: "Automatically Sacrifice at 100x.", short: "Sacrifice",
        on: "sacauto", act: "sac", kind: "speed", noBulk: true, costBase: 3.5, speedBase: 1.7, div: 10, click: 44, unlocked: () => hasMilestone("f", 12)
    },
}

// ---------- on / off flag ------------------------------------------------------------------------
const autoIsOn = (c) => c.dim !== undefined ? player.f.fDimAuto[c.dim] : player.f[c.on]
function autoFlip(c) {
    if (c.dim !== undefined) player.f.fDimAuto[c.dim] = !player.f.fDimAuto[c.dim]
    else player.f[c.on] = !player.f[c.on]
}

// ---------- the autobuyer buyables (the things you buy with casualty) ----------------------------
function makeAutobuyer(id, c) {
    const isDim = c.kind !== "speed"
    const costBase = c.costBase ?? 2.8
    const speedBase = c.speedBase ?? 2.5
    const costOf = memoByRef((x) => Decimal.pow(costBase, x).floor())
    const speedOf = memoByRef((x) => Decimal.pow(speedBase, x).div(c.div).min(10))
    const bulkPow = memoByRef((x) => Decimal.pow(2, x))
    const maxed = () => isDim ? getBuyableAmount("f", id).gte(15) : speedOf(getBuyableAmount("f", id)).gte(10)

    const out = {
        title: c.title,
        on() { return autoIsOn(c) },
        speedbase() { return speedBase },
        total() { return getBuyableAmount("f", id) },
        cost(x = player.f.buyables[id]) { return costOf(x) },
        speed() { return speedOf(getBuyableAmount("f", id)) },
        display() {
            if (player.tab != "f" || player.subtabs.f.mainTabs != "Autobuyers") return
            const t = tmp.f.buyables[id]
            return c.desc + (maxed() ? "(MAXED)" : "") + "\nCost: " + formatWhole(t.cost) + " casualty\nInterval: " +
                formatGameInterval(Decimal.div(1, t.speed)) + (isDim ? "\nBulk: " + formatWhole(t.bulk) : "")
        },
        canAfford() { return player.f.casualty.gte(tmp.f.buyables[id].cost) && !maxed() },
        unlocked: c.unlocked,
        buy() {
            if (!tmp.f.buyables[id].canAfford) return
            player.f.casualty = player.f.casualty.sub(tmp.f.buyables[id].cost).max(0)
            player.f.buyables[id] = player.f.buyables[id].add(1)
        },
        style: affordStyle(id),
    }
    if (isDim) {
        out.bulkbase = () => decimalTwo
        out.bulk = function () {
            if (hasUpgrade("in", 143)) return BULK_INF
            let eff = bulkPow(getBuyableAmount("f", id))
            if (hasUpgrade("in", 21)) eff = eff.mul(1e6)
            return eff
        }
    } else if (!c.noBulk) {
        out.bulk = () => BULK_INF
    }
    return out
}

function fatalityAutoBuyables() {
    const out = {}
    for (const id in FAUTO_TABLE) out[id] = makeAutobuyer(Number(id), FAUTO_TABLE[id])
    return out
}

// ---------- the ON/OFF toggles ----------------------------------------------------------------------
function makeAutoToggle(c) {
    return {
        display() { return "<b>" + c.short + " auto</b><br>" + (autoIsOn(c) ? "ON" : "OFF") },
        canClick() { return true },
        onClick() { autoFlip(c) },
        unlocked() { return c.unlocked() },
        style: {
            'height': '50px', 'min-height': '50px', 'width': '180px',
            "background-color"() { return autoIsOn(c) ? "#3d2963" : "#bf8f8f" },
        },
    }
}
function fatalityAutoClickables() {
    const out = {}
    for (const id in FAUTO_TABLE) out[FAUTO_TABLE[id].click] = makeAutoToggle(FAUTO_TABLE[id])
    return out
}

// ---------- the actual autobuying: one pass per tick over a prebuilt list ------------------------
const FAUTO_LIST = Object.keys(FAUTO_TABLE).map((id) => ({ id: Number(id), c: FAUTO_TABLE[id] }))
const fAutoAcc = {}     // fractional activations per autobuyer

function fatalityAutobuyers(diff) {
    const tb = tmp.f.buyables
    for (let i = 0; i < FAUTO_LIST.length; i++) {
        const { id, c } = FAUTO_LIST[i]
        if (!autoIsOn(c) || !c.unlocked()) continue                       // off or not unlocked: no cost at all
        const target = c.target ? tb[c.target] : null
        if (target && !target.unlocked) continue                          // e.g. Fatality Dimension 7 / 8 not unlocked yet

        const earned = diff.mul(tb[id].speed)
        let ticks = earned
        // Huge whole counts cannot represent fractions. Keep the old carry separately.
        if (earned.lt(Number.MAX_SAFE_INTEGER)) {
            const acc = earned.add(fAutoAcc[id] ?? 0)
            if (acc.lt(1)) { fAutoAcc[id] = acc; continue }
            ticks = acc.floor()
            fAutoAcc[id] = acc.sub(ticks)
        }

        if (c.act === "buy") {
            // The two initial shifts require different dimensions. After them a
            // single boost buys the affordable maximum or resets its prerequisites.
            const boost = layers.f.buyables[c.target]
            for (let step = 0; step < 3 && ticks.gt(step); step++) {
                if (!boost.canAfford()) break
                const shift = c.target === 32 && player.f.buyables[32].lt(2)
                boost.buy()
                if (!shift || !hasMilestone("f", 13)) break
            }
        } else if (c.act === "sac") {
            // A sacrifice consumes the qualifying gain. Do not reuse a stale 100x check.
            const s = tmp.f.clickables[13]
            const sacrifice = layers.f.clickables[13]
            if (s.unlocked && s.canClick && s.effectnext.gte(100) && sacrifice.canClick()) sacrifice.onClick()
        } else if (target.canAfford) {
            const bulk = tb[id].bulk
            layers.f.buyables[c.target].buyMax(bulk.eq(BULK_INF) ? bulk : bulk.mul(ticks))
        }
    }
}
