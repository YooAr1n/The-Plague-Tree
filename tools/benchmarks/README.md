# The Plague Tree benchmark suite

Profiling-only files live here. The runner uses the production static files over loopback and a disposable Edge profile. It does not touch persistent player storage, game source, the reference YooA project, or the late-game fixture. A profiling attempt is evidence whether it succeeds or fails; each attempt has a UUID filename and no output is overwritten.

## Method borrowed from YooA Incremental

The read-only reference at `../yooa-com/tests/performanceRegression` uses eight 12-second windows, a 57–63 UPDATE/s fixture band, a 25 ms maximum CDP/page bracket excess, and the stability formula `(maximum - minimum) / arithmetic mean <= 5%`. Stability is tested separately for UPDATE/s and CDP TaskDuration ms/UPDATE. All windows, including outliers and the last sample, remain in the mean and range. No retries or outlier removal are performed. The reference's `SIISISSI` sequence and icon renderer cohort are game-specific and are not imported here; this project repeats one immutable workload eight times (`LLLLLLLL`).

The metrics remain distinct: completed UPDATEs/s, CDP TaskDuration ms/s, CDP TaskDuration ms/UPDATE, ScriptDuration, LayoutDuration, RecalcStyleDuration, browser main-process CPU, browser process-tree CPU, host process CPU and memory. Script, Layout, and Style are overlapping diagnostic counters and must not be summed as exclusive CPU. Process CPU ms/UPDATE is reported separately from the stability metric.

## Viewport lock, three-metric comparison and harness fingerprint

These three rules mirror the reference's window gate, comparison report and harness-change rule (see `VALIDATION.md` for the test log).

**Viewport/DPR/zoom gate.** The window's viewport is read at both boundaries (`innerWidth`, `innerHeight`, `devicePixelRatio`, `visualScale`) and must not change between window start and end in either mode (`viewport-changed-during-window`); zoom must equal 1 (`zoom-mismatch`). Missing boundary readings are `viewport-missing`. The reference locks every window to one size; here the lock is mode specific because this project is also run on a real display. Headless windows must be exactly the launched 1280x800 at DPR 1 (`headless-viewport-not-locked`). Headed windows may have any real display size (for example 1528x732 at DPR 1.25) as long as it is unchanged during the window. A row with no recorded mode is rejected (`headed-mode-unknown`). The existing page resize event also still counts as an interruption. Scroll position is not gated by this harness; the reference's scroll check has no counterpart here yet.

**Three-metric comparison.** `compare()` reports before, after and percent change for `taskMsPerSecond`, `taskMsPerUpdate` and `updatesPerSecond` under `metrics`. The legacy `beforeTaskMsPerUpdate`, `afterTaskMsPerUpdate` and `changePercent` fields are retained and equal the `taskMsPerUpdate` entry. The 5% stability gates, 57-63 UPDATE/s band and 25 ms bracket gate are unchanged. A difference is an observed difference only.

**Harness fingerprint.** `harnessHashes()` hashes `bench.cjs`, `metrics.cjs`, `host-tree.cjs`, `cohort.cjs`, `cohort.json`, `host-sampler.ps1`, the profiler entry points and the lifecycle script (CRLF normalized) into the workload fingerprint. Editing any of them changes the fingerprint, so results from before and after a harness change are `NOT_COMPARABLE` and need a fresh matched baseline.

## Cohort contract

YooA locks the visible component set at both window boundaries. The Plague Tree is a Vue 2.7 Prestige-Tree-style app, so the equivalent snapshot reads this project's own state and DOM (`cohort.cjs`, evaluated by `profile-plague-tree.cjs`; not a copy of YooA's Vue 3 component walk). At each window boundary it records:

- `options.notation`;
- the active tab: `player.tab`, `player.navTab`, `player.subtabs[layer].mainTabs` for the open layers, and `tmp.other.splitScreen`;
- the visible layers: ids of the `button.treeNode` elements that are not `hidden`/`ghost` and are actually on screen (geometry, `display`/`visibility`/`opacity`, clipping ancestors);
- the displayed points text: the `#points` heading of the real `overlay-head` (the hidden `#fakeHead` copy is skipped), compared with `format(player.points)`.

The snapshot only reads. It is taken just before the timed window starts and just after the CDP bracket closes, so it is not part of the measured work, and it is stored in the raw result under `measurementState.cohort`. A snapshot error is recorded as data, not thrown into the run.

`compareCohorts(start, end, contract)` rejects a change of notation, tab, layout or visible layers between the two boundaries, a missing/hidden/mismatched points display at either boundary, and any disagreement with the workload's entry in `cohort.json`. Contract values come from SHA-locked inputs where possible (notation from `workloads.json`; `tab`/`navTab` from the frozen late-game fixture, which opens the Options page next to the tree; the fresh player's start tab from `layoutInfo` in `js/tree.js`). `visibleLayers` is `null` in every entry, and every entry has `observedLive: false`, because no live capture has been recorded yet; until one is, only start-versus-end stability is enforced for layers. `cohort.cjs` and `cohort.json` are part of the harness fingerprint.

**Not yet enforced:** `classify()` and `bench.cjs` do not use `compareCohorts` yet, so a cohort mismatch does not currently change a window's validity. Wiring it in needs the live capture above and a fresh matched baseline.

## Environment profiles

`isolated` requires no MIR4 process during the run. Unexpected MIR4 makes the attempt invalid; it is not reclassified. Other process CPU at or above 0.85 core in a sample invalidates that attempt.

