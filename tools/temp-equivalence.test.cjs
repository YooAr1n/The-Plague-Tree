'use strict';
// Equivalence test for the two CPU optimizations in js/utils/easyAccess.js and js/technical/temp.js.
//
//   * hasUpgrade / hasMilestone / hasAchievement: single numeric owned-set lookup vs the original
//     `set.has(toNumber(id)) || set.has(id.toString())`
//   * setTempValue: inline Decimal comparison vs `old === value || sameTempValue(old, value)`
//   * runAdaptiveList: integer-step check before the unowned-upgrade Set.has
//
// The ORIGINAL implementations are embedded below as REFERENCE_SOURCE (copied verbatim from the files as they
// were before the change, names suffixed with `Ref`). The CURRENT implementations are loaded from the real files
// with node:vm. Both run on the same randomized inputs and must produce identical results.
//
//   node --test tools/temp-equivalence.test.cjs
//
// Set PLAGUE_TREE_ROOT to point at a different checkout. Nothing here starts a browser or touches game saves.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = process.env.PLAGUE_TREE_ROOT ? path.resolve(process.env.PLAGUE_TREE_ROOT) : path.resolve(__dirname, '..');
const readSrc = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const run = (code, filename) => vm.runInThisContext(code, { filename });

// ---------------------------------------------------------------------------------------------------
// Globals the game files expect
// ---------------------------------------------------------------------------------------------------
class Decimal {
  constructor(sign, layer, mag) { this.sign = sign; this.layer = layer; this.mag = mag }
  toNumber() { return this.sign * this.mag }
}
globalThis.Decimal = Decimal
globalThis.doNotCallTheseFunctionsEveryTick = []
globalThis.Vue = { set(o, k, v) { o[k] = v } }
globalThis.player = {}
globalThis.tmp = {}
globalThis._tempTick = 0

// the real toNumber from js/utils.js (the rest of that file needs a browser)
const utilsSrc = readSrc('js/utils.js')
const toNumberMatch = /function toNumber\(x\) \{[\s\S]*?\n\}/.exec(utilsSrc)
assert.ok(toNumberMatch, 'toNumber not found in js/utils.js')
run(toNumberMatch[0], 'js/utils.js#toNumber')

run(readSrc('js/utils/easyAccess.js'), 'js/utils/easyAccess.js')
run(readSrc('js/technical/temp.js'), 'js/technical/temp.js')

// ---------------------------------------------------------------------------------------------------
// REFERENCE_SOURCE: the code exactly as it was before the optimization
// ---------------------------------------------------------------------------------------------------
const REFERENCE_SOURCE = `
var _upgradeSetsRef = {}
var _milestoneSetsRef = {}
var _achievementSetsRef = {}

function ownedSetForRef(store, layer, arr) {
	const n = arr.length
	let c = store[layer]
	if (c === undefined || c.arr !== arr || c.n !== n || c.last !== arr[n - 1]) {
		c = store[layer] = { arr: arr, n: n, last: arr[n - 1], set: new Set(arr) }
	}
	return c.set
}

function hasUpgradeRef(layer, id) {
	const set = ownedSetForRef(_upgradeSetsRef, layer, player[layer].upgrades)
	return ((set.has(toNumber(id)) || set.has(id.toString())) && !tmp[layer].deactivated)
}

function hasMilestoneRef(layer, id) {
	const set = ownedSetForRef(_milestoneSetsRef, layer, player[layer].milestones)
	return ((set.has(toNumber(id)) || set.has(id.toString())) && !tmp[layer].deactivated)
}

function hasAchievementRef(layer, id) {
	const set = ownedSetForRef(_achievementSetsRef, layer, player[layer].achievements)
	return ((set.has(toNumber(id)) || set.has(id.toString())) && !tmp[layer].deactivated)
}

function setTempValueRef(obj, key, value) {
	const old = obj[key]
	if (old === undefined && !(key in obj)) {
		if (TEMP_FREEZE) value = freezeTempValue(value)
		Vue.set(obj, key, value); _tempChanged = true; return true
	}
	if (old === value || sameTempValue(old, value)) return false
	if (TEMP_FREEZE) value = freezeTempValue(value)
	_tempChanged = true
	if (Array.isArray(obj)) Vue.set(obj, key, value)
	else obj[key] = value
	return true
}

function runAdaptiveListRef(list, L) {
	const iv = list.iv, st = list.st, meta = list.meta
	const tick = _tempTick
	let owned = null
	for (let i = 0, e = 0; i < list.length; i += 3, e++) {
		if (meta !== undefined) {
			const up = meta[e]
			if (up !== null) {
				if (owned === null) owned = ownedUpgrades(L)
				if (!owned.has(up) && (tick + e) % TEMP_UNOWNED_EVERY !== 0) continue
			}
		}
		let step = iv[e]
		if (step < TEMP_HIDDEN_MIN_EVERY) step = TEMP_HIDDEN_MIN_EVERY
		if (step > 1 && (tick + e) % step !== 0) continue
		const src = list[i], key = list[i + 2]
		if (setTempValueRef(list[i + 1], key, src[key].call(src))) {
			iv[e] = 1
			st[e] = 0
		}
		else {
			const s = st[e] < 250 ? ++st[e] : 250
			if (s >= TEMP_BACKOFF_AFTER) {
				const next = s - TEMP_BACKOFF_AFTER + 2
				iv[e] = next < TEMP_BACKOFF_MAX ? next : TEMP_BACKOFF_MAX
			}
		}
	}
}
`
run(REFERENCE_SOURCE, 'reference-original')

// ---------------------------------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------------------------------
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0
    let t = Math.imul(a ^ a >>> 15, 1 | a)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}
const pick = (r, arr) => arr[Math.floor(r() * arr.length)]

