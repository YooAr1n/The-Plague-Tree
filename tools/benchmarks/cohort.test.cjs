'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { snapshotExpression, compareCohorts } = require('./cohort.cjs');

// ---- minimal fake DOM: enough for the snapshot's visibility, selector and ancestor logic -------------
const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height });
function el({ id = '', classes = [], text = '', r = rect(10, 10, 50, 20), style = {}, parent = null } = {}) {
  const e = {
    nodeType: 1, id, textContent: text, parentElement: parent, _classes: new Set(classes),
    _style: { display: 'block', visibility: 'visible', opacity: '1', overflowX: 'visible', overflowY: 'visible', ...style }, _rect: r,
    classList: { contains: c => e._classes.has(c) },
    getClientRects: () => (r.width > 0 && r.height > 0 && e._style.display !== 'none' ? [r] : []),
    getBoundingClientRect: () => r,
    closest(selector) { const wanted = selector.slice(1); for (let n = e; n; n = n.parentElement) if (n.id === wanted) return n; return null; }
  };
  return e;
}

// Builds the page globals the snapshot reads. `points` is player.points; `displayed` is the h2 text.
function page(o = {}) {
  const { tab = 'options-tab', navTab = 'tree-tab', notation = 'Cancer', splitScreen = true, points = 'P1', displayed, realPoints = true,
    pointsStyle = {}, nodes, subtabs = { u: { mainTabs: 'Challenges' }, s: {} }, format } = o;
  const overlay = el({ id: 'treeOverlay', r: rect(0, 0, 400, 800) });
  const fakeHead = el({ id: 'fakeHead', style: { visibility: 'hidden' }, r: rect(0, 0, 400, 80) });
  const fakePoints = el({ id: 'points', text: 'HIDDEN-COPY', parent: fakeHead, style: { visibility: 'hidden' } });
  const realPointsEl = realPoints ? el({ id: 'points', text: displayed === undefined ? `fmt:${points}` : displayed, parent: overlay, style: pointsStyle }) : null;
  const treeNodes = (nodes || [{ id: 'v' }, { id: 'i' }, { id: 'r' }]).map(n => el({ classes: ['treeNode', ...(n.classes || [])], r: n.r || rect(20, 100, 40, 40), style: n.style, parent: n.parent || overlay, id: n.id }));
  const all = [...(realPointsEl ? [realPointsEl] : []), fakePoints];
  return {
    document: { querySelectorAll: sel => (sel === '#points' ? all : sel === 'button.treeNode' ? treeNodes : []) },
    getComputedStyle: e => e._style,
    innerWidth: 1280, innerHeight: 800,
    player: { tab, navTab, points, subtabs },
    options: { notation },
    tmp: { other: { splitScreen } },
    format: format || (v => `fmt:${v}`)
  };
}
// CDP returns by value (JSON), so compare through JSON like the profiler does.
const run = ctx => JSON.parse(JSON.stringify(vm.runInNewContext(snapshotExpression(), ctx)));

