// =====================================================================================================
//  Fast "how many levels can I reach" for static layers (uncoaters, symptoms, ...)
//
//  For a layer whose cost is   cost(x) = 10^expFn(x) * mult   (x = levels owned, not cumulative):
//      cost(n) <= money   <=>   expFn(n) <= log10(money) - log10(mult)
//  so the search compares plain exponents: no Decimal.pow(10, huge), no multiplying by requires/gainMult,
//  and requires/gainMult/log10(money) are handled once per call instead of once per probe.
//
//  Each makeStaticBulk() remembers its last answer. Between two ticks the answer almost never moves, so a
//  call is normally 2 probes (is the old answer still affordable? is the next level not?) instead of the
//  ~70-iteration log-slog bisection. If the answer did move, it gallops from the old answer and then bisects
//  on whole levels, so it is always exact.
//
//  Load after the file that defines bulkBuyBinarySearch (this does not replace it; other layers still use it).
// =====================================================================================================


window.makeStaticBulkLegacy = function () {
    let hint = null;

    return function (money, owned, expFn, mult, extra) {
        const T = money.log10().sub(mult.log10());

        const ok = x => expFn(x, extra).lte(T);

        // Preserve your original minimum-gain behavior.
        if (money.lte(0) || mult.lte(0)) return decimalOne;

        // Fast path: reuse last affordable maximum.
        if (hint !== null && hint.gte(owned)) {
            if (ok(hint)) {
                const next = hint.add(1);

                if (next.gt(hint) && !ok(next)) {
                    return hint.sub(owned).add(1);
                }
            }
        }

        // No affordable level at the current position.
        if (!ok(owned)) {
            hint = null;
            return decimalOne;
        }

        let lo = owned;

        // For uCostExp and sCostExp, expFn(x) >= x
        // for x >= 1. Thus x > T is unaffordable.
        let hi = T.max(1);

        // T can equal owned at extreme Decimal precision.
        // The maximum distinguishable affordable value
        // may already have been reached.
        if (hi.lte(lo)) {
            hint = lo;
            return decimalOne;
        }

        // Verify that our bound is actually unaffordable.
        // Do not silently return an incorrect answer.
        if (ok(hi)) {
            console.warn("Invalid static bulk upper bound", {
                T: T.toString(),
                hi: hi.toString()
            });
            return decimalOne;
        }

        // Logarithmic search over huge ranges.
        // Then ordinary binary search near the answer.
        for (let i = 0; i < 2048; i++) {
            const sum = lo.add(hi);
            let mid;

            // Geometric midpoint over wide ranges.
            if (lo.gt(0) && hi.div(lo).gt(1e12)) {
                mid = lo.log10()
                    .add(hi.log10())
                    .div(2)
                    .pow10();
            } else if (lo.eq(0) && hi.gt(1e12)) {
                mid = hi.log10().div(2).pow10();
            } else {
                // Overflow-resistant arithmetic midpoint.
                mid = lo.add(hi.sub(lo).div(2));
            }

            // Decimal cannot resolve the interval further.
            if (mid.lte(lo) || mid.gte(hi)) break;

            if (ok(mid)) {
                lo = mid;
            } else {
                hi = mid;
            }

            // Both endpoints have effectively converged.
            if (hi.sub(lo).lte(1)) break;
        }

        // Keep the result as a representable lower bound.
        // At huge values, exact integer optimality
        // cannot always be established.
        hint = lo;

        return lo.sub(owned).add(1);
    };
};



