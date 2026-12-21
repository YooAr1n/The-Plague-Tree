// Zero-asset Plague Inc.-authentic Web Audio SFX & "Contagion"-style ambient soundscape.
; (function () {
  'use strict'
  if (typeof window === 'undefined' || typeof document === 'undefined') return

  const AudioCtx = window.AudioContext || window.webkitAudioContext
  let ctx = null
  let master = null
  let dryBus = null
  let wetBus = null
  let reverb = null
  let noiseBuf = null
  let drone = null
  let seqTimer = null
  let ecgTimer = null
  let eventTimer = null
  let seqStep = 0
  const last = {}

  const opts = () => (typeof options !== 'undefined' && options) || {}
  const volume = () => opts().audioVolume ?? 0.4

  function ensureGraph() {
    if (!ctx || master) return
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -16
    comp.knee.value = 16
    comp.ratio.value = 3.5
    comp.attack.value = 0.004
    comp.release.value = 0.2

    master = ctx.createGain()
    master.gain.value = 1
    master.connect(comp).connect(ctx.destination)

    dryBus = ctx.createGain()
    dryBus.gain.value = 0.88
    dryBus.connect(master)

    // Cold, sterile long-tail hospital / lab impulse response
    reverb = ctx.createConvolver()
    reverb.buffer = createImpulseResponse(3.2, 3.6)

    const revLP = ctx.createBiquadFilter()
    revLP.type = 'lowpass'
    revLP.frequency.value = 2100

    wetBus = ctx.createGain()
    wetBus.gain.value = 0.45
    wetBus.connect(reverb).connect(revLP).connect(master)
  }

  function createImpulseResponse(duration, decay) {
    const len = Math.floor(ctx.sampleRate * duration)
    const impulse = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch)
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay)
        data[i] = (Math.random() * 2 - 1) * env
      }
    }
    return impulse
  }

  function getNoiseBuffer() {
    if (noiseBuf || !ctx) return noiseBuf
    const len = Math.floor(ctx.sampleRate * 1.0)
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = noiseBuf.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    return noiseBuf
  }

  function route(node, wetAmount = 0.35) {
    node.connect(dryBus)
    if (wetAmount > 0 && wetBus) {
      const send = ctx.createGain()
      send.gain.value = wetAmount
      node.connect(send).connect(wetBus)
    }
  }

  // Real Plague Inc. DNA bubble pop: wet hollow bloop + tiny membrane click + glassy tail
  function playBuy(level) {
    const at = ctx.currentTime
    const jitter = 0.93 + Math.random() * 0.16

    // Layer 1: Hollow suction-bloop (fast upward pitch curve like a popping red bubble)
    const bloop = ctx.createOscillator()
    const bloopGain = ctx.createGain()
    bloop.type = 'sine'
    bloop.frequency.setValueAtTime(160 * jitter, at)
    bloop.frequency.exponentialRampToValueAtTime(520 * jitter, at + 0.028)
    bloop.frequency.exponentialRampToValueAtTime(790 * jitter, at + 0.058)
    bloopGain.gain.setValueAtTime(0.0001, at)
    bloopGain.gain.exponentialRampToValueAtTime(level * 1.25, at + 0.005)
    bloopGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.072)
    bloop.connect(bloopGain)
    route(bloopGain, 0.38)
    bloop.start(at)
    bloop.stop(at + 0.08)

    // Layer 2: Soft liquid slap / membrane snap (short bandpass noise)
    const buf = getNoiseBuffer()
    if (buf) {
      const snap = ctx.createBufferSource()
      const sf = ctx.createBiquadFilter()
      const sg = ctx.createGain()
      snap.buffer = buf
      sf.type = 'bandpass'
      sf.frequency.setValueAtTime(1900 * jitter, at)
      sf.frequency.exponentialRampToValueAtTime(3400 * jitter, at + 0.018)
      sf.Q.value = 3.8
      sg.gain.setValueAtTime(0.0001, at)
      sg.gain.exponentialRampToValueAtTime(level * 0.45, at + 0.002)
      sg.gain.exponentialRampToValueAtTime(0.0001, at + 0.024)
      snap.connect(sf).connect(sg)
      route(sg, 0.28)
      snap.start(at)
      snap.stop(at + 0.03)
    }

    // Layer 3: Subtle high glassy harmonic chime (adds that tactile "point gained" sparkle)
    const ping = ctx.createOscillator()
    const pg = ctx.createGain()
    ping.type = 'sine'
    ping.frequency.setValueAtTime(1480 * jitter, at + 0.012)
    ping.frequency.exponentialRampToValueAtTime(1180 * jitter, at + 0.095)
    pg.gain.setValueAtTime(0.0001, at + 0.012)
    pg.gain.exponentialRampToValueAtTime(level * 0.16, at + 0.018)
    pg.gain.exponentialRampToValueAtTime(0.0001, at + 0.1)
    ping.connect(pg)
    route(pg, 0.65)
    ping.start(at + 0.012)
    ping.stop(at + 0.11)
  }

  // Evolve / Mutate / Prestige: clinical low thump + cellular hiss + glassy dissonant swell
  function playReset(level) {
    const at = ctx.currentTime

    // Organic wet cellular sweep
    const buf = getNoiseBuffer()
    if (buf) {
      const noise = ctx.createBufferSource()
      const filter = ctx.createBiquadFilter()
      const gain = ctx.createGain()
      noise.buffer = buf
      filter.type = 'bandpass'
      filter.frequency.setValueAtTime(240, at)
      filter.frequency.exponentialRampToValueAtTime(1400, at + 0.14)
      filter.frequency.exponentialRampToValueAtTime(320, at + 0.42)
      filter.Q.value = 4.2
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(level * 0.72, at + 0.025)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.46)
      noise.connect(filter).connect(gain)
      route(gain, 0.7)
      noise.start(at)
      noise.stop(at + 0.5)
    }

    // Deep muffled heartbeat double-thud
    ;[[0, 98, 1.35], [0.18, 76, 0.95]].forEach(([offset, freq, mult]) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, at + offset)
      osc.frequency.exponentialRampToValueAtTime(29, at + offset + 0.24)
      gain.gain.setValueAtTime(0.0001, at + offset)
      gain.gain.exponentialRampToValueAtTime(level * mult, at + offset + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + offset + 0.28)
      osc.connect(gain)
      route(gain, 0.4)
      osc.start(at + offset)
      osc.stop(at + offset + 0.3)
    })

      // Cold metallic D4 + Eb4 harmonic resonance
      ;[293.66, 311.13].forEach((freq) => {
        const osc = ctx.createOscillator()
        const f = ctx.createBiquadFilter()
        const g = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(freq, at + 0.01)
        f.type = 'lowpass'
        f.frequency.setValueAtTime(1100, at + 0.01)
        f.frequency.exponentialRampToValueAtTime(360, at + 0.65)
        g.gain.setValueAtTime(0.0001, at + 0.01)
        g.gain.exponentialRampToValueAtTime(level * 0.24, at + 0.05)
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.68)
        osc.connect(f).connect(g)
        route(g, 0.95)
        osc.start(at + 0.01)
        osc.stop(at + 0.72)
      })
  }

  // Quarantine / Containment / Challenge: heavy hollow metallic seal + muted warning tone
  function playChallenge(level) {
    const at = ctx.currentTime

      // Two-tone clinical DEFCON chime (A4 -> Eb4 tritone)
      ;[[440.0, 0, 0.22], [311.13, 0.13, 0.42]].forEach(([freq, offset, dur]) => {
        const osc = ctx.createOscillator()
        const sub = ctx.createOscillator()
        const filter = ctx.createBiquadFilter()
        const gain = ctx.createGain()
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(freq, at + offset)
        sub.type = 'sine'
        sub.frequency.setValueAtTime(freq * 0.5, at + offset)
        filter.type = 'lowpass'
        filter.frequency.setValueAtTime(1100, at + offset)
        filter.frequency.exponentialRampToValueAtTime(380, at + offset + dur)
        gain.gain.setValueAtTime(0.0001, at + offset)
        gain.gain.exponentialRampToValueAtTime(level * 0.48, at + offset + 0.012)
        gain.gain.exponentialRampToValueAtTime(0.0001, at + offset + dur)
        osc.connect(filter)
        sub.connect(filter)
        filter.connect(gain)
        route(gain, 0.9)
        osc.start(at + offset)
        sub.start(at + offset)
        osc.stop(at + offset + dur + 0.03)
        sub.stop(at + offset + dur + 0.03)
      })

    // Subtle airlock latch thud
    const thud = ctx.createOscillator()
    const tg = ctx.createGain()
    thud.type = 'sine'
    thud.frequency.setValueAtTime(125, at)
    thud.frequency.exponentialRampToValueAtTime(36, at + 0.16)
    tg.gain.setValueAtTime(0.0001, at)
    tg.gain.exponentialRampToValueAtTime(level * 0.75, at + 0.008)
    tg.gain.exponentialRampToValueAtTime(0.0001, at + 0.2)
    thud.connect(tg)
    route(tg, 0.5)
    thud.start(at)
    thud.stop(at + 0.22)
  }

  // Plague Inc. "newsping" sonar chime for popups/alerts; tiny click for saves
  function playPopup(level, isSubtleSave) {
    const at = ctx.currentTime
    if (isSubtleSave) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(1174.66, at)
      gain.gain.setValueAtTime(0.0001, at)
      gain.gain.exponentialRampToValueAtTime(level * 0.16, at + 0.003)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.04)
      osc.connect(gain)
      route(gain, 0.3)
      osc.start(at)
      osc.stop(at + 0.048)
      return
    }

    // Crisp cold news-ticker ping (high glassy FM-like bell + soft echoing octave)
    const freqs = [
      [880.0, 0.00, 0.38, 0.38],   // A5
      [1174.66, 0.075, 0.52, 0.24] // D6
    ]
    for (const [freq, offset, dur, amp] of freqs) {
      const osc = ctx.createOscillator()
      const overtone = ctx.createOscillator()
      const og = ctx.createGain()
      const gain = ctx.createGain()

      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, at + offset)
      overtone.type = 'sine'
      overtone.frequency.setValueAtTime(freq * 2.756, at + offset) // metallic bell partial

      og.gain.setValueAtTime(0.18, at + offset)
      og.gain.exponentialRampToValueAtTime(0.001, at + offset + 0.08)

      gain.gain.setValueAtTime(0.0001, at + offset)
      gain.gain.exponentialRampToValueAtTime(level * amp, at + offset + 0.004)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + offset + dur)

      osc.connect(gain)
      overtone.connect(og).connect(gain)
      route(gain, 0.92)
      osc.start(at + offset)
      overtone.start(at + offset)
      osc.stop(at + offset + dur + 0.02)
      overtone.stop(at + offset + dur + 0.02)
    }
  }

  // Plague Inc. tactile UI tab click: muted glass/console tap + tiny filtered click transient
  function playTab(level, isSubtab = false) {
    const at = ctx.currentTime
    const jitter = 0.96 + Math.random() * 0.08
    const baseFreq = (isSubtab ? 310 : 215) * jitter

    // Layer 1: Muted low-mid console/glass body (drops slightly instead of chirping up)
    const body = ctx.createOscillator()
    const bodyFilter = ctx.createBiquadFilter()
    const bodyGain = ctx.createGain()
    body.type = 'sine'
    body.frequency.setValueAtTime(baseFreq, at)
    body.frequency.exponentialRampToValueAtTime(baseFreq * 0.58, at + 0.038)

    bodyFilter.type = 'lowpass'
    bodyFilter.frequency.value = isSubtab ? 900 : 620

    bodyGain.gain.setValueAtTime(0.0001, at)
    bodyGain.gain.exponentialRampToValueAtTime(level * (isSubtab ? 0.48 : 0.62), at + 0.003)
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.042)

    body.connect(bodyFilter).connect(bodyGain)
    route(bodyGain, 0.22)
    body.start(at)
    body.stop(at + 0.05)

    // Layer 2: Crisp micro-transient (soft tactile glass/switch tick)
    const buf = getNoiseBuffer()
    if (buf) {
      const tick = ctx.createBufferSource()
      const tf = ctx.createBiquadFilter()
      const tg = ctx.createGain()
      tick.buffer = buf
      tf.type = 'bandpass'
      tf.frequency.value = (isSubtab ? 2900 : 2150) * jitter
      tf.Q.value = 3.2
      tg.gain.setValueAtTime(0.0001, at)
      tg.gain.exponentialRampToValueAtTime(level * (isSubtab ? 0.28 : 0.36), at + 0.0015)
      tg.gain.exponentialRampToValueAtTime(0.0001, at + 0.014)
      tick.connect(tf).connect(tg)
      route(tg, 0.14)
      tick.start(at)
      tick.stop(at + 0.02)
    }

    // Layer 3: Faint sterile slide whoosh when switching major layers (.treeNode)
    if (!isSubtab && buf) {
      const slide = ctx.createBufferSource()
      const sf = ctx.createBiquadFilter()
      const sg = ctx.createGain()
      slide.buffer = buf
      sf.type = 'bandpass'
      sf.frequency.setValueAtTime(680, at)
      sf.frequency.exponentialRampToValueAtTime(340, at + 0.065)
      sf.Q.value = 1.6
      sg.gain.setValueAtTime(0.0001, at)
      sg.gain.exponentialRampToValueAtTime(level * 0.11, at + 0.012)
      sg.gain.exponentialRampToValueAtTime(0.0001, at + 0.07)
      slide.connect(sf).connect(sg)
      route(sg, 0.35)
      slide.start(at)
      slide.stop(at + 0.08)
    }
  }

  function play(type, meta) {
    if (!ctx || ctx.state !== 'running' || opts().sfxEnabled === false) return
    ensureGraph()
    const level = volume() * 0.35
    const now = performance.now()
    if (level <= 0 || now - (last[type] || 0) < 40) return
    last[type] = now
    if (type === 'buy') playBuy(level)
    else if (type === 'reset') playReset(level) // fixed from playBioMutation
    else if (type === 'challenge') playChallenge(level)
    else if (type === 'tab') playTab(level, meta === 'subtab')
    else if (type === 'popup') playPopup(level, meta === 'save')
  }


  // Hypnotic "Contagion / Plague Blossom" cold marimba-like 8th-note pulse (D minor / Phrygian)
  const SEQ_NOTES = [
    146.83, 220.00, 174.61, 220.00,
    155.56, 220.00, 174.61, 146.83,
    146.83, 233.08, 174.61, 220.00,
    130.81, 196.00, 155.56, 220.00
  ]
  function schedulePulseSequencer() {
    if (seqTimer) clearTimeout(seqTimer)
    seqTimer = setTimeout(() => {
      if (drone && ctx && ctx.state === 'running' && opts().musicEnabled === true) {
        const level = volume() * 0.068
        if (level > 0) {
          const at = ctx.currentTime
          const freq = SEQ_NOTES[seqStep % SEQ_NOTES.length]
          const isAccent = seqStep % 4 === 0
          seqStep++

          const osc = ctx.createOscillator()
          const over = ctx.createOscillator()
          const og = ctx.createGain()
          const filter = ctx.createBiquadFilter()
          const gain = ctx.createGain()

          // Cold wooden/glassy mallet tone
          osc.type = 'sine'
          osc.frequency.value = freq * (isAccent ? 1 : 2)
          over.type = 'triangle'
          over.frequency.value = freq * 4
          og.gain.value = 0.09

          filter.type = 'lowpass'
          filter.frequency.setValueAtTime(1150, at)
          filter.frequency.exponentialRampToValueAtTime(320, at + 0.34)

          const amp = level * (isAccent ? 1.1 : 0.58)
          gain.gain.setValueAtTime(0.0001, at)
          gain.gain.exponentialRampToValueAtTime(amp, at + 0.006)
          gain.gain.exponentialRampToValueAtTime(0.0001, at + (isAccent ? 0.52 : 0.28))

          osc.connect(filter)
          over.connect(og).connect(filter)
          filter.connect(gain)
          route(gain, 0.72)

          osc.start(at)
          over.start(at)
          osc.stop(at + 0.55)
          over.stop(at + 0.55)
        }
      }
      if (drone) schedulePulseSequencer()
    }, 340) // ~88 BPM subtle creeping pulse
  }

  // Distant ambient world cues: muffled funeral bell or faint hospital air-vent sigh
  function scheduleWorldCue() {
    if (eventTimer) clearTimeout(eventTimer)
    eventTimer = setTimeout(() => {
      if (drone && ctx && ctx.state === 'running' && opts().musicEnabled === true) {
        const level = volume() * 0.045
        if (level > 0) {
          const at = ctx.currentTime
            // Distant ominous D3 funeral bell toll
            ;[293.66, 349.23, 587.33 * 1.18].forEach((freq, i) => {
              const osc = ctx.createOscillator()
              const gain = ctx.createGain()
              osc.type = 'sine'
              osc.frequency.value = freq
              gain.gain.setValueAtTime(0.0001, at)
              gain.gain.exponentialRampToValueAtTime(level * (i === 0 ? 1 : i === 1 ? 0.45 : 0.2), at + 0.025)
              gain.gain.exponentialRampToValueAtTime(0.0001, at + 3.4 - i * 0.6)
              osc.connect(gain)
              route(gain, 1.0)
              osc.start(at)
              osc.stop(at + 3.6)
            })
        }
      }
      if (drone) scheduleWorldCue()
    }, 11000 + Math.random() * 9000)
  }

  // Subtle single ICU monitor beep (less repetitive, more realistic)
  function scheduleEcgPulse() {
    if (ecgTimer) clearTimeout(ecgTimer)
    ecgTimer = setTimeout(() => {
      if (drone && ctx && ctx.state === 'running' && opts().musicEnabled === true) {
        const at = ctx.currentTime
        const level = volume() * 0.032
        if (level > 0) {
          const osc = ctx.createOscillator()
          const gain = ctx.createGain()
          osc.type = 'sine'
          osc.frequency.setValueAtTime(1046.5, at) // C6 hospital flat/beep pitch
          gain.gain.setValueAtTime(0.0001, at)
          gain.gain.exponentialRampToValueAtTime(level, at + 0.005)
          gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.095)
          osc.connect(gain)
          route(gain, 0.8)
          osc.start(at)
          osc.stop(at + 0.11)
        }
      }
      if (drone) scheduleEcgPulse()
    }, 4500 + Math.random() * 3500)
  }

  function stopDrone() {
    if (ecgTimer) { clearTimeout(ecgTimer); ecgTimer = null }
    if (seqTimer) { clearTimeout(seqTimer); seqTimer = null }
    if (eventTimer) { clearTimeout(eventTimer); eventTimer = null }
    if (!drone) return
    const { oscillators, lfo, filter, gain, roomSrc } = drone
    drone = null
    gain.gain.setTargetAtTime(0, ctx.currentTime, 0.14)
    for (const osc of oscillators) {
      osc.onended = () => { osc.disconnect(); filter.disconnect(); gain.disconnect() }
      osc.stop(ctx.currentTime + 0.45)
    }
    try { roomSrc?.stop(ctx.currentTime + 0.45); roomSrc?.disconnect() } catch { }
    try { lfo.stop(ctx.currentTime + 0.45); lfo.disconnect() } catch { }
  }

  function syncMusic() {
    if (!ctx) return
    if (opts().musicEnabled !== true) return stopDrone()
    ensureGraph()
    const target = volume() * 0.11
    if (!drone) {
      const filter = ctx.createBiquadFilter()
      const gain = ctx.createGain()
      filter.type = 'lowpass'
      filter.frequency.value = 145
      filter.Q.value = 2.4
      gain.gain.value = 0
      filter.connect(gain)
      route(gain, 0.65)

      // Very subdued cold sub-bed (D1 + A1 + F2 sine/triangle)
      const oscillators = [
        [36.71, 'sine', 0],
        [55.00, 'triangle', -3],
        [73.42, 'sine', 4]
      ].map(([frequency, type, detune]) => {
        const osc = ctx.createOscillator()
        osc.type = type
        osc.frequency.value = frequency
        osc.detune.value = detune
        osc.connect(filter)
        osc.start()
        return osc
      })

      // Faint bio-lab ventilation / cold room tone
      let roomSrc = null
      const buf = getNoiseBuffer()
      if (buf) {
        roomSrc = ctx.createBufferSource()
        const rf = ctx.createBiquadFilter()
        const rg = ctx.createGain()
        roomSrc.buffer = buf
        roomSrc.loop = true
        rf.type = 'bandpass'
        rf.frequency.value = 175
        rf.Q.value = 0.7
        rg.gain.value = 0.06
        roomSrc.connect(rf).connect(rg).connect(gain)
        roomSrc.start()
      }

      const lfo = ctx.createOscillator()
      const lfoGain = ctx.createGain()
      lfo.type = 'sine'
      lfo.frequency.value = 0.07
      lfoGain.gain.value = 55
      lfo.connect(lfoGain).connect(filter.frequency)
      lfo.start()

      drone = { oscillators, lfo, filter, gain, roomSrc, target: null }
      seqStep = 0
      schedulePulseSequencer()
      scheduleEcgPulse()
      scheduleWorldCue()
    }
    if (drone.target !== target) {
      drone.target = target
      drone.gain.gain.setTargetAtTime(target, ctx.currentTime, 0.3)
    }
  }

  function unlock() {
    if (!AudioCtx) return
    ctx ||= new AudioCtx()
    ensureGraph()
    if (ctx.state === 'suspended') ctx.resume().catch(() => { })
    syncMusic()
  }

  document.addEventListener('pointerdown', unlock, true)
  document.addEventListener('keydown', unlock, true)

  document.addEventListener('click', event => {
    const chalBtn = event.target.closest?.('.challenge button')
    if (chalBtn) { play('challenge'); return }
    const target = event.target.closest?.('.upg.can, .buyable.can, .clickable.can, .reset.can')
    if (target) { play(target.classList.contains('reset') ? 'reset' : 'buy'); return }
    const navBtn = event.target.closest?.('.treeNode, .tabButton')
    if (navBtn) play('tab', navBtn.classList.contains('tabButton') ? 'subtab' : 'layer')
  }, true)


  const popup = window.doPopup
  if (popup) window.doPopup = function (...args) {
    const title = String(args[2] || '')
    const result = popup.apply(this, args)
    play('popup', /saved|exported/i.test(title) ? 'save' : 'alert')
    return result
  }

  window.addEventListener('pt:popup', e => {
    const title = String(e?.detail?.title || '')
    play('popup', /saved|exported/i.test(title) ? 'save' : 'alert')
  })

  window.PlagueAudio = { play, syncMusic }
  setInterval(syncMusic, 250)
})()