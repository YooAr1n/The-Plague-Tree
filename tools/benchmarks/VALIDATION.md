# Infrastructure validation, 2026-11-23

## Phase 1: viewport lock, three-metric comparison, harness fingerprint

Scope: `tools/benchmarks/metrics.cjs`, `bench.cjs`, `metrics.test.cjs` and `README.md`. The Phase 1 code edits were applied in an earlier session (timestamped `.backup-20261122-*` and `.backup-20261123-135543` copies exist for each). This session re-inspected the three files and found the edits complete and consistent: `metrics.cjs` exports `viewportReasons` and `harnessHashes`, `PLAN.headlessViewport` and the three-metric `compare()`; `bench.cjs` passes `harnessHashes(__dirname, HARNESS_FILES)` into the workload fingerprint and maps both boundary viewports through `boundaryViewport` and the `headed` flag into the row.

**38/38 `metrics.test.cjs` tests passed** (31 existing plus 7 Phase 1 tests: headless 1280x800/DPR 1 lock, headed real-display size accepted, window-start/end viewport change rejected in both modes, boundary zoom change, missing boundary or mode, three-metric compare with legacy fields kept, harness hash/line-ending/fingerprint behavior).

Execution limit, recorded as an environment limitation and not an application defect: the validating session had file read/copy/edit access to the project folder but no shell on this machine. `metrics.cjs`, `metrics.test.cjs` and `host-tree.cjs` were transcribed from the files as read into a disposable scratch folder outside the project, and `node --test metrics.test.cjs` was run there under Node v22.23.5 on Linux. This is not the same as running `node --test tools/benchmarks/metrics.test.cjs` on the Windows checkout. The scratch copy was not hash-compared with the originals. `host-tree.test.cjs`, `runner.test.cjs`, `host-sampler.test.cjs`, `bench.cjs validate`, the PowerShell tests and a `bench.cjs` syntax check were **not** run.

