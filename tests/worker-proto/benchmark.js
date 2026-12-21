'use strict'
// Real-time Phase 2B transport check. No browser, Vue mount, profiler or synthetic steps.
const { Worker, isMainThread, parentPort } = require('node:worker_threads')
const assert = require('node:assert/strict')
const { performance } = require('node:perf_hooks')
const warm = 60, count = 240, end = warm + count, period = 1000 / 60
const now = () => performance.now()

if (!isMainThread) {
  // Instrument the actual worker port. Measure RTT on one clock, up to receipt
  // of the corresponding recycled buffers, including receiver-side decoding.
  const send = parentPort.postMessage.bind(parentPort)
  const outstanding = [], rtt = []
  let first, last, peak = 0, startDepth, endDepth, late = 0
  parentPort.postMessage = (m, transfer) => {
    if (m.type === 'snapshot') {
      const time = now()
      if (m.tick === warm) { first = time; startDepth = outstanding.length }
      if (m.tick > warm && m.tick <= end) {
        peak = Math.max(peak, outstanding.length + 1)
        if (time - first > (m.tick - warm + 1) * period) late++
      }
      if (m.tick === end) { last = time; endDepth = outstanding.length }
      outstanding.push({ tick: m.tick, time })
    }
    send(m, transfer)
  }
  parentPort.on('message', m => {
    if (m.type !== 'recycle') return
    const item = outstanding.shift()
    assert.equal(m.tick, item.tick)
    if (item.tick > warm && item.tick <= end) rtt.push(now() - item.time)
    if (item.tick === end) send({ type: 'result', rtt, elapsed: last - first, peak, startDepth, endDepth, late })
  })
  require('./worker-bridge.js')
} else {
  require('./snapshot.js')
  const Decimal = require('../../js/technical/break_eternity.js')
  const fixture = require('../../tools/PlagueTree-LateGame-Fixture.json')
  const worker = new Worker(__filename)
  const state = PT.snapshotState()
  const actions = [
    [2, 'switchTab', ['v']], [61, 'switchTab', ['f']],
    [92, 'buyBuyable', ['f', 11]], [95, 'clickClickable', ['f', 11]],
    [141, 'switchTab', ['s']], [221, 'switchTab', ['v']], [245, 'buyUpgrade', ['v', 11]]
  ].map(([applyTick, name, args], i) => ({ applyTick, seq: i + 1, name, args }))
  let start, finish, result, stopped, ack = 0, closed = false
  const timeout = setTimeout(() => fail(Error('Worker verifier timed out')), 30000)
  function fail(e) {
    if (closed) return
    closed = true
    clearTimeout(timeout)
    console.error(e.stack || e)
    process.exitCode = 1
    worker.terminate()
  }
  function report() {
    if (!result || !stopped) return
    assert.equal(state.tick, stopped)
    assert.equal(ack, actions.length)
    assert.equal(result.rtt.length, count)
    const sorted = result.rtt.sort((a, b) => a - b)
    const pct = p => +sorted[Math.ceil(p * count) - 1].toFixed(3)
    const produced = 1000 * count / result.elapsed, applied = 1000 * count / (finish - start)
    const growth = result.endDepth - result.startDepth
    console.log(JSON.stringify({
      warmup: warm, measured: count, acknowledged: ack,
      producedPerSec: +produced.toFixed(3), decodedPerSec: +applied.toFixed(3),
      transferRoundTripMs: { p50: pct(.5), p95: pct(.95), p99: pct(.99), max: pct(1) },
      outstanding: { before: result.startDepth, after: result.endDepth, growth, peakIncludingCurrent: result.peak },
      moreThanOnePeriodLate: result.late, targetPerSec: 60,
      measuredAtLeast60: produced >= 60 && applied >= 60,
      withinOneTickOfSchedule: Math.abs(result.elapsed - count * period) <= period &&
        Math.abs(finish - start - count * period) <= period && growth <= 0
    }, null, 2))
    closed = true
    clearTimeout(timeout)
    worker.terminate()
  }
  worker.on('error', fail)
  worker.on('exit', code => { if (!closed) fail(Error('Unexpected worker exit ' + code)) })
  worker.on('message', m => {
    try {
      if (m.type === 'error') throw Error(m.error)
      if (m.type === 'result') { result = m; return report() }
      if (m.type === 'stopped') { stopped = m.tick; return report() }
      if (m.type === 'ready') return
      assert.equal(m.type, 'snapshot')
      const view = PT.applySnapshot(state, m, Decimal)
      assert.ok(view.player.points instanceof Decimal)
      assert.ok(view.tmp.pointGen instanceof Decimal)
      assert.equal(m.ack, actions.filter(a => a.applyTick <= m.tick).length)
      ack = m.ack
      if (m.tick === warm) start = now()
      if (m.tick === end) finish = now()
      worker.postMessage({ type: 'recycle', tick: m.tick, numbers: m.numbers, flags: m.flags },
        [m.numbers.buffer, m.flags.buffer])
      assert.equal(m.numbers.buffer.byteLength + m.flags.buffer.byteLength, 0)
      if (m.tick === end) worker.postMessage({ type: 'stop' })
    } catch (e) { fail(e) }
  })
  worker.postMessage({ type: 'init', protocol: 1, save: fixture, seed: 51, actions,
    options: { notation: 'Cancer', offlineProd: false }, viewport: { width: 1528, height: 732 } })
}
