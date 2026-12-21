const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const gamePath = path.join(__dirname, '..', 'js', 'game.js');
const source = fs.readFileSync(gamePath, 'utf8');
const startMarker = 'const MIN_UPDATE_RATE = 10';
const endMarker = '// Hidden tab: requestAnimationFrame stops';
const start = source.indexOf(startMarker);
const end = source.indexOf(endMarker, start);
if (start < 0 || end < 0) throw new Error('Could not locate the actual update scheduler in js/game.js.');
const schedulerSource = source.slice(start, end);

function sample(refreshHz, seconds = 10, requestedRate = 60) {
  const queue = [];
  const tickStamps = [];
  const context = {
    options: {updateRate: requestedRate},
    document: {hidden: false},
    requestAnimationFrame(callback) { queue.push(callback); },
    setInterval() { return 1; },
    tick() { tickStamps.push({stamp: currentStamp, frame: currentFrame}); },
    Vue: {set(object, key, value) { object[key] = value; }}
  };
  let currentStamp = 0;
  vm.runInNewContext(schedulerSource, context, {filename: gamePath});
  let callback = queue.shift();
  const frameMs = 1000 / refreshHz;
  const frameCount = Math.floor(seconds * refreshHz);
  let currentFrame = 0;
  for (let frame = 1; frame <= frameCount; frame++) {
    currentFrame = frame;
    currentStamp = frame * frameMs;
    callback(currentStamp);
    callback = queue.shift();
    if (typeof callback !== 'function') throw new Error('Scheduler did not queue its next animation frame.');
  }
  return {refreshHz, seconds, updates: tickStamps.length, updatesPerSecond: tickStamps.length / seconds, tickStamps};
}

for (const hz of [60, 120, 144]) {
  const result = sample(hz);
  const minExpected = 59.5;
  const maxExpected = 60.5;
  if (result.updatesPerSecond < minExpected || result.updatesPerSecond > maxExpected) {
    throw new Error(`${hz} Hz: expected about 60 updates/s, got ${result.updatesPerSecond.toFixed(3)} (${result.updates} updates).`);
  }
  for (let i = 1; i < result.tickStamps.length; i++) {
    if (result.tickStamps[i].stamp <= result.tickStamps[i - 1].stamp) throw new Error(`${hz} Hz: duplicate or nonmonotonic update timestamp.`);
    if (result.tickStamps[i].frame === result.tickStamps[i - 1].frame) throw new Error(`${hz} Hz: more than one update ran in a rendered frame.`);
  }
  const elapsedBetweenUpdates = result.tickStamps.slice(1).reduce((sum, tick, index) => sum + tick.stamp - result.tickStamps[index].stamp, 0);
  const expectedElapsed = result.tickStamps.at(-1).stamp - result.tickStamps[0].stamp;
  if (Math.abs(elapsedBetweenUpdates - expectedElapsed) > 1e-7) throw new Error(`${hz} Hz: update timing duplicated or lost elapsed time.`);
  if (hz === 144 && !result.tickStamps.some((tick, index) => index > 0 && tick.frame - result.tickStamps[index - 1].frame === 2)) {
    throw new Error('144 Hz: fractional remainder was not retained to produce mixed 2/3-frame update spacing.');
  }
  console.log(`PASS ${hz} Hz -> ${result.updatesPerSecond.toFixed(3)} updates/s (${result.updates}/${result.seconds}s)`);
}

console.log('PASS scheduler tests compile and execute the scheduler extracted from js/game.js.');
