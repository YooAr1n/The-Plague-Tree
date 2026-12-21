'use strict'
const assert = require('node:assert/strict')
const { once } = require('node:events')
const { Worker } = require('node:worker_threads')
const { proof } = require('./replay.js')
require('./worker-shims.js')
require('./snapshot.js')

const fixture = require('../../tools/PlagueTree-LateGame-Fixture.json')
const init = { type: 'init', protocol: 1, manual: true, replay: true, seed: 51,
  save: fixture, options: { updateRate: 60, offlineProd: false } }

// The same game runs at 60 simulation ticks/sec while the bridge switches rates.
async function checkWorker() {
  const ref = PT.boot(init)
  const worker = new Worker(require.resolve('./worker-bridge.js'))
  const state = PT.snapshotState()
  const due = ref.g.createDisplayGate()
  async function request(message) {
    const reply = once(worker, 'message')
    worker.postMessage(message)
    const [msg] = await reply
    if (msg.type === 'error') throw Error(msg.error)
    return msg
  }
  try {
    assert.equal((await request(init)).type, 'ready')
    let seq = 0
    for (const rate of [10, 60]) {
      worker.postMessage({ type: 'action', name: 'setUpdateRate', args: [String(rate)], seq: ++seq })
      let frames = 0
      for (let i = 0; i < 60; i++) {
        const msg = await request({ type: 'step' })
        assert.equal(msg.ack, seq)
        ref.advance(1000 / 60)
        ref.g.tick()
        assert.deepStrictEqual(msg.proof, proof(ref))
        const view = PT.applySnapshot(state, msg, ref.g.Decimal)
        assert.equal(view.options.updateRate, rate)
        if (due(ref.g.getUpdateRate(view.options), i === 0)) frames++
      }
      assert.equal(frames, rate)
    }
  } finally { await worker.terminate() }
}

// Exercise the foreground fallback with a counting stand-in for a Vue render watcher.
function checkFallback() {
  const { g } = PT.boot(init)
  let mixin, renders = 0, ticks = 0
  g.Vue.mixin = hooks => { mixin = hooks }
  g.Vue.nextTick = fn => fn()
  g.installDisplayRate()
  const vm = { _watcher: { update() { renders++ } } }
  mixin.mounted.call(vm)
  g.tick = () => { ticks++; vm._watcher.update() }
  let frame = 0
  for (const rate of [10, 37, 60]) {
    g.setUpdateRate(rate)
    ticks = renders = 0
    for (let i = 0; i < 144; i++) g.frameLoop(++frame * 1000 / 144)
    assert.equal(ticks, 60)
    assert.equal(renders, rate)
  }
}

checkFallback()
checkWorker().then(() => console.log('PASS: display cadence, exact simulation and automation parity'))
