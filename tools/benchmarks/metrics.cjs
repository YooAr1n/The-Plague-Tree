'use strict';

// Methodology adapted from yooa-com/tests/performanceRegression/metrics.cjs.
// Keep its eight samples, 57..63 UPDATE/s gate, 25ms bracket gate, and exact
// range/arithmetic-mean stability rule. MIR4 policy is explicitly profile based.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
// Headless attempts launch with --window-size=1280,800 and an emulated device scale factor of 1
// (tools/Profile-PlagueTree.ps1 and tools/profile-plague-tree.cjs). Headed attempts use the real
// maximized window, so their size is not fixed here; it must only stay unchanged during the window.
const PLAN = Object.freeze({ version: 1, order: 'LLLLLLLL', windowMs: 12000, gate: 0.05, throughput: [57, 63], maxBracketExcessMs: 25, headlessViewport: Object.freeze({ width: 1280, height: 800, devicePixelRatio: 1 }) });
const DPR_TOLERANCE = 1e-6;
const PROFILES = Object.freeze(['isolated', 'concurrent-mir4']);
// Resource comparability guard is separate from the unchanged performance stability gates.
const MIR4_RESOURCE_DRIFT_GATE = 0.20;
const { treeResourceAudit, auditMir4Samples } = require('./host-tree.cjs');
const sha256 = value => crypto.createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) || value instanceof Uint8Array ? value : JSON.stringify(value)).digest('hex');
const fingerprint = value => sha256(value);

function spread(values) {
  if (!values.length || values.some(v => !Number.isFinite(v) || v <= 0)) throw new Error('Stability values must be finite and positive.');
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return { mean, min: Math.min(...values), max: Math.max(...values), rangeMean: (Math.max(...values) - Math.min(...values)) / mean };
}

function executionValidity(executionStatus) {
  if (executionStatus === 'completed') return { status: 'VALID', reason: null };
  if (executionStatus === 'interrupted' || executionStatus === 'browser-crashed') return { status: 'INTERRUPTED', reason: executionStatus };
  return { status: 'INVALID', reason: `execution-${executionStatus || 'status-missing'}` };
}

// YooA locks 900x500 / DPR 1 for every window. The Plague Tree is also run headed on a real display
// (observed 1528x732 at DPR 1.25), so the lock is mode specific: headless is fixed, headed is stable.
function viewportReasons(state, headed) {
  const start = state?.viewportStart, end = state?.viewportEnd;
  const valid = v => v && [v.width, v.height, v.devicePixelRatio, v.zoom].every(Number.isFinite);
  if (!valid(start) || !valid(end)) return ['viewport-missing'];
  const reasons = [];
  if (start.width !== end.width || start.height !== end.height || Math.abs(start.devicePixelRatio - end.devicePixelRatio) > DPR_TOLERANCE || start.zoom !== end.zoom) reasons.push('viewport-changed-during-window');
  if (start.zoom !== 1 || end.zoom !== 1) reasons.push('zoom-mismatch');
  if (headed === false) {
    const fixed = PLAN.headlessViewport;
    for (const v of [start, end]) if (v.width !== fixed.width || v.height !== fixed.height || Math.abs(v.devicePixelRatio - fixed.devicePixelRatio) > DPR_TOLERANCE) reasons.push('headless-viewport-not-locked');
  } else if (headed !== true) reasons.push('headed-mode-unknown');
  return [...new Set(reasons)];
}

// Hash harness files so changing the classifier, runner, profiler or sampler changes the workload key
// (as in YooA, where a harness change requires a fresh matched baseline). Line endings are normalized
// so a CRLF checkout does not alter the key.
function harnessHashes(dir, names) {
  return Object.fromEntries(names.map(name => [name, sha256(fs.readFileSync(path.join(dir, name), 'utf8').replace(/\r\n/g, '\n'))]));
}