function ser(v) {
  if (v === undefined) return { u: 1 }
  if (v === null) return { n: 1 }
  if (typeof v === 'number') return { num: Object.is(v, -0) ? '-0' : String(v) }
  if (typeof v !== 'object') return { [typeof v]: String(v) }
  const base = { frozen: Object.isFrozen(v) }
  if (v instanceof Decimal) return { ...base, d: [v.sign, v.layer, String(v.mag)] }
  if (Array.isArray(v)) return { ...base, a: v.map(ser) }
  return { ...base, ob: v.__ob__ !== undefined, o: Object.keys(v).sort().map(k => [k, ser(v[k])]) }
}

const outcome = (fn, ...args) => { try { return { v: fn(...args) } } catch (e) { return { err: e.constructor.name } } }

// ---------------------------------------------------------------------------------------------------
// 1) hasUpgrade / hasMilestone / hasAchievement
// ---------------------------------------------------------------------------------------------------
class FakeBig { constructor(n) { this.mag = Math.abs(n); this.n = n } toNumber() { return this.n } }
const IDS = [
  0, -0, 1, 5, 11, 33, 101, 1.5, -3, 1e21, 1e-7, NaN, Infinity, -Infinity,
  '0', '5', '11', '011', '11abc', ' 11', '1e3', '1000', '1.5', 'NaN', 'Infinity', '-0', '0x10', '', 'abc', '+5',
  true, false, new FakeBig(11), new FakeBig(5), { toString() { return '11' } }, [11], ['11'], null, undefined,
]
const STORED = [
  [], [11], ['11'], [11, '11'], ['5', '11', '33', '011', '1e3', '11abc'], [0], [-0], ['0'], ['-0'], [NaN], ['NaN'],
  [Infinity, 'Infinity'], [1.5, '1.5'], [1000], ['1000'], [5, '5', 5], ['  11', '+5', '0x10', ''], [101, 33, '1.5', 1e21],
  ['1e21'], [1e-7], ['1e-7'], [-3], ['-3'], [new FakeBig(11)],
]
const PAIRS = [['hasUpgrade', 'upgrades'], ['hasMilestone', 'milestones'], ['hasAchievement', 'achievements']]

function compareAllHas(label) {
  for (const [name, field] of PAIRS) {
    const fnNew = globalThis[name], fnRef = globalThis[name + 'Ref']
    for (const id of IDS) {
      const a = outcome(fnNew, 'L', id), b = outcome(fnRef, 'L', id)
      assert.deepStrictEqual(a, b, `${label}: ${name}("L", ${typeof id === 'object' ? JSON.stringify(id) : String(id)}) over ${field}=${JSON.stringify(player.L[field])}`)
    }
  }
}

test('hasUpgrade/hasMilestone/hasAchievement match the original for every id type and stored shape', () => {
  for (const stored of STORED) {
    for (const deactivated of [false, true]) {
      globalThis.player = { L: { upgrades: stored.slice(), milestones: stored.slice(), achievements: stored.slice() } }
      globalThis.tmp = { L: { deactivated } }
      compareAllHas(`stored=${stored.map(String)} deactivated=${deactivated}`)
    }
  }
})

test('has* stay identical while the owned arrays change (push, replace, pop, in-place edit, deactivate)', () => {
  const r = mulberry32(12345)
  const poolItems = [1, 5, 11, 33, '5', '11', '011', 0, '0', '1e3', 1000, 1.5, NaN, 'NaN', Infinity]
  globalThis.player = { L: { upgrades: [], milestones: [], achievements: [] } }
  globalThis.tmp = { L: { deactivated: false } }
  for (let step = 0; step < 600; step++) {
    const field = pick(r, ['upgrades', 'milestones', 'achievements'])
    const arr = player.L[field]
    const op = Math.floor(r() * 6)
    if (op === 0) arr.push(pick(r, poolItems))
    else if (op === 1) player.L[field] = arr.slice(0, Math.floor(r() * (arr.length + 1)))
    else if (op === 2) arr.pop()
    else if (op === 3 && arr.length > 2) arr[Math.floor(r() * (arr.length - 1))] = pick(r, poolItems) // not the last one: both versions keep the same stale-cache heuristic
    else if (op === 4) tmp.L.deactivated = !tmp.L.deactivated
    else player.L[field] = [pick(r, poolItems)]
    compareAllHas(`step ${step}`)
  }
})

test('ownedSetFor still returns the raw Set of the array', () => {
  const arr = [1, '2', 3]
  const s = ownedSetFor({}, 'L', arr)
  assert.ok(s instanceof Set)
  assert.deepStrictEqual([...s], [1, '2', 3])
})

// ---------------------------------------------------------------------------------------------------
// 2) setTempValue
// ---------------------------------------------------------------------------------------------------
function genValue(seed, depth = 0) {
  const r = mulberry32(seed)
  const kind = Math.floor(r() * (depth >= 2 ? 6 : 9))
  switch (kind) {
    case 0: return pick(r, [0, 1, 2, -1, 3.5, NaN, Infinity])
    case 1: return pick(r, ['', 'a', 'b', '1'])
    case 2: return pick(r, [true, false])
    case 3: return null
    case 4: case 5: return new Decimal(pick(r, [-1, 0, 1]), pick(r, [0, 1, 2]), pick(r, [0, 1, 2.5, 100, NaN]))
    case 6: {
      const o = {}, n = Math.floor(r() * 4)
      for (let i = 0; i < n; i++) o['k' + i] = genValue(Math.floor(r() * 12), depth + 1)
      if (r() < 0.15) Object.defineProperty(o, '__ob__', { value: {}, enumerable: false })
      return o
    }
    case 7: {
      const n = Math.floor(r() * 4), a = []
      for (let i = 0; i < n; i++) a.push(genValue(Math.floor(r() * 12), depth + 1))
      return a
    }
    default: {
      const n = Math.floor(r() * 4), a = []
      for (let i = 0; i < n; i++) a.push(new Decimal(pick(r, [0, 1]), pick(r, [0, 1]), pick(r, [0, 1, 2])))
      return a
    }
  }
}

