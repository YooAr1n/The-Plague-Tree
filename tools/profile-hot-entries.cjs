#!/usr/bin/env node
'use strict';
// tools/profile-hot-entries.cjs
//
// Per-entry CPU profiler for The Plague Tree's updateTemp. INVESTIGATION ONLY: it reads game files and the
// fixture, writes nothing (except --json if you ask), never starts a browser and edits no game file.
//
//   node tools/profile-hot-entries.cjs
//
// What it does
//   1. Boots the real game scripts in a node:vm context (script order taken from index.html; layers.js / tree.js
//      loaded last, like loader.js does) with a tiny DOM/Vue stub, then calls the game's own load() on the
//      late-game fixture (tools/PlagueTree-LateGame-Fixture.json, same settings as workloads.json "late-game":
//      Cancer notation, 60 updates/s, offlineProd off).
//   2. Drives the game's own tick() (updateTemp + gameLoop + the rest) on a VIRTUAL 60 Hz clock, so due(),
//      shouldNotify()'s 100 ms cache and the game's diff behave like real play instead of a tight loop.
//   3. Warm-up (default 600 ticks = the 10 s of the browser campaign), then
//        window A: 100 ticks, no per-entry instrumentation (plain timing baseline)
//        window B: 100 ticks with every updateTemp plan entry wrapped
//      and prints the top 15 `layer.section.id.key` entries ranked by cumulative ms.
//
// Reading the table
//   self ms/s   time inside the entry's own function body (nested wrapped entries subtracted), per game second
//   incl ms/s   same but including nested wrapped entries
//   calls       invocations in the window (plan-driven + nested)
//   us/call     self microseconds per call
//   unchanged   share of plan-driven calls whose result equalled the value already in tmp (a wasted write)
//
// Options (all optional)
//   --ticks=100        measured ticks per window        --warmup=600    unmeasured ticks first
//   --top=15           rows to print                     --rank=self|incl
//   --tab=<layer>      override fixture player.tab       --navTab=<layer>
//   --fixture=<path>   other player JSON (or exported base64 save)
//   --json=<file>      also write every entry as JSON    --ghost=A,B     extra do-nothing browser globals
//   --verbose          forward the game's console output
// PLAGUE_TREE_ROOT=<dir> points at a different checkout.
//
// Limits (also printed in the report): Vue is stubbed, so player/tmp are NOT reactive here and absolute ms/s will
// be lower than in the browser; use the ranking and the unchanged %, not the absolute total. No DOM render cost.

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { performance: hostPerf } = require('node:perf_hooks');

const TOOL = 'profile-hot-entries v1';
const DEFAULT_FIXTURE = 'tools/PlagueTree-LateGame-Fixture.json';
const NON_CRITICAL = new Set(['components.js', 'systemComponents.js', 'newsTicker.js']);
const TICK_MS = 1000 / 60;

const HELP = `${TOOL}
  node tools/profile-hot-entries.cjs [--ticks=100] [--warmup=600] [--top=15] [--rank=self|incl]
                                     [--tab=<layer>] [--navTab=<layer>] [--fixture=<path>] [--json=<file>]
                                     [--ghost=Name1,Name2] [--verbose]
  Reads game files only. Edits nothing. Starts no browser.`;

// ---------------------------------------------------------------------------------------------------------
// arguments
// ---------------------------------------------------------------------------------------------------------
function parseArgs(argv) {
  const o = { ticks: 100, warmup: 600, top: 15, rank: 'self', fixture: null, tab: null, navTab: null, json: null, verbose: false, ghost: [], help: false };
  const toInt = (k, v, min) => {
    const n = Number.parseInt(v, 10);
    if (!Number.isFinite(n) || n < min) throw new Error(`--${k} needs an integer >= ${min}, got "${v}"`);
    return n;
  };
  for (const a of argv) {
    if (a === '--help' || a === '-h') { o.help = true; continue; }
    if (a === '--verbose') { o.verbose = true; continue; }
    const m = /^--([A-Za-z]+)=(.*)$/.exec(a);
    if (!m) throw new Error(`Unrecognised argument "${a}" (try --help)`);
    const [, k, v] = m;
    switch (k) {
      case 'ticks': o.ticks = toInt(k, v, 1); break;
      case 'warmup': o.warmup = toInt(k, v, 0); break;
      case 'top': o.top = toInt(k, v, 1); break;
      case 'rank':
        if (v !== 'self' && v !== 'incl') throw new Error('--rank must be self or incl');
        o.rank = v; break;
      case 'fixture': case 'tab': case 'navTab': case 'json': o[k] = v; break;
      case 'ghost': o.ghost = v.split(',').map(s => s.trim()).filter(Boolean); break;
      default: throw new Error(`Unknown option --${k} (try --help)`);
    }
  }
  return o;
}

