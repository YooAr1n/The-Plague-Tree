'use strict'
const assert = require('node:assert/strict')
const { Worker } = require('node:worker_threads')
const { once } = require('node:events')
require('./worker-shims.js')
require('./actions.js')
require('./snapshot.js')

const init = { type: 'init', protocol: 1, manual: true, seed: 51,
  save: require('../../tools/PlagueTree-LateGame-Fixture.json'),
  options: { offlineProd: false, updateRate: 60 } }

function exact(actual, expected, path) {
  assert.ok(actual != null, path + ' missing')
  for (const key of ['sign', 'layer', 'mag']) assert.equal(actual[key], expected[key], path + '.' + key)
}

async function run() {
  const ref = PT.boot(init), g = ref.g, queue = PT.actions(ref)
  const state = PT.snapshotState()
  const worker = new Worker(require.resolve('./worker-bridge.js'))
  async function request(m) {
    const reply = once(worker, 'message')
    worker.postMessage(m)
    const [msg] = await reply
    if (msg.type === 'error') throw Error(msg.error)
    return msg
  }
  let tick = 0, seq = 0, count = 0
  function check(actual, value, path) {
    if (value instanceof g.Decimal) {
      exact(actual, value, path)
      count++
    } else if (Array.isArray(value)) {
      assert.equal(actual?.length, value.length, path)
      value.forEach((item, i) => check(actual[i], item, path + '[' + i + ']'))
    } else if (typeof value !== 'object' && typeof value !== 'function') {
      assert.equal(actual, value, path)
    }
  }
  try {
    assert.equal((await request(init)).type, 'ready')
    for (const layer of ['f', 'in', 's', 'd', 'v', 'r', 'u', 'i', 'a', 'f']) {
      const action = { type: 'action', name: 'switchTab', seq: ++seq, applyTick: tick + 1,
        args: layer === 'f' ? ['f', null, { mainTabs: 'Casuals' }] : [layer] }
      worker.postMessage(action)
      queue.enqueue(action, tick)
      for (let step = 0; step < 2; step++) {
        queue.drain(++tick)
        ref.advance(1000 / 60)
        g.tick()
        const msg = await request({ type: 'step' })
        assert.equal(msg.ack, seq)
        const view = PT.applySnapshot(state, msg, g.Decimal)
        assert.equal(view.player.tab, layer)
        const current = view.tmp[layer]
        for (const kind of ['buyables', 'clickables', 'upgrades', 'milestones', 'challenges', 'achievements', 'bars']) {
          for (const [id, control] of Object.entries(g.tmp[layer][kind] || {})) {
            if (!control || typeof control !== 'object') continue
            for (const [key, value] of Object.entries(control)) {
              // Static metadata comes from setupTemp, currencyLocation is a back-reference.
              if (['id', 'layer', 'lazyCost', 'currencyLocation'].includes(key)) continue
              check(current[kind]?.[id]?.[key], value, [layer, kind, id, key].join('.'))
            }
          }
        }
        if (layer === 'f') {
          const t = current.buyables[92]
          assert.ok(!t.interval.eq(1))
          assert.throws(() => exact(undefined, t.interval, 'interval'), /missing/)
          assert.throws(() => exact(new g.Decimal(1), t.interval, 'interval'))
          const display = g.layers.f.buyables[92].display()
          assert.ok(display.includes('Interval: ' + g.formatTimeLong(t.interval)))
          assert.equal(display.includes('(MAXED)'), t.effect.lte(t.max))
        }
      }
    }
    console.log('PASS:', count, 'exact control Decimals across', tick, 'worker snapshots')
  } finally { await worker.terminate() }
}
run()