// ---------------------------------------------------------------------------------------------------------
//  Fast exact version. Each call answers: "starting at `owned` levels, how many levels can I buy in a row?"
//  (= 1 + the number of consecutive levels beyond the first that are still affordable, never less than 1).
//
//  The old search bisected the whole range [owned, log10(money)] every time the answer moved (~70 expFn calls),
//  and with auto-buy the answer moves every tick. This one gallops up from `owned` (1, 2, 4, ... levels) and then
//  bisects on whole levels, so buying 1-3 levels per tick costs 2-4 expFn calls instead of ~70.
//  Results are always whole numbers of levels (the old bisection could return fractions such as 5.56).
//  Level counts too big for exact whole-level arithmetic (above 1e14) use a different search.
// ---------------------------------------------------------------------------------------------------------
window.makeStaticBulk = function () {
    const legacy = window.makeStaticBulkLegacy();
    let lastOff = 0;
    let lastHugeLo = null;
    let lastHugeHi = null;

    // Fast exact search for owned > 1e14: reuses previous [lo, hi] bracket in 2 probes when unchanged,
    // otherwise narrows in <=16 geometric bisection steps in log10 space.
    function hugeSearch(money, owned, ok, T) {
        if (lastHugeLo !== null && lastHugeHi !== null && lastHugeLo.gte(owned) && lastHugeHi.gt(lastHugeLo)) {
            if (ok(lastHugeLo) && !ok(lastHugeHi)) {
                // Verify bracket is already tight (within 1e-12 relative in log10)
                const lgA = lastHugeLo.log10(), lgB = lastHugeHi.log10();
                if (lgB.sub(lgA).lte(lgA.mul(1e-12))) {
                    return lastHugeLo.sub(owned).add(1);
                }
            }
        }

        let hi = T.max(1);
        if (hi.lte(owned)) return decimalOne;
        if (ok(hi)) return null;

        let lo = owned;
        if (lastHugeLo !== null && lastHugeLo.gt(lo) && lastHugeLo.lt(hi) && ok(lastHugeLo)) lo = lastHugeLo;
        if (lastHugeHi !== null && lastHugeHi.gt(lo) && lastHugeHi.lt(hi) && !ok(lastHugeHi)) hi = lastHugeHi;

        let lgLo = lo.log10();
        let lgHi = hi.log10();

        for (let i = 0; i < 18; i++) {
            const midLg = lgLo.mul(lgHi).sqrt();
            if (midLg.lte(lgLo) || midLg.gte(lgHi)) break;
            const mid = midLg.pow10();
            if (mid.lte(lo) || mid.gte(hi)) break;
            if (ok(mid)) { lo = mid; lgLo = midLg; }
            else { hi = mid; lgHi = midLg; }
        }

        lastHugeLo = lo;
        lastHugeHi = hi;
        return lo.sub(owned).add(1);
    }

    return function (money, owned, expFn, mult, extra) {
        // Preserve your original minimum-gain behavior.
        if (money.lte(0) || mult.lte(0)) return decimalOne;

        const T = money.log10().sub(mult.log10());
        const ok = x => expFn(x, extra).lte(T);

        if (!ok(owned)) return decimalOne;

        // Beyond exact whole-level arithmetic (owned level counts above 1e14): the level counts are floating
        // point Decimals. Bracket the answer by stepping up from `owned` in tiny relative steps (a few ulps, then
        // x8 each time), then bisect inside that narrow bracket like the old search does.
        if (owned.gt(1e14)) return hugeSearch(money, owned, ok, T) || legacy(money, owned, expFn, mult, extra);

        let lo = 0;     // ok(owned + lo) is true
        let hi = -1;    // ok(owned + hi) is false (once found)

        // Last answer is usually still right or one off: try it first.
        if (lastOff > 0) {
            if (ok(owned.add(lastOff))) lo = lastOff;
            else hi = lastOff;
        }

        // Gallop up until the first unaffordable offset.
        let step = 1;
        while (hi < 0) {
            const p = lo + step;
            if (p > 1e14) return legacy(money, owned, expFn, mult, extra);
            if (ok(owned.add(p))) { lo = p; step *= 2; }
            else hi = p;
        }

        // Whole-level bisection between lo (affordable) and hi (not).
        while (hi - lo > 1) {
            const mid = Math.floor((lo + hi) / 2);
            if (ok(owned.add(mid))) lo = mid;
            else hi = mid;
        }

        lastOff = lo;
        return new Decimal(lo + 1);
    };
};


// ---------- Uncoaters: cost(x) = 10^uCostExp(x) * requires * gainMult --------------------------------
function uCostExp(x) {
    const y = scaleStaticCost(x, "u")
    let e = y.pow(1.9).mul(8)
    if (y.gte(30)) e = e.add(y.sub(30).pow(3.2).mul(10))
    return e
}

