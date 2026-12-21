'use strict';

// Cohort contract for The Plague Tree benchmark windows.
//
// YooA's cohort (yooa-com/tests/performanceRegression/page.cjs) walks Vue 3 component vnodes and reads
// Header.$refs.points. The Plague Tree is a Vue 2.7 Prestige-Tree-style app, so none of that applies. The
// snapshot below reads what this project actually renders:
//   - active tab state:   player.tab, player.navTab, player.subtabs[layer].mainTabs, tmp.other.splitScreen
//   - visible layers:     button.treeNode elements (tree-node component, id = layer id) that are shown
//   - notation:           options.notation
//   - displayed points:   <h2 id="points"> inside <overlay-head>, compared with format(player.points).
//                         overlay-head is rendered twice when the tree tab is split (the real one in
//                         #treeOverlay and a visibility:hidden copy in #fakeHead), so the copy is skipped.
// The snapshot only reads. It is evaluated at both window boundaries, outside the CDP timing bracket.

function snapshot() {
  try {
    const visible = el => {
      if (!el || el.nodeType !== 1 || !el.getClientRects().length) return false;
      const r = el.getBoundingClientRect();
      if (!(r.width > 0 && r.height > 0)) return false;
      let left = 0, top = 0, right = innerWidth, bottom = innerHeight;
      for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
        const s = getComputedStyle(n);
        if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return false;
        if (n === el) continue;
        const b = n.getBoundingClientRect();
        if (/auto|scroll|hidden|clip/.test(s.overflowX)) { left = Math.max(left, b.left); right = Math.min(right, b.right); }
        if (/auto|scroll|hidden|clip/.test(s.overflowY)) { top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); }
      }
      return r.right > left && r.left < right && r.bottom > top && r.top < bottom;
    };
    const subtabs = {};
    for (const layer of [...new Set([player.tab, player.navTab])]) {
      if (typeof layer !== 'string' || layer === 'none' || !player.subtabs || !player.subtabs[layer]) continue;
      subtabs[layer] = player.subtabs[layer].mainTabs === undefined ? null : String(player.subtabs[layer].mainTabs);
    }
    const visibleLayers = [...document.querySelectorAll('button.treeNode')]
      .filter(el => !el.classList.contains('hidden') && !el.classList.contains('ghost') && visible(el))
      .map(el => el.id)
      .sort();
    const pointsElements = [...document.querySelectorAll('#points')];
    const pointsEl = pointsElements.find(el => !el.closest('#fakeHead')) || null;
    const expected = String(format(player.points));
    const actual = pointsEl ? pointsEl.textContent : null;
    return {
      schema: 1,
      notation: options.notation === undefined ? null : String(options.notation),
      tab: String(player.tab),
      navTab: String(player.navTab),
      splitScreen: Boolean(tmp.other && tmp.other.splitScreen),
      subtabs,
      visibleLayers,
      points: {
        elements: pointsElements.length,
        present: Boolean(pointsEl),
        visible: Boolean(pointsEl) && visible(pointsEl),
        actual,
        expected,
        matches: actual !== null && actual === expected
      }
    };
  } catch (error) {
    return { schema: 1, error: String((error && error.message) || error) };
  }
}

// Self-contained source for Runtime.evaluate (and for vm.Script compilation in --check-expressions).
const snapshotExpression = () => `(${snapshot.toString()})()`;

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Pure start/end comparison. A reason makes the window ineligible once it is wired into classify();
// notes are informational (for example a contract value that has not been recorded from a live run).
function compareCohorts(start, end, contract) {
  const reasons = [];
  const notes = [];
  if (!start || !end || typeof start !== 'object' || typeof end !== 'object') return { status: 'COHORT_MISMATCH', reasons: ['cohort-snapshot-missing'], notes };
  if (start.error || end.error) return { status: 'COHORT_MISMATCH', reasons: ['cohort-snapshot-error'], notes };
  if (start.schema !== 1 || end.schema !== 1) return { status: 'COHORT_MISMATCH', reasons: ['cohort-schema-mismatch'], notes };

  // Stability across the window.
  if (start.notation !== end.notation) reasons.push('cohort-notation-changed');
  if (start.tab !== end.tab || start.navTab !== end.navTab || !same(start.subtabs, end.subtabs)) reasons.push('cohort-tab-changed');
  if (start.splitScreen !== end.splitScreen) reasons.push('cohort-layout-changed');
  if (!same(start.visibleLayers, end.visibleLayers)) reasons.push('cohort-layers-changed');

  // Displayed points text, at both boundaries.
  const requirePoints = contract?.pointsVisible !== false;
  for (const boundary of [start, end]) {
    const p = boundary.points;
    if (!requirePoints) continue;
    if (!p || p.present !== true) reasons.push('cohort-points-missing');
    else {
      if (p.visible !== true) reasons.push('cohort-points-not-visible');
      if (p.matches !== true) reasons.push('cohort-points-text-mismatch');
    }
  }

  // Agreement with the recorded contract for this workload.
  if (!contract) notes.push('no-contract-supplied');
  else {
    if (start.notation !== contract.notation) reasons.push('cohort-notation-not-contract');
    if (start.tab !== contract.tab || start.navTab !== contract.navTab) reasons.push('cohort-tab-not-contract');
    if (Array.isArray(contract.visibleLayers)) {
      if (!same([...contract.visibleLayers].sort(), start.visibleLayers)) reasons.push('cohort-layers-not-contract');
    } else notes.push('contract-visible-layers-unrecorded');
  }

  return { status: reasons.length ? 'COHORT_MISMATCH' : 'COHORT_LOCKED', reasons: [...new Set(reasons)], notes };
}

module.exports = { snapshot, snapshotExpression, compareCohorts };