// ---------------------------------------------------------------------------------------------------------
// browser stubs
// ---------------------------------------------------------------------------------------------------------
// A do-nothing object that survives property reads, calls, `new`, arithmetic and assignment. Overrides win.
function makeGhost(overrides) {
  const ov = overrides || {};
  let ghost;
  const handler = {
    get(t, p) {
      if (typeof p === 'symbol') return undefined;
      if (Object.prototype.hasOwnProperty.call(ov, p)) return ov[p];
      switch (p) {
        case 'valueOf': return () => 0;
        case 'toString': return () => '';
        case 'toJSON': case 'then': return undefined;
        case 'length': return 0;
        case 'call': case 'apply': case 'bind': return Reflect.get(t, p);
        default: return ghost;
      }
    },
    set(t, p, v) { ov[p] = v; return true; },
    has() { return true; },
    apply() { return ghost; },
    construct() { return ghost; },
  };
  ghost = new Proxy(function () {}, handler);
  return ghost;
}

function buildSandbox(opts, log) {
  const vc = { acc: Date.now(), epoch: Math.floor(Date.now()), perf: 1000 }; // virtual clock, advanced per tick
  const store = new Map();
  const fakeConsole = {};
  for (const m of ['log', 'info', 'warn', 'error', 'debug', 'trace']) {
    fakeConsole[m] = (...a) => {
      const text = `[${m}] ` + a.map(x => { try { return String(x); } catch (e) { return '?'; } }).join(' ').slice(0, 240);
      log.console.set(text, (log.console.get(text) || 0) + 1);
      if (opts.verbose) process.stderr.write('  game ' + text + '\n');
    };
  }
  for (const m of ['table', 'time', 'timeEnd', 'group', 'groupEnd', 'assert', 'dir', 'count', 'clear']) fakeConsole[m] = () => {};

  const elGhost = makeGhost();
  const sandbox = {
    __vc: vc,
    console: fakeConsole,
    setTimeout: () => 0, setInterval: () => 0, clearTimeout() {}, clearInterval() {},
    requestAnimationFrame: () => 0, cancelAnimationFrame() {}, queueMicrotask() {},
    alert(msg) { log.alerts.push(String(msg)); },
    confirm: () => true, prompt: () => null,
    atob: s => Buffer.from(String(s), 'base64').toString('latin1'),
    btoa: s => Buffer.from(String(s), 'latin1').toString('base64'),
    localStorage: {
      getItem: k => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: k => { store.delete(k); },
      clear: () => store.clear(),
    },
    innerWidth: 1920, innerHeight: 1080, outerWidth: 1920, outerHeight: 1080, devicePixelRatio: 1, scrollX: 0, scrollY: 0,
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, open() {}, scrollTo() {}, focus() {}, blur() {},
    matchMedia: () => makeGhost({ matches: false }),
    getSelection: () => makeGhost(),
    location: makeGhost({ href: 'http://localhost/index.html', protocol: 'http:', host: 'localhost', hostname: 'localhost', pathname: '/index.html', search: '', hash: '', reload() {} }),
    navigator: makeGhost({ userAgent: 'node-vm', platform: 'node', language: 'en-US', languages: ['en-US'], hardwareConcurrency: 4, onLine: true }),
    document: makeGhost({
      // null for the canvas and tree container makes retrieveCanvasData()/tick() skip drawing and scroll reads
      getElementById: id => (id === 'treeCanvas' || id === 'treeTab' ? null : elGhost), querySelector: () => null, querySelectorAll: () => [],
      getElementsByClassName: () => [], getElementsByTagName: () => [],
      hidden: false, visibilityState: 'visible', readyState: 'complete', title: '',
      addEventListener() {}, removeEventListener() {},
      body: makeGhost(), head: makeGhost(), documentElement: makeGhost(), activeElement: makeGhost(),
      createElement: () => makeGhost(), execCommand: () => false,
    }),
    Vue: makeGhost({
      set(o, k, v) { o[k] = v; return v; },
      delete(o, k) { delete o[k]; },
      nextTick() {}, observable: o => o, version: '2.7.16', config: {},
    }),
  };
  const ghostNames = ['screen', 'history', 'sessionStorage', 'Image', 'Audio', 'Option', 'getComputedStyle', 'MutationObserver', 'ResizeObserver',
    'IntersectionObserver', 'Event', 'CustomEvent', 'HTMLElement', 'Element', 'Node', 'XMLHttpRequest', 'fetch', 'Blob', 'FileReader',
    'WebSocket', 'Worker', 'AudioContext', 'webkitAudioContext', 'DOMParser', 'FormData', 'Headers', 'Request', 'Response', 'ClipboardItem'];
  for (const n of ghostNames.concat(opts.ghost)) if (!(n in sandbox)) sandbox[n] = makeGhost();
  for (const n of ['structuredClone', 'TextEncoder', 'TextDecoder', 'URL', 'URLSearchParams', 'AbortController']) {
    if (typeof globalThis[n] !== 'undefined') sandbox[n] = globalThis[n];
  }
  return { sandbox, vc };
}