function classify(row) {
  const reasons = [];
  if (!row || !row.rawRetained) reasons.push('raw-result-missing');
  if (!PROFILES.includes(row?.environmentProfile)) reasons.push('environment-profile-missing-or-invalid');
  if (!row?.state?.focused || row.state.hidden) reasons.push('not-foreground');
  if (row?.state?.visible !== true) reasons.push('window-not-visible');
  if (!row?.state?.viewport || !Number.isFinite(row.state.viewport.width) || !Number.isFinite(row.state.viewport.height) || !Number.isFinite(row.state.viewport.devicePixelRatio)) reasons.push('viewport-missing');
  if (!Number.isFinite(row?.state?.zoom) || row.state.zoom !== 1) reasons.push('zoom-mismatch');
  reasons.push(...viewportReasons(row?.state, row?.headed));
  if (!row?.fixtureFingerprint || !row?.workloadFingerprint || !row?.environmentFingerprint) reasons.push('fingerprint-missing');
  const mir4 = row?.host?.mir4;
  if (row?.environmentProfile === 'isolated' && Array.isArray(mir4) && mir4.length) reasons.push('unexpected-MIR4-in-isolated-profile');
  if (row?.environmentProfile === 'concurrent-mir4') {
    if (!Array.isArray(mir4) || !mir4.length) reasons.push('MIR4-not-running-in-concurrent-profile');
    else if (mir4.some(p => !p.identity || !p.version || p.identity !== p.processTree?.rootIdentity || p.version !== p.processTree?.rootVersion || p.executablePath !== p.processTree?.rootExecutablePath || p.pid !== p.processTree?.rootPid || !Number.isFinite(p.cpuMs) || !Number.isFinite(p.privateBytes) || !Number.isFinite(p.workingSetBytes) || p.processTree?.available !== true || !treeResourceAudit(p.processTree).complete || !Number.isFinite(p.processTree?.cpuMs) || !Number.isFinite(p.processTree?.processCount) || !Number.isFinite(p.processTree?.workingSetBytes) || !Number.isFinite(p.processTree?.privateBytes))) reasons.push('MIR4-telemetry-incomplete');
    if (row?.host?.samples?.some(s => !Array.isArray(s.mir4) || s.mir4.length === 0)) reasons.push('MIR4-not-present-throughout-concurrent-profile');
    if (!auditMir4Samples(row?.host?.samples || []).complete) reasons.push('MIR4-snapshot-identity-or-unique-union-incomplete');
  }
  if (row?.host?.complete !== true || !Array.isArray(row?.host?.samples) || !row.host.samples.length) reasons.push('host-telemetry-incomplete');
  const mir4Pids = new Set((Array.isArray(mir4) ? mir4 : []).flatMap(m => [m.pid, ...(m.processTree?.pids || [])]));
  if (row?.host?.samples?.some(s => s.processes?.some(p => !p.owned && !p.harness && !mir4Pids.has(p.pid) && p.name !== 'Idle' && p.cores >= 0.85))) reasons.push('external-cpu-contention');
  if (row?.interruptions) reasons.push('focus-or-visibility-event');
  if (row?.errors?.length) reasons.push('page-error');
  if (row?.notifications?.length) reasons.push('page-notification-activity');
  if (!Number.isFinite(row?.bracketExcessMs) || row.bracketExcessMs < 0 || row.bracketExcessMs > PLAN.maxBracketExcessMs) reasons.push('measurement-bracket');
  if (!(row?.updatesPerSecond >= PLAN.throughput[0] && row.updatesPerSecond <= PLAN.throughput[1])) reasons.push('throughput-outside-fixture-range');
  for (const key of ['taskMsPerUpdate', 'updatesPerSecond', 'taskMsPerSecond']) if (!Number.isFinite(row?.[key]) || row[key] <= 0) reasons.push(`invalid-${key}`);
  return { status: reasons.length ? 'DIAGNOSTIC_ONLY' : 'ELIGIBLE', reasons: [...new Set(reasons)] };
}

