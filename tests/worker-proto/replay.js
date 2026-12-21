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
  let events
  async function step(expected, ...actions) {
    for (const [name, ...args] of actions) worker.postMessage({ type: 'action', seq: ++seq, name, args })
    const msg = await request({ type: 'step' })
    events = msg.events
    assert.equal(msg.ack, seq)
    const view = PT.applySnapshot(state, msg, Decimal)
    assert.deepStrictEqual(msg.proof.player.in.upgrades, expected, 'worker ownership tick ' + msg.tick)
    assert.deepStrictEqual(view.player.in.upgrades, expected, 'snapshot ownership tick ' + msg.tick)
    return view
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
    await step(after, ['switchTab', 'stat'], ['switchTab', 'stat', null, { mainTabs: 'Cases Representation' }])
    const view = await step(after, ['setPlayerProp', 'stat', 'heightPreset', 40, 'drop-down'], ['setNotation', 'YesNo'])
    const content = view.tmp.stat.tabFormat['Cases Representation'].content
    assert.equal(view.player.stat.heightPreset, 40)
    assert.equal(content[1][1][1].flatMap(group => group.options).find(item => item.value === 40).label,
      'Shortest woman · Jyoti Amge · YES cm')
    assert.match(content.at(-1)[1], /YES digits per second/)
    console.log('PASS: production worker YesNo dropdown and writing rate')
    const saved = await step(after, ['setNotation', 'Engineering'], ['toggleOpt', 'gameTimeRates'], ['save'])
    const manual = events.find(e => e.type === 'save')
    assert.equal(manual.automatic, false)
    assert.deepStrictEqual(JSON.parse(Buffer.from(manual.options, 'base64').toString()), JSON.parse(JSON.stringify(saved.options)))
    assert.equal(saved.options.autosaveInterval, 5)
    assert.equal(saved.options.autosavePopups, true)
    const shown = await step(after, ['saveFeedback', 'autosaved'])
    assert.equal(shown.popups.at(-1).title, 'Game saved')
    const edited = await step(after, ['setNotation', 'Scientific'], ['toggleOpt', 'gameTimeRates'],
      ['toggleOpt', 'autosavePopups'],
      ['setAutosaveInterval', '30'], ['setPlayerProp', 'stat', 'heightPreset', 1, 'drop-down'], ['save', 'autosave'])
    const automatic = events.find(e => e.type === 'save')
    assert.equal(edited.options.notation, 'Scientific')
    assert.equal(automatic.automatic, true)
    assert.deepStrictEqual(JSON.parse(Buffer.from(automatic.options, 'base64').toString()), JSON.parse(JSON.stringify(edited.options)))
    const restored = PT.boot({ production: true, save: automatic.save, optionsSave: automatic.options })
    assert.equal(restored.getOptions().notation, 'Scientific')
    assert.equal(restored.getOptions().gameTimeRates, edited.options.gameTimeRates)
    assert.equal(restored.getOptions().autosaveInterval, 30)
    assert.equal(restored.getOptions().autosavePopups, false)
    assert.equal(restored.g.player.stat.heightPreset, 1)
    await step(after, ['exportSave'])
    assert.ok(JSON.parse(atob(events.find(e => e.type === 'exportSave').save)).stat)
    const feedback = await step(after, ['saveFeedback', 'autosaved'], ['saveFeedback', 'saved'], ['saveFeedback', 'copied'])
    assert.equal(feedback.popups.length, shown.popups.length + 2)
    assert.deepStrictEqual(feedback.popups.slice(-2).map(p => p.title), ['Game saved', 'Export complete'])
    const prior = restored.g.player
    restored.g.importSave(null)
    assert.equal(restored.g.activePopups.length, 0)
    restored.g.importSave('invalid!')
    assert.equal(restored.g.player, prior)
    assert.equal(restored.g.activePopups.at(-1).title, 'Import failed')
    const imported = await step(after, ['saveFeedback', 'importFailed'], ['saveFeedback', 'imported'])
    assert.deepStrictEqual(imported.popups.slice(-2).map(p => p.title), ['Import failed', 'Import complete'])
    worker.postMessage({ type: 'action', seq: ++seq, name: 'importSave', args: [PT.encodeExport(fixture), true] })
    const restart = await request({ type: 'step' })
    assert.equal(restart.type, 'restart')
    assert.equal(restart.imported, true)
    console.log('PASS: autosave restores options, interval and reference, export and confirmation popups')
  } finally { await worker.terminate() }
}

