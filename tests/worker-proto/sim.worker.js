// Browser: new Worker('tests/worker-proto/sim.worker.js') (classic).
// Send init once, then action {seq,applyTick,name,args}, viewport, recycle or stop.
;(function () {
  'use strict'
  const node = typeof require === 'function'
  const port = node ? require('node:worker_threads').parentPort : self
  const timer = setTimeout.bind(globalThis), cancel = clearTimeout.bind(globalThis)
  const now = performance.now.bind(performance)
  if (node) {
    require('./worker-shims.js')
    require('./actions.js')
    require('./snapshot.js')
  } else importScripts('worker-shims.js' + self.location.search, 'actions.js', 'snapshot.js' + self.location.search)
  const PT = globalThis.PT
  const state = PT.snapshotState()
  const durations = new Float64Array(60)
  let durationSum = 0
  // The display preference must never change simulation dt or action deadlines.
  const period = 1000 / 60
  let engine, actions, handle, nextStepAt, manual, proof, stopped = false, tick = 0
  // Yield to the port between overdue steps without rounding a zero-delay
  // timeout up to another OS timer interval. Capture host APIs before boot.
  const channel = node ? null : new MessageChannel()
  if (channel) channel.port1.onmessage = tickWorker
  const catchUp = node ? () => setImmediate(tickWorker) : () => channel.port2.postMessage(0)
  function fail(error) {
    stopped = true
    cancel(handle)
    port.postMessage({ type: 'error', tick, error: error.stack || String(error) })
  }
  function step(ms) {
    // now is bound to the host clock before boot installs the simulation clock.
    const started = now()
    const ack = actions.drain(++tick)
    if (engine.restartMessage) {
      stopped = true
      port.postMessage(engine.restartMessage)
      return
    }
    engine.advance(ms)
    const g = engine.g, before = g.frameCount
    // Production tick owns offline time, temp, OOMPS, tabs, gameLoop and presentation.
    g.tick()
    const ended = g.tmp.gameEnded && !g.player.keepGoing
    if ((!ended && g.frameCount !== before + 1) || g.NaNalert) throw Error('Game did not complete a valid tick')
    const slot = (tick - 1) % durations.length
    durationSum -= durations[slot]
    durations[slot] = now() - started
    durationSum += durations[slot]
    engine.avgTickMs = durationSum / Math.min(tick, durations.length)
    const msg = PT.packSnapshot(engine, state, tick, ack)
    if (proof) msg.proof = proof(engine)
    port.postMessage(msg, [msg.numbers.buffer, msg.flags.buffer])
    if (msg.numbers.buffer.byteLength || msg.flags.buffer.byteLength) throw Error('Snapshot was not transferred')
  }
  function schedule() {
    const wait = nextStepAt - now()
    if (wait <= 0) catchUp()
    else handle = timer(tickWorker, wait)
  }
  function tickWorker() {
    if (stopped) return
    try {
      const at = now()
      if (at < nextStepAt) return schedule()
      // Rebase only the wall-clock deadline after a long suspension.
      // Never advance the simulation counter or action queue without a tick.
      if (at - nextStepAt > 250) nextStepAt = at
      step(period)
      if (stopped) return
      nextStepAt += period
      schedule()
    } catch (e) { fail(e) }
  }
  function receive(m) {
    if (stopped) return
    try {
      if (m.type === 'init') {
        if (engine || m.protocol !== 1) throw Error('Invalid initialization')
        engine = PT.boot(m)
        manual = !!m.manual
        if (node && m.replay) proof = require('./replay.js').proof
        actions = PT.actions(engine)
        for (const action of m.actions || []) actions.enqueue(action, 0)
        port.postMessage({ type: 'ready', protocol: 1 })
        if (!manual) {
          nextStepAt = now() + period
          schedule()
        }
      } else if (!engine) throw Error('Missing init')
      else if (m.type === 'action') actions.enqueue(m, tick)
      else if (m.type === 'viewport') engine.viewport(m)
      else if (m.type === 'step' && manual) step(m.ms ?? 1000 / 60)
      else if (m.type === 'recycle') PT.recycle(state, m.numbers, m.flags)
      else if (m.type === 'stop') { stopped = true; cancel(handle); port.postMessage({ type: 'stopped', tick }) }
      else throw Error('Unexpected message ' + m.type)
    } catch (error) { fail(error) }
  }
  if (node) port.on('message', receive)
  else port.onmessage = e => receive(e.data)
})()