// Runs inside the game context: virtual Date/performance (driven by __vc) and window === global.
const BOOTSTRAP = `
(function (g) {
  var RealDate = Date;
  function VDate() {
    if (!new.target) return new RealDate(g.__vc.epoch).toString();
    var a = Array.prototype.slice.call(arguments);
    return Reflect.construct(RealDate, a.length ? a : [g.__vc.epoch], new.target);
  }
  VDate.prototype = RealDate.prototype;
  VDate.now = function () { return g.__vc.epoch; };
  VDate.UTC = RealDate.UTC;
  VDate.parse = RealDate.parse;
  g.Date = VDate;
  g.performance = { now: function () { return g.__vc.perf; }, timeOrigin: 0, mark: function () {}, measure: function () {}, clearMarks: function () {}, clearMeasures: function () {} };
  g.window = g; g.self = g; g.top = g; g.parent = g; g.frames = g;
})(this);`;

// ---------------------------------------------------------------------------------------------------------
// instrumentation: this function's SOURCE is compiled inside the game's vm context (it refers to game globals by
// bare name: layers, tmp, _tempPlan, sameTempValue, displayThings, Decimal, ...). Do not close over host variables.
// ---------------------------------------------------------------------------------------------------------
function instrument(rt) {
  const G = globalThis;
  const S = {
    active: false, stack: [],
    recs: [], phases: {}, normal: { ms: 0, calls: 0 }, forced: { ms: 0, calls: 0 }, once: { ms: 0, calls: 0 },
    missing: [], wrapped: 0, wrapFailed: 0, dispatchWrapped: 0, displayWrapped: 0, entriesInstalled: false,
  };

  function newRec(name) {
    const r = { name, self: 0, incl: 0, topIncl: 0, calls: 0, top: 0, cmp: 0, same: 0 };
    S.recs.push(r);
    return r;
  }

  // Times one call. "self" excludes nested wrapped calls, "incl" includes them. A call counts as plan-driven ("top")
  // when no other wrapped call is running; only those are compared with the value already stored in tmp.
  function makeWrapper(rec, orig, isSame) {
    return function () {
      if (!S.active) return orig.apply(this, arguments);
      const top = S.stack.length === 0;
      const t0 = rt();
      S.stack.push(0);
      let v;
      try {
        v = orig.apply(this, arguments);
      } finally {
        const dt = rt() - t0;
        const child = S.stack.pop();
        rec.self += dt - child;
        rec.incl += dt;
        rec.calls++;
        if (top) { rec.top++; rec.topIncl += dt; }
        else S.stack[S.stack.length - 1] += dt;
      }
      if (top && isSame !== null) { rec.cmp++; if (isSame(v)) rec.same++; }
      return v;
    };
  }

  function wrapGlobal(name, make) {
    const orig = G[name];
    if (typeof orig !== 'function') { S.missing.push(name); return; }
    const w = make(orig);
    G[name] = w;
    if (G[name] !== w) { S.missing.push(name + ' (not writable)'); }
  }

  function installPhases() {
    for (const n of ['gameLoop', 'updateTabFormats', 'updateOomps', 'updateWidth', 'fixNaNs', 'updateParticles']) {
      wrapGlobal(n, orig => {
        const ph = S.phases[n] = { ms: 0, calls: 0 };
        return function () {
          const t0 = rt();
          try { return orig.apply(this, arguments); } finally { ph.ms += rt() - t0; ph.calls++; }
        };
      });
    }
    // updateTemp(true) is the forced/settle pass used after resets; keep it apart from the normal per-tick call
    wrapGlobal('updateTemp', orig => function (force) {
      const t0 = rt();
      try { return orig.apply(this, arguments); } finally {
        const b = force === true ? S.forced : S.normal;
        b.ms += rt() - t0; b.calls++;
      }
    });
    // entry timing is only on during a NORMAL updateTempOnce (forced passes would mix in full-recompute work)
    wrapGlobal('updateTempOnce', orig => function (full) {
      if (full) return orig.apply(this, arguments);
      S.active = true;
      const t0 = rt();
      try { return orig.apply(this, arguments); } finally {
        S.once.ms += rt() - t0; S.once.calls++;
        S.active = false; S.stack.length = 0;
      }
    });
  }

  function buildPaths() {
    const paths = new Map();
    const work = [];
    for (const L of Object.keys(layers)) work.push([layers[L], L, 0]);
    while (work.length) {
      const [o, p, d] = work.pop();
      if (o === null || typeof o !== 'object' || paths.has(o)) continue;
      if (typeof Decimal === 'function' && o instanceof Decimal) continue;
      if (!(Array.isArray(o) || o.constructor === Object)) continue;
      paths.set(o, p);
      if (d >= 12) continue;
      const keys = Object.keys(o);
      for (let i = keys.length - 1; i >= 0; i--) {
        let v;
        try { v = o[keys[i]]; } catch (e) { continue; }
        if (v !== null && typeof v === 'object') work.push([v, p + '.' + keys[i], d + 1]);
      }
    }
    return paths;
  }

  // layer-level work updateTempOnce does itself through global helpers (these keys are skipKeys in the plan)
  function wrapDispatch(fname, classify) {
    wrapGlobal(fname, orig => {
      const cache = new Map();
      return function () {
        const layer = arguments[0];
        if (!S.active || typeof layer !== 'string') return orig.apply(this, arguments);
        const c = classify(arguments);
        if (c === null) return orig.apply(this, arguments);
        const key = layer + '.' + c[0];
        let w = cache.get(key);
        if (w === undefined) {
          const tk = c[1];
          w = makeWrapper(newRec(key), orig, v => { const t = tmp[layer]; return t !== undefined && sameTempValue(t[tk], v); });
          cache.set(key, w);
          S.dispatchWrapped++;
        }
        return w.apply(this, arguments);
      };
    });
  }

  function installEntries() {
    if (S.entriesInstalled) return S;
    S.entriesInstalled = true;
    const paths = buildPaths();
    const all = _tempPlan.all;
    for (let i = 0; i < all.length; i += 3) {
      const src = all[i], dst = all[i + 1], key = all[i + 2];
      const orig = src[key];
      if (typeof orig !== 'function' || orig.__profWrapped === true) continue;
      const w = makeWrapper(newRec((paths.get(src) || '?') + '.' + key), orig, v => sameTempValue(dst[key], v));
      w.__profWrapped = true;
      for (const p of Object.keys(orig)) { try { w[p] = orig[p]; } catch (e) { /* ignore */ } }
      src[key] = w;
      if (src[key] === w) S.wrapped++; else S.wrapFailed++;
    }
    wrapDispatch('getResetGain', a => (a.length > 1 ? null : ['getResetGain', 'resetGain']));
    wrapDispatch('getNextAt', a => (a.length > 2 ? null : a[1] === true ? ['getNextAt(max)', 'nextAtDisp'] : ['getNextAt', 'nextAt']));
    wrapDispatch('canReset', () => ['canReset', 'canReset']);
    wrapDispatch('shouldNotify', () => ['shouldNotify', 'notify']);
    wrapDispatch('prestigeNotify', () => ['prestigeNotify', 'prestigeNotify']);
    wrapGlobal('getPointGen', orig => makeWrapper(newRec('(root).getPointGen'), orig, v => sameTempValue(tmp.pointGen, v)));
    if (Array.isArray(G.displayThings)) {
      for (let i = 0; i < displayThings.length; i++) {
        if (typeof displayThings[i] !== 'function') continue;
        const idx = i;
        displayThings[i] = makeWrapper(newRec('displayThings.' + i), displayThings[i], v => tmp.displayThings[idx] === v);
        S.displayWrapped++;
      }
    }
    return S;
  }

  function resetCounters() {
    for (const r of S.recs) { r.self = r.incl = r.topIncl = 0; r.calls = r.top = r.cmp = r.same = 0; }
    for (const k of Object.keys(S.phases)) { S.phases[k].ms = 0; S.phases[k].calls = 0; }
    for (const b of [S.normal, S.forced, S.once]) { b.ms = 0; b.calls = 0; }
  }

  function snapshot() {
    return {
      recs: S.recs.filter(r => r.calls > 0).map(r => Object.assign({}, r)),
      phases: JSON.parse(JSON.stringify(S.phases)),
      normal: Object.assign({}, S.normal), forced: Object.assign({}, S.forced), once: Object.assign({}, S.once),
      missing: S.missing.slice(), wrapped: S.wrapped, wrapFailed: S.wrapFailed,
      dispatchWrapped: S.dispatchWrapped, displayWrapped: S.displayWrapped, totalRecs: S.recs.length,
    };
  }

  // microseconds one wrapped call costs (timer reads + bookkeeping), measured on a no-op
  function calibrate(n) {
    const noop = function () { return 1; };
    const w = makeWrapper({ self: 0, incl: 0, topIncl: 0, calls: 0, top: 0 }, noop, null);
    S.active = true;
    let t0 = rt();
    for (let i = 0; i < n; i++) w();
    const wrapped = rt() - t0;
    S.active = false; S.stack.length = 0;
    t0 = rt();
    for (let i = 0; i < n; i++) noop();
    const bare = rt() - t0;
    return Math.max(0, (wrapped - bare) / n * 1000);
  }

  return { installPhases, installEntries, resetCounters, snapshot, calibrate };
}

