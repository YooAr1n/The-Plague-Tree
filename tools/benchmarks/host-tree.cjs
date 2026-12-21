'use strict';

const MIR4_ROOTS = /^(Mir4Launcher|Mir4G|Mir4S)$/i;
const number = value => typeof value === 'number' && Number.isFinite(value);
const startIdentity = value => typeof value === 'string' && Number.isFinite(Date.parse(value));

function treeResourceAudit(tree) {
  const errors = [];
  const warnings = [];
  if (!tree || tree.available !== true || tree.complete !== true) errors.push('sampler-reported-incomplete');
  const rootPid = tree?.rootPid;
  const pids = Array.isArray(tree?.pids) ? tree.pids : [];
  const members = Array.isArray(tree?.processes) ? tree.processes : [];
  if (!Number.isInteger(rootPid) || !pids.includes(rootPid)) errors.push('root-pid-missing-from-tree');
    if (!Number.isInteger(tree?.processCount) || tree.processCount !== pids.length || pids.length !== new Set(pids).size) errors.push('tree-member-count-or-duplicate-pid');
  if (members.length !== pids.length) errors.push('member-snapshot-incomplete');
  const byPid = new Map();
  for (const member of members) {
    if (!Number.isInteger(member?.pid) || byPid.has(member.pid)) { errors.push('invalid-or-duplicate-member-pid'); continue; }
    byPid.set(member.pid, member);
    if (typeof member.name !== 'string' || !member.name.trim()) errors.push(`missing-process-name:${member.pid}`);
    const memberPathName = member.executablePath?.split(/[\\/]/).pop() || '';
    if (!memberPathName || memberPathName.toLowerCase() !== `${member.name}.exe`.toLowerCase()) errors.push(`process-executable-identity-unverified:${member.pid}`);
    if (member.pathLookupEvidence?.status !== 'identity-corroborated' || member.pathLookupEvidence?.imageNameMatchesPath !== true || member.pathLookupEvidence?.startTimeMatchesCim !== true || member.pathLookupEvidence?.selectedPath?.toLowerCase() !== member.executablePath?.toLowerCase()) errors.push(`path-lookup-not-corroborated:${member.pid}`);
    if (!startIdentity(member.processStartUtc)) errors.push(`missing-process-start-identity:${member.pid}`);
    if (!startIdentity(member.cimProcessStartUtc) || (startIdentity(member.processStartUtc) && Math.abs(Date.parse(member.processStartUtc)-Date.parse(member.cimProcessStartUtc)) > 1000)) errors.push(`process-start-identity-not-corroborated:${member.pid}`);
    if (!Number.isInteger(member.parentProcessId) || member.parentProcessId <= 0) errors.push(`missing-parent-identity:${member.pid}`);
    if (!number(member.cpuMs) || member.cpuMs < 0) errors.push(`missing-or-invalid-cpu:${member.pid}`);
    if (!number(member.workingSetBytes) || member.workingSetBytes < 0) errors.push(`missing-or-invalid-working-set:${member.pid}`);
    if (!number(member.privateBytes) || member.privateBytes < 0) errors.push(`missing-or-invalid-private-memory:${member.pid}`);
    if (!member.commandLine) warnings.push(`command-line-unavailable:${member.pid}`);
    if (!member.fileVersion) warnings.push(`descendant-file-version-unavailable:${member.pid}`);
  }
  for (const pid of pids) if (!byPid.has(pid)) errors.push(`missing-process-member:${pid}`);
  for (const [pid, member] of byPid) {
    if (pid !== rootPid && !byPid.has(member.parentProcessId)) errors.push(`parent-outside-root-tree:${pid}`);
  }
  const root = byPid.get(rootPid);
  const rootIdentity = String(tree?.rootIdentity || '').replace(/\.exe$/i, '');
  const rootPathName = tree?.rootExecutablePath?.split(/[\\/]/).pop() || '';
  if (!MIR4_ROOTS.test(rootIdentity) || !root || !rootPathName || rootPathName.toLowerCase() !== `${rootIdentity}.exe`.toLowerCase()) errors.push('root-executable-identity-unverified');
  if (!tree?.rootVersion || !['string-version','fixed-version-only'].includes(tree?.rootVersionEvidence?.status) || tree.rootVersionEvidence?.selectedVersion !== tree.rootVersion) errors.push('root-executable-version-unavailable-or-unproven');
  if (root && root.parentProcessId !== tree.rootParentProcessId) errors.push('root-parent-snapshot-mismatch');
  return { complete: errors.length === 0, errors: [...new Set(errors)], metadataWarnings: [...new Set(warnings)] };
}