function setScenario(seed) {
  const r = mulberry32(seed)
  const asArray = r() < 0.15
  const present = r() < 0.85
  const oldSeed = Math.floor(r() * 12), newSeed = Math.floor(r() * 12)
  const mode = Math.floor(r() * 3)
  const obj = asArray ? [] : {}
  const key = asArray ? 2 : 'x'
  let oldRef
  if (present) {
    oldRef = genValue(oldSeed)
    if (r() < 0.1) oldRef = undefined
    obj[key] = oldRef
  }
  const value = mode === 0 && present ? oldRef : mode === 1 ? genValue(oldSeed) : genValue(newSeed)
  return { obj, key, value, oldRef }
}

test('setTempValue matches the original on randomized old/new values', () => {
  const stats = { same: 0, changed: 0 }
  for (let seed = 1; seed <= 40000; seed++) {
    const A = setScenario(seed), B = setScenario(seed)
    globalThis._tempChanged = false
    const retRef = setTempValueRef(A.obj, A.key, A.value)
    const chRef = globalThis._tempChanged
    globalThis._tempChanged = false
    const retNew = setTempValue(B.obj, B.key, B.value)
    const chNew = globalThis._tempChanged
    const describe = x => ({
      obj: ser(x.obj), value: ser(x.value), storedIsValue: x.obj[x.key] === x.value, storedIsOld: x.obj[x.key] === x.oldRef,
    })
    assert.equal(retNew, retRef, `seed ${seed}: return value`)
    assert.equal(chNew, chRef, `seed ${seed}: _tempChanged`)
    assert.deepStrictEqual(describe(B), describe(A), `seed ${seed}: resulting state`)
    if (!retRef) stats.same++
    else stats.changed++
  }
  assert.ok(stats.same > 2000, 'scenarios must cover many unchanged writes, got ' + stats.same)
  assert.ok(stats.changed > 2000, 'scenarios must cover many changed writes, got ' + stats.changed)
})

test('setTempValue: Decimal fast path handles every field difference and non-Decimal values', () => {
  const D = (s, l, m) => new Decimal(s, l, m)
  const cases = [
    [D(1, 0, 5), D(1, 0, 5)], [D(1, 0, 5), D(-1, 0, 5)], [D(1, 0, 5), D(1, 1, 5)], [D(1, 0, 5), D(1, 0, 6)],
    [D(1, 0, NaN), D(1, 0, NaN)], [D(1, 0, 5), 5], [D(1, 0, 5), '5'], [D(1, 0, 5), null], [D(1, 0, 5), undefined],
    [D(1, 0, 5), { sign: 1, layer: 0, mag: 5 }], [5, D(1, 0, 5)], [{ sign: 1, layer: 0, mag: 5 }, D(1, 0, 5)],
    [null, D(1, 0, 5)], [undefined, D(1, 0, 5)], [0, 0], [0, -0], ['a', 'a'], [true, 1], [null, null], [null, undefined],
  ]
  for (const [o, v] of cases) {
    for (const hasKey of [true, false]) {
      const mk = () => { const obj = {}; if (hasKey) obj.x = o; return obj }
      const A = mk(), B = mk()
      const vA = v && typeof v === 'object' ? (v instanceof Decimal ? D(v.sign, v.layer, v.mag) : { ...v }) : v
      const vB = v && typeof v === 'object' ? (v instanceof Decimal ? D(v.sign, v.layer, v.mag) : { ...v }) : v
      globalThis._tempChanged = false
      const rr = setTempValueRef(A, 'x', vA), cr = globalThis._tempChanged
      globalThis._tempChanged = false
      const rn = setTempValue(B, 'x', vB), cn = globalThis._tempChanged
      assert.equal(rn, rr); assert.equal(cn, cr)
      assert.deepStrictEqual(ser(B), ser(A))
    }
  }
})

// ---------------------------------------------------------------------------------------------------
// 3) runAdaptiveList
// ---------------------------------------------------------------------------------------------------
function buildAdaptive(seed) {
  const r = mulberry32(seed)
  const n = 1 + Math.floor(r() * 40)
  const list = [], tmpObjs = [{}, {}, {}], log = []
  for (let e = 0; e < n; e++) {
    const mode = Math.floor(r() * 5), phase = Math.floor(r() * 7)
    const src = {}, key = 'k' + e
    src[key] = function () {
      log.push(e)
      const t = globalThis._tempTick
      switch (mode) {
        case 0: return new Decimal(1, 0, 5)
        case 1: return Math.floor((t + phase) / 7) % 2
        case 2: return new Decimal(1, 0, t + phase)
        case 3: return ((t + phase) % 11) < 5
        default: return 'v' + Math.floor((t + phase) / 13)
      }
    }
    list.push(src, tmpObjs[Math.floor(r() * 3)], key)
  }
  list.iv = new Uint8Array(n)
  list.st = new Uint8Array(n)
  for (let e = 0; e < n; e++) { list.iv[e] = 1 + Math.floor(r() * 4); list.st[e] = Math.floor(r() * 6) }
  if (r() < 0.85) list.meta = Array.from({ length: n }, () => r() < 0.5 ? null : String(pick(r, [11, 12, 13, 21, 22])))
  return { list, tmpObjs, log }
}

