'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { PLAN, PROFILES, sha256, fingerprint, harnessHashes, classify, summarize, compare } = require('./metrics.cjs');
// Changing any of these changes the workload fingerprint, so a harness change cannot silently join an older baseline.
const HARNESS_FILES = ['bench.cjs', 'metrics.cjs', 'host-tree.cjs', 'cohort.cjs', 'cohort.json', 'host-sampler.ps1', '../profile-plague-tree.cjs', '../Profile-PlagueTree.ps1', '../Profile-PlagueTree.Lifecycle.ps1'];
const boundaryViewport = v => v ? { width: v.innerWidth, height: v.innerHeight, devicePixelRatio: v.devicePixelRatio, zoom: v.visualScale } : null;

const ROOT = path.resolve(__dirname, '../..');
const TOOLS = path.join(ROOT, 'tools');
// Results live outside OneDrive so OneDrive.Sync.Service does not spike CPU between campaign windows.
const OUT = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'PlagueTreeBenchmarks');
const workloads = JSON.parse(fs.readFileSync(path.join(__dirname, 'workloads.json'), 'utf8'));
const schema = JSON.parse(fs.readFileSync(path.join(__dirname, 'result.schema.json'), 'utf8'));
const args = process.argv.slice(2);
const value = (key, fallback) => { const i = args.indexOf(key); return i < 0 ? fallback : args[i + 1]; };
const flag = key => args.includes(key);
const iso = () => new Date().toISOString().replace(/[:.]/g, '-');
const atomicJson = (file, obj) => { const tmp = `${file}.${crypto.randomUUID()}.partial`; fs.writeFileSync(tmp, JSON.stringify(obj, null, 2)); JSON.parse(fs.readFileSync(tmp, 'utf8')); fs.renameSync(tmp, file); };
const shaFile = file => sha256(fs.readFileSync(file));
function fail(message) { throw new Error(message); }
function verifyEnvelope(record) {
  for (const key of schema.required) if (!(key in record)) fail(`Schema required property missing: ${key}`);
  if (record.schema !== 1 || !PROFILES.includes(record.environmentProfile) || !Array.isArray(record.validation.reasons)) fail('Result envelope does not meet schema v1 requirements.');
  if (!['INVALID', 'INTERRUPTED', 'VALID', 'VALID_NOT_COMPARABLE'].includes(record.validity)) fail('Invalid validity state.');
  for (const key of ['workloadFingerprint','environmentFingerprint']) if(!/^[a-f0-9]{64}$/.test(record[key])) fail(`Invalid SHA-256 fingerprint: ${key}`);
  if(record.fixtureFingerprint!==null&&!/^[a-f0-9]{64}$/.test(record.fixtureFingerprint))fail('Invalid fixture fingerprint.');
  if(record.rawProfilerResult!==null&&(typeof record.rawProfilerResult!=='object'||Array.isArray(record.rawProfilerResult)))fail('rawProfilerResult must be an object or null.');
  if(record.hostTelemetry!==null&&(typeof record.hostTelemetry!=='object'||Array.isArray(record.hostTelemetry)))fail('hostTelemetry must be an object or null.');
  return true;
}
function resultRow(record) {
  const raw = record.rawProfilerResult, page = raw?.page || {}, baseline = raw?.baseline || {}, cdp = baseline.cdpDelta || {};
  const seconds = baseline.actualWallSeconds;
  const taskSeconds = cdp.TaskDuration;
  const updates = baseline.completedUpdates;
  const browserCpu = raw?.processTree, mainCpu = raw?.browserMainProcess;
  const bracketExcessMs = Number.isFinite(cdp.Timestamp) && Number.isFinite(seconds) ? (Number(cdp.Timestamp) - seconds) * 1000 : NaN;
  return {
    rawRetained: Boolean(raw), workloadId: record.workloadId === 'late-game' ? 'L' : record.workloadId,
    workloadFingerprint: record.workloadFingerprint, fixtureFingerprint: record.fixtureFingerprint,
    environmentFingerprint: record.environmentFingerprint, environmentProfile: record.environmentProfile,
    state: { focused: Boolean(raw?.measurementState?.start?.focused && raw?.measurementState?.end?.focused), hidden: Boolean(raw?.measurementState?.start?.hidden || raw?.measurementState?.end?.hidden), visible: Boolean(raw?.measurementState?.start?.visible && raw?.measurementState?.end?.visible), viewport: {width:page.viewport?.innerWidth,height:page.viewport?.innerHeight,devicePixelRatio:page.viewport?.devicePixelRatio}, viewportStart: boundaryViewport(raw?.measurementState?.start?.viewport), viewportEnd: boundaryViewport(raw?.measurementState?.end?.viewport), zoom:page.viewport?.visualScale },
    headed: typeof raw?.conditions?.headed === 'boolean' ? raw.conditions.headed : undefined,
    host: record.hostTelemetry,
    notifications: raw?.notificationTelemetry?.events || [],
    interruptions: Number(raw?.interruptions || 0) + (raw?.measurementState?.events?.filter(e=>['blur','pagehide','visibilitychange','resize'].includes(e.type)).length || 0), errors: [...(raw?.exceptions || []), ...(raw?.consoleErrors || []), ...(raw?.failedRequests || [])],
    bracketExcessMs,
    updatesPerSecond: Number(baseline.updatesPerSecond), taskMsPerUpdate: seconds > 0 && updates > 0 ? Number(taskSeconds) * 1000 / updates : NaN,
    taskMsPerSecond: seconds > 0 ? Number(taskSeconds) * 1000 / seconds : NaN,
    browserMainProcess: mainCpu ? { cpuMsPerSecond:mainCpu.cpuMsPerSecond,averagePrivateMiB:mainCpu.averagePrivateMiB,peakPrivateMiB:mainCpu.peakPrivateMiB } : null,
    browserProcessTree: browserCpu ? { complete:browserCpu.complete===true,cpuMs:Number(browserCpu.cpuMs),cpuMsPerSecond:Number(browserCpu.cpuMs)/seconds,cpuMsPerUpdate:Number(browserCpu.cpuMs)/updates,sampleCount:browserCpu.sampleCount,averagePrivateMiB:browserCpu.averagePrivateMiB,peakPrivateMiB:browserCpu.peakPrivateMiB } : null,
    scriptMsPerSecond: seconds > 0 ? Number(cdp.ScriptDuration) * 1000 / seconds : NaN,
    layoutMsPerSecond: seconds > 0 ? Number(cdp.LayoutDuration) * 1000 / seconds : NaN,
    styleMsPerSecond: seconds > 0 ? Number(cdp.RecalcStyleDuration) * 1000 / seconds : NaN,
    measurements: { elapsedWallSeconds:seconds, completedUpdates:updates, taskDurationSeconds:taskSeconds, scriptDurationSeconds:cdp.ScriptDuration, layoutDurationSeconds:cdp.LayoutDuration, styleDurationSeconds:cdp.RecalcStyleDuration }
  };
}
function classifyEnvelope(record) {
  const row = resultRow(record);
  const errors = [];
  if (record.executionStatus !== 'completed') errors.push(record.executionStatus === 'interrupted' ? 'interrupted' : record.executionStatus === 'browser-crashed' ? 'browser-crashed' : 'execution-failed');
  const checked = classify(row); errors.push(...checked.reasons);
  // The existing profiler brackets on page timestamps but does not yet expose both CDP boundary readings.
  if (!Number.isFinite(record.rawProfilerResult?.baseline?.cdpDelta?.TaskDuration)) errors.push('missing-CDP-TaskDuration');
  if (!row.browserProcessTree || row.browserProcessTree.complete!==true || !Number.isFinite(row.browserProcessTree.cpuMsPerSecond) || !Number.isFinite(row.browserProcessTree.cpuMsPerUpdate) || row.browserProcessTree.sampleCount < 1) errors.push('missing-browser-process-tree-telemetry');
  if (!row.browserMainProcess || !Number.isFinite(row.browserMainProcess.cpuMsPerSecond)) errors.push('missing-browser-main-process-telemetry');
  return { status: errors.length ? (errors.includes('interrupted') || errors.includes('browser-crashed') ? 'INTERRUPTED' : 'INVALID') : 'VALID', reasons: [...new Set(errors)], row };
}
function psPath() { return process.env.SystemRoot ? path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe') : 'powershell.exe'; }
function spawnPowerShell(script, scriptArgs, { capture = false } = {}) {
  const ps = psPath();
  const child = spawn(ps, ['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',script,...scriptArgs], { cwd:ROOT, windowsHide:true, stdio:capture?['ignore','pipe','pipe']:'inherit' });
  return child;
}
function waitChild(child, timeoutMs, label) {
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{try{child.kill()}catch{} reject(new Error(`${label} exceeded ${timeoutMs} ms timeout.`));},timeoutMs);
    child.once('error',e=>{clearTimeout(timer);reject(e)});
    child.once('exit',(code,signal)=>{clearTimeout(timer);if(code===0)resolve();else reject(new Error(`${label} failed (code ${code}, signal ${signal || 'none'}).`));});
  });
}
async function waitReady(child, timeoutMs) {
  return new Promise((resolve,reject)=>{
    let output=''; const timer=setTimeout(()=>{try{child.kill()}catch{} reject(new Error('Host telemetry sampler did not become ready within 15 seconds.'));},timeoutMs);
    child.stdout.setEncoding('utf8'); child.stdout.on('data',s=>{output+=s;if(/READY\r?\n/.test(output)){clearTimeout(timer);resolve();}});
    child.stderr.setEncoding('utf8'); child.stderr.on('data',s=>process.stderr.write(`[host sampler] ${s}`));
    child.once('error',e=>{clearTimeout(timer);reject(e)});
    child.once('exit',code=>{clearTimeout(timer);reject(new Error(`Host sampler exited before READY (code ${code}).`));});
  });
}
function normalizedEnvironment(profile, telemetry, raw) {
  const browser = raw?.browser || {}; const environment = raw?.conditions?.environment || {};
  const mir4 = (telemetry?.mir4 || []).map(x=>({identity:x.identity,version:x.version,processCount:x.processTree?.processCount || 0})).sort((a,b)=>`${a.identity}${a.version}`.localeCompare(`${b.identity}${b.version}`));
  return { profile, os:environment.os || process.platform, processorCount:environment.processorCount || null, node:environment.node || process.version, browser:browser.product || null, browserUserAgent:browser.userAgent || null, browserArgs:raw?.conditions?.effectiveBrowserArgs||null, viewport:raw?.page?.viewport ? {width:raw.page.viewport.innerWidth,height:raw.page.viewport.innerHeight,dpr:raw.page.viewport.devicePixelRatio,zoom:raw.page.viewport.visualScale} : null, headed:Boolean(raw?.conditions?.headed), mir4 };
}
// Readable per-run summary: top worker functions, then updateTemp time per layer.
function workerReport(raw) {
  const lines = [`Top worker functions by self time (${raw.workerProfile.seconds.toFixed(1)}s CPU profile)`];
  for (const f of raw.workerProfile.functions) lines.push(`${f.selfMsPerSecond.toFixed(2).padStart(8)} ms/s  ${f.name}  ${f.file}:${f.line}`);
  const attrib = raw.workerDiagnostic?.updateTempAttribution, seconds = raw.diagnostic.seconds, layers = {};
  for (const group of ['adaptiveByLayer', 'visibleByLayer', 'textByLayer']) {
    for (const [id, b] of Object.entries(attrib?.[group] || {})) {
      const row = layers[id] ||= { ms: 0, entries: 0, unchanged: 0 };
      row.ms += b.exclusiveMs; row.entries += b.entries; row.unchanged += b.unchangedWrites || 0;
    }
  }
  lines.push('', `updateTemp per layer (${seconds}s instrumented window)`);
  for (const [id, r] of Object.entries(layers).sort((a, b) => b[1].ms - a[1].ms)) {
    lines.push(`${(r.ms / seconds).toFixed(2).padStart(8)} ms/s  ${id}  ${Math.round(r.entries / seconds)} entries/s  ${Math.round(r.unchanged / seconds)} unchanged writes/s`);
  }
  lines.push('', 'Shared temp lists (all layers)');
  for (const [name, b] of Object.entries(attrib?.tempLists || {})) lines.push(`${(b.exclusiveMs / seconds).toFixed(2).padStart(8)} ms/s  ${name}`);
  return lines.join('\n') + '\n';
}
async function runOne(workloadId, profile, options = {}) {
  if (!PROFILES.includes(profile)) fail('Use --profile isolated or --profile concurrent-mir4.');
  const baseWorkload = workloads.workloads[workloadId]; if (!baseWorkload) fail(`Unknown workload '${workloadId}'.`);
  const workload={...baseWorkload,warmupSeconds:Number(options.warmupSeconds??baseWorkload.warmupSeconds),sampleSeconds:Number(options.sampleSeconds??baseWorkload.sampleSeconds),diagnosticSeconds:Number(options.diagnosticSeconds??baseWorkload.diagnosticSeconds)};
  const attempt = `${iso()}-${crypto.randomUUID().slice(0,8)}`; fs.mkdirSync(OUT,{recursive:true});
  const rawPath = path.join(OUT, `${attempt}.raw.json`), telemetryPath=path.join(OUT,`${attempt}.host.json`), stopPath=path.join(OUT,`${attempt}.stop`), envelopePath=path.join(OUT,`${attempt}.json`);
  const hostScript=path.join(__dirname,'host-sampler.ps1'); const sampler=spawnPowerShell(hostScript,['-StopFile',stopPath,'-OutputPath',telemetryPath,'-MaximumSeconds','600'],{capture:true});
  let executionStatus='failed', failure=null, raw=null, telemetry=null;
  try {
    await waitReady(sampler,15000);
    const fixturePath=workload.fixture ? path.resolve(TOOLS, workload.fixture.replace('../','')) : '';
    if (workload.fixture) {
      const actual=shaFile(fixturePath); if (actual.toUpperCase()!==workload.fixtureSha256) fail(`Immutable fixture hash mismatch: expected ${workload.fixtureSha256}, got ${actual}.`);
    }
    const psArgs=['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(TOOLS,'Profile-PlagueTree.ps1'),'-WarmupSeconds',String(workload.warmupSeconds),'-SampleSeconds',String(options.sampleSeconds || workload.sampleSeconds),'-DiagnosticSeconds',String(workload.diagnosticSeconds),'-RunTimeoutSeconds','600','-OutputPath',rawPath];
    if(workload.fixture) psArgs.push('-FixturePath',fixturePath);
    if(options.browserPath) psArgs.push('-BrowserPath',options.browserPath);
    if(options.headed) psArgs.push('-Headed');
    if(options.diagnostic) psArgs.push('-BulkAttribution');
    if((workload.interactionSequence||[]).some(step=>/autosave/i.test(step))) psArgs.push('-UiInteraction');
    const wrapper=spawn(psPath(),psArgs,{cwd:ROOT,windowsHide:!options.headed,stdio:'inherit'});
    await waitChild(wrapper,(workload.warmupSeconds+(options.sampleSeconds||workload.sampleSeconds)+workload.diagnosticSeconds+180)*1000,'Profiler wrapper');
    executionStatus='completed';
    raw=JSON.parse(fs.readFileSync(rawPath,'utf8'));
    if(raw.worker!==(process.env.PT_BENCH_WORKER==='1')) fail('Profiler worker mode does not match the request.');
  } catch (error) { failure=error.message; if(/crash|DevTools|browser process/i.test(failure))executionStatus='browser-crashed'; }
  finally {
    fs.writeFileSync(stopPath,'stop');
    try { await waitChild(sampler,20000,'Host telemetry sampler'); } catch(e) { failure=[failure,e.message].filter(Boolean).join(' | '); }
    try { if(fs.existsSync(telemetryPath))telemetry=JSON.parse(fs.readFileSync(telemetryPath,'utf8')); } catch(e) { failure=[failure,`Host telemetry JSON invalid: ${e.message}`].filter(Boolean).join(' | '); }
  }
  if (raw && rawPath && fs.existsSync(rawPath)) { /* wrapper output is immutable raw evidence */ }
  const fixtureFingerprint=workload.fixture?workload.fixtureSha256.toLowerCase():sha256('The-Plague-Tree:fresh-default-player:no-stored-save:v1');
  const workSpec={manifestVersion:workloads.manifestVersion,workload,...(process.env.PT_BENCH_WORKER==='1'?{worker:true}:{}),fixtureFingerprint,sourceHashes:raw?.sourceState?.hashes||null,harness:harnessHashes(__dirname,HARNESS_FILES)};
  const environmentSpec=normalizedEnvironment(profile,telemetry,raw);
  const record={schema:1,attemptId:attempt,createdUtc:new Date().toISOString(),executionStatus,validity:'INVALID',environmentProfile:profile,workloadId,workloadFingerprint:fingerprint(workSpec),environmentFingerprint:fingerprint(environmentSpec),fixtureFingerprint,workload,environment:environmentSpec,rawProfilerResult:raw,hostTelemetry:telemetry,validation:{status:'PENDING',reasons:[],stability:null},comparison:null,failure,artifactPaths:[rawPath,telemetryPath,envelopePath]};
  const result=classifyEnvelope(record); record.validity=result.status;record.validation={status:result.status,reasons:result.reasons,stability:null};
  if(!telemetry || telemetry.complete!==true) record.validity='INVALID';
  record.validation.status=record.validity;
  verifyEnvelope(record); atomicJson(envelopePath,record);
  if(raw?.workerProfile){const reportPath=path.join(OUT,`${attempt}.worker-top.txt`);fs.writeFileSync(reportPath,workerReport(raw));process.stdout.write(`Worker hotspots: ${reportPath}\n`);}
  process.stdout.write(`Attempt ${attempt}: ${record.validity}; ${result.reasons.join(', ') || 'telemetry complete'}. Evidence: ${envelopePath}\n`);
  return record;
}
async function main() {
  const command=args[0];
  // Always set it, so a value left in the shell cannot change the mode.
  process.env.PT_BENCH_WORKER = flag('--worker') ? '1' : '0';
  if(command==='--help'||!command){process.stdout.write('Usage:\n  node tools/benchmarks/bench.cjs validate\n  node tools/benchmarks/bench.cjs edge-smoke\n  node tools/benchmarks/bench.cjs run <workload> --profile <isolated|concurrent-mir4> [--browser <exe>] [--headed|--headless] [--worker] [--warmup n --sample n --diagnostic n]\n  node tools/benchmarks/bench.cjs campaign <workload> --profile <isolated|concurrent-mir4> [--browser <exe>] [--headed|--headless] [--worker] [--repetitions 8]\n  node tools/benchmarks/bench.cjs summary <campaign.json>\n  node tools/benchmarks/bench.cjs compare <baseline.json> <current.json>\n');return;}
  if(command==='validate') {
    const commands=[
      [process.execPath,['--test',path.join(__dirname,'metrics.test.cjs'),path.join(__dirname,'cohort.test.cjs'),path.join(__dirname,'host-tree.test.cjs'),path.join(__dirname,'runner.test.cjs'),path.join(TOOLS,'Test-UpdateScheduler.cjs')],'Node validity, cohort contract, process-tree attribution, runner ownership and scheduler regression tests'],
      [process.execPath,['--test',path.join(__dirname,'host-sampler.test.cjs')],'Windows host-sampler integration test'],
      [process.execPath,[path.join(TOOLS,'profile-plague-tree.cjs'),'--check-expressions'],'Browser expression compilation'],
      [psPath(),['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'Test-HostExecutableMetadata.ps1')],'Windows executable path/version API probes'],
      [psPath(),['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(TOOLS,'Test-ProfilePlagueTreeLifecycle.ps1')],'Real Node process lifecycle tests']
    ];
    for(const [exe,argv,label] of commands){const child=spawn(exe,argv,{cwd:ROOT,windowsHide:true,stdio:'inherit'});await waitChild(child,60000,label);}
    const fixture=shaFile(path.join(TOOLS,'PlagueTree-LateGame-Fixture.json')).toUpperCase();if(fixture!==workloads.workloads['late-game'].fixtureSha256)fail(`Fixture fingerprint mismatch: ${fixture}`);
    if(schema.properties.schema.const!==1||Object.keys(workloads.workloads).length!==5)fail('Schema or workload manifest failed the structural check.');
    process.stdout.write(`PASS manifest/schema structure; fixture SHA-256 ${fixture}\n`);return;
  }
  if(command==='edge-smoke') { fs.mkdirSync(OUT,{recursive:true});process.stdout.write('A headed disposable Edge window will remain in warmup for 45 seconds; focus that Edge window during this interval.\n');const child=spawn(psPath(),['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(TOOLS,'Profile-PlagueTree.ps1'),'-WarmupSeconds','45','-SampleSeconds','5','-DiagnosticSeconds','1','-RunTimeoutSeconds','60','-Headed','-OutputPath',path.join(OUT,`${iso()}-headed-edge-smoke.json`)],{cwd:ROOT,windowsHide:false,stdio:'inherit'});await waitChild(child,210000,'Headed Edge smoke');process.stdout.write('PASS headed browser launch and profiler smoke.\n');return; }
  if(command==='summary') { const campaign=JSON.parse(fs.readFileSync(args[1],'utf8'));const s=summarize(campaign.runs||[]);process.stdout.write(JSON.stringify({status:s.status,complete:s.complete,gate:s.gate,formula:s.formula,updatesPerSecond:s.updatesPerSecond,taskMsPerUpdate:s.taskMsPerUpdate,taskMsPerSecond:s.taskMsPerSecond,reasons:s.eligibility},null,2)+'\n');return; }
  if(command==='compare') {const a=JSON.parse(fs.readFileSync(args[1],'utf8')),b=JSON.parse(fs.readFileSync(args[2],'utf8'));const cmp=compare(a,b);process.stdout.write(JSON.stringify(cmp,null,2)+'\n');if(cmp.status!=='COMPARABLE')process.exitCode=2;return;}
  const profile=value('--profile',null), workloadId=args[1];
  if(command==='run') { if(flag('--headed')&&flag('--headless'))fail('Choose only one of --headed or --headless.');await runOne(workloadId,profile,{headed:flag('--headed'),browserPath:value('--browser',null),warmupSeconds:value('--warmup',undefined),sampleSeconds:value('--sample',undefined),diagnosticSeconds:value('--diagnostic',undefined),diagnostic:workloadId==='diagnostic'});return; }
  if(command==='campaign') {
    if(!workloads.workloads[workloadId]) fail('Campaign workload must be one of the manifest-defined workloads.');
    if(flag('--headed')&&flag('--headless'))fail('Choose only one of --headed or --headless.');
    const attempts=[];const repetitions=Number(value('--repetitions',PLAN.order.length));if(!Number.isInteger(repetitions)||repetitions<1||repetitions>20)fail('--repetitions must be 1..20; stable acceptance always requires eight windows.');
    for(let i=0;i<repetitions;i++) { process.stdout.write(`Campaign window ${i+1}/${repetitions}; profile=${profile}; workload=${workloadId}\n`); const r=await runOne(workloadId,profile,{headed:flag('--headed'),browserPath:value('--browser',null),warmupSeconds:value('--warmup',undefined),sampleSeconds:value('--sample',undefined),diagnosticSeconds:value('--diagnostic',undefined)});attempts.push(r); }
    const summary=summarize(attempts.map(r=>({...classifyEnvelope(r).row,workloadId:'L'})));
    const campaignRows=attempts.map(r=>classifyEnvelope(r).row);
    // Per-root MIR4 trees intentionally overlap (launcher -> both Mir4G trees).
    // Use the sampler's per-window union so each process contributes once.
    const mir4Samples=attempts.flatMap(r=>r.hostTelemetry?.samples||[]).map(s=>({sample:s,unique:s.mir4Unique}));
    const sampleSeconds=mir4Samples.reduce((sum,x)=>sum+Number(x.sample.seconds||0),0);
    const mir4CpuMs=mir4Samples.every(x=>x.unique?.complete===true&&Number.isFinite(x.unique.cpuMs))?mir4Samples.reduce((n,x)=>n+x.unique.cpuMs,0):NaN;
    const mir4MemorySamples=mir4Samples.filter(x=>x.unique?.complete===true&&Number.isFinite(x.unique.privateBytes));
    const mir4Resources=profile==='concurrent-mir4'?{complete:mir4Samples.length>0&&mir4MemorySamples.length===mir4Samples.length,cpuMsPerSecond:sampleSeconds>0&&Number.isFinite(mir4CpuMs)?mir4CpuMs/sampleSeconds:NaN,privateBytes:mir4MemorySamples.length===mir4Samples.length&&mir4MemorySamples.length?mir4MemorySamples.reduce((n,x)=>n+x.unique.privateBytes,0)/mir4MemorySamples.length:NaN,accounting:'Unique process identity per sampler window; overlapping launcher and Mir4G subtree views are not summed.'}:null;
    const campaign={schema:1,createdUtc:new Date().toISOString(),environmentProfile:profile,workloadId,workloadFingerprint:attempts[0]?.workloadFingerprint,environmentFingerprint:attempts[0]?.environmentFingerprint,fixtureFingerprint:attempts[0]?.fixtureFingerprint,mir4Resources,runs:campaignRows,attempts,stability:summary,validity:summary.status==='STABLE'?'VALID':'INVALID'};
    const file=path.join(OUT,`${iso()}-${profile}-${workloadId}-campaign.json`);atomicJson(file,campaign);process.stdout.write(`Campaign ${summary.status}; retained all attempts: ${file}\n`);if(summary.status!=='STABLE')process.exitCode=2;return;
  }
  fail(`Unknown command: ${command}`);
}
main().catch(error=>{process.stderr.write(`BENCHMARK ERROR: ${error.stack||error}\n`);process.exitCode=1;});