// ---------- Symptoms: cost(x) = 10^sCostExp(x, start) * requires * gainMult --------------------------
function sScalingStart() {                            // hoisted: doesn't change while searching
    let start = new Decimal(20)
    if (hasUpgrade("d", 41)) start = start.add(upgradeEffect("d", 41))
    return start
}

const S_COST_SCALE_BASE = new Decimal(1.9);
const S_COST_BASE_MULT = new Decimal(570);
const S_COST_EXTRA_MULT = new Decimal(100);
const S_COST_EXP_MULT = new Decimal(1e4);

function sCostExp(x, start) {
    let e = x.pow(1.99).mul(S_COST_BASE_MULT);

    if (x.gte(8)) {
        e = e.add(
            x.sub(8).pow(3.7).mul(S_COST_EXTRA_MULT)
        );
    }

    if (x.gte(start)) {
        e = e.add(
            S_COST_SCALE_BASE.pow(x.sub(start))
                .mul(S_COST_EXP_MULT)
        );
    }

    return e;
}
const uBulkSearch = makeStaticBulk();
const sBulkSearch = makeStaticBulk();

function resolveBulkArgs(expOrOpts, multArg, startArg) {
    if (expOrOpts && typeof expOrOpts === "object" && !(expOrOpts instanceof Decimal)) {
        const req = expOrOpts.requires instanceof Decimal ? expOrOpts.requires : new Decimal(expOrOpts.requires ?? 1);
        const gm = expOrOpts.gainMult instanceof Decimal ? expOrOpts.gainMult : new Decimal(expOrOpts.gainMult ?? 1);
        const st = expOrOpts.start == null ? null : (expOrOpts.start instanceof Decimal ? expOrOpts.start : new Decimal(expOrOpts.start));
        return { mult: req.mul(gm), start: st };
    }
    return { mult: multArg, start: startArg };
}

function uBulk(money, owned, expOrOpts, multArg) {
    const { mult } = resolveBulkArgs(expOrOpts, multArg, null);
    if (money.lte(0) || mult.lte(0)) return decimalOne;
    if (owned.gt(1e14)) {
        const T = money.log10().sub(mult.log10());
        if (uCostExp(owned).gt(T)) return decimalOne;
        let y = T.div(10).root(3.2).add(30);
        if (y.lt(1e20)) {
            const fy = y.pow(1.9).mul(8).add(y.sub(30).pow(3.2).mul(10)).sub(T);
            const dfy = y.pow(0.9).mul(15.2).add(y.sub(30).pow(2.2).mul(32));
            y = y.sub(fy.div(dfy));
        }
        const start = (typeof STATIC_SCALE_STARTS !== "undefined" && STATIC_SCALE_STARTS.u) ? STATIC_SCALE_STARTS.u() : 1;
        if (owned.gte(start)) {
            let g = y.mul(Decimal.pow(start, 2)).root(3);
            if (g.gte(1e34)) g = g.div(1e34).root(5).mul(1e34);
            if (uCostExp(g).gt(T)) g = g.mul(1 - 2.3e-16);
            return g.gt(owned) ? g.sub(owned).add(1) : decimalOne;
        }
    }
    return uBulkSearch(money, owned, uCostExp, mult);
}

function sBulk(money, owned, expOrOpts, multArg, startArg) {
    let { mult, start } = resolveBulkArgs(expOrOpts, multArg, startArg);
    if (start == null) start = sScalingStart();
    if (money.lte(0) || mult.lte(0)) return decimalOne;
    if (owned.gt(1e14)) {
        const T = money.log10().sub(mult.log10());
        if (sCostExp(owned, start).gt(T)) return decimalOne;
        let x = T.div(S_COST_EXP_MULT).log(S_COST_SCALE_BASE).add(start);
        if (sCostExp(x, start).gt(T)) x = x.mul(1 - 2.3e-16);
        return x.gt(owned) ? x.sub(owned).add(1) : decimalOne;
    }
    return sBulkSearch(money, owned, sCostExp, mult, start);
}