// ---------------------------------------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------------------------------------
function fail(msg, code) {
  const e = new Error(msg);
  e.exitCode = code || 1;
  throw e;
}

function describeError(e, rel) {
  const text = e && e.stack ? String(e.stack).split('\n').slice(0, 4).join('\n    ') : String(e);
  const m = /(\w+) is not defined/.exec(String((e && e.message) || ''));
  const hint = m ? `\n    hint: a browser global "${m[1]}" is missing; re-run with --ghost=${m[1]}` : '';
  return `${rel}: ${text}${hint}`;
}

function parseFixture(text, explicit) {
  const t = text.replace(/^﻿/, '').trim();
  try { return JSON.parse(t); } catch (e) { /* maybe an exported (base64) save */ }
  if (explicit) {
    try { return JSON.parse(Buffer.from(t, 'base64').toString('utf8')); } catch (e) { /* fall through */ }
  }
  fail('Fixture is neither JSON nor a base64-encoded save.');
}

const f1 = n => n.toFixed(1);
const f2 = n => n.toFixed(2);
const f3 = n => n.toFixed(3);
const padL = (s, w) => String(s).padStart(w);
const padR = (s, w) => String(s).padEnd(w);
const pct = (a, b) => (b > 0 ? (100 * a / b).toFixed(1) + '%' : '-');