test('runAdaptiveList matches the original over many ticks, including upgrades being bought', () => {
  let evaluated = 0, skipped = 0
  for (let seed = 1; seed <= 400; seed++) {
    const r = mulberry32(seed * 7919)
    const A = buildAdaptive(seed), B = buildAdaptive(seed)
    globalThis.player = { adp: { upgrades: [] } }
    const owned = player.adp.upgrades
    for (const id of [11, 12, 13, 21, 22]) if (r() < 0.4) owned.push(r() < 0.5 ? id : String(id))
    const t0 = Math.floor(r() * 1e6)
    for (let t = 0; t < 60; t++) {
      globalThis._tempTick = t0 + t
      if (r() < 0.05) owned.push(pick(r, [11, 12, 13, 21, 22]))
      A.log.length = 0; B.log.length = 0
      runAdaptiveListRef(A.list, 'adp')
      runAdaptiveList(B.list, 'adp')
      assert.deepStrictEqual(B.log, A.log, `seed ${seed} tick ${t}: evaluation order`)
      assert.deepStrictEqual(B.tmpObjs.map(ser), A.tmpObjs.map(ser), `seed ${seed} tick ${t}: tmp values`)
      assert.deepStrictEqual(Array.from(B.list.iv), Array.from(A.list.iv), `seed ${seed} tick ${t}: iv`)
      assert.deepStrictEqual(Array.from(B.list.st), Array.from(A.list.st), `seed ${seed} tick ${t}: st`)
      evaluated += A.log.length
      skipped += A.list.length / 3 - A.log.length
    }
  }
  assert.ok(evaluated > 5000, 'must evaluate many entries, got ' + evaluated)
  assert.ok(skipped > 5000, 'must skip many entries, got ' + skipped)
})

test('constants this optimization relies on are unchanged', () => {
  assert.equal(run('TEMP_BACKOFF_MAX', 'c1'), 4)
  assert.equal(run('TEMP_HIDDEN_MIN_EVERY', 'c2'), 2)
  assert.equal(run('TEMP_UNOWNED_EVERY', 'c3'), 4)
  assert.equal(run('TEMP_BACKOFF_AFTER', 'c4'), 2)
})

// ---------------------------------------------------------------------------------------------------
// 4) Part 3A: constant Decimals hoisted out of hot paths in fatalityCasuals.js and infecterBuyables.js
//
//   The REFERENCE side is NOT a copy: it is the current file text with every hoisted constant put back to the
//   per-call `new Decimal(...)` it replaced (the original code, taken from the .backup-20261123-095242 files).
//   Both versions run in their own vm context with the real break_eternity Decimal and must give
//   bit-identical (sign, layer, mag) results on randomized upgrade / challenge / value scenarios.
//   fatalityDimensions.js was inspected and needed no change; a guard test keeps it free of per-call allocations.
// ---------------------------------------------------------------------------------------------------
const lf = rel => readSrc(rel).replace(/\r\n/g, '\n')

function replaceOnce(src, from, to, label) {
  assert.equal(src.split(from).length - 1, 1, `${label}: expected exactly one match`)
  return src.replace(from, () => to)
}

const P3A_PRELUDE = `
var player = {}, tmp = {}, __owned = {}, __ms = {}, __ch = {}, __seed = 0, __x = null, __B = null, __D = null
const decimalZero = new Decimal(0), decimalOne = new Decimal(1), decimalTen = new Decimal(10)
const BULK_INF = new Decimal('1e1000')
function hasUpgrade(l, id) { return !!(__owned[l] && __owned[l].has(id)) }
function hasMilestone(l, id) { return !!(__ms[l] && __ms[l].has(id)) }
function inChallenge(l, id) { return !!(__ch[l] && __ch[l].has(id)) }
function upgradeEffect(l, id) {
  const h = (Math.imul(__seed | 0, 2654435761) ^ Math.imul(id, 40503) ^ l.length) >>> 0
  return new Decimal(0.25 + (h % 1000) / 137)
}
function sameTempValue(a, b) { return a === b || (a != null && b != null && a.sign === b.sign && a.layer === b.layer && a.mag === b.mag) }
function makePricing() { return { costAt() { return decimalZero } } }
function makePowMemo() { return (b, x) => Decimal.pow(b, x) }
function memoByRef(f) { return f }
function affordStyle() { return {} }
function getBuyableAmount(l, id) { return player[l].buyables[id] }
function __ser(v) { return v !== null && typeof v === 'object' && v.sign !== undefined ? v.sign + '|' + v.layer + '|' + v.mag : String(v) }
function __collect() {
  const out = []
  for (const id of [11, 12, 13, 21, 22, 23]) out.push(__B[id].base())
  out.push(__B[31].exp(), __B[31].scalebase())
  out.push(__D[41].base(), __D[41].scalebase(), __D[42].base(), __D[42].scalebase())
  out.push(makeCasualRepInterval().scale(), selfBoosterBase(), selfBoosterSoftStart(), makeVirusExponent().base())
  out.push(selfBoosterPricing.costAt(__x))
  return out.map(__ser).join(';')
}
`

const BE_SRC = readSrc('js/technical/break_eternity.js')
const IN_HOISTED = { '4': '4', '1_4': '1.4', '1_05': '1.05', '0_002': '0.002', '0_0005': '0.0005', '1_5': '1.5', '1_25': '1.25', '1_002': '1.002', '1_2': '1.2' }

