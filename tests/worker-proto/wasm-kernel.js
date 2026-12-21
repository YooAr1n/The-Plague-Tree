// Worker-only specialization of makePricing().bulk for free Casualty Dimensions.
// Neither the module nor its memory imports any host callbacks.
;(function (PT) {
  'use strict'
  if (typeof PT.boot !== 'function' || typeof WebAssembly === 'undefined') return

  // Persistent rows of four f64s: bought.mag (Infinity if inactive), log10(k),
  // log10(1/k), new bought.mag (0 if unaffordable). Layer 1 counts, layer 2 funds.
  // In this range floor and +/-1 preserve every bit. The bounded price
  // corrections in bulk therefore cannot change n. Even the largest start
  // (1e1800) is >17 significant digits below the smallest price in log space.
  const code = [
    1, 1, 0x7f,                        // local 1: byte offset, initially zero
    0x03, 0x40,                        // loop
      0x20, 1,                         // output address
      0x20, 1, 0x2b, 3, 0,             // bought
      0x20, 0, 0x20, 1, 0x2b, 3, 16,  // funds, log10(1/k)
      0xa0, 0xa5,                      // max(bought, funds + log10(1/k))
      0x44, 0, 0, 0, 0, 0, 0, 0, 0,   // otherwise zero
      0x20, 1, 0x2b, 3, 0,
      0x20, 1, 0x2b, 3, 8, 0xa0,      // price.mag = bought + log10(k)
      0x20, 0, 0x65,                   // price <= funds
      0x1b, 0x39, 3, 24,               // select, store
      0x20, 1, 0x41, 32, 0x6a, 0x22, 1,
      0x41, 0x80, 2, 0x49, 0x0d, 0,   // repeat while offset < 256
    0x0b, 0x0b
  ]
  const section = (id, data) => [id, data.length, ...data]
  const bytes = new Uint8Array([
    0, 97, 115, 109, 1, 0, 0, 0,
    ...section(1, [1, 0x60, 1, 0x7c, 0]),
    ...section(3, [1, 0]),
    ...section(5, [1, 1, 1, 1]),
    ...section(7, [2, 3, 109, 101, 109, 2, 0, 4, 98, 117, 108, 107, 0, 0]),
    ...section(10, [1, code.length, ...code])
  ])
  const compiled = new WebAssembly.Module(bytes)
  const boot = PT.boot
  PT.boot = function (init) {
    const engine = boot(init)
    const g = engine.g
    const original = g.casualtyMaxAll
    if (typeof original !== 'function') return engine
    const table = typeof require === 'function'
      ? require('node:vm').runInContext('[C_DIM_IDS, CDIM_TABLE]', g)
      : [C_DIM_IDS, CDIM_TABLE]
    const [ids, config] = table
    if (ids.length !== 8) return engine
    const { mem, bulk } = new WebAssembly.Instance(compiled).exports
    const rows = new Float64Array(mem.buffer, 0, 32)
    for (let i = 0; i < ids.length; i++) {
      const c = config[ids[i]]
      if (c.i !== i || c.logBase < 1 || c.logBase > 40 ||
          new g.Decimal(c.start).gt('1e1800')) return engine
      // Preserve both roundings from powerMagnitude and Decimal.div.
      const base = g.Decimal.pow(10, c.logBase)
      rows[4*i + 1] = Math.log10(base.log10().mag)
      rows[4*i + 2] = Math.log10(1 / c.logBase)
    }
    let lastFrame = -1
    g.casualtyMaxAll = function () {
      const f = g.player.f, funds = f.casualty, t = g.tmp.f.buyables
      if (lastFrame === g.frameCount || funds.sign !== 1 || funds.layer !== 2 ||
          !(funds.mag >= 24 && funds.mag < 1e12) || !g.hasMilestone('f', 19)) return original()
      for (let i = 0; i < ids.length; i++) {
        const b = t[ids[i]]
        const d = f.cDimsBought[i]
        if (!b?.unlocked || !b.canAfford) rows[4*i] = Infinity
        else if (d.sign === 1 && d.layer === 1 && d.mag >= 22 && d.mag < 1e12) rows[4*i] = d.mag
        else return original()
      }
      lastFrame = g.frameCount
      bulk(funds.mag)
      // Commit in the same order as buyMax. Decimal subtraction and addition
      // here update the inventory, outside the bulk pricing calculation.
      for (let i = 0; i < ids.length; i++) {
        const mag = rows[4*i + 3]
        if (!mag) continue
        const id = ids[i], d = f.cDimsBought[i]
        const n = g.Decimal.fromComponents_noNormalize(1, 1, mag)
        f.cDimsBought[i] = n
        f.buyables[id] = f.buyables[id].add(n.sub(d))
      }
    }
    return engine
  }
})(globalThis.PT)