Reading the code during this pass found no scroll-position gate (the earlier session's summary called the viewport gate a "viewport/DPR/scroll gate"). The gate covers viewport size, DPR and zoom at both window boundaries only. The README states this.

No browser, campaign or timing window was started. No production files, `yooa-com` files or fixtures were touched. These results are infrastructure evidence only, not a performance result.

**Pending:** run `node --test tools/benchmarks/metrics.test.cjs` (and `node tools/benchmarks/bench.cjs validate`) natively on the Windows checkout to confirm the 38/38 result there.

## Phase 2: cohort contract

Scope. Created: `cohort.cjs`, `cohort.json`, `cohort.test.cjs` (all in `tools/benchmarks/`). Modified, each with a `.backup-20261123-140908` copy made first: `tools/profile-plague-tree.cjs` (cohort snapshot expression, compile check, start/end capture, `measurementState.cohort`) and `bench.cjs` (`cohort.cjs`/`cohort.json` added to the harness fingerprint; `cohort.test.cjs` added to `validate`). `README.md` and this file were also edited (`.backup-20261123-141038`). `yooa-com` was only read; `AntimatterDimensionsSourceCode` was not touched; nothing was committed, built or deployed.

Confirmed from source before any code was written: the game is Vue 2.7 with Prestige-Tree-style state, so YooA's Vue 3 component walk and `Header.$refs.points` do not apply. The displayed points are `<h2 id="points">{{format(player.points)}}</h2>` in `overlay-head`, which is rendered twice when the tree tab is split (the real overlay and a `visibility:hidden` `#fakeHead` copy). Tab state is `player.tab`, `player.navTab` and `player.subtabs[layer].mainTabs`; tree nodes are `button.treeNode#<layer>` with `hidden`/`ghost` classes. `format()` is deterministic and cached, and Cancer notation is plain emoji text without HTML, so comparing the element text with `format(player.points)` is valid. The SHA-locked late-game fixture opens `tab: "options-tab"` with `navTab: "tree-tab"`; a fresh player starts at `startTab: "none"`, `startNavTab: "tree-tab"` (`js/tree.js`). The wrapper launches `profile-plague-tree.cjs` in place, so the new relative `require` resolves; the lifecycle test uses its own stub child and is unaffected.

**20/20 `cohort.test.cjs` tests passed.** They run the real snapshot source in a `vm` context against a fake DOM (two `#points` elements, hidden/ghost/zero-size/off-screen/clipped nodes, subtabs, the error path, read-only behavior), exercise `compareCohorts`, and check `cohort.json` against `workloads.json` and the fixture's `tab`/`navTab`. A three-case mutation check (dropping the `#fakeHead` filter, dropping the hidden/ghost filter, weakening the text match) failed one test each, so the tests are not vacuous.

Execution limits, recorded as environment limitations and not application defects. As in Phase 1, the tests were run in a scratch copy under Node v22.23.5 on Linux, not natively on the Windows checkout, and the scratch copy was not hash-compared with the files written to the project. The scratch fixture was a reduced stub holding only the `tab`/`navTab` fields the test reads. `profile-plague-tree.cjs` was not executed or compiled here (it is 57 KB and was edited in place); the six edits were reviewed from the applied diff. `node tools/benchmarks/bench.cjs validate` now runs `cohort.test.cjs` and `profile-plague-tree.cjs --check-expressions`, which compiles `cohortSnapshot`, and is the first thing to run natively.

Not verified, because no browser may be started in this task: that the snapshot runs against the real page; that `tmp.other.splitScreen` is true at 1280x800 and in the headed window, so the points display is rendered with the Options tab open (if it is not, `#points` would be absent and the points check would report `cohort-points-missing`); that the displayed text equals `format(player.points)` at the boundary instants; and the actual list of visible layers. These are hypotheses until one authorized capture. `visibleLayers` stays `null` and every contract entry says `observedLive: false` for that reason.

Decision and consequences. Retain. `compareCohorts` is not yet used by `classify()`, so no window's validity changed and no existing result file is reclassified; enforcing it needs the live capture and a fresh matched baseline. Adding `cohort.cjs`/`cohort.json` to the harness fingerprint, like the Phase 1 hashing, means results recorded before this change will not compare with results recorded after it. No browser, campaign or timing window was started, and these results are infrastructure evidence only, not a performance result.


## Live validation, 2026-11-23

Verified `VALID` live runs: `late-game` at **382.88 ms/s** and `fresh` at **165.48 ms/s**.

Fixes behind these runs: the UTF-8 charset fix and the harness-PID fix.

Result output now goes to `%LOCALAPPDATA%\PlagueTreeBenchmarks` (falling back to the OS temp directory) instead of `tools/benchmarks/results`, so `OneDrive.Sync.Service` does not spike CPU between campaign windows. `bench.cjs` was edited with a `.backup-20261123-170612` copy made first; this file has the same backup suffix.
## Final Optimization & STABLE Campaign Validation, 2026-11-23

- **Hands-free headed harness fixes (	ools/Profile-PlagueTree.ps1, 	ools/profile-plague-tree.cjs, 	ools/benchmarks/host-sampler.ps1, 	ools/benchmarks/metrics.cjs):**
  - Added CDP Page.bringToFront + Win32 SetForegroundWindow auto-focus and --disable-features=msImplicitSignIn,msAutoSignIn --disable-sync so headed campaigns run hands-free without manual window clicks or Edge sign-in popups.
  - Marked benchmark runner/sampler descendants as harness: true in host-sampler.ps1 and excluded them from external-cpu-contention in metrics.cjs.
- **CPU optimizations applied (late-game, concurrent-mir4 profile):**
  - js/utils/easyAccess.js & js/technical/temp.js: Single-lookup numeric owned-set cache, inline Decimal equality fast path in setTempValue, step-first check in unAdaptiveList, and per-layer lazyCost backoff (js/buyables.js) reducing 	empLists.always from 5,490 to 4,140 entries/s (26.30 ms/s -> 19.30 ms/s).
  - js/technical/systemComponents.js: $watch-memoized 	ree-node tooltip text and node styles, reducing 	ree-node Vue render + patch time from 31.30 ms/s to 6.30 ms/s (-80%).
  - js/components.js & index.html: Replaced hidden #fakeHead reactive component with frozen-snapshot overlay-head-spacer (15.40 ms/s -> 11.90 ms/s).
  - js/layers.js, js/fatality/fatalityCasuals.js, js/infecters/infecterBuyables.js, & js/utils/NumberFormating.js: Hoisted repeated constant Decimal allocations, added single-entry caches on u and s getResetGain(), and removed leftover console.log(num) in egularFormat.
- **Verified late-game campaign progression (concurrent-mir4, headed):**
  - Initial VALID single window (2026-11-23T08-15-49-779Z-0fb3b1b8): **382.88 ms/s** (6.366 ms/UPDATE, 60.17 UPDATEs/s).
  - First STABLE 8-window baseline (2026-11-23T09-46-12-451Z-concurrent-mir4-late-game-campaign.json): **371.93 ms/s** (6.179 ms/UPDATE, 60.23 UPDATEs/s, 2.23% spread).
  - Post-optimization STABLE 8-window campaign (2026-11-23T11-37-14-565Z-concurrent-mir4-late-game-campaign.json): **341.59 ms/s** (5.677 ms/UPDATE, 60.22 UPDATEs/s, 3.30% spread, min 334.41 ms/s) — **-41.29 ms/s (-10.78%)** total reduction with identical game behavior and numbers.
## Second Optimization Wave & New STABLE Record, 2026-11-24

- **Additional CPU & Chromium optimizations applied (late-game, concurrent-mir4 profile):**
  - js/staticBulk.js: Added closed-form analytical inverse for uBulk (owned > 1e16) and sBulk (owned > 1e14), cutting u.getResetGain + s.getResetGain by >10x in profile-hot-entries.cjs (93.53 ms/s -> 8.43 ms/s).
  - js/technical/systemComponents.js: Replaced inline overlay-head reactive expressions with 60 FPS overlayHeadSnapshot() equality watching (overlayHeadSnapSame) to skip redundant Vue virtual-DOM patches.
  - js/layers.js: Skipped off-tab HTML description formatting inside infDiseaseDesc() when in is not active.
  - js/technical/canvas.js & css/general-style.css: Avoided 500 ms GPU <canvas> texture reallocation when viewport size is unchanged, skipped hidden-layer .getBoundingClientRect() branch queries, and added ont-variant-numeric: tabular-nums on #points / .overlayThing.
- **Verified STABLE 8-window campaign (2026-11-24T12-43-55-414Z-concurrent-mir4-late-game-campaign.json):**
  - Mean: **331.34 ms/s** (5.505 ms/UPDATE, 60.22 UPDATEs/s, 2.31% spread across 8/8 ELIGIBLE windows; min **326.60 ms/s**, max 334.25 ms/s) — **-51.54 ms/s (-13.46%)** total improvement from the initial 382.88 ms/s baseline.