function auditMir4Samples(samples) {
  const errors = [];
  const prior = new Map();
  let firstRoots = null;
  for (let i = 0; i < (samples || []).length; i++) {
    const sample = samples[i];
    const trees = Array.isArray(sample?.mir4Trees) ? sample.mir4Trees : [];
    if (!trees.length) { errors.push(`missing-mir4-tree-snapshot:${i}`); continue; }
    const rootSet=trees.map(t=>`${t.rootPid}:${t.rootIdentity}`).sort();
    if(firstRoots===null)firstRoots=rootSet;else if(rootSet.length!==firstRoots.length||rootSet.some((v,j)=>v!==firstRoots[j]))errors.push(`mir4-root-set-changed:${i}`);
    const unique = sample.mir4Unique;
    const expected = new Set(trees.flatMap(t => Array.isArray(t.pids) ? t.pids : []));
    if (unique?.complete !== true || !Array.isArray(unique.pids) || unique.processCount !== expected.size || new Set(unique.pids).size !== unique.pids.length || [...expected].some(pid => !unique.pids.includes(pid)) || !number(unique.cpuMs) || unique.cpuMs < 0 || !number(unique.workingSetBytes) || !number(unique.privateBytes)) errors.push(`unique-union-mismatch:${i}`);
    try {
      const members=uniqueTreeMembers(trees);
      const cpu=members.reduce((sum,m)=>sum+m.cpuMs,0);
      const working=members.reduce((sum,m)=>sum+m.workingSetBytes,0);
      const privateBytes=members.reduce((sum,m)=>sum+m.privateBytes,0);
      if(Math.abs(cpu-unique.cpuMs)>Math.max(0.1,members.length*0.01)||working!==unique.workingSetBytes||privateBytes!==unique.privateBytes)errors.push(`unique-resource-total-mismatch:${i}`);
    } catch { errors.push(`overlapping-tree-identity-conflict:${i}`); }
    for (const tree of trees) {
      const audit = treeResourceAudit({ ...tree, available: tree.available === true });
      if (!audit.complete) errors.push(`incomplete-tree:${i}:${tree.rootPid}:${audit.errors.join(',')}`);
      const members = Array.isArray(tree.processes) ? tree.processes : [];
      for (const m of members) {
        const key = `${m.pid}`;
        const current = `${m.processStartUtc}|${m.parentProcessId}`;
        if (prior.has(key) && prior.get(key) !== current) errors.push(`pid-reuse-or-parent-change:${m.pid}`);
        prior.set(key, current);
      }
    }
  }
  return { complete: errors.length === 0, errors: [...new Set(errors)] };
}

function uniqueTreeMembers(trees) {
  const byPid = new Map();
  for (const tree of trees || []) for (const member of tree?.processes || []) {
    const prior = byPid.get(member.pid);
    if (prior && (prior.processStartUtc !== member.processStartUtc || prior.parentProcessId !== member.parentProcessId || prior.name !== member.name || prior.executablePath !== member.executablePath)) throw new Error(`PID ${member.pid} has conflicting identities or ancestry across overlapping trees.`);
    if (!prior) byPid.set(member.pid, member);
  }
  return [...byPid.values()];
}

function descendants(processes, rootPid) {
  const ids = new Set([rootPid]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const p of processes || []) if (ids.has(p.parentProcessId) && !ids.has(p.pid)) { ids.add(p.pid); changed = true; }
  }
  return ids;
}

module.exports = { treeResourceAudit, auditMir4Samples, uniqueTreeMembers, descendants };