// ---- snapshot ----------------------------------------------------------------------------------
test('snapshot expression compiles and is one self-contained call', () => {
  const expression = snapshotExpression();
  assert.doesNotThrow(() => new vm.Script(expression, { filename: 'browser-expression:cohortSnapshot' }));
  assert.match(expression, /^\(function snapshot\(\)/);
  assert.ok(expression.endsWith(')()'));
});

test('snapshot reads notation, tab state, layout and the displayed points text', () => {
  const s = run(page());
  assert.equal(s.schema, 1);
  assert.equal(s.notation, 'Cancer');
  assert.equal(s.tab, 'options-tab');
  assert.equal(s.navTab, 'tree-tab');
  assert.equal(s.splitScreen, true);
  assert.deepEqual(s.visibleLayers, ['i', 'r', 'v']);
  assert.deepEqual(s.points, { elements: 2, present: true, visible: true, actual: 'fmt:P1', expected: 'fmt:P1', matches: true });
});

test('the hidden #fakeHead copy of #points is ignored in favor of the real overlay display', () => {
  const s = run(page());
  assert.equal(s.points.elements, 2);
  assert.notEqual(s.points.actual, 'HIDDEN-COPY');
});

test('displayed points text that differs from format(player.points) is reported as a mismatch', () => {
  const s = run(page({ displayed: 'stale' }));
  assert.equal(s.points.matches, false);
  assert.equal(s.points.actual, 'stale');
  assert.equal(s.points.expected, 'fmt:P1');
});

test('a points display that is present but hidden is not visible; a missing one is not present', () => {
  assert.equal(run(page({ pointsStyle: { visibility: 'hidden' } })).points.visible, false);
  const none = run(page({ realPoints: false })).points;
  assert.equal(none.present, false);
  assert.equal(none.actual, null);
  assert.equal(none.matches, false);
});

test('visible layers exclude hidden/ghost nodes, zero-size, display:none, off-screen and clipped nodes, and are sorted', () => {
  const clip = el({ id: 'clip', r: rect(0, 0, 100, 100), style: { overflowX: 'hidden', overflowY: 'hidden' } });
  const s = run(page({ nodes: [
    { id: 'z' }, { id: 'a' },
    { id: 'hiddenClass', classes: ['hidden'] }, { id: 'ghost', classes: ['ghost'] },
    { id: 'zeroSize', r: rect(5, 5, 0, 0) }, { id: 'noDisplay', style: { display: 'none' } },
    { id: 'offscreen', r: rect(20, 5000, 40, 40) }, { id: 'transparent', style: { opacity: '0' } },
    { id: 'clippedAway', r: rect(300, 300, 40, 40), parent: clip }, { id: 'clippedIn', r: rect(10, 10, 40, 40), parent: clip }
  ] }));
  assert.deepEqual(s.visibleLayers, ['a', 'clippedIn', 'z']);
});

test('subtab state is recorded for the open layer tabs only; none and unknown layers are skipped', () => {
  assert.deepEqual(run(page({ tab: 'u', navTab: 'tree-tab' })).subtabs, { u: 'Challenges' });
  assert.deepEqual(run(page({ tab: 's', navTab: 'none' })).subtabs, { s: null });
  assert.deepEqual(run(page({ tab: 'none', navTab: 'none' })).subtabs, {});
});

test('a throwing page global is reported as a snapshot error instead of throwing into the profiler', () => {
  const s = run(page({ format: () => { throw new Error('format unavailable'); } }));
  assert.deepEqual(s, { schema: 1, error: 'format unavailable' });
});

test('the snapshot only reads: page state is unchanged and repeated snapshots agree', () => {
  const ctx = page();
  const before = JSON.stringify({ player: ctx.player, options: ctx.options, tmp: ctx.tmp });
  const first = run(ctx), second = run(ctx);
  assert.deepEqual(first, second);
  assert.equal(JSON.stringify({ player: ctx.player, options: ctx.options, tmp: ctx.tmp }), before);
});

// ---- comparator --------------------------------------------------------------------------------
const snap = (patch = {}) => ({
  schema: 1, notation: 'Cancer', tab: 'options-tab', navTab: 'tree-tab', splitScreen: true, subtabs: {}, visibleLayers: ['i', 'r', 'v'],
  points: { elements: 2, present: true, visible: true, actual: 'x', expected: 'x', matches: true }, ...patch
});
const contract = (patch = {}) => ({ notation: 'Cancer', tab: 'options-tab', navTab: 'tree-tab', visibleLayers: null, pointsVisible: true, ...patch });

test('identical boundaries that agree with the contract are LOCKED; unrecorded layers are only a note', () => {
  const r = compareCohorts(snap(), snap(), contract());
  assert.equal(r.status, 'COHORT_LOCKED');
  assert.deepEqual(r.reasons, []);
  assert.deepEqual(r.notes, ['contract-visible-layers-unrecorded']);
});

test('recorded contract layers match regardless of order and drop the note', () => {
  const r = compareCohorts(snap(), snap(), contract({ visibleLayers: ['v', 'r', 'i'] }));
  assert.equal(r.status, 'COHORT_LOCKED');
  assert.deepEqual(r.notes, []);
});

test('each kind of change between window start and end is rejected with its own reason', () => {
  const cases = [
    [{ notation: 'Scientific' }, 'cohort-notation-changed'],
    [{ tab: 'u' }, 'cohort-tab-changed'],
    [{ navTab: 'none' }, 'cohort-tab-changed'],
    [{ subtabs: { u: 'Milestones' } }, 'cohort-tab-changed'],
    [{ splitScreen: false }, 'cohort-layout-changed'],
    [{ visibleLayers: ['i', 'r'] }, 'cohort-layers-changed']
  ];
  for (const [patch, reason] of cases) assert(compareCohorts(snap(), snap(patch), contract()).reasons.includes(reason), reason);
});

test('displayed points problems are caught at either boundary', () => {
  const bad = { elements: 2, present: true, visible: true, actual: 'a', expected: 'b', matches: false };
  for (const [start, end] of [[snap({ points: bad }), snap()], [snap(), snap({ points: bad })]]) assert(compareCohorts(start, end, contract()).reasons.includes('cohort-points-text-mismatch'));
  assert(compareCohorts(snap(), snap({ points: { ...snap().points, visible: false } }), contract()).reasons.includes('cohort-points-not-visible'));
  assert(compareCohorts(snap({ points: { present: false } }), snap(), contract()).reasons.includes('cohort-points-missing'));
  assert(compareCohorts(snap({ points: undefined }), snap(), contract()).reasons.includes('cohort-points-missing'));
});

test('a contract that does not require a points display skips the points checks', () => {
  const none = { present: false };
  assert.equal(compareCohorts(snap({ points: none }), snap({ points: none }), contract({ pointsVisible: false })).status, 'COHORT_LOCKED');
});

test('a stable window that disagrees with the recorded contract is rejected', () => {
  assert(compareCohorts(snap({ notation: 'Scientific' }), snap({ notation: 'Scientific' }), contract()).reasons.includes('cohort-notation-not-contract'));
  assert(compareCohorts(snap({ tab: 'tree-tab' }), snap({ tab: 'tree-tab' }), contract()).reasons.includes('cohort-tab-not-contract'));
  assert(compareCohorts(snap(), snap(), contract({ visibleLayers: ['v'] })).reasons.includes('cohort-layers-not-contract'));
});

test('missing, errored or wrong-schema snapshots are rejected without further comparison', () => {
  assert.deepEqual(compareCohorts(null, snap(), contract()).reasons, ['cohort-snapshot-missing']);
  assert.deepEqual(compareCohorts(snap(), undefined, contract()).reasons, ['cohort-snapshot-missing']);
  assert.deepEqual(compareCohorts(snap(), { schema: 1, error: 'boom' }, contract()).reasons, ['cohort-snapshot-error']);
  assert.deepEqual(compareCohorts(snap({ schema: 2 }), snap(), contract()).reasons, ['cohort-schema-mismatch']);
});

test('no contract still enforces stability and points and records that no contract was supplied', () => {
  const r = compareCohorts(snap(), snap(), undefined);
  assert.equal(r.status, 'COHORT_LOCKED');
  assert.deepEqual(r.notes, ['no-contract-supplied']);
});

// ---- contract file -----------------------------------------------------------------------------
const cohort = JSON.parse(fs.readFileSync(path.join(__dirname, 'cohort.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'workloads.json'), 'utf8'));

test('cohort.json has exactly one contract per manifest workload, using the manifest notation', () => {
  assert.equal(cohort.schema, 1);
  assert.deepEqual(Object.keys(cohort.workloads).sort(), Object.keys(manifest.workloads).sort());
  for (const [id, w] of Object.entries(manifest.workloads)) assert.equal(cohort.workloads[id].notation, w.settings.notation, id);
});

test('fixture workloads lock the tab and navTab stored in the SHA-locked late-game fixture', () => {
  const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'PlagueTree-LateGame-Fixture.json'), 'utf8'));
  for (const [id, w] of Object.entries(manifest.workloads)) {
    if (!w.fixture) continue;
    assert.equal(cohort.workloads[id].tab, fixture.tab, id);
    assert.equal(cohort.workloads[id].navTab, fixture.navTab, id);
  }
});

test('every contract is honest about whether it was observed live, and unrecorded layers are explicit nulls', () => {
  for (const [id, c] of Object.entries(cohort.workloads)) {
    assert.equal(typeof c.observedLive, 'boolean', id);
    assert.equal(typeof c.basis, 'string', id);
    assert.ok(c.visibleLayers === null || (Array.isArray(c.visibleLayers) && c.visibleLayers.length > 0), id);
    if (c.visibleLayers === null) assert.equal(c.observedLive, false, `${id}: a null layer list means nothing was observed live`);
  }
});
