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

    // Same answer as the old search (largest affordable level - owned + 1), reached in ~5 cost evaluations
    // instead of ~95 when the answer is close to `owned` (the usual case with auto-buy every tick).
    function hugeSearch(money, owned, ok, T) {
        const lg = owned.log10();
        let lo = owned, hi = null;
        let rel = 4.4e-16;
        for (let i = 0; i < 400 && hi === null; i++) {
            const probe = lg.mul(1 + rel).pow10();
            if (probe.lte(lo)) { rel *= 2; continue; }       // step too small to change the value yet
            if (ok(probe)) { lo = probe; rel *= 8; }
            else hi = probe;
        }
        if (hi === null) return null;
        for (let i = 0; i < 2048; i++) {
            let mid;
            if (lo.gt(0) && hi.div(lo).gt(1e12)) mid = lo.log10().add(hi.log10()).div(2).pow10();
            else mid = lo.add(hi.sub(lo).div(2));
            if (mid.lte(lo) || mid.gte(hi)) break;
            if (ok(mid)) lo = mid; else hi = mid;
            if (hi.sub(lo).lte(1)) break;
        }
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
const uBulk = makeStaticBulk()
const sBulk = makeStaticBulk()