// current file text -> the original (per-call allocation) text
function casualsOriginal(src) {
  let s = src
  s = replaceOnce(s, 'upgradeEffect("f", 184) : CAS_BASE_DEFAULT\n            return Decimal.pow(base, lc.sub',
    'upgradeEffect("f", 184) : new Decimal(1.2)\n            return Decimal.pow(base, lc.sub', 'casuals scale')
  s = replaceOnce(s, 'const b = SELF_BOOSTER_BASE', 'const b = new Decimal(1e6)', 'selfBoosterBase')
  s = replaceOnce(s, 'let base = VIRUS_EXP_BASE', 'let base = new Decimal(0.15)', 'virus exponent base')
  s = replaceOnce(s,
    'const selfBoosterSoftStart = () =>\n    SELF_BOOSTER_SOFT_START[(hasUpgrade("in", 34) ? 1 : 0) | (hasUpgrade("in", 56) ? 2 : 0)]',
    'const selfBoosterSoftStart = () => {\n    let s = 100\n    if (hasUpgrade("in", 34)) s += 400\n    if (hasUpgrade("in", 56)) s += 1000\n    return new Decimal(s)\n}', 'selfBoosterSoftStart')
  return s
}
function infecterOriginal(src) {
  let n = 0
  let s = src.replace(/(let (?:base|s|exp) = )IN_D_([0-9_]+)\b/g, (m, pre, k) => {
    assert.ok(k in IN_HOISTED, 'unknown hoisted constant IN_D_' + k)
    n++
    return pre + 'new Decimal(' + IN_HOISTED[k] + ')'
  })
  assert.equal(n, 10, 'infecterBuyables.js: expected 10 hoisted constant uses')
  s = replaceOnce(s,
    'const in31Scale = () =>\n    IN_31_SCALES[(hasUpgrade("in", 246) ? 1 : 0) | (hasUpgrade("in", 255) ? 2 : 0) | (hasUpgrade("in", 296) ? 4 : 0)]',
    'const in31Scale = () => {\n    let s = 3.1\n    if (hasUpgrade("in", 246)) s -= 0.5\n    if (hasUpgrade("in", 255)) s -= 1\n    if (hasUpgrade("in", 296)) s -= 0.35\n    return new Decimal(s)\n}', 'in31Scale')
  return s
}

function loadP3aCtx(casualsSrc, infecterSrc) {
  const ctx = vm.createContext({ console })
  ctx.self = ctx; ctx.window = ctx
  vm.runInContext(BE_SRC, ctx, { filename: 'break_eternity.js' })
  assert.equal(typeof ctx.Decimal, 'function', 'break_eternity did not define Decimal in the test context')
  vm.runInContext(P3A_PRELUDE, ctx, { filename: 'p3a-prelude' })
  vm.runInContext(lf('js/buyables.js'), ctx, { filename: 'js/buyables.js' })
  vm.runInContext(casualsSrc, ctx, { filename: 'js/fatality/fatalityCasuals.js' })
  vm.runInContext(infecterSrc, ctx, { filename: 'js/infecters/infecterBuyables.js' })
  ctx.__B = vm.runInContext('infecterBuyables()', ctx)
  ctx.__D = vm.runInContext('inDiseaseBuyables()', ctx)
  return ctx
}

const CASUALS_NOW = lf('js/fatality/fatalityCasuals.js'), INFECTER_NOW = lf('js/infecters/infecterBuyables.js')
const ctxNew = loadP3aCtx(CASUALS_NOW, INFECTER_NOW)
const ctxRef = loadP3aCtx(casualsOriginal(CASUALS_NOW), infecterOriginal(INFECTER_NOW))

const P3A_IN_IDS = [34, 41, 45, 51, 53, 56, 62, 63, 65, 72, 75, 105, 114, 115, 134, 136, 166, 185, 226, 231, 236, 246, 255, 293, 296, 314, 345, 346, 373, 382]

function genP3aScenario(seed) {
  const r = mulberry32(seed)
  const own = ids => ids.filter(() => r() < 0.5)
  return {
    inOwned: own(P3A_IN_IDS), fOwned: own([184, 187]), ct32: r() < 0.3,
    seed: Math.floor(r() * 1e6), x: Math.floor(r() * 200), int: 1 + Math.floor(r() * 30),
    casualsExp: pick(r, [null, 0, 0.5, 5, 40, 150, 400, 1000]),
    effs: [0, 1, 2, 3, 4].map(() => 0.001 + r() * 5),
  }
}

function applyP3a(ctx, sc) {
  const D = ctx.Decimal
  ctx.__seed = sc.seed
  ctx.__owned = { in: new Set(sc.inOwned), f: new Set(sc.fOwned) }
  ctx.__ms = {}
  ctx.__ch = { ct: new Set(sc.ct32 ? [32] : []) }
  ctx.__x = new D(sc.x)
  ctx.player = {
    in: {}, ct: {}, Uu: { upgrades: [] }, Us: { severity: new D(0) },
    f: { casuals: sc.casualsExp === null ? new D(0) : D.pow(10, sc.casualsExp), buyables: {} },
  }
  ctx.tmp = {
    f: { int: new D(sc.int) },
    in: { buyables: { 21: { effect: new D(sc.effs[0]) }, 22: { effect: new D(sc.effs[1]) }, 23: { effect: new D(sc.effs[2]) }, 42: { effect: new D(sc.effs[3]) } }, mueff: { e5: new D(sc.effs[4]) } },
  }
}

const collectP3a = (ctx, sc) => { applyP3a(ctx, sc); return vm.runInContext('__collect()', ctx) }

test('Part 3A: hoisted constants give bit-identical results on randomized upgrade/challenge scenarios', () => {
  for (let seed = 1; seed <= 3000; seed++) {
    const sc = genP3aScenario(seed)
    assert.equal(collectP3a(ctxNew, sc), collectP3a(ctxRef, sc), `seed ${seed}: ${JSON.stringify(sc)}`)
  }
})

test('Part 3A: all 8 combinations of upgrades 246/255/296 give the exact same INB31 scale as the original float arithmetic', () => {
  for (let c = 0; c < 8; c++) {
    const sc = { ...genP3aScenario(99), ct32: false, inOwned: [246, 255, 296].filter((_, i) => c & (1 << i)) }
    assert.equal(collectP3a(ctxNew, sc), collectP3a(ctxRef, sc), `combo ${c}`)
    const scale = (ctx) => vm.runInContext('__ser(__B[31].scalebase())', ctx)
    assert.equal(scale(ctxNew), scale(ctxRef), `combo ${c}: scale`)
  }
})

