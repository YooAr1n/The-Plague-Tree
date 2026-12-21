'use strict'
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { Worker } = require('node:worker_threads')

// Diagnostic channel only. Never use save JSON for comparison: Decimal.toJSON
// and string formatting can lose components, signed zero and special numbers.
function exact(value, Decimal) {
  if (value instanceof Decimal) return { $decimal: [value.sign, value.layer, value.mag] }
  if (!value || typeof value !== 'object') return value
  const out = Array.isArray(value) ? new Array(value.length) : {}
  for (const k of Object.keys(value)) {
    if (typeof value[k] !== 'function') out[k] = exact(value[k], Decimal)
  }
  return out
}
function proof(engine) {
  const g = engine.g
  const triples = [], visited = new WeakSet()
  function scan(x) {
    if (x instanceof g.Decimal) triples.push(x.sign, x.layer, x.mag)
    else if (x && typeof x === 'object' && !visited.has(x)) {
      visited.add(x)
      for (const key of Object.keys(x)) scan(x[key])
    }
  }
  scan(g.tmp)
  return { player: exact(g.player, g.Decimal), tmp: new Float64Array(triples),
    seed: engine.seed, deadlines: { ...g._dueAt }, time: engine.time }
}
module.exports = { proof }

// Use the page's worker entry: respecBuyables is handled by the bridge.
async function replayRespec(PT, fixture, Decimal) {
  const worker = new Worker(require.resolve('./worker-bridge.js'))
  const state = PT.snapshotState()
  const before = fixture.in.upgrades
  const after = before.filter(id => id < 50 || id > 80)
  for (const id of [51, 52, 53, 54, 55]) assert.ok(before.includes(id))
  let seq = 0
  async function request(message) {
    const reply = once(worker, 'message')
    worker.postMessage(message)
    const [msg] = await reply
    if (msg.type === 'error') throw Error(msg.error)
    return msg
  }
  async function step(expected, ...actions) {
    for (const [name, ...args] of actions) worker.postMessage({ type: 'action', seq: ++seq, name, args })
    const msg = await request({ type: 'step' })
    assert.equal(msg.ack, seq)
    const view = PT.applySnapshot(state, msg, Decimal)
    assert.deepStrictEqual(msg.proof.player.in.upgrades, expected, 'worker ownership tick ' + msg.tick)
    assert.deepStrictEqual(view.player.in.upgrades, expected, 'snapshot ownership tick ' + msg.tick)
  }
  try {
    const init = await request({ type: 'init', protocol: 1, production: true, manual: true, replay: true,
      save: Buffer.from(JSON.stringify(fixture)).toString('base64'),
      optionsSave: btoa(JSON.stringify({ offlineProd: false })) })
    assert.equal(init.type, 'ready')
    const select = mainTabs => ['switchTab', 'in', null, { mainTabs }]
    const confirm = ['respecBuyables', 'in', true]
    await step(before, ['switchTab', 'in'], select('Diseases'))
    await step(before, select('Infections'), ['respecBuyables', 'in', false])
    await step(before, select('Diseases'), confirm)
    await step(after, select('Infections'), confirm)
    await step(after)
    console.log('PASS: infection respec, worker and decoded snapshot ownership')
  } finally { await worker.terminate() }
}

async function main() {
  require('./worker-shims.js')
  require('./snapshot.js')
  const PT = globalThis.PT
  const fixture = require('../../tools/PlagueTree-LateGame-Fixture.json')
  const init = { type: 'init', protocol: 1, seed: 51, save: fixture, manual: true, replay: true,
    options: { notation: 'Cancer', offlineProd: false }, viewport: { width: 1528, height: 732 } }
  const ref = PT.boot(init), g = ref.g
  const plan = [
    [2, 'switchTab', ['v']], [3, 'buyUpgrade', ['v', 11]],
    [6, 'switchTab', ['f']], [6, 'buyBuyable', ['f', 11]],
    [7, 'clickClickable', ['f', 11]], [11, 'switchTab', ['i']],
    [12, 'doReset', ['i']], [15, 'switchTab', ['s']],
    [22, 'hardReset', [true, true]], [23, 'switchTab', ['v']],
    [27, 'importSave', [fixture]], [29, 'switchTab', ['d']],
    [35, 'switchTab', ['u']], [42, 'switchTab', ['v']]
  ]
  const worker = new Worker(require.resolve('./sim.worker.js'))
  const state = PT.snapshotState()
  let pending, seq = 0, changed = 0, reused = 0, sentBytes = 0
  worker.on('message', m => {
    if (m.type === 'error') pending.reject(Error(m.error))
    else pending.resolve(m)
  })
  worker.on('error', error => pending.reject(error))
  function request(msg) {
    return new Promise((resolve, reject) => {
      pending = { resolve, reject }
      worker.postMessage(msg)
    })
  }
  try {
    assert.equal((await request(init)).type, 'ready')
    assert.equal(String(g.player.points), fixture.points)
    for (let i = 1; i <= 60; i++) {
      for (const [at, name, args] of plan) {
        if (at !== i) continue
        worker.postMessage({ type: 'action', seq: ++seq, applyTick: i, name, args })
        // Direct reference calls bypass worker dispatch and sequence handling.
        if (name === 'switchTab') g.showTab(args[0])
        else if (name === 'hardReset') ref.restore(null, {})
        else if (name === 'importSave') ref.restore(fixture, ref.getOptions())
        else g[name](...args)
      }
      const next = request({ type: 'step', ms: 1000 / 60 })
      ref.advance(1000 / 60)
      const before = g.frameCount
      g.tick()
      assert.equal(g.frameCount, before + 1)
      assert.equal(g.NaNalert, false)
      const msg = await next
      assert.equal(msg.tick, i)
      assert.equal(msg.ack, seq)
      const expected = proof(ref)
      assert.deepStrictEqual(msg.proof.player, expected.player, 'player tick ' + i)
      assert.deepStrictEqual(msg.proof.tmp, expected.tmp, 'tmp Decimal bits tick ' + i)
      assert.deepStrictEqual(msg.proof.deadlines, expected.deadlines)
      assert.equal(msg.proof.seed, expected.seed)
      assert.equal(msg.proof.time, expected.time)
      const view = PT.applySnapshot(state, msg, g.Decimal)
      assert.deepStrictEqual(exact(view, g.Decimal), exact(PT.project(ref), g.Decimal), 'snapshot tick ' + i)
      assert.deepStrictEqual(msg.events, ref.events.splice(0))
      if (msg.shape) changed++
      else reused++
      sentBytes += msg.numbers.byteLength + msg.flags.byteLength
      worker.postMessage({ type: 'recycle', numbers: msg.numbers, flags: msg.flags },
        [msg.numbers.buffer, msg.flags.buffer])
      assert.equal(msg.numbers.byteLength + msg.flags.byteLength, 0)
    }
    assert.ok(changed > 1 && reused > 0)
    assert.equal(seq, plan.length)
    assert.equal((await request({ type: 'stop' })).tick, 60)
    console.log('PASS: 60/60 ticks,', seq, 'ordered actions, player + tmp Decimal triples, RNG, deadlines, snapshots and events')
    console.log({ changed, reused, sentBytes, finalPoints: [g.player.points.sign, g.player.points.layer, g.player.points.mag] })
  } finally { await worker.terminate() }
  await replayRespec(PT, fixture, g.Decimal)
}
if (require.main === module) main().catch(e => { console.error(e.stack); process.exitCode = 1 })