function quantile(sorted, q) { return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]; }
function tickStats(times) {
  const s = Array.from(times).sort((a, b) => a - b);
  const sum = s.reduce((x, y) => x + y, 0);
  return { n: s.length, sum, mean: sum / s.length, p50: quantile(s, 0.5), p95: quantile(s, 0.95), max: s[s.length - 1] };
}

// ---------------------------------------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------------------------------------
function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) { console.log(HELP); return 0; }

  const ROOT = process.env.PLAGUE_TREE_ROOT ? path.resolve(process.env.PLAGUE_TREE_ROOT) : path.resolve(__dirname, '..');
  const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
  if (!fs.existsSync(path.join(ROOT, 'index.html'))) fail(`No index.html in ${ROOT}. Run from the The-Plague-Tree checkout or set PLAGUE_TREE_ROOT.`);

  // ---- fixture ----
  const fixtureRel = opts.fixture || DEFAULT_FIXTURE;
  const fixturePath = path.resolve(opts.fixture ? process.cwd() : ROOT, fixtureRel);
  if (!fs.existsSync(fixturePath)) fail(`Fixture not found: ${fixturePath}`);
  const fixtureBytes = fs.readFileSync(fixturePath);
  const fixtureSha = crypto.createHash('sha256').update(fixtureBytes).digest('hex').toUpperCase();
  const fixture = parseFixture(fixtureBytes.toString('utf8'), !!opts.fixture);
  if (fixture && fixture.browser && fixture.page && fixture.versionType === undefined) {
    fail(`${fixturePath} is a browser benchmark RESULT, not a player save. Use the default fixture (${DEFAULT_FIXTURE}).`);
  }
  if (fixture.versionType === undefined) fail('Fixture has no versionType: it does not look like a Plague Tree player save.');
  if (opts.tab) fixture.tab = opts.tab;
  if (opts.navTab) fixture.navTab = opts.navTab;
  let pinned = null;
  if (!opts.fixture) {
    try { pinned = JSON.parse(read('tools/benchmarks/workloads.json')).workloads['late-game'].fixtureSha256.toUpperCase(); } catch (e) { /* optional */ }
  }

  // ---- context ----
  const log = { alerts: [], console: new Map(), warnings: [] };
  const { sandbox, vc } = buildSandbox(opts, log);
  const ctx = vm.createContext(sandbox);
  const ev = code => vm.runInContext(code, ctx);
  ev(BOOTSTRAP);

  const html = read('index.html').replace(/<!--[\s\S]*?-->/g, '');
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)].map(m => m[1]).filter(s => !/^(https?:)?\/\//i.test(s));
  if (scripts.length === 0) fail('No local <script src> found in index.html.');

  const loaded = [];
  const runFile = rel => {
    const base = path.basename(rel);
    let src;
    try { src = read(rel); } catch (e) {
      if (NON_CRITICAL.has(base)) { log.warnings.push(`skipped ${rel}: ${e.message}`); return; }
      fail(`Cannot read ${rel}: ${e.message}`);
    }
    if (src.charCodeAt(0) === 0xFEFF) src = src.slice(1);
    try {
      new vm.Script(src, { filename: rel }).runInContext(ctx);
      loaded.push(rel);
    } catch (e) {
      if (NON_CRITICAL.has(base)) { log.warnings.push('non-critical script failed: ' + describeError(e, rel)); return; }
      fail('Script failed to load: ' + describeError(e, rel));
    }
  };
  for (const rel of scripts) {
    if (path.basename(rel) === 'loader.js') continue; // replaced by the modFiles loop below
    runFile(rel);
  }
  const modFiles = ev('modInfo.modFiles');
  for (const f of Array.from(modFiles)) runFile('js/' + f);

  // ---- load the fixture through the game's own load() ----
  const modId = ev('getModID()');
  if (fixture.versionType !== modId) log.warnings.push(`fixture versionType "${fixture.versionType}" != game id "${modId}"`);
  const b64 = o => Buffer.from(JSON.stringify(o), 'utf8').toString('base64');
  sandbox.localStorage.setItem(modId, b64(fixture));
  sandbox.localStorage.setItem(modId + '_options', b64({ notation: 'Cancer', updateRate: 60, offlineProd: false })); // workloads.json "late-game"
  let loadError = null;
  try { ev('load()'); } catch (e) { loadError = e; }
  const ready = ev('typeof tmp === "object" && tmp !== null && typeof _tempPlan === "object" && _tempPlan !== null && typeof player === "object" && player !== null');
  if (!ready) fail('Game did not reach a loaded state: ' + (loadError ? describeError(loadError, 'load()') : 'tmp/_tempPlan/player missing'));
  if (loadError) {
    const st = String(loadError.stack || '');
    if (!/loadVue|components\.js/.test(st)) fail('load() threw before the end: ' + describeError(loadError, 'load()'));
    log.warnings.push('load() threw in its Vue tail (expected with the stub): ' + String(loadError.message).slice(0, 120));
  }
  if (!Number.isFinite(ev('player.lastSave'))) { ev('player.lastSave = Date.now()'); log.warnings.push('fixture has no finite player.lastSave: set to the virtual now (display text only)'); }

  const meta = {
    version: ev('VERSION.num'), notation: ev('options.notation'), updateRate: ev('options.updateRate'), offlineProd: ev('options.offlineProd'),
    tab: ev('player.tab'), navTab: ev('player.navTab'), layers: ev('Object.keys(layers).length'),
    planEntries: ev('_tempPlan.all.length / 3'), points: ev('String(player.points)'),
  };

  // ---- driving ticks on the virtual clock ----
  const tickFn = ev('tick');
  const advance = () => { vc.acc += TICK_MS; vc.epoch = Math.floor(vc.acc); vc.perf += TICK_MS; };
  const runWindow = n => {
    const times = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      advance();
      const t0 = hostPerf.now();
      tickFn();
      times[i] = hostPerf.now() - t0;
      if (log.alerts.length) fail('The game raised alert(): ' + log.alerts[0].slice(0, 200) + '\n(NaN/invalid value in player: the simulation halts like the real game would.)');
    }
    return times;
  };

  const prof = vm.runInContext('(' + instrument.toString() + ')', ctx)(() => hostPerf.now());
  prof.installPhases();
  const t00 = Date.now();
  const fc0 = ev('frameCount'), tp0 = ev('player.timePlayed');
  runWindow(opts.warmup);
  const warmMs = Date.now() - t00;

  prof.resetCounters();
  const fcA0 = ev('frameCount');
  const timesA = runWindow(opts.ticks);
  const framesA = ev('frameCount') - fcA0;
  const snapA = prof.snapshot();

  const inst = prof.installEntries();
  const overheadUs = prof.calibrate(200000);
  prof.resetCounters();
  const fcB0 = ev('frameCount');
  const timesB = runWindow(opts.ticks);
  const framesB = ev('frameCount') - fcB0;
  const snapB = prof.snapshot();
  const simSeconds = ev('player.timePlayed') - tp0;
  const expectSeconds = (opts.warmup + 2 * opts.ticks) / 60;
  const frames = ev('frameCount') - fc0;

  // ---- report ----
  const N = opts.ticks;
  const perSec = ms => ms * 60 / N;
  const lines = [];
  const out = s => lines.push(s);
  const sA = tickStats(timesA), sB = tickStats(timesB);

  out(`${TOOL}  |  node ${process.version}  |  ${new Date().toISOString()}`);
  out(`fixture : ${path.relative(process.cwd(), fixturePath) || fixturePath}`);
  out(`sha256  : ${fixtureSha}${pinned ? (pinned === fixtureSha ? '  (matches workloads.json late-game)' : '  !! DIFFERS from workloads.json late-game ' + pinned) : ''}`);
  out(`game    : v${meta.version} | ${meta.layers} layers | notation ${meta.notation} | ${meta.updateRate} updates/s | offlineProd ${meta.offlineProd} | tab ${meta.tab} / navTab ${meta.navTab}`);
  out(`plan    : ${meta.planEntries} updateTemp entries | wrapped ${inst.wrapped}${inst.wrapFailed ? ' (' + inst.wrapFailed + ' could not be wrapped)' : ''} + ${inst.dispatchWrapped} layer-block calls + ${inst.displayWrapped} displayThings`);
  out(`run     : warm-up ${opts.warmup} ticks (${f1(warmMs / 1000)} s wall) | 2 x ${N} measured ticks on a virtual 60 Hz clock | ${N} ticks = ${f2(N / 60)} game s`);
  out(`checks  : frames ${frames}/${opts.warmup + 2 * N} | window frames A ${framesA}/${N}, B ${framesB}/${N} | game time advanced ${f2(simSeconds)} s (expected ~${f2(expectSeconds)} s)`);
  if (frames !== opts.warmup + 2 * N || framesA !== N || framesB !== N) out('          !! some ticks did not run (tick() returned early); numbers below are not trustworthy');
  if (Math.abs(simSeconds - expectSeconds) > 0.1 * expectSeconds) out('          !! game time did not advance like 60 updates/s (check the virtual clock / maxTickLength); numbers below are not trustworthy');
  out('');

  const phaseLine = (label, snap, stats) => {
    const ph = snap.phases;
    const g = k => (ph[k] ? ph[k].ms : 0);
    const known = snap.normal.ms + g('gameLoop') + g('updateTabFormats') + g('updateOomps') + g('updateWidth') + g('fixNaNs') + g('updateParticles');
    return `${label} tick ${f3(stats.mean)} ms (${f1(perSec(stats.sum))} ms/s; p50 ${f2(stats.p50)} p95 ${f2(stats.p95)} max ${f2(stats.max)}) | updateTemp ${f1(perSec(snap.normal.ms))} ms/s | gameLoop ${f1(perSec(g('gameLoop')))} | updateTabFormats ${f1(perSec(g('updateTabFormats')))} | updateOomps ${f1(perSec(g('updateOomps')))} | other ${f1(perSec(Math.max(0, stats.sum - known)))}`;
  };
  out('Window A  (no per-entry timers):');
  out('  ' + phaseLine('A', snapA, sA));
  if (snapA.forced.calls) out(`  forced updateTemp(true) passes in window A: ${snapA.forced.calls} (${f1(perSec(snapA.forced.ms))} ms/s, counted inside gameLoop)`);
  out('Window B  (every updateTemp entry wrapped; timer cost inflates small entries):');
  out('  ' + phaseLine('B', snapB, sB));
  if (snapB.forced.calls) out(`  forced updateTemp(true) passes in window B: ${snapB.forced.calls} (${f1(perSec(snapB.forced.ms))} ms/s, NOT attributed to entries)`);
  out(`  instrumentation overhead ~${f2(overheadUs)} us per wrapped call; window B updateTemp is ${f2(snapB.normal.ms / Math.max(1e-9, snapA.normal.ms))}x window A`);
  out('');

  const recs = snapB.recs.map(r => Object.assign({ perCall: r.calls ? r.self * 1000 / r.calls : 0 }, r));
  const key = opts.rank === 'incl' ? 'incl' : 'self';
  recs.sort((a, b) => b[key] - a[key]);
  const sumTopIncl = recs.reduce((s, r) => s + r.topIncl, 0);
  const sumSelf = recs.reduce((s, r) => s + r.self, 0);
  const onceMs = snapB.once.ms;
  const top = recs.slice(0, opts.top);
  const nameW = Math.min(64, Math.max(24, ...top.map(r => r.name.length)));
  const trunc = s => (s.length > nameW ? s.slice(0, 20) + '...' + s.slice(s.length - (nameW - 23)) : s);

  out(`TOP ${top.length} ENTRIES by ${key === 'self' ? 'cumulative SELF ms' : 'cumulative INCLUSIVE ms'}  (window B, ${N} ticks, ms/s = per game second at 60 updates/s)`);
  out(`${padL('#', 3)}  ${padR('entry (layer.section.id.key)', nameW)}  ${padL('self ms/s', 10)}  ${padL('incl ms/s', 10)}  ${padL('calls', 7)}  ${padL('us/call', 8)}  ${padL('unchanged', 9)}`);
  top.forEach((r, i) => {
    out(`${padL(i + 1, 3)}  ${padR(trunc(r.name), nameW)}  ${padL(f2(perSec(r.self)), 10)}  ${padL(f2(perSec(r.incl)), 10)}  ${padL(r.calls, 7)}  ${padL(f1(r.perCall), 8)}  ${padL(r.cmp ? pct(r.same, r.cmp) : '-', 9)}`);
  });
  const topSum = top.reduce((s, r) => s + r[key], 0);
  if (key === 'self') out(`top ${top.length} together: ${f2(perSec(topSum))} ms/s = ${pct(topSum, onceMs)} of updateTemp (${f1(perSec(onceMs))} ms/s in window B)`);
  else out(`(inclusive times overlap when entries call each other, so they do not add up; rank by self for an exact share of updateTemp's ${f1(perSec(onceMs))} ms/s)`);
  out('');

  const rollup = (label, keyOf) => {
    const m = new Map();
    for (const r of recs) {
      const k = keyOf(r.name);
      const e = m.get(k) || { self: 0, calls: 0, cmp: 0, same: 0, n: 0 };
      e.self += r.self; e.calls += r.calls; e.cmp += r.cmp; e.same += r.same; e.n++;
      m.set(k, e);
    }
    const rows = [...m.entries()].sort((a, b) => b[1].self - a[1].self).slice(0, 6);
    out(`${label}:`);
    for (const [k, e] of rows) out(`  ${padR(k, 28)} ${padL(f2(perSec(e.self)), 8)} ms/s  ${padL(e.n, 5)} entries  ${padL(e.calls, 7)} calls  unchanged ${e.cmp ? pct(e.same, e.cmp) : '-'}`);
  };
  rollup('by layer (secondary view: top 6)', n => n.split('.')[0]);
  rollup('by key   (secondary view: top 6)', n => (n.startsWith('displayThings.') ? 'displayThings' : n.slice(n.lastIndexOf('.') + 1)));
  out('');
  out(`accounting: entries cover ${f1(perSec(sumTopIncl))} of ${f1(perSec(onceMs))} ms/s in updateTempOnce; the remaining ${f1(perSec(Math.max(0, onceMs - sumTopIncl)))} ms/s is list walking, setTempValue compare/freeze, Vue.set, display text and timer overhead (derived, not attributed).`);
  out(`sum of all entry self time ${f1(perSec(sumSelf))} ms/s over ${recs.length} entries that ran.`);
  out('');
  out('notes:');
  out(' - Vue is stubbed: player/tmp are not reactive here, so absolute ms/s is lower than the browser. Trust the ranking and the unchanged % over the totals.');
  out(' - One 100-tick window is noisy (about +-10% per entry); re-run with --ticks=300 before acting on a gap smaller than that.');
  out(' - Entry time is inclusive of Decimal math and any helper the entry calls; "self" only subtracts other WRAPPED entries.');
  if (snapB.missing.length) out(' - could not wrap: ' + snapB.missing.join(', '));
  for (const w of log.warnings) out(' - warning: ' + w);
  if (log.console.size) {
    out(` - the game logged ${[...log.console.values()].reduce((a, b) => a + b, 0)} console message(s); first: ${[...log.console.keys()][0]}`);
  }

  console.log(lines.join('\n'));

  if (opts.json) {
    const payload = {
      tool: TOOL, generated: new Date().toISOString(), node: process.version, options: opts, fixture: { path: fixturePath, sha256: fixtureSha }, meta,
      windowA: { tick: sA, updateTempMsPerSec: perSec(snapA.normal.ms), phasesMsPerSec: Object.fromEntries(Object.entries(snapA.phases).map(([k, v]) => [k, perSec(v.ms)])) },
      windowB: { tick: sB, updateTempMsPerSec: perSec(snapB.normal.ms), onceMsPerSec: perSec(onceMs), overheadUsPerCall: overheadUs },
      entries: recs.map(r => ({ entry: r.name, selfMsPerSec: perSec(r.self), inclMsPerSec: perSec(r.incl), calls: r.calls, usPerCall: r.perCall, unchangedPct: r.cmp ? 100 * r.same / r.cmp : null, planCalls: r.top })),
    };
    fs.writeFileSync(path.resolve(process.cwd(), opts.json), JSON.stringify(payload, null, 2));
    console.log(`\nwrote ${opts.json}`);
  }
  return 0;
}

try {
  process.exitCode = main();
} catch (e) {
  console.error('\nprofile-hot-entries failed: ' + (e && e.message ? e.message : e));
  if (e && !e.exitCode && e.stack) console.error(String(e.stack).split('\n').slice(1, 6).join('\n'));
  process.exitCode = (e && e.exitCode) || 1;
}
