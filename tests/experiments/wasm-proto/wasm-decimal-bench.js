// node --expose-gc tests/experiments/wasm-proto/wasm-decimal-bench.js
// Browser smoke test: load after break_eternity.js. CPU timing requires Node.
(() => {
  "use strict";
  const node = typeof process !== "undefined" && process.versions?.node;
  const Decimal = node ? require("../../../js/technical/break_eternity.js") : globalThis.Decimal;
  const N = 2000, stride = 24, batchBytes = N * stride;
  const factor = 1.125, limit = 9e15, segment = 8;
  const warmup = 3000, ticks = 4000, windows = 5;

  // Small binary encoder. All indices and vector counts here fit one byte.
  function uint(n) {
    return n < 128 ? [n] : [(n & 127) | 128, ...uint(n >>> 7)];
  }
  const sized = bytes => [...uint(bytes.length), ...bytes];
  const section = (id, ...parts) => [id, ...sized(parts.flat(Infinity))];
  const name = s => sized([...new TextEncoder().encode(s)]);
  const get = i => [0x20, i];
  const set = (i, expr) => [expr, 0x21, i];
  const call = (i, ...args) => [args, 0x10, i];
  const iff = (test, yes, no) => [test, 4, 0x40, yes, no ? [5, no] : [], 11];
  const ret = (...values) => [values, 15];
  const triple = i => [get(i), get(i + 1), get(i + 2)];
  const assign = (i, expr) => [expr, set(i + 2, []), set(i + 1, []), set(i, [])];
  function f(n) {
    const bytes = new Uint8Array(8);
    new DataView(bytes.buffer).setFloat64(0, n, true);
    return [0x44, ...bytes];
  }
  const binary = op => (a, b) => [a, b, op];
  const eq = binary(0x61), lt = binary(0x63), gt = binary(0x64), ge = binary(0x66);
  const and = binary(0x71), or = binary(0x72);
  const plus = binary(0xa0), minus = binary(0xa1), times = binary(0xa2);
  const abs = x => [x, 0x99], neg = x => [x, 0x9a];
  const choose = (test, a, b) => [a, b, test, 0x1b];
  const zero = f(0), one = f(1), zeros = [zero, zero, zero];
  const log = x => call(0, x), pow10 = x => call(1, f(10), x);
  const norm = (...args) => call(2, ...args);
  const sign = x => choose(lt(x, zero), f(-1), one);

  // Finite inputs with integer layers >= 0. Return three f64s on the stack.
  function normalize() {
    const [s, l, m] = triple(0);
    return [
      iff(or(eq(s, zero), and(eq(l, zero), eq(m, zero))), ret(zeros)),
      iff(eq(l, zero), [
        iff(lt(m, zero), [set(0, neg(s)), set(2, neg(m))]),
        iff(lt(m, f(1 / limit)), [set(1, one), set(2, log(m))])
      ]),
      3, 0x40, // loop
        iff(ge(abs(m), f(limit)), [
          set(1, plus(l, one)), set(2, times(sign(m), log(abs(m)))), 12, 1
        ]),
        iff(and(gt(l, zero), lt(abs(m), f(Math.log10(limit)))), [
          set(1, minus(l, one)),
          iff(eq(l, zero), set(2, pow10(m)), set(2, times(sign(m), pow10(abs(m))))),
          12, 1
        ]),
      11, triple(0)
    ];
  }

  function add() {
    const [s, l, m] = triple(0), [t, k, n] = triple(3);
    const a = get(6), b = get(7), v = get(8);
    return [
      iff(eq(s, zero), ret(triple(3))),
      iff(eq(t, zero), ret(triple(0))),
      iff(and(eq(l, zero), eq(k, zero)), [
        set(8, plus(times(s, m), times(t, n))),
        ret(norm(sign(v), zero, abs(v)))
      ]),
      iff(and(eq(s, neg(t)), and(eq(l, k), eq(m, n))), ret(zeros)),
      // Order by signed layer, then magnitude. Reverse arguments at most once.
      set(6, times(sign(m), l)), set(7, times(sign(n), k)),
      iff(or(lt(a, b), and(eq(a, b), lt(m, n))), ret(call(3, triple(3), triple(0)))),
      iff(or(or(ge(l, f(2)), ge(k, f(2))), ge(minus(a, b), f(2))), ret(triple(0))),
      set(6, m), // preserve original magnitude for dominance
      iff(eq(l, zero), set(2, log(m))),
      iff(eq(k, zero), set(5, log(n))),
      iff(gt(abs(minus(m, n)), f(17)), ret(s, l, a)),
      set(8, plus(t, times(s, pow10(minus(m, n))))),
      iff(eq(v, zero), ret(zeros)),
      norm(sign(v), one, plus(n, log(abs(v))))
    ];
  }

  // Specialize multiplyInto for a positive, normal layer-0 numeric operand.
  function multiply() {
    const [s, l, m] = triple(0);
    return [
      iff(or(eq(s, zero), ge(l, f(2))), ret(triple(0))),
      iff(eq(l, zero), [
        iff(ge(times(m, f(factor)), f(0.1)), ret(norm(s, zero, times(m, f(factor))))),
        set(2, log(m))
      ]),
      norm(s, one, plus(m, f(Math.log10(factor))))
    ];
  }

  function batch() {
    const p = get(0), left = get(1);
    const load = offset => [p, 0x2b, 3, offset];
    return [
      3, 0x40,
        iff([left, 0x45], [assign(2, zeros), set(1, [0x41, segment])]),
        assign(2, call(4, call(3, triple(2), norm(load(0), load(8), load(16))))),
        ...triple(2).map((value, i) => [p, value, 0x39, 3, uint(batchBytes + i * 8)]),
        set(1, [left, 0x41, 1, 0x6b]),
        set(0, [p, 0x41, stride, 0x6a]),
        p, 0x41, uint(batchBytes), 0x49, 0x0d, 0,
      11
    ];
  }

  function kernel(memory, shared) {
    const doubles = n => [n, ...Array(n).fill(0x7c)];
    const type = (params, results) => [0x60, doubles(params), doubles(results)];
    const body = (locals, code) => sized([locals, code, 11].flat(Infinity));
    const bytes = new Uint8Array([
      0, 97, 115, 109, 1, 0, 0, 0,
      section(1, 5, type(1, 1), type(2, 1), type(3, 3), type(6, 3), type(0, 0)),
      section(2, 3, name("env"), name("log10"), 0, 0, name("env"), name("pow"), 0, 1,
        name("env"), name("memory"), 2, shared ? 3 : 1, 2, 2),
      section(3, 4, 2, 3, 2, 4),
      section(7, 1, name("tick"), 0, 5),
      section(10, 4, body([0], normalize()), body([1, 3, 0x7c], add()),
        body([0], multiply()), body([2, 2, 0x7f, 3, 0x7c], batch()))
    ].flat(Infinity));
    return new WebAssembly.Instance(new WebAssembly.Module(bytes), {
      env: { memory, log10: Math.log10, pow: Math.pow }
    }).exports.tick;
  }

  const shared = typeof SharedArrayBuffer !== "undefined";
  const memory = new WebAssembly.Memory({ initial: 2, maximum: 2, shared });
  const input = new Float64Array(memory.buffer, 0, 3 * N);
  const wasm = new Float64Array(memory.buffer, batchBytes, 3 * N);
  const js = new Float64Array(3 * N);
  const wasmTick = kernel(memory, shared);

  // Each row starts a fresh accumulator. Vary ordinary values across rows.
  const rows = [
    [[0,0,0], [1,0,2], [-1,0,2.25], [1,0,-4], [-1,0,0], [1,0,0.01], [1,0,3], [-1,0,7]],
    [[1,0,1e308], [-1,1,308], [1,1,307], [1,1,290], [-1,1,100], [1,2,20], [-1,2,20], [1,3,25]],
    [[-1,2,-22], [1,1,-30], [1,1,-31], [-1,0,1e-15], [1,0,1], [1,1,-50], [1,1,16], [-1,0,1e15]],
    [[1,0,limit], [1,1,limit], [-1,2,22], [-1,3,20], [1,3,20], [1,2,1], [-1,1,3], [1,0,limit-1]],
    [[1,0,Number.MIN_VALUE], [1,0,1/limit], [1,1,-16], [1,0,1e-8], [1,0,0.01], [-1,1,16], [1,1,17], [1,1,34]]
  ];
  for (let i = 0; i < N; i++) {
    const row = rows[(i / segment | 0) % 10];
    input.set(row ? row[i % segment] : [i % 3 ? 1 : -1, 0, (i * 7919 % 997 + 1) / 13], i * 3);
  }

  const scratch = new Decimal();
  const initial = new Decimal(0);
  function jsTick() {
    let acc = initial;
    for (let i = 0; i < N; i++) {
      if (i % segment === 0) acc = initial;
      const p = i * 3;
      scratch.sign = input[p];
      scratch.layer = input[p + 1];
      scratch.mag = input[p + 2];
      acc = acc.add(scratch.normalize()).mul(factor);
      js[p] = acc.sign;
      js[p + 1] = acc.layer;
      js[p + 2] = acc.mag;
    }
  }

  const bits = array => new BigUint64Array(array.buffer, array.byteOffset, array.length);
  const expected = bits(js), actual = bits(wasm);
  let parity = true;
  function compare() {
    for (let i = 0; i < expected.length; i++) {
      if (expected[i] !== actual[i]) {
        if (parity) console.error("Mismatch at triple", Math.floor(i / 3),
          ["sign", "layer", "mag"][i % 3], "JS", js[i], expected[i], "Wasm", wasm[i], actual[i]);
        parity = false;
        return;
      }
    }
  }
  jsTick();
  wasmTick();
  compare();
  console.log("Initial bit parity across %d triples: %s", N, parity ? "100%" : "FAIL");
  if (!node || !globalThis.gc) {
    if (!parity) console.error("NOT JUSTIFIED FOR PRODUCTION");
    if (node) throw new Error("Run Node with --expose-gc");
    return;
  }

  function measure(tick) {
    globalThis.gc();
    const start = process.cpuUsage();
    for (let i = 0; i < ticks; i++) tick();
    const elapsed = process.cpuUsage(start);
    return (elapsed.user + elapsed.system) / 1000 / ticks;
  }
  const samples = [[], []], arms = [jsTick, wasmTick];
  console.log(process.version, process.platform, process.arch, { warmup, windows, ticks, shared });
  for (let i = 0; i < warmup; i++) {
    jsTick();
    wasmTick();
  }
  compare();
  for (let w = 0; w < windows; w++) {
    for (const arm of [w % 2, 1 - w % 2]) {
      samples[arm].push(measure(arms[arm]));
      compare();
    }
  }
  const medians = samples.map(values => [...values].sort((a, b) => a - b)[2]);
  const table = {};
  for (let i = 0; i <= windows; i++) {
    const [baseline, batch] = i === windows ? medians : samples.map(values => values[i]);
    table[i === windows ? "Median" : i + 1] = {
      "JS CPU ms/tick": baseline.toFixed(6), "Wasm CPU ms/tick": batch.toFixed(6)
    };
  }
  console.table(table);
  console.log("Bit parity:", parity ? "100%" : "FAIL");
  if (!parity || medians[1] >= medians[0]) {
    console.log("NOT JUSTIFIED FOR PRODUCTION");
    process.exitCode = 1;
  } else {
    console.log("PASS (isolated kernel only)");
  }
})();
