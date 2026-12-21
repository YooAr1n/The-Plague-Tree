// The same entry runs as a page script and as a classic worker bootstrap.
// sim.worker.js still owns the scheduler, snapshot codec and action checks.
;(function () {
  'use strict'
  // Declared before the worker branch returns, so both sides can read it.
  const ARRAY_METHODS = ['push', 'pop', 'shift', 'unshift', 'splice', 'sort', 'reverse', 'fill']
  const node = typeof require === 'function' && typeof process !== 'undefined'
  if (node || typeof document === 'undefined') {
    if (node) require('./sim.worker.js')
    else importScripts('sim.worker.js' + self.location.search)
    installWorker(globalThis.PT)
    return
  }

  function installWorker(api) {
    const project = api.project, originalActions = api.actions
    const treeKeys = ('layerShown symbol image color canReset canClick deactivated notify prestigeNotify ' +
      'trueGlowColor tooltip tooltipLocked resource resourceSingular baseResource baseResourceSingular ' +
      'baseAmount requires nodeStyle branches hotkeys effect').split(' ')
    const playerKeys = 'points unlocked forceTooltip prevTab upgrades milestones achievements challenges activeChallenge'.split(' ')
    // Display callbacks run on the page, where unevaluated temp functions
    // start at decimalOne. Carry their inputs even when a control is locked.
    const displayFields = {
      buyables: ('max interval scale scStart bought gain speed bulk exp distant distantStart distantScale ' +
        'sStart sScale multInc speedbase bulkbase scalebase on div').split(' '),
      clickables: ['req', 'gain', 'next', 'gainmult', 'effectnext'],
      upgrades: ['softcapStart', 'softcapPower'],
      challenges: ['cp', 'countsAs'],
      milestones: ['toggles', 'effectDescription'],
      bars: ['req', 'width', 'height', 'direction']
    }
    function copyFields(dst, src, keys) {
      if (src) for (const k of keys) if (Object.hasOwn(src, k) && typeof src[k] !== 'function') dst[k] = src[k]
    }
    // Preserve the original Vue component contracts. Do not transfer layer
    // definitions, closures, currencyLocation back-references or the whole tmp.
    api.project = function (engine) {
      const view = project(engine), g = engine.g
      const { player: p, tmp: t } = g
      const visible = new Set(Object.keys(view.player.subtabs))
      view.options = engine.getOptions()
      copyFields(view.player, p, ['lastSafeTab', 'timePlayedReset', 'infoboxes', 'subtabs'])
      view.tmp.other = t.other
      for (const id of g.LAYERS) {
        const l = t[id]
        if (!l) continue
        const out = view.tmp[id] ||= {}
        const data = view.player[id] ||= {}
        copyFields(data, p[id], playerKeys)
        copyFields(out, l, treeKeys)
        if (!visible.has(id)) continue
        // Active resource fields and nonstandard layer-specific displays.
        if (p[id]) Object.assign(data, p[id])
        delete out.tabs
        delete out.content
        for (const key of Object.keys(l)) {
          const v = l[key]
          if (typeof v === 'function' || key === 'currencyLocation') continue
          if (key === 'tabFormat' || key === 'microtabs') {
            if (Array.isArray(v)) { out[key] = v; continue }
            const groups = key === 'tabFormat' ? { mainTabs: v } : v
            const tabs = {}
            for (const family in groups) {
              const choices = tabs[family] = {}
              for (const tab in groups[family]) {
                const def = groups[family][tab], item = choices[tab] = {}
                copyFields(item, def, ['unlocked', 'buttonStyle', 'glowColor', 'style', 'embedLayer',
                  'shouldNotify', 'prestigeNotify'])
                if (tab === p.subtabs[id]?.[family]) copyFields(item, def, ['content'])
              }
            }
            out[key] = key === 'tabFormat' ? tabs.mainTabs : tabs
          } else if (['upgrades','buyables','clickables','challenges','milestones','achievements','bars'].includes(key)) {
            const controls = out[key] ||= {}
            for (const k in v) {
              const c = v[k]
              if (c && typeof c === 'object') {
                const target = controls[k] ||= {}
                copyFields(target, c, ['title', 'name', 'description', 'tooltip', 'rewardDescription',
                  'challengeDescription', 'unlocked', 'canAfford', 'canBuy', 'canClick', 'canComplete',
                  'marked', 'buttonColor', 'done', 'requirementDescription', 'rewardDisplay',
                  'completionLimit', 'purchaseLimit', 'extra', 'total', 'cost', 'goalDescription', 'goal', 'style', 'display', 'effect',
                  'base', 'progress', 'fillStyle', 'borderStyle', 'baseStyle', 'textStyle',
                  'currencyInternalName', 'currencyLayer', 'currencyDisplayName', 'rewardEffect'])
                if (displayFields[key]) copyFields(target, c, displayFields[key])
              }
            }
          } else if (v === null || typeof v !== 'object' || v instanceof g.Decimal ||
                     Array.isArray(v) || ['infoboxes','componentStyles','style','midsection'].includes(key)) {
            out[key] = v
          }
        }
      }
      // Production display callbacks also read resources on other layers.
      if (engine.production) view.player = p
      delete view.tree // tree fields have been merged under their original layer IDs
      return view
    }

    // Resolve "next" on receipt, in the worker, so a busy renderer cannot submit
    // a stale applyTick. Explicitly scheduled Phase 2A messages retain their ticks.
    api.actions = engine => {
      const queue = []
      let seq = 0, ack = 0, last = 0
      const g = engine.g
      function execute(m) {
        const [a, b] = m.args
        switch (m.name) {
          case 'hotkey': {
            const key = g.hotkeys[a]
            if (key && g.player[key.layer].unlocked && g.tmp[key.layer].hotkeys[key.id].unlocked) key.onPress()
            break
          }
          case 'dismissPopup':
            g.activePopups = g.activePopups.filter(p => p.id !== a)
            break
          case 'toggleTooltip':
            if (g.player[a]) g.player[a].forceTooltip = !g.player[a].forceTooltip
            break
          case 'toggleInfo':
            if (Object.hasOwn(g.player.infoboxes[a] || {}, b)) {
              const box = g.player.infoboxes[a]
              box[b] = !box[b]
            }
            break
          case 'startChallenge': g.startChallenge(a, b); break
          case 'toggleAuto': g.toggleAuto(a); break
          case 'toggleOpt': g.toggleOpt(a); break
          case 'setLayerUnlocked':
            if (Object.hasOwn(g.layers, a) && typeof b === 'boolean') g.player[a].unlocked = b
            break
          case 'addPoints':
          case 'setLayerDecimal': {
            const add = m.name === 'addPoints'
            const path = add ? ['points'] : Array.isArray(b) ? b : [b]
            const parts = add ? b : m.args[2]
            if (!Object.hasOwn(g.layers, a) || !path.length || !Array.isArray(parts) ||
                parts.length !== 3 || !parts.every(Number.isFinite)) break
            let target, field = g.player[a]
            for (const key of path) {
              target = field
              if (typeof key !== 'string' || ['__proto__', 'prototype', 'constructor'].includes(key) ||
                  !target || typeof target !== 'object' || target instanceof g.Decimal ||
                  !Object.hasOwn(target, key)) return
              field = target[key]
            }
            if (!(field instanceof g.Decimal)) break
            const value = new g.Decimal(0)
            ;[value.sign, value.layer, value.mag] = parts
            if (add) g.addPoints(a, value)
            else target[path.at(-1)] = value
            break
          }
          case 'editPlayer': {
            const [path, method, values] = m.args
            const bad = k => typeof k !== 'string' || ['__proto__', 'prototype', 'constructor'].includes(k)
            if (!Array.isArray(path) || !path.length || path.some(bad) || !Array.isArray(values)) break
            const decode = v => {
              if (!v || typeof v !== 'object') return v
              if (v.$d) {
                const d = new g.Decimal(0)
                ;[d.sign, d.layer, d.mag] = v.$d
                return d
              }
              if (Array.isArray(v)) return v.map(decode)
              return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decode(x)]))
            }
            let parent = g, key = 'player'
            for (const next of path) {
              parent = parent[key]
              key = next
              if (!parent || typeof parent !== 'object') return
            }
            if (method === 'set') {
              // Whole-layer replacement stays unsupported.
              if (path.length > 1 || !Object.hasOwn(g.layers, key)) parent[key] = decode(values[0])
            } else if (ARRAY_METHODS.includes(method) && Array.isArray(parent[key])) {
              // A new array identity refreshes caches keyed on the old one.
              const list = parent[key].slice()
              list[method](...values.map(decode))
              parent[key] = list
            }
            break
          }
          case 'saveFeedback': g.saveFeedback(a); break
          case 'exportSaveFile':
            engine.events.push({ type: m.name, save: api.encodeExport(g.player, engine.getOptions()) })
            break
          case 'setDisplayOptions':
            g.setNotation(a)
            g.setUpdateRate(b)
            break
          case 'setNotation': g.setNotation(a); break
          case 'setCustomNotation': g.setCustomNotation(a); break
          case 'setUpdateRate': g.setUpdateRate(a); break
          case 'setAutosaveInterval': g.setAutosaveInterval(a); break
          case 'setDevSpeed': {
            if (a == null) {
              g.player.devSpeed = null
              break
            }
            if (!Array.isArray(a) || a.length !== 3 || a[0] !== 1 ||
                !Number.isInteger(a[1]) || a[1] < 0 || !Number.isFinite(a[2])) break
            const speed = new g.Decimal(0)
            ;[speed.sign, speed.layer, speed.mag] = a
            g.player.devSpeed = speed
            break
          }
          case 'adjustMSDisp': g.adjustMSDisp(); break
          case 'switchTheme': g.switchTheme(); break
          case 'keepGoing': g.keepGoing(); break
          case 'respecBuyables': {
            const group = g.layers[a]?.buyables
            // Earlier actions in this batch can change subtabs before tick refreshes tmp.
            if (b === true && group?.respec && g.run(group.showRespec, group) !== false) {
              g.run(group.respec, group)
              g.updateBuyableTemp(a)
              g.document.activeElement.blur()
            }
            break
          }
          default: {
            const action = originalActions(engine)
            action.enqueue({ ...m, seq: 1 }, m.applyTick - 1)
            action.drain(m.applyTick)
          }
        }
      }
      return {
        enqueue(m, tick) {
          const at = m.applyTick ?? tick + 1
          if (m.seq !== seq + 1 || !Number.isSafeInteger(at) || at <= tick || at < last ||
              !Array.isArray(m.args)) throw Error('Invalid action order')
          last = at
          seq = m.seq
          queue.push({ ...m, applyTick: at })
        },
        drain(tick) {
          while (!engine.restartMessage && queue.length && queue[0].applyTick === tick) {
            const m = queue.shift()
            execute(m)
            ack = m.seq
          }
          return ack
        }
      }
    }
  }

  const scriptURL = new URL(document.currentScript.src)
  // Worker imports inherit this query. Refresh them together for the new timer schema.
  scriptURL.searchParams.set('timers', '7')
  const production = document.currentScript.hasAttribute('data-production')
  const query = new URLSearchParams(location.search)
  const debug = query.get('debugWorker') === '1'
  const useWorker = location.protocol !== 'file:' && typeof window.Worker === 'function' &&
    !query.getAll('worker').includes('0') && (production || query.get('worker') === '1')
  if (!debug) {
    const style = document.createElement('style')
    style.textContent = '#proto-status { display:none !important }'
    document.head.appendChild(style)
  }
  function readImport(raw) {
    const data = PT.decodeExport(raw, getStartOptions())
    if (data.player.points == null) throw Error('Invalid player')
    const opts = data.settings
    if (opts && (!NOTATIONS.includes(opts.notation) || !themes.includes(opts.theme) ||
        !MS_SETTINGS.includes(opts.msDisplay) || !Number.isFinite(opts.updateRate) ||
        opts.updateRate < 10 || opts.updateRate > 60)) throw Error('Invalid options')
    return data
  }

  // Carry the result across the import reload only in this tab.
  function reloadAfterImport() {
    try { sessionStorage.setItem(getModID() + '_imported', '1') } catch { /* storage blocked */ }
    location.reload()
  }
  function showImportResult(feedback) {
    const key = getModID() + '_imported'
    try {
      if (!sessionStorage.getItem(key)) return
      sessionStorage.removeItem(key)
    } catch { return }
    feedback('imported')
  }

  // On unload, keep the comparison reference from the last successful save.
  function installLocalSaves() {
    showImportResult(saveFeedback)
    if (!window.PT?.decodeExport) return
    let reference = PT.referenceFields(player.stat)
    const saveLocal = window.save, importLocal = window.importSave
    window.save = (force, automatic) => {
      const live = player
      if (automatic && live) player = PT.progressPlayer(live, reference)
      try {
        const saved = saveLocal(force, automatic)
        if (saved && live && !automatic) reference = PT.referenceFields(live.stat)
        return saved
      } finally {
        if (live && live !== player) live.lastSave = player.lastSave
        player = live
      }
    }
    window.encodedExport = () => PT.encodeExport(player, options)
    window.importSave = (encoded, forced = false) => {
      const raw = encoded ?? prompt('Paste your save here')
      if (raw == null) return
      const previous = options
      try {
        const data = readImport(raw.trim())
        if (data.settings) options = data.settings
        importLocal(PT.encodeExport(data.player), forced, reloadAfterImport)
      } catch { saveFeedback('importFailed') }
      finally { options = previous }
    }
  }

  if (production && (!useWorker || !window.PT?.snapshotState)) {
    window.PT ||= {}
    window.PT.startBrowser = () => {
      if (debug) {
        const pill = document.getElementById('proto-status')
        pill.hidden = false
        pill.textContent = 'worker=0'
      }
      load()
      installLocalSaves()
    }
    return
  }
  // Only the standalone experiment uses isolated storage.
  const saveKey = 'The-Plague-Tree:worker-proto:v1'
  let persistent
  try { persistent = window.localStorage } catch { /* file: or blocked storage */ }
  const storage = new Map()
  if (!production) Object.defineProperty(window, 'localStorage', { value: {
    getItem: k => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: k => storage.delete(k)
  } })
  const raf = window.requestAnimationFrame.bind(window)
  const interval = window.setInterval.bind(window)
  // Suppress only the game's boot schedulers while the classic scripts load.
  window.requestAnimationFrame = fn => fn.name === 'frameLoop' ? 0 : raf(fn)
  window.setInterval = (fn, delay, ...args) =>
    /\/js\/(game|utils\/save)\.js(?:[?#]|$)/.test(document.currentScript?.src || '') ? 0 : interval(fn, delay, ...args)
  let worker, mode = 0, seq = 0, ack = 0, missed = 0, status, lastArrival, note = ''
  const period = 1000 / 60
  const pendingInputs = new Map()
  let devSpeedSeq = 0, applyingPlayer = false
  // Page-side arrays with a console mutation the worker has not acknowledged.
  const pendingArrays = new WeakMap()
  let lastAvgTickMs = 0
  function badge() {
    if (!debug || !status) return
    const value = 'worker=' + mode + ' · ack ' + ack + '/' + seq + ' · missed deadlines ' + missed + ' ' + note
    if (status.textContent !== value) status.textContent = value
  }
  function completed() {
    if (!debug) return
    const at = performance.now()
    if (lastArrival !== undefined) missed += Math.max(0, Math.round((at - lastArrival) / period) - 1)
    lastArrival = at
    badge()
  }
  function action(name, ...args) {
    worker.postMessage({ type: 'action', seq: ++seq, name, args })
    badge()
    return seq
  }
  function viewport() {
    return { type: 'viewport', width: innerWidth, height: innerHeight,
      scrollTop: document.getElementById('treeTab')?.scrollTop || 0 }
  }

  // Snapshot objects have null prototypes. Materialize normal Vue-owned containers
  // and patch leaves without replacing the root references captured by loadVue().
  function merge(dst, src, prune = false) {
    if (prune && !Array.isArray(dst)) {
      for (const k of Object.keys(dst)) {
        if (dst === player && k === 'devSpeed') continue
        if (!Object.hasOwn(src, k)) Vue.delete(dst, k)
      }
    }
    for (const k of Object.keys(src)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue
      const value = src[k], old = dst[k]
      if (Object.is(value, old) && Object.hasOwn(dst, k)) continue
      if (value instanceof Decimal) {
        if (old instanceof Decimal && Object.is(old.sign, value.sign) &&
            Object.is(old.layer, value.layer) && Object.is(old.mag, value.mag)) continue
        Vue.set(dst, k, Object.freeze(value))
      } else if (value && typeof value === 'object') {
        if (applyingPlayer && pendingArrays.get(old) > ack) continue
        const arr = Array.isArray(value)
        // Ownership caches key on array identity, length and last ID. A respec
        // or repurchase can also change only the middle of the list.
        if (k === 'upgrades' && arr && Array.isArray(old)) {
          if (old.length !== value.length || value.some((id, i) => id !== old[i])) {
            Vue.set(dst, k, value.slice())
          }
          continue
        }
        let target = old
        if (!old || typeof old !== 'object' || old instanceof Decimal || Object.isFrozen(old) ||
            arr !== Array.isArray(old)) {
          target = arr ? [] : {}
          Vue.set(dst, k, target)
        }
        merge(target, value, prune || k === 'style' || k === 'backgroundStyle')
      } else Vue.set(dst, k, value)
    }
    // Notify Vue 2 when a reset removes trailing entries, including the entire array.
    if (Array.isArray(src) && Array.isArray(dst) && dst.length > src.length) dst.splice(src.length)
  }

  // The worker sends the cost and prerequisite flag on each control, but
  // currencyLocation() points back to tmp.in and cannot cross the wire.
  function applyInfectionCurrency(layer, src) {
    if (!(src?.getIILeft instanceof Decimal) || !src.upgrades) return
    const balance = layer.getIILeft
    let location
    for (const id in src.upgrades) {
      if (src.upgrades[id]?.currencyInternalName !== 'getIILeft') continue
      const upg = layer.upgrades[id]
      if (upg.currencyLocation?.getIILeft !== balance) {
        location ||= Object.freeze({ getIILeft: balance })
        Vue.set(upg, 'currencyLocation', location)
      }
    }
  }

  // The cases/sec header is a Vue 2 computed. It only invalidates when a watched
  // property is assigned, so these exact Decimals must be replaced with a fresh
  // instance whenever their (sign, layer, mag) triple changes. merge() already
  // does this generically; assert it here as well so pointGen and the alternate
  // oomps rate text can never be left on a stale frozen instance.
  function applyHeaderDecimals(dst, src) {
    const same = (a, b) => a instanceof Decimal && b instanceof Decimal &&
      Object.is(a.sign, b.sign) && Object.is(a.layer, b.layer) && Object.is(a.mag, b.mag)
    const gen = src?.pointGen
    if (gen instanceof Decimal && !same(dst.pointGen, gen)) {
      Vue.set(dst, 'pointGen', Object.freeze(gen))
    }
    const other = src?.other
    if (other) {
      const target = dst.other || (dst.other = {})
      if (other.oomps instanceof Decimal && !same(target.oomps, other.oomps)) {
        Vue.set(target, 'oomps', Object.freeze(other.oomps))
      }
      if (typeof other.oompsMag === 'number' && target.oompsMag !== other.oompsMag) {
        Vue.set(target, 'oompsMag', other.oompsMag)
      }
    }
  }

  // canCompleteChallenge (js/game.js) and challengeStyle/maxedChallenge read
  // goal/canComplete/completionLimit on tmp[layer].challenges[id] plus the active
  // challenge on player[layer]. Re-assign a fresh frozen Decimal whenever the
  // goal triple changes so these helpers see the worker's exact value each tick.
  function applyChallengeState(p, t, view) {
    const same = (a, b) => a instanceof Decimal && b instanceof Decimal &&
      Object.is(a.sign, b.sign) && Object.is(a.layer, b.layer) && Object.is(a.mag, b.mag)
    const keys = ['goal', 'canComplete', 'completionLimit', 'currencyInternalName',
      'currencyLayer', 'rewardEffect']
    for (const layer of Object.keys(view?.tmp || {})) {
      const srcLayer = view.tmp[layer], dstLayer = t[layer]
      if (!srcLayer?.challenges || !dstLayer?.challenges) continue
      for (const id of Object.keys(srcLayer.challenges)) {
        const src = srcLayer.challenges[id], dst = dstLayer.challenges[id]
        if (!src || !dst) continue
        for (const k of keys) {
          const value = src[k], old = dst[k]
          if (value instanceof Decimal) {
            if (!same(old, value)) Vue.set(dst, k, Object.freeze(value))
          } else if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {
            if (old !== value) Vue.set(dst, k, value)
          }
        }
        // canCompleteChallenge resolves currencyInternalName through
        // currencyLocation, which the `in` challenges define as the global tmp.
        // Reconstitute that lookup from the already-applied global Decimal
        // (pointGen for 11/12) so currencyLocation[name].lt cannot be undefined.
        if (typeof src.currencyInternalName === 'string' && !('currencyLayer' in src)) {
          const name = src.currencyInternalName, value = t[name]
          if (value instanceof Decimal) {
            const old = dst.currencyLocation
            if (!old || !(old[name] instanceof Decimal) || !same(old[name], value)) {
              Vue.set(dst, 'currencyLocation', { [name]: value })
            }
          }
        }
      }
      const srcPlayer = view.player?.[layer], dstPlayer = p[layer]
      if (!srcPlayer || !dstPlayer) continue
      if ('activeChallenge' in srcPlayer && dstPlayer.activeChallenge !== srcPlayer.activeChallenge) {
        Vue.set(dstPlayer, 'activeChallenge', srcPlayer.activeChallenge)
      }
      const counts = srcPlayer.challenges
      if (Array.isArray(counts)) {
        const old = dstPlayer.challenges
        if (!Array.isArray(old) || old.length !== counts.length || counts.some((v, i) => old[i] !== v)) {
          Vue.set(dstPlayer, 'challenges', counts)
        }
      }
    }
  }

  // Reuse the production templates, replacing just their local player writes.
  function mountVue() {
    const register = Vue.component
    Vue.component = function (name, def) {
      if (name === 'infobox' && def) {
        def.template = def.template.replace('player.infoboxes[layer][data] = !player.infoboxes[layer][data]',
          'protoToggleInfo(layer, data)')
      }
      if (def && ['text-input', 'slider', 'drop-down', 'respec-button'].includes(name)) {
        const kind = name === 'respec-button' ? 'checkbox' : name
        const prop = vm => kind === 'checkbox' ? 'noRespecConfirm' :
          kind === 'text-input' ? vm.data : vm.data[0]
        def.computed = { ...def.computed, protoInput: {
          get() { return player[this.layer][prop(this)] },
          set(value) {
            const layer = this.layer, key = prop(this)
            const sent = action('setPlayerProp', layer, key, value, kind)
            const plainText = layer === 'stat' && (key === 'customName' || key === 'customHeightCm')
            const displayed = kind === 'text-input' && !plainText ? toValue(value, player[layer][key]) : value
            pendingInputs.set(layer + ':' + key, { layer, key, sent, displayed })
            Vue.set(player[layer], key, displayed)
          }
        } }
        def.template = def.template
          .replace(/v-on:change="player\[layer\]\[data\] = [^"]*"/, 'v-on:change="protoInput = $event.target.value"')
          .replace(/v-model="player\[layer\](?:\[data(?:\[0\])?\]|\.noRespecConfirm)"/g, 'v-model="protoInput"')
      }
      return register.apply(this, arguments)
    }
    try { loadVue(true) } finally { Vue.component = register }
  }

  function decimalParts(value) {
    const parts = [value.sign, value.layer, value.mag]
    if (!parts.every(Number.isFinite)) throw new TypeError('Expected a finite Decimal')
    return parts
  }

  function routeControls() {
    if (production) document.querySelector('#app .popup')?.setAttribute('v-on:click', 'protoDismiss(popup.id, index)')
    window.getAvgTickTime = () => lastAvgTickMs
    // routeControls() only runs in worker mode. The header's rateText in
    // js/components.js calls getPointGen(); point it at the worker's live
    // tmp.pointGen (already synced as an exact Decimal triple) so Vue tracks
    // that property and refreshes "(X/sec)" when the triple changes.
    window.getPointGen = () => tmp.pointGen
    window.addPoints = (layer, gain) => {
      if (!Object.hasOwn(layers, layer) || !(player[layer]?.points instanceof Decimal))
        throw new TypeError('Expected a layer with points')
      action('addPoints', layer, decimalParts(new Decimal(gain)))
    }
    window.respecBuyables = layer => {
      if (player[layer].noRespecConfirm || confirm(tmp[layer].buyables.respecMessage ||
          'Are you sure you want to respec? This will force you to do a "' + (tmp[layer].name || layer) + '" reset as well!')) {
        action('respecBuyables', layer, true)
      }
    }
    for (const name of ['buyUpgrade', 'buyBuyable', 'clickClickable', 'startChallenge']) {
      window[name] = (layer, id) => action(name, layer, Number(id))
    }
    window.buyUpg = window.buyUpgrade
    window.doReset = layer => action('doReset', layer)
    window.showTab = tab => action('switchTab', tab)
    window.showNavTab = (tab, prev) => action('switchTab', null, tab, null, prev)
    // The original tab-buttons handler writes subtabs before refreshing content.
    systemComponents['tab-buttons'].template = systemComponents['tab-buttons'].template.replace(
      'player.subtabs[layer][name] = tab; updateTabFormats(); needCanvasUpdate = true;',
      'protoSubtab(layer, name, tab);')
    Vue.prototype.protoSubtab = (layer, family, tab) => action('switchTab', layer, null, { [family]: tab })
    systemComponents['tree-node'].template = systemComponents['tree-node'].template.replace(
      'player[layer].forceTooltip = !player[layer].forceTooltip', 'protoToggleTooltip(layer)')
    Vue.prototype.protoToggleTooltip = layer => action('toggleTooltip', layer)
    Vue.prototype.protoToggleInfo = (layer, id) => action('toggleInfo', layer, id)
    window.importSave = (encoded, forced = false) => {
      const raw = encoded ?? prompt('Paste your save here')
      if (raw == null) return
      try {
        const { player: parsed } = readImport(raw.trim())
        if (parsed.versionType && parsed.versionType !== 'c0v1d' && parsed.versionType !== getModID() && !forced &&
            !confirm('This save appears to be for a different mod! Are you sure you want to import?')) return
        action('importSave', raw.trim(), true)
      } catch { action('saveFeedback', 'importFailed') }
    }
    const pickSaveFile = window.importSaveFile
    window.importSaveFile = () => pickSaveFile(result => action('saveFeedback', result))
    window.exportSaveFile = () => action('exportSaveFile')
    window.hardReset = resetOptions => {
      if (confirm(production ? 'Are you sure you want to do this? You will lose all your progress!' :
          'Reset this experiment? All progress in this session will be lost.')) {
        action('hardReset', !!resetOptions, true)
      }
    }
    for (const name of ['toggleOpt', 'toggleAuto', 'setNotation', 'setCustomNotation', 'switchTheme', 'adjustMSDisp',
      'keepGoing', 'save', 'exportSave']) window[name] = (...args) => action(name, ...args)
    PT.setDisplayOptions = (notation, rate) => action('setDisplayOptions', notation, rate)
    window.setUpdateRate = value => action('setUpdateRate', value)
    window.setAutosaveInterval = value => action('setAutosaveInterval', value)
    window.saveGame = () => action('save')
    document.onkeydown = e => {
      shiftDown = e.shiftKey
      ctrlDown = e.ctrlKey
      if (tmp.gameEnded && !player.keepGoing) return
      const key = (e.ctrlKey ? 'ctrl+' : '') + e.key
      if (!onFocused && hotkeys[key]) {
        if (e.ctrlKey) e.preventDefault()
        action('hotkey', key)
      }
    }
    Vue.prototype.protoDismiss = id => action('dismissPopup', id)
  }

  // Forward console writes to layer data. Installed before Vue wraps the setters.
  function installLayerEdits() {
    const guarded = new WeakMap()
    let mutating = false
    const encode = value => {
      if (value instanceof Decimal) return { $d: decimalParts(value) }
      if (!value || typeof value !== 'object') return value
      if (Array.isArray(value)) return value.map(encode)
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encode(v)]))
    }

    function guard(target, path, key) {
      let current = target[key], sent = 0
      Object.defineProperty(target, key, {
        configurable: true, enumerable: true,
        get() { return current },
        set(value) {
          if (mutating) {
            current = value
            return
          }
          if (applyingPlayer) {
            if (ack >= sent) {
              current = value
              instrument(current, [...path, key])
            }
            return
          }
          if (value === current) return
          const next = current instanceof Decimal ? Object.freeze(new Decimal(value)) : value
          sent = action('editPlayer', [...path, key], 'set', [encode(next)])
          current = next
          instrument(current, [...path, key])
          // Vue 2 does not watch array indexes, so notify it directly.
          if (Array.isArray(target)) {
            pendingArrays.set(target, sent)
            target.__ob__?.dep.notify()
          }
        }
      })
    }

    function instrument(target, path) {
      if (!target || typeof target !== 'object' || target instanceof Decimal || Object.isFrozen(target)) return
      let keys = guarded.get(target)
      const fresh = !keys
      if (fresh) guarded.set(target, keys = new Set())
      if (Array.isArray(target)) {
        for (const key of keys) if (Number(key) >= target.length) keys.delete(key)
        if (fresh) wrapArray(target, path)
      }
      for (const key of Object.keys(target)) {
        if (keys.has(key)) continue
        keys.add(key)
        guard(target, path, key)
        instrument(target[key], [...path, key])
      }
    }

    function wrapArray(list, path) {
      for (const name of ARRAY_METHODS) {
        Object.defineProperty(list, name, {
          configurable: true, writable: true, enumerable: false,
          value(...args) {
            // Send first: an invalid argument must not change only the page.
            if (!applyingPlayer) pendingArrays.set(list, action('editPlayer', path, name, args.map(encode)))
            const before = mutating
            mutating = true
            try {
              // The prototype method is Vue's, so the page still re-renders.
              return Object.getPrototypeOf(list)[name].apply(list, args)
            } finally {
              mutating = before
              instrument(list, path)
            }
          }
        })
      }
    }

    for (const key of Object.keys(player)) {
      // devSpeed has its own setter. Layer objects themselves are not replaceable.
      if (key === 'devSpeed') continue
      if (!Object.hasOwn(layers, key)) guard(player, [], key)
      instrument(player[key], [key])
    }
  }

  function mountTargets() {
    options = getStartOptions()
    player = getStartPlayer()
    player.timePlayed = new Decimal(0)
    player.realTimePlayed = 0
    let speed = null
    Object.defineProperty(player, 'devSpeed', {
      configurable: true, enumerable: true,
      get() { return speed },
      set(value) {
        if (applyingPlayer) {
          if (ack >= devSpeedSeq) speed = value
          return
        }
        const edit = { devSpeed: value }
        normalizeDevSpeed(edit)
        const next = edit.devSpeed
        devSpeedSeq = action('setDevSpeed', next == null ? null : [next.sign, next.layer, next.mag])
        speed = next == null ? null : Object.freeze(new Decimal(next))
      }
    })
    updateLayers()
    setupModInfo()
    setupTemp() // Allocate defaults and function slots only. No temp evaluation.
    routeControls()
  }

  const receiver = PT.snapshotState()
  let unloadView, displayDue, savedReference
  function snapshot(m) {
    if (m.ack < ack || m.ack > seq) throw Error('Invalid worker acknowledgement')
    const view = PT.applySnapshot(receiver, m, Decimal)
    const first = m.tick === 1
    if (first) {
      mountTargets()
      savedReference = PT.referenceFields(view.player.stat)
      displayDue = createDisplayGate()
    }
    // Decode every delta and deliver every event. Only the Vue projection
    // can skip ticks; unload saves must retain the latest complete state.
    if (production) unloadView = view.options.autosave ? view : null
    const present = first || m.ack !== ack
    frameCount = m.tick
    ack = m.ack
    if (displayDue(getUpdateRate(view.options), present)) presentSnapshot(view, m)
    worker.postMessage({ type: 'recycle', numbers: m.numbers, flags: m.flags },
      [m.numbers.buffer, m.flags.buffer])
    let canvas = first
    for (const event of m.events) {
      if (event.type === 'canvas' || event.type === 'reload') canvas = true
      if (event.type === 'blur') document.activeElement?.blur()
      if (event.type === 'save') {
        try {
          persist(event)
          savedReference = event.reference
          if (!production) {
            persistent.setItem(saveKey, JSON.stringify({ save: event.save, options: event.options }))
          }
          action('saveFeedback', event.automatic ? 'autosaved' : 'saved')
        } catch {
          note = 'Save failed'
          action('saveFeedback', 'failed')
        }
      }
      if (event.type === 'exportSave') {
        copyExport(event.save, result => action('saveFeedback', result))
      }
      if (event.type === 'exportSaveFile') {
        downloadSaveFile(event.save, result => action('saveFeedback', result))
      }
      // Popup and particle lists arrive through the Vue projection.
      window.dispatchEvent(new CustomEvent('pt:' + event.type, { detail: event }))
    }
    if (canvas) Vue.nextTick(resizeCanvas)
    completed()
  }

  function presentSnapshot(view, m) {
    const first = m.tick === 1
    const theme = options.theme, hq = options.hqTree
    merge(options, view.options)
    // Materialize authoritative tmp Decimals before player.activeChallenge:
    // canCompleteChallenge/challengeStyle resolve through tmp during render, so
    // the goal and currencyLocation[name] values must already be valid Decimals.
    lastAvgTickMs = m.avgTickMs
    const things = view.tmp.displayThings
    if (Array.isArray(things)) {
      for (let i = 0; i < things.length; i++) {
        if (typeof things[i] === 'string' && things[i].startsWith('Last save was ')) {
          things[i] = things[i].replace(/Average tick time: [\d.]+ms\/tick\./,
            'Average tick time: ' + lastAvgTickMs.toFixed(4) + 'ms/tick.')
        }
      }
    }
    merge(tmp, view.tmp)
    applyInfectionCurrency(tmp.in, view.tmp.in)
    applyHeaderDecimals(tmp, view.tmp)
    // Never echo snapshots as console edits or overwrite an unacknowledged edit.
    applyingPlayer = true
    try {
      if (!Object.hasOwn(view.player, 'offTime')) player.offTime = undefined
      applyChallengeState(player, tmp, view)
      if (!Object.hasOwn(view.player, 'devSpeed')) player.devSpeed = undefined
      merge(player, view.player, production)
      for (const [id, edit] of pendingInputs) {
        if (edit.sent <= m.ack) pendingInputs.delete(id)
        else if (player[edit.layer]) Vue.set(player[edit.layer], edit.key, edit.displayed)
      }
    } finally {
      applyingPlayer = false
    }
    merge(activePopups, view.popups, true)
    merge(particles, view.particles, true)
    if (first || theme !== options.theme) changeTheme()
    if (first || hq !== options.hqTree) changeTreeQuality()
    if (first) {
      installLayerEdits()
      mountVue()
      showImportResult(result => action('saveFeedback', result))
      // Unload cannot wait for a worker reply. Preserve the last saved options.
      if (production) window.onbeforeunload = () => {
        if (!unloadView) return
        const progress = PT.progressPlayer(unloadView.player, savedReference)
        persist({ save: PT.encodeRecord({ ...progress, lastSave: Date.now() }) })
      }
      watchAutosave(() => action('save', 'autosave'))
    }
  }

  function persist(event) {
    localStorage.setItem(getModID(), event.save)
    if (event.options !== undefined) localStorage.setItem(getModID() + '_options', event.options)
  }

  function reference(save, settings) {
    mode = 0
    Vue.prototype.protoDismiss = (id, index) => activePopups.splice(index, 1)
    const encode = obj => btoa(unescape(encodeURIComponent(JSON.stringify(obj))))
    if (save) localStorage.setItem(getModID(), encode(save))
    localStorage.setItem(getModID() + '_options', encode(settings))
    load()
    installLocalSaves()
    const run = window.tick
    window.tick = () => {
      const before = frameCount
      run()
      if (frameCount !== before) completed()
    }
    interval(() => { if (document.hidden) tick() }, 50)
    interval(() => { needCanvasUpdate = true }, 500)
    raf(frameLoop)
    badge()
  }

  PT.startBrowser = async () => {
    window.requestAnimationFrame = raf
    window.setInterval = interval
    window.onbeforeunload = null
    status = document.getElementById('proto-status')
    if (status) status.hidden = !debug
    mode = +useWorker
    const settings = { notation: 'Cancer', offlineProd: false, updateRate: 60 }
    let save, optionsSave, mounted = false
    function error(e) {
      worker?.terminate()
      note = 'Stopped: ' + (e.message || e)
      badge()
      console.error(e)
      if (production && !mounted) {
        const url = new URL(location.href)
        url.searchParams.set('worker', '0')
        location.replace(url)
      } else if (production) alert(note)
    }
    try {
      if (location.protocol === 'file:') {
        note = 'File mode · fresh game. Serve the game folder over HTTP for workers.'
        return reference(null, settings)
      }
      const stored = !production && mode && persistent?.getItem(saveKey)
      if (production) {
        save = localStorage.getItem(getModID())
        optionsSave = localStorage.getItem(getModID() + '_options')
      } else if (stored) {
        const record = JSON.parse(stored)
        save = record.save
        if (record.options) Object.assign(settings, JSON.parse(decodeURIComponent(escape(atob(record.options)))))
      } else {
        const response = await fetch('tools/PlagueTree-LateGame-Fixture.json')
        if (!response.ok) throw Error('Late-game fixture HTTP ' + response.status)
        save = await response.json()
      }
      if (!mode) return reference(save, settings)
      badge()
      worker = new Worker(scriptURL)
      worker.onerror = error
      worker.onmessage = ({ data: m }) => {
        try {
          if (m.type === 'error') throw Error(m.error)
          if (production && m.type === 'restart') {
            window.onbeforeunload = null
            persist(m)
            worker.terminate()
            if (m.imported) reloadAfterImport()
            else location.reload()
          }
          if (m.type === 'snapshot') {
            snapshot(m)
            mounted = true
          }
        } catch (e) { error(e) }
      }
      const gameQuery = new URL(document.getElementById('game-script').src).search
      worker.postMessage({ type: 'init', protocol: 1, production, save, optionsSave, options: production ? undefined : settings,
        gameQuery, pageBaseSpeed: baseGameSpeed.toString(),
        startMs: Date.now(), viewport: viewport() })
      const sendView = () => worker.postMessage(viewport())
      addEventListener('resize', sendView)
      document.addEventListener('scroll', sendView, true)
    } catch (e) { error(e) }
  }
})()
