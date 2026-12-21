'use strict'
const assert = require('node:assert/strict')
const { Worker } = require('node:worker_threads')
const { once } = require('node:events')
const { proof } = require('./replay.js')
require('./worker-shims.js')
require('./snapshot.js')

const preset = { tier1: ['🧬', '☣'], tier2: ['AA', 'BB', 'CC'], tier3: '!', separator1: '-', separator2: '·' }
const engine = PT.boot({ options: { notation: 'Custom' } })
const { g } = engine
const custom = g.CustomNotation
const fmt = n => g.format(n, 2, 'Custom')
const tower = layer => g.Decimal.fromComponents(1, layer, 1e10)
assert.equal(fmt('1e12'), '1.00 d')
const original = g.format('1e12', 2, 'Letters')
const json = custom.exportJSON(preset)
assert.equal(JSON.parse(json).format, 'yooa-incremental-custom-notation')
g.setCustomNotation(custom.parse(json).config)
assert.equal(fmt('1e12'), '1.00 🧬-☣')
assert.equal(fmt('-1e12'), '-1.00 🧬-☣')
assert.equal(fmt('1e-15'), '1.00/☣-🧬')
assert.equal(fmt('1e762'), '1.00 ☣-☣-☣-☣-☣-☣-☣')
assert.equal(fmt('1e765'), '8.00 AA')
assert.equal(fmt(tower(10)), '33.22 AA·BB🧬-🧬')
assert.equal(fmt(tower(1e20)), '41.92 !')
assert.equal(g.format('1e12', 2, 'Letters'), original)
assert.equal(g.format('1e12', 2, 'Blind'), '')
assert.equal(g.format('1e12', 2, 'YesNo'), 'YES')
assert.throws(() => custom.parse('{"player":{}}'))
assert.throws(() => custom.parse(json.replace('"version": 1', '"version": 2')))
for (const bad of [['a'], ['a','a'], ['a','aa'], ['é','e\u0301'], ['b','<img>'], ['x','\u202e']])
  assert.throws(() => g.setCustomNotation({ ...preset, tier1: bad }))
assert.throws(() => g.setCustomNotation({ ...preset, separator1: '&' }))
assert.equal(fmt('1e12'), '1.00 🧬-☣')
assert.equal(custom.read('invalid'), custom.defaults)
g.setCustomNotation({ ...preset, tier1: ['👩‍🔬', 'Lab'], separator1: ' ' })
assert.equal(fmt('1e12'), '1.00 👩‍🔬 Lab')

// Exercise the Vue editor's real draft and preview methods without a browser.
const editor = g.systemComponents['options-tab'].components['custom-notation-editor']
const vm = { ...editor.methods, $nextTick: fn => fn(), $refs: { json: { select() {} } } }
Object.assign(vm, editor.data.call(vm))
for (const [key, get] of Object.entries(editor.computed)) Object.defineProperty(vm, key, { get })
assert.equal(vm.preview[0][1], '1.00 👩‍🔬 Lab')
vm.transfer = json
vm.importPreset()
assert.equal(vm.preview[0][1], '1.00 🧬-☣')
assert.equal(fmt('1e12'), '1.00 👩‍🔬 Lab')
vm.apply()
assert.equal(fmt('1e12'), '1.00 🧬-☣')
vm.exportPreset()
assert.equal(vm.transfer, json)
vm.draft.tier1 = 'x\nx'
vm.apply()
assert.ok(vm.checked.error)
assert.equal(fmt('1e12'), '1.00 🧬-☣')
vm.reset()
assert.equal(vm.preview[0][1], '1.00 d')

async function checkFileImport() {
  const input = { files: [new Blob([json])], value: 'preset.json' }
  await vm.importFile({ target: input })
  assert.equal(input.value, '')
  assert.equal(vm.preview[0][1], '1.00 🧬-☣')
  assert.equal(vm.transfer, json)
  const draft = vm.draft
  for (const [file, error] of [
    [new Blob(['{']), /Invalid JSON/],
    [new Blob(['{}']), /Custom notation v1/],
    [{ size: custom.maxBytes + 1 }, /128 KiB/],
    [{ size: 10, text: async () => { throw Error() } }, /Could not read/]
  ]) {
    await vm.importFile({ target: { files: [file] } })
    assert.match(vm.message, error)
    assert.equal(vm.readingFile, false)
    assert.equal(vm.draft, draft)
    assert.equal(vm.transfer, json)
  }
}

async function checkWorker() {
  const worker = new Worker(require.resolve('./worker-bridge.js'))
  const state = PT.snapshotState()
  const fixture = require('../../tools/PlagueTree-LateGame-Fixture.json')
  const init = { type: 'init', protocol: 1, save: fixture, options: { notation: 'Scientific' },
    manual: true, replay: true }
  const ref = PT.boot(init)
  async function request(message) {
    const response = once(worker, 'message')
    worker.postMessage(message)
    const [msg] = await response
    if (msg.type === 'error') throw Error(msg.error)
    return msg
  }
  try {
    assert.equal((await request(init)).type, 'ready')
    let seq = 0
    for (const config of [null, preset, { ...preset, tier1: ['Lab', 'RNA'] }]) {
      if (config) worker.postMessage({ type: 'action', seq: ++seq, name: 'setCustomNotation', args: [config] })
      const msg = await request({ type: 'step' })
      ref.advance(1000 / 60)
      ref.g.tick()
      assert.equal(msg.ack, seq)
      assert.deepStrictEqual(msg.proof, proof(ref))
      const view = PT.applySnapshot(state, msg, g.Decimal)
      if (config) {
        assert.equal(view.options.notation, 'Custom')
        assert.equal(view.options.customAlphabet, custom.validate(config).encoded)
      }
    }
    worker.postMessage({ type: 'action', seq: ++seq, name: 'save', args: [] })
    const saved = (await request({ type: 'step' })).events.find(e => e.type === 'save')
    const options = JSON.parse(Buffer.from(saved.options, 'base64').toString())
    const restored = PT.boot({ save: saved.save, options })
    assert.equal(restored.g.format('1e12', 2), '1.00 Lab-RNA')
  } finally { await worker.terminate() }
}

checkFileImport().then(checkWorker).then(() => console.log('PASS: Custom file import, tiers, validation, worker updates, simulation parity and reload'))