test('Part 3A: self booster soft start matches for all 4 combinations of upgrades e34 / e56', () => {
  for (let c = 0; c < 4; c++) {
    const sc = { ...genP3aScenario(7), ct32: false, inOwned: [34, 56].filter((_, i) => c & (1 << i)) }
    applyP3a(ctxNew, sc); applyP3a(ctxRef, sc)
    const soft = (ctx) => vm.runInContext('__ser(selfBoosterSoftStart())', ctx)
    assert.equal(soft(ctxNew), soft(ctxRef), `combo ${c}`)
    assert.equal(soft(ctxNew), '1|0|' + [100, 500, 1100, 1500][c])
  }
})

test('Part 3A: shared constants are never mutated by the code that reads them', () => {
  for (let seed = 1; seed <= 500; seed++) collectP3a(ctxNew, genP3aScenario(seed))
  const dump = (names) => Array.from(vm.runInContext('[' + names.map(n => '__ser(' + n + ')').join(',') + ']', ctxNew)) // Array.from: vm-realm arrays have a different prototype
  assert.deepStrictEqual(dump(['IN_D_4', 'IN_D_1_4', 'IN_D_1_05', 'IN_D_0_002', 'IN_D_0_0005', 'IN_D_1_5', 'IN_D_1_25', 'IN_D_1_002', 'IN_D_1_2', 'SELF_BOOSTER_BASE', 'VIRUS_EXP_BASE', 'CAS_BASE_DEFAULT']),
    [4, 1.4, 1.05, 0.002, 0.0005, 1.5, 1.25, 1.002, 1.2, 1e6, 0.15, 1.2].map(v => ctxNew.__ser(new ctxNew.Decimal(v))))
  assert.deepStrictEqual(dump(['SELF_BOOSTER_SOFT_START[0]', 'SELF_BOOSTER_SOFT_START[1]', 'SELF_BOOSTER_SOFT_START[2]', 'SELF_BOOSTER_SOFT_START[3]']),
    [100, 500, 1100, 1500].map(v => ctxNew.__ser(new ctxNew.Decimal(v))))
  assert.equal(vm.runInContext('Object.isFrozen(IN_31_SCALES) && Object.isFrozen(SELF_BOOSTER_SOFT_START)', ctxNew), true)
})

