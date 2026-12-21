'use strict'
// node --expose-gc tests/worker-proto/temp-dependencies.js
const assert = require('node:assert/strict')
const { proof } = require('./replay.js')
require('./worker-shims.js')
require('./snapshot.js')

const init = {
  type: 'init', protocol: 1, manual: true, replay: true, seed: 51,
  save: require('../../tools/PlagueTree-LateGame-Fixture.json'),
  options: { notation: 'Cancer', offlineProd: false }, viewport: { width: 1528, height: 732 }
}
const reference = PT.boot(init), tracked = PT.boot(init)
reference.g.tempDependencyCheck = () => null
reference.g.invalidateTempPlan()
const states = [PT.snapshotState(), PT.snapshotState()]
for (let i = 1; i <= 300; i++) {
  const snapshots = [reference, tracked].map((engine, index) => {
    engine.advance(1000 / 60)
    engine.g.tick()
    return PT.packSnapshot(engine, states[index], i, 0)
  })
  const a = proof(reference), b = proof(tracked)
  assert.deepStrictEqual(Buffer.from(a.tmp.buffer), Buffer.from(b.tmp.buffer), 'tmp bits at ' + i)
  assert.deepStrictEqual(a, b, 'simulation at ' + i)
  for (const field of ['numbers', 'flags']) {
    assert.deepStrictEqual(Buffer.from(snapshots[0][field].buffer), Buffer.from(snapshots[1][field].buffer))
  }
  assert.deepStrictEqual(snapshots[0].strings, snapshots[1].strings)
}

// Exercise real plan construction and direct edits, independent of the fixture's progression.
const g = tracked.g
let calls = 0, mode = false
const input = new g.Decimal(2)
const src = g.layers.f.buyables[71]
const dst = g.tmp.f.buyables[71]
src.base = () => { calls++; return input.mul(mode ? 3 : 2) }
src.base.tempInputs = () => [input, mode]
g.invalidateTempPlan()
g.updateTemp()
g.updateTemp()
assert.equal(calls, 1)
input.mag = 5
g.updateTemp()
assert.equal(dst.base.mag, 10)
mode = true
g.updateTemp()
assert.equal(dst.base.mag, 15)
dst.base = new g.Decimal(42)
g.updateTemp()
assert.equal(dst.base.mag, 15)
assert.equal(calls, 4)
g.updateTemp(true)
g.updateTemp()
assert.equal(calls, 6)
g.invalidateTempPlan()
g.updateTemp()
assert.equal(calls, 7)
console.log('PASS: 300 cached vs uncached ticks, input changes, overwritten output, full pass and rebuild')
