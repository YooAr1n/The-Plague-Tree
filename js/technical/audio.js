// Zero-asset Web Audio SFX and ambient music. Page only: the worker never loads this.
;(function () {
  'use strict'
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  const AudioCtx = window.AudioContext || window.webkitAudioContext
  let ctx = null, drone = null
  const last = {}
  const opts = () => (typeof options !== 'undefined' && options) || {}
  const volume = () => opts().audioVolume ?? 0.4

  function tone(from, to, start, length, level) {
    const osc = ctx.createOscillator(), gain = ctx.createGain(), at = ctx.currentTime + start
    osc.frequency.setValueAtTime(from, at)
    osc.frequency.exponentialRampToValueAtTime(to, at + length)
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(level, at + 0.005)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
    osc.connect(gain).connect(ctx.destination)
    osc.start(at)
    osc.stop(at + length + 0.02)
  }

  function play(type) {
    if (!ctx || ctx.state !== 'running' || opts().sfxEnabled === false) return
    const level = volume() * 0.35, now = performance.now()
    if (level <= 0 || now - (last[type] || 0) < 40) return
    last[type] = now
    if (type === 'buy') tone(880, 1320, 0, 0.055, level)
    else if (type === 'reset') tone(220, 110, 0, 0.26, level)
    else if (type === 'popup') {
      tone(660, 660, 0, 0.07, level)
      tone(880, 880, 0.07, 0.07, level)
    }
  }

  function stopDrone() {
    if (!drone) return
    const { oscillators, filter, gain } = drone
    drone = null
    gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05)
    for (const osc of oscillators) {
      osc.onended = () => { osc.disconnect(); filter.disconnect(); gain.disconnect() }
      osc.stop(ctx.currentTime + 0.3)
    }
  }

  function syncMusic() {
    if (!ctx) return
    if (opts().musicEnabled !== true) return stopDrone()
    const target = volume() * 0.15
    if (!drone) {
      const filter = ctx.createBiquadFilter(), gain = ctx.createGain()
      filter.type = 'lowpass'
      filter.frequency.value = 180
      gain.gain.value = 0
      filter.connect(gain).connect(ctx.destination)
      const oscillators = [[55, 'triangle'], [82.4, 'sine']].map(([frequency, type]) => {
        const osc = ctx.createOscillator()
        osc.type = type
        osc.frequency.value = frequency
        osc.connect(filter)
        osc.start()
        return osc
      })
      drone = { oscillators, filter, gain, target: null }
    }
    if (drone.target !== target) {
      drone.target = target
      drone.gain.gain.setTargetAtTime(target, ctx.currentTime, 0.2)
    }
  }

  function unlock() {
    if (!AudioCtx) return
    ctx ||= new AudioCtx()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    syncMusic()
  }
  document.addEventListener('pointerdown', unlock, true)
  document.addEventListener('keydown', unlock, true)

  // Capture phase: read the "can" class before the game handles the click.
  document.addEventListener('click', event => {
    const target = event.target.closest?.('.upg.can, .buyable.can, .clickable.can, .reset.can')
    if (target) play(target.classList.contains('reset') ? 'reset' : 'buy')
  }, true)

  // Without a worker, popups come from doPopup. With one, the bridge sends pt:popup.
  const popup = window.doPopup
  if (popup) window.doPopup = function (...args) {
    const result = popup.apply(this, args)
    play('popup')
    return result
  }
  window.addEventListener('pt:popup', () => play('popup'))

  window.PlagueAudio = { play, syncMusic }
  // Worker mode applies options in a later snapshot, so keep the drone in step.
  setInterval(syncMusic, 250)
})()