test('Part 3A: hot paths no longer allocate constant Decimals (and fatalityDimensions.js has none per call)', () => {
  assert.equal((INFECTER_NOW.match(/(?:let|const) (?:base|s|exp) = new Decimal\(/g) || []).length, 0, 'infecterBuyables.js still builds a constant Decimal per call')
  assert.ok(!/new Decimal\(1\.2\)\n\s+return Decimal\.pow\(base, lc\.sub/.test(CASUALS_NOW), 'casual interval scale still allocates')
  assert.ok(!/const b = new Decimal\(1e6\)/.test(CASUALS_NOW) && !/let base = new Decimal\(0\.15\)/.test(CASUALS_NOW))
  // fatalityDimensions.js: the only `new Decimal(` is the cost start, built once per dimension at construction time
  const dims = lf('js/fatality/fatalityDimensions.js')
  assert.equal((dims.match(/new Decimal\(/g) || []).length, 1)
  assert.ok(dims.includes('const start = new Decimal(c.start)'))
})

// ---------------------------------------------------------------------------------------------------
// 5) Part 3B: js/layers.js  (f / in / s layer members that had constant Decimals hoisted)
//
//   Every target function is cut out of layers.js (brace matching) and run next to its ORIGINAL form:
//     - hoisted constants put back to the `new Decimal(...)` they replaced (parsed from the Part 3B constants block), and
//     - for the members whose structure also changed (s recoveryGain / recoveryEff / challenge goals) the original text below.
//   Both versions run in one vm context with the real break_eternity Decimal on the same seeded states and must
//   return bit-identical results (or throw the same error). layers.js itself is never executed as a whole.
// ---------------------------------------------------------------------------------------------------
const LAYERS_SRC = lf('js/layers.js')

function layerSection(src, id) {
  const start = src.indexOf('addLayer("' + id + '", {')
  assert.ok(start >= 0, 'layer ' + id + ' not found')
  const next = src.indexOf('\naddLayer(', start + 10)
  return src.slice(start, next < 0 ? src.length : next)
}

// the member that starts at the n-th occurrence of `marker` (which ends with the opening brace), brace-matched,
// skipping strings and comments
function memberBlock(section, marker, n) {
  let from = -1
  for (let i = 0; i <= n; i++) {
    from = section.indexOf(marker, from + 1)
    if (from < 0) return null
  }
  let depth = 0, i = from + marker.length - 1
  assert.equal(section[i], '{')
  for (; i < section.length; i++) {
    const ch = section[i]
    if (ch === '"' || ch === "'" || ch === '`') {
      i++
      while (section[i] !== ch) { if (section[i] === '\\') i++; i++ }
      continue
    }
    if (ch === '/' && section[i + 1] === '/') { while (section[i] !== '\n') i++; continue }
    if (ch === '/' && section[i + 1] === '*') { i = section.indexOf('*/', i + 2) + 1; continue }
    if (ch === '{') depth++
    else if (ch === '}') { depth--; if (depth === 0) break }
  }
  return section.slice(from, i + 1).replace(/^\n/, '')
}

const LB_START = LAYERS_SRC.indexOf('// ---------- Part 3B: constant Decimals')
const LB_END = LAYERS_SRC.indexOf('\naddLayer("v"', LB_START)
assert.ok(LB_START >= 0 && LB_END > LB_START, 'Part 3B constants block not found in js/layers.js')
const LB_BLOCK = LAYERS_SRC.slice(LB_START, LB_END)
const LB_EXPR = {}
for (const m of LB_BLOCK.matchAll(/(LB_[A-Z0-9_]+) = (new Decimal\([^)]*\))/g)) LB_EXPR[m[1]] = m[2]
const revertLb = (text) => text.replace(/\bLB_[A-Z0-9_]+\b/g, (name) => {
  assert.ok(name in LB_EXPR, 'unknown constant ' + name)
  return LB_EXPR[name]
})

const S_GOALS = {
  11: ['e78e3', 'e107500', 'e285000', 'e3e6', 'e884e4'],
  12: ['e5640', 'e13600', 'e86400', 'e151000', 'e321500'],
  21: ['e7310', 'e33900', 'e44480', 'e63800', 'e87700'],
  22: ['e990', 'e2100', 'e4640', 'e5730', 'e12590'],
}
const sGoalOriginal = (id) => 'goal() {\n' +
  S_GOALS[id].map((g, i) => 'if (challengeCompletions("s", ' + id + ') == ' + i + ') return new Decimal("' + g + '");').join('\n') + '\n}'

const P3B_ORIGINAL = {
  's:recoveryGain:0': `recoveryGain() {
        let s = player.s.severity
        let recov = (s.add(10).max(10)).log2().div(1024).pow(40)
        let r = player.s.recoveries.add(1).max(1)
        let exp = s.log10().sub(999).pow(0.3).mul(r.log10().pow(0.1))
        let exp2 = s.log10().div(3e6).add(0.95)
        if (s.gte("ee3")) recov = recov.pow(exp)
        if (s.gte("e15e4")) recov = recov.dilate(exp2)
        if (hasUpgrade("d", 42)) recov = decimalZero
        return recov
    }`,
  's:recoveryEff:0': `recoveryEff() {
        let s = player.s.severity
        let recov = player.s.recoveries.add(1).log10().add(1).pow(40)
        let exp = s.log10().sub(999).pow(0.15).mul(recov.log10().pow(0.2))
        let exp2 = s.log10().sub(4999).pow(0.02)
        let exp3 = s.log10().div(1.5e6).add(0.9)
        if (s.gte("ee3")) recov = recov.pow(exp)
        if (s.gte("e2e3")) recov = recov.pow(s.log10().sub(1999).pow(0.12))
        if (s.gte("e5e3")) recov = recov.log10().pow(exp2).pow10()
        if (s.gte("e15e4")) recov = recov.log10().pow(exp3).pow10()
        if (hasUpgrade("d", 31)) recov = recov.pow(upgradeEffect("d", 31))
        if (hasUpgrade("d", 32)) recov = recov.pow(upgradeEffect("d", 32))
        if (hasChallenge("s", 22)) recov = recov.pow(challengeEffect("s", 22))
        if (hasUpgrade("s", 53)) recov = recov.dilate(upgradeEffect("s", 53))
        if (hasUpgrade("s", 54)) recov = recov.dilate(upgradeEffect("s", 54))
        if (hasUpgrade("d", 42)) recov = decimalOne
        return recov
    }`,
  's:goal:0': sGoalOriginal(11), 's:goal:1': sGoalOriginal(12), 's:goal:2': sGoalOriginal(21), 's:goal:3': sGoalOriginal(22),
}

const P3B_TARGETS = []
const addTarget = (layer, name, indent, n) => P3B_TARGETS.push({
  layer, name, n, key: layer + ':' + name + ':' + n, marker: '\n' + ' '.repeat(indent) + name + '() {',
})
for (const name of ['getResetGain', 'effect', 'fPowerEff', 'cPowerEff', 'casVirGain', 'int', 'multPerCD', 'DimScaling']) addTarget('f', name, 4, 0)
for (let n = 0; n < 12; n++) addTarget('f', 'goal', 12, n)
for (const name of ['effectBase', 'infPowerEff', 'infDiseaseEff', 'infDiseaseGain', 'immunity']) addTarget('in', name, 4, 0)
for (const name of ['effect', 'sevEffect', 'recoveryGain', 'recoveryEff']) addTarget('s', name, 4, 0)
addTarget('s', 'base', 12, 0)          // SU33 base
addTarget('s', 'rewardEffect', 12, 0)  // 'Asymptomatic' reward
for (let n = 0; n < 4; n++) addTarget('s', 'goal', 12, n)

const P3B_PRELUDE = `
var __seed = 0, __cc = null, __idx = [0, 0, 0, 0, 0, 0, 0, 0], player = {}
const decimalZero = new Decimal(0), decimalOne = new Decimal(1), decimalTwo = new Decimal(2), decimalTen = new Decimal(10)
function __h() {
  let h = (__seed ^ 0x9e3779b9) >>> 0
  for (let a = 0; a < arguments.length; a++) { const s = String(arguments[a]); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0 }
  return h
}
function __flag(k, l, id) { return __h(k, l, id) % 100 < 45 }
function hasUpgrade(l, id) { return __flag('u', l, id) }
function hasChallenge(l, id) { return __flag('c', l, id) }
function inChallenge(l, id) { return __flag('i', l, id) }
function hasMilestone(l, id) { return __flag('m', l, id) }
function hasAchievement(l, id) { return __flag('a', l, id) }
function __dec() {
  const h = __h.apply(null, arguments)
  const d = new Decimal(0.3 + (h % 5000) / 700)
  d[0] = new Decimal(0.5 + ((h >>> 5) % 300) / 100)
  d[1] = new Decimal(0.5 + ((h >>> 9) % 300) / 100)
  return d
}
function upgradeEffect(l, id) { return __dec('ue', l, id) }
function challengeEffect(l, id) { return __dec('ce', l, id) }
function buyableEffect(l, id) { return __dec('be', l, id) }
function milestoneEffect(l, id) { return __dec('me', l, id) }
function challengeCompletions(l, id) { return __cc !== null ? __cc : __h('cc', l, id) % 7 }
function __mk(path) {
  return new Proxy({}, { get(_, k) {
    if (typeof k === 'symbol') return undefined
    k = String(k)
    const p = path + '.' + k
    if (k === 'baseAmount') return Decimal.pow(10, __h('ba', p) % 40000)
    if (k === 'requires') return Decimal.pow(10, 10000 + __h('rq', p) % 2000)
    if (k === 'exponent' || k === 'gainExp' || k === 'gainMult' || k === 'gainExp2' || k === 'gainDil' || k === 'effect' || k === 'rewardEffect') return __dec('tmp', p)
    return __mk(p)
  } })
}
var tmp = __mk('tmp')
const __V = ['0', '1', '2.5', '1e10', '1e100', '1e300', 'e999', 'e1000', 'e1500', 'e2000', 'e2500', 'e5000', 'e5100', 'e100000', 'e150000', 'e200000',
  'e326', 'e327', 'e330', 'ee3', 'ee4', 'ee5', 'ee6', 'ee8', 'ee9', 'ee12', 'ee20', 'ee25', 'ee26', 'ee30', 'ee66', 'ee70', 'e5e10', 'eee3', 'eee4', 'eee25', 'eee30']
function __setState() {
  const V = (i) => new Decimal(__V[__idx[i] % __V.length])
  player = { f: { best: V(0), fPower: V(1), cPower: V(2), casualty: V(3) }, in: { infPower: V(4), infDisease: V(5) }, s: { severity: V(6), recoveries: V(7) } }
}
function __ser(v) {
  if (v === undefined) return 'undef'
  if (v === null) return 'null'
  if (Array.isArray(v)) return '[' + v.map(__ser).join(',') + ']'
  if (typeof v === 'object' && v.sign !== undefined) return v.sign + '|' + v.layer + '|' + v.mag
  return typeof v + ':' + String(v)
}
function __run(f) { try { return __ser(f()) } catch (e) { return 'ERR:' + e.name } }
`

function loadP3bCtx() {
  const ctx = vm.createContext({ console })
  ctx.self = ctx; ctx.window = ctx
  vm.runInContext(BE_SRC, ctx, { filename: 'break_eternity.js' })
  vm.runInContext(P3B_PRELUDE, ctx, { filename: 'p3b-prelude' })
  vm.runInContext(LB_BLOCK, ctx, { filename: 'js/layers.js#Part3B-constants' })
  return ctx
}
const ctxB = loadP3bCtx()

test('Part 3B: layers.js hoisted constants / cached logs give bit-identical results to the original code', () => {
  assert.ok(Object.keys(LB_EXPR).length >= 50, 'constants block parse found only ' + Object.keys(LB_EXPR).length)
  const sections = { f: layerSection(LAYERS_SRC, 'f'), in: layerSection(LAYERS_SRC, 'in'), s: layerSection(LAYERS_SRC, 's') }
  assert.equal(memberBlock(sections.f, '\n            goal() {', 12), null, 'f layer should have exactly 12 challenge goals')
  assert.equal(memberBlock(sections.s, '\n            goal() {', 4), null, 's layer should have exactly 4 challenge goals')
  for (const t of P3B_TARGETS) {
    const cur = memberBlock(sections[t.layer], t.marker, t.n)
    assert.ok(cur, t.key + ': member not found')
    const ref = P3B_ORIGINAL[t.key] !== undefined ? P3B_ORIGINAL[t.key] : revertLb(cur)
    assert.ok(!ref.includes('LB_'), t.key + ': reference still uses a hoisted constant')
    const fnNew = vm.runInContext('({' + cur + '})', ctxB)[t.name]
    const fnRef = vm.runInContext('({' + ref + '})', ctxB)[t.name]
    const seen = new Set()
    for (let seed = 1; seed <= 400; seed++) {
      const r = mulberry32(seed * 131 + t.key.length)
      ctxB.__seed = seed * 7919 + t.key.length
      ctxB.__idx = Array.from({ length: 8 }, () => Math.floor(r() * 1000))
      ctxB.__cc = (t.name === 'goal' || t.name === 'rewardEffect') ? Math.floor(r() * 7) : null
      vm.runInContext('__setState()', ctxB)
      const a = ctxB.__run(fnNew), b = ctxB.__run(fnRef)
      assert.equal(a, b, t.key + ' seed ' + seed)
      seen.add(a)
    }
    assert.ok([...seen].some((x) => !x.startsWith('ERR:')), t.key + ': every scenario threw, the stubs are not exercising it')
  }
})

test('Part 3B: every hoisted constant still equals the expression it replaced, after all those calls', () => {
  for (const name of Object.keys(LB_EXPR)) {
    assert.equal(vm.runInContext('__ser(' + name + ') === __ser(' + LB_EXPR[name] + ')', ctxB), true, name)
  }
})

test('Part 3B: no per-call constant Decimals left in the targeted f / in / s members', () => {
  const f = layerSection(LAYERS_SRC, 'f'), inn = layerSection(LAYERS_SRC, 'in'), s = layerSection(LAYERS_SRC, 's')
  assert.ok(!/goal\(\) \{\n\s+return new Decimal\(/.test(f), 'f challenge goals still allocate')
  assert.ok(!/\) return new Decimal\("e/.test(s), 's challenge goals still allocate')
  for (const lit of ['new Decimal(8)', 'new Decimal(1e3)', 'new Decimal(1000)']) assert.ok(!inn.includes(lit), 'in layer still has ' + lit)
  for (const lit of ['new Decimal(15)', 'new Decimal(0.6)', 'new Decimal(0.8)', 'new Decimal(50)', 'new Decimal(308)', 'new Decimal(5)']) assert.ok(!f.includes(lit), 'f layer still has ' + lit)
  for (const lit of ['new Decimal(6)', 'new Decimal(0.0002)', 'new Decimal(0.3)']) assert.ok(!s.includes(lit), 's layer still has ' + lit)
})
