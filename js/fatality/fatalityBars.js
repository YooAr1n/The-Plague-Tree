// =====================================================================================================
//  Fatality progress bars: "Next Dimension" (NextCD) and "Next Challenge" (NextCC)
//
//  Load after fatalityBuyables.js (uses CDIM_TABLE), above addLayer("f", ...).
//  In the f layer:
//      bars: {
//          NextCD: makeNextBar({ tab: "Casualty Dimensions", steps: CD_BAR_STEPS, unlocked: (id) => tmp.f.buyables[id].unlocked,
//                                goalText: "a new Dimension", doneText: "All Dimensions Unlocked" }),
//          NextCC: makeNextBar({ tab: "Challenges", steps: CC_BAR_STEPS, unlocked: (id) => tmp.f.challenges[id]?.unlocked,
//                                goalText: "a new Challenge", doneText: "All Challenges Unlocked" }),
//      }
//
//  Each step = the thing that unlocks next, and the log10 of the fatality it needs (exp 120000 -> e120000).
//  Steps must be in unlock order.
// =====================================================================================================

// dimension steps come straight from CDIM_TABLE, so the thresholds only live in one place
const CD_BAR_STEPS = Object.keys(CDIM_TABLE)
    .filter((id) => CDIM_TABLE[id].best)
    .map((id) => ({ id: Number(id), exp: Number(CDIM_TABLE[id].best.slice(1)) }))     // "e120000" -> 120000

const CC_BAR_STEPS = [
    { id: 31, exp: 123456 },
    { id: 32, exp: 135000 },
    { id: 41, exp: 295000 },
    { id: 42, exp: 352000 },
    { id: 51, exp: 438000 },
    { id: 52, exp: 535000 },
    { id: 61, exp: 680000 },
    { id: 62, exp: 1010101 },
]

function makeNextBar({ tab, steps, unlocked, goalText, doneText }) {
    // parsed once: the old bars rebuilt `new Decimal("e...")` on every call (several times per tick)
    const reqs = steps.map((s) => new Decimal("e" + s.exp))

    // index of the step being worked towards, or steps.length when everything is unlocked.
    // Scans from the top like the old ?: chain: the highest unlocked item decides the next target.
    function nextStep() {
        for (let i = steps.length - 1; i >= 0; i--) if (unlocked(steps[i].id)) return i + 1
        return 0
    }

    // progress ratio (0..1), cached for the tick so progress() and display() share one log10
    let kPts = null, kStep = -1, kRatio = null
    function ratio(step) {
        const pts = player.f.points
        if (pts !== kPts || step !== kStep) {
            kRatio = pts.add(1).max(1).log10().div(steps[step].exp).min(1)
            kPts = pts; kStep = step
        }
        return kRatio
    }

    return {
        direction: RIGHT,
        width: 700,
        height: 30,
        fillStyle: { 'background-color': "#3d2963" },
        req() { const s = nextStep(); return s < steps.length ? reqs[s] : decimalOne },
        progress() {
            const s = nextStep()
            return s < steps.length ? ratio(s) : 1
        },
        display() {
            if (player.tab != "f" || player.subtabs.f.mainTabs != tab) return ""     // nothing to build while hidden
            const s = nextStep()
            if (s >= steps.length) return doneText
            return "Get " + format(reqs[s]) + " fatality to unlock " + goalText + ". (" + format(ratio(s).mul(100)) + "%)"
        },
    }
}