`concurrent-mir4` requires MIR4 to remain active and requires process identity, executable version, process count/tree, CPU, working set and private memory telemetry. Expected MIR4 process IDs/tree are exempt from the external CPU contention threshold, but other external processes are not. Missing MIR4 or required telemetry invalidates the attempt. Profile, browser, viewport, zoom, fixture, workload and manifest are in fingerprints; an isolated attempt cannot compare to concurrent MIR4. The raw per-attempt MIR4 resource measurements are retained for review. Concurrent campaign comparison also rejects a relative mean difference above 20% in MIR4 process-tree CPU rate or private memory; this is a separate environment-match guard, not a replacement for either 5% performance stability gate.

## Workload definitions

`workloads.json` is the machine-readable manifest; `result.schema.json` is the version 1 result-envelope schema.

| Workload | Starting data | Behavior |
| --- | --- | --- |
| `fresh` | Empty disposable profile | Fresh default player; no fixture |
| `late-game` | Frozen v0.6.26 fixture | Cancer notation, 60 FPS, offline progress off |
| `ui-interaction` | Same late fixture | Existing four reversible Autosave button clicks, restored to the original value after timing |
| `sustained` | Same late fixture | One uninterrupted 120-second measurement; endpoint counters only, not eight internal windows |
| `diagnostic` | Same late fixture | Separate longer diagnostic attribution after baseline; not interchangeable with normal CPU |

The fixture is SHA-256 checked against `EDB9032A706EBA8C3D44B6E76DD03614641C1FABB472FA59D1EFB8FD9D39BC53`. Fresh state uses a stable default-player identity and an empty disposable profile. Workload and environment fingerprints are saved with each attempt.

## Results and validity

`bench.cjs` is the one-entry CLI. Attempts retain the profiler's raw JSON and a separate host sample file, then write a versioned envelope. Validity is recalculated from telemetry, not trusted from a stored label. `VALID` is per-run measurement validity. `VALID_NOT_COMPARABLE` is reserved for a valid attempt that cannot join a matching stable set. `INTERRUPTED` covers focus/visibility interruptions and detected browser crashes; `INVALID` covers missing/failed telemetry or requirements. A completed campaign can be `STABLE` only with all eight eligible windows and both unchanged 5% gates.

CDP Timestamp delta minus page measurement seconds gives bracket excess, following the reference calculation. Negative or over-25ms values are invalid. The host sampler collects one-second process CPU/memory snapshots outside Edge; the wrapper independently samples Edge process-tree and root-process CPU/memory during the baseline. Browser notifications shown by the game page are observed through page mutation and Notification API permission; Windows shell/toast notifications are not visible to this page-level harness and remain a limitation. RAF values count callbacks only, never physical presented frames.

Every failed or invalid attempt retains raw JSON/telemetry when those files were produced. A failed attempt is never silently rerun. Comparison is restricted to stable campaign files with equal schema, workload, environment profile/fingerprint, and fixture fingerprints.

## Commands

```powershell
node --test .\tools\benchmarks\metrics.test.cjs .\tools\benchmarks\cohort.test.cjs
node .\tools\benchmarks\bench.cjs validate
node .\tools\benchmarks\bench.cjs run fresh --profile isolated --browser 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' --headless
node .\tools\benchmarks\bench.cjs run late-game --profile concurrent-mir4 --headed --warmup 30 --sample 12 --diagnostic 1
node .\tools\benchmarks\bench.cjs campaign late-game --profile isolated --repetitions 8
node .\tools\benchmarks\bench.cjs campaign late-game --profile concurrent-mir4 --repetitions 8
node .\tools\benchmarks\bench.cjs summary .\tools\benchmarks\results\<campaign>.json
node .\tools\benchmarks\bench.cjs compare .\tools\benchmarks\results\<campaign-a>.json .\tools\benchmarks\results\<campaign-b>.json
```

Use `--headed` when UI focus or interaction is part of the workload. Bring the disposable Edge window to the foreground during warm-up; a lost-focus window is rejected. The operator must select the right profile before starting. Close MIR4 manually before an isolated campaign; the harness never closes MIR4, Edge, or any unrelated process. Keep MIR4 open for concurrent mode. The CLI does not automatically start campaigns during `validate`.

## Known limits before acceptance

- The page harness now samples focus/blur, visibility, resize, page errors and page notification mutations. It cannot observe Windows shell/toast notifications. Such missing system information is documented and must be reviewed before treating a run as clean.
- Profile/process fingerprinting records Edge product/user-agent, OS, Node, display dimensions/DPR/zoom, mode, fixture and MIR4 identity/version/count. CPU model, GPU/driver, power state, thermals, and Windows notification history are not currently captured.
- UI interactions are limited to the helper's four reversible Autosave toggles, not tree navigation, milestone tabs or tooltip coverage.
- Sustained mode is one 120-second wrapper window and does not yet export 12-second internal sample windows.
- The results so far are infrastructure evidence only. Synthetic regression tests are never performance results. Do not call the suite accepted until headed Edge smoke, collector smoke, all regressions, schema validation and both profile requirements have passed on the target machine.
- In the current restricted Codex execution environment, a headed Edge run reached DevTools and Vue initialization, but its focus check failed because desktop automation reported Edge accessibility unavailable. The host collector's integration smoke found process enumeration blocked (`Get-CimInstance` access denied); it emits explicit incomplete telemetry rather than claiming a process tree. A non-escalated loopback probe was denied by Windows socket permissions; the authorized loopback-only Edge smoke succeeded in serving the page and connecting CDP after the scoped local-launch approval. Full campaigns remain blocked until the native local shell permits focused Edge access and complete host process-tree telemetry.