async function replayConsoleEdits(PT, Decimal) {
  const worker = new Worker(require.resolve('./worker-bridge.js'))
  const state = PT.snapshotState()
  async function request(message) {
    const reply = once(worker, 'message')
    worker.postMessage(message)
    const [msg] = await reply
    if (msg.type === 'error') throw Error(msg.error)
    return msg
  }
  try {
    await request({ type: 'init', protocol: 1, production: true, manual: true, save: null,
      optionsSave: btoa(JSON.stringify({ offlineProd: false })) })
    const step = () => request({ type: 'step', ms: 1000 / 60 })
    const initial = PT.applySnapshot(state, await step(), Decimal)
    assert.equal(initial.player.in.unlocked, false)
    worker.postMessage({ type: 'action', seq: 1, name: 'addPoints', args: ['in', [1, 0, 45]] })
    worker.postMessage({ type: 'action', seq: 2, name: 'setLayerUnlocked', args: ['in', true] })
    worker.postMessage({ type: 'action', seq: 3, name: 'save', args: [] })
    const edited = await step()
    assert.equal(edited.ack, 3)
    const saved = edited.events.find(event => event.type === 'save')
    const restored = PT.boot({ production: true, save: saved.save, optionsSave: saved.options })
    for (const p of [restored.g.player, PT.applySnapshot(state, edited, Decimal).player,
      PT.applySnapshot(state, await step(), Decimal).player]) {
      assert.equal(p.in.unlocked, true)
      for (const key of ['points', 'best', 'total']) assert.ok(p.in[key].eq(45), key)
    }
    const assignments = [
      ['in', 'points', '47'], ['in', 'infPower', '1e500'], ['f', 'fPower', 'ee40'],
      ['in', ['buyables', '11'], '100'], ['f', ['fDimsBought', '0'], '50'],
      ['in', ['challPoints', '1'], '1e500']
    ]
    let seq = edited.ack
    for (const [layer, key, raw] of assignments) {
      const value = new Decimal(raw)
      worker.postMessage({ type: 'action', seq: ++seq, name: 'setLayerDecimal',
        args: [layer, key, [value.sign, value.layer, value.mag]] })
    }
    worker.postMessage({ type: 'action', seq: ++seq, name: 'save', args: [] })
    const assigned = await step()
    assert.equal(assigned.ack, seq)
    const record = assigned.events.find(event => event.type === 'save')
    const loaded = PT.boot({ production: true, save: record.save, optionsSave: record.options })
    for (const [layer, key, raw] of assignments) {
      const savedValue = [key].flat().reduce((obj, k) => obj[k], loaded.g.player[layer])
      assert.ok(savedValue.eq(raw), layer + '.' + key)
    }
    assert.ok(loaded.g.player.in.total.eq(45), 'direct assignment must not count as gain')
    const updated = PT.applySnapshot(state, assigned, Decimal).player
    assert.ok(updated.in.points.eq(47))
    assert.ok(updated.in.infPower.eq('1e500'))
    assert.ok(updated.in.buyables[11].eq(100))
    assert.ok(updated.f.fDimsBought[0].eq(50))
    assert.ok(updated.in.challPoints[1].eq('1e500'))
    console.log('PASS: worker console edits survive snapshots and save/load')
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
  const base = g.getGameSpeed().div(g.player.devSpeed || 1)
  assert.throws(() => PT.boot({ ...init, pageBaseSpeed: base.mul(10).toString() }),
    /different base game speeds/)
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
        else if (name === 'importSave') {
          ref.restore(fixture, ref.getOptions())
          g.saveFeedback('imported')
        }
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
  // A numeric value left by an older input conversion must not lock names to 0.
  const saved = JSON.parse(JSON.stringify(g.player))
  Object.assign(saved.stat, { heightPreset: 35, customName: 0, customHeightCm: 171 })
  ref.restore(saved, ref.getOptions())
  g.showTab('stat')
  g.player.subtabs.stat.mainTabs = 'Cases Representation'
  const stat = g.player.stat
  stat.customName = g.toValue('anjin', stat.customName)
  assert.equal(stat.customName, 'anjin')
  stat.customHeightCm = g.toValue('171,5', stat.customHeightCm)
  g.updateTabFormats()
  const report = g.tmp.stat.tabFormat['Cases Representation'].content.at(-1)[1]
  assert.match(report, /anjin · 171\.5 cm/)
  const casesContent = () => g.tmp.stat.tabFormat['Cases Representation'].content
  const heightLabel = id => casesContent()[1][1][1].flatMap(group => group.options).find(item => item.value === id).label
  g.setNotation('YesNo')
  g.updateTabFormats()
  assert.equal(heightLabel(2), 'Ahn Yujin · YES cm')
  assert.match(casesContent().at(-1)[1], /anjin · YES cm/)
  assert.equal(stat.customHeightCm, '171,5')
  g.setNotation('Scientific')
  g.updateTabFormats()
  assert.equal(heightLabel(1), 'YooA · 159.2 cm')
  assert.equal(heightLabel(41).endsWith('65.24 cm'), true)
  console.log('PASS: comparison reference notation switching')
  console.log('PASS: custom comparison after loading numeric input fields')
  await replayRespec(PT, fixture, g.Decimal)
  await replayConsoleEdits(PT, g.Decimal)
}
if (require.main === module) main().catch(e => { console.error(e.stack); process.exitCode = 1 })