function summarize(rows) {
  const eligibility = rows.map((row, index) => ({ index, ...classify(row) }));
  const complete = rows.length === PLAN.order.length && rows.every(r => r.workloadId === rows[0]?.workloadId);
  let task = null, updates = null, taskSecond = null, calculationError = null;
  try {
    if (rows.length) {
      task = spread(rows.map(r => r.taskMsPerUpdate));
      updates = spread(rows.map(r => r.updatesPerSecond));
      taskSecond = spread(rows.map(r => r.taskMsPerSecond));
    }
  } catch (error) { calculationError = error.message; }
  const stable = complete && eligibility.every(x => x.status === 'ELIGIBLE') && task?.rangeMean <= PLAN.gate && updates?.rangeMean <= PLAN.gate;
  return { status: stable ? 'STABLE' : 'INCONCLUSIVE', complete, gate: PLAN.gate, formula: '(maximum - minimum) / arithmetic mean; independently for UPDATE/s and TaskDuration ms/UPDATE; all windows retained', taskMsPerUpdate: task, updatesPerSecond: updates, taskMsPerSecond: taskSecond, calculationError, eligibility };
}

function compare(a, b) {
  const mismatches = ['schema', 'workloadFingerprint', 'environmentProfile', 'environmentFingerprint', 'fixtureFingerprint'].filter(k => !a?.[k] || a[k] !== b?.[k]);
  let mir4ResourceDrift = null;
  if (a?.environmentProfile === 'concurrent-mir4' && b?.environmentProfile === 'concurrent-mir4') {
    const left=a.mir4Resources, right=b.mir4Resources;
    if (!left || !right || !Number.isFinite(left.cpuMsPerSecond) || !Number.isFinite(right.cpuMsPerSecond) || !Number.isFinite(left.privateBytes) || !Number.isFinite(right.privateBytes)) mismatches.push('MIR4-resource-telemetry-missing');
    else {
      const ratio=(x,y)=>Math.max(x,y)===0?0:Math.abs(x-y)/((x+y)/2);
      mir4ResourceDrift={cpuRangeMean:ratio(left.cpuMsPerSecond,right.cpuMsPerSecond),privateMemoryRangeMean:ratio(left.privateBytes,right.privateBytes),gate:MIR4_RESOURCE_DRIFT_GATE};
      if (mir4ResourceDrift.cpuRangeMean>MIR4_RESOURCE_DRIFT_GATE || mir4ResourceDrift.privateMemoryRangeMean>MIR4_RESOURCE_DRIFT_GATE) mismatches.push('MIR4-resource-drift-over-20-percent');
    }
  }
  const left = summarize(a?.runs || []), right = summarize(b?.runs || []);
  if (mismatches.length || left.status !== 'STABLE' || right.status !== 'STABLE') return { status: 'NOT_COMPARABLE', mismatches, baselineStatus: left.status, currentStatus: right.status, mir4ResourceDrift };
  // As in YooA, report all three primary metrics. The legacy task ms/UPDATE fields are kept.
  const metrics = Object.fromEntries(['taskMsPerSecond', 'taskMsPerUpdate', 'updatesPerSecond'].map(k => [k, { before: left[k].mean, after: right[k].mean, changePercent: 100 * (right[k].mean / left[k].mean - 1) }]));
  return { status: 'COMPARABLE', environmentProfile: a.environmentProfile, beforeTaskMsPerUpdate: left.taskMsPerUpdate.mean, afterTaskMsPerUpdate: right.taskMsPerUpdate.mean, changePercent: metrics.taskMsPerUpdate.changePercent, metrics, mir4ResourceDrift, interpretation: 'Observed difference only; stability is not statistical confidence.' };
}

module.exports = { PLAN, PROFILES, MIR4_RESOURCE_DRIFT_GATE, sha256, fingerprint, harnessHashes, spread, executionValidity, viewportReasons, classify, summarize, compare };
