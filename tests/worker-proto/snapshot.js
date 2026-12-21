// Shared classic script. A schema contains only paths and slot types, never game functions.
;(function (PT) {
  'use strict'
  // Loaded after the engine shims in the worker, also used by headless replay.
  if (PT.boot && typeof WebAssembly !== 'undefined') {
    try {
      if (typeof require === 'function') require('./wasm-kernel.js')
      else if (typeof importScripts === 'function') importScripts('wasm-kernel.js' + self.location.search)
    } catch (error) {
      console.warn('Keeping JavaScript bulk pricing', error)
    }
  }
  const fields = names => names.split(' ')
  const referenceFields = fields('heightPreset customName customHeightCm')
  PT.referenceFields = stat => pick(stat, referenceFields)
  PT.progressPlayer = (player, reference) => {
    if (!reference || referenceFields.every(key => player.stat[key] === reference[key])) return player
    return { ...player, stat: { ...player.stat, ...reference } }
  }
  PT.encodeRecord = data => btoa(unescape(encodeURIComponent(JSON.stringify(data))))
  // Keep the original top-level player shape and JSON.parse(atob(...)) format.
  PT.encodeExport = (player, options) => btoa(JSON.stringify(options ? { ...player, __plagueOptions: options } : player)
    .replace(/[^\x00-\x7f]/g, ch => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0')))
  PT.decodeExport = (raw, defaults) => {
    // The replay and standalone worker also accept an already decoded player.
    const player = typeof raw === 'string' ? JSON.parse(atob(raw)) : structuredClone(raw)
    if (!player || typeof player !== 'object' || Array.isArray(player)) throw Error('Invalid player')
    const saved = player.__plagueOptions
    delete player.__plagueOptions
    let settings
    if (saved !== undefined) {
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw Error('Invalid options')
      settings = defaults
      for (const key of Object.keys(defaults)) {
        if (!Object.hasOwn(saved, key)) continue
        if (typeof saved[key] !== typeof defaults[key]) throw Error('Invalid option: ' + key)
        settings[key] = saved[key]
      }
    }
    if (player.stat && player.stat.customHeightCm == null && player.stat.customHeight != null)
      player.stat.customHeightCm = String(player.stat.customHeight)
    return { player, settings }
  }
  const globalPlayer = fields('points tab navTab keepGoing time timePlayed realTimePlayed timePlayedReset devSpeed offTime lastSave')
  const globalTmp = fields('gameEnded scrolled backgroundStyle displayThings')
  const otherFields = fields('oomps oompsMag splitScreen screenWidth screenHeight')
  const treeFields = fields('symbol layerShown color notify prestigeNotify trueGlowColor nodeStyle branches image')
  // Cases/sec header rate. These are always carried as exact 3-slot Decimals
  // ([sign, layer, mag]) so applySnapshot can rebuild a fresh Decimal on the
  // main thread whenever the worker value changes.
  const headerDecimals = fields('pointGen')
  const otherDecimals = fields('oomps')
  const resources = fields('points best total unlocked upgrades milestones achievements challenges activeChallenge buyables clickables resetTime virus casualty severity')
  const layerFields = fields('name resource resourceSingular baseResource baseResourceSingular type color style effect baseAmount requires resetGain nextAt nextAtDisp canReset canBuyMax deactivated notify prestigeNotify trueGlowColor passiveGeneration resetDescription prestigeButtonText componentStyles')
  const controlFields = fields('title name description cost base effect unlocked canBuy canAfford canClick canComplete purchaseLimit extra total progress style buttonStyle textStyle tooltip rewardEffect rewardDescription challengeDescription requirementDescription goal goalDescription completionLimit')
  // canCompleteChallenge (js/game.js) and challengeStyle/maxedChallenge read these
  // on tmp[layer].challenges[id]. Carry them even for locked challenges; a Decimal
  // goal is packed as an exact [sign, layer, mag] triple by compile()/write().
  const challengeFields = fields('goal canComplete completionLimit currencyInternalName currencyLayer')
  const controlKeys = controlFields.concat(challengeFields)
  const lockedControlKeys = fields('unlocked canAfford canBuy canClick canComplete').concat(challengeFields)
  const groupFields = fields('rows cols showRespec respecText respecMessage showMasterButton')
  const tabFields = fields('embedLayer content style unlocked shouldNotify prestigeNotify glowColor buttonStyle')
  const pick = (obj, keys) => {
    const out = {}
    if (obj) for (const k of keys) if (obj[k] !== undefined && typeof obj[k] !== 'function') out[k] = obj[k]
    return out
  }

  // Only input properties declared by the active layout are writable.
  PT.eachInput = function (g, id, visit) {
    const layer = g.tmp[id], selected = g.player.subtabs?.[id]
    if (!layer) return
    function walk(row) {
      if (!Array.isArray(row)) return
      const [kind, data] = row
      if (kind === 'text-input') visit(data, kind)
      else if (kind === 'slider' || kind === 'drop-down') visit(data?.[0], kind)
      else for (const child of row) if (Array.isArray(child)) walk(child)
    }
    walk(layer.midsection)
    walk(Array.isArray(layer.tabFormat) ? layer.tabFormat : layer.tabFormat?.[selected?.mainTabs]?.content)
    for (const family in layer.microtabs) walk(layer.microtabs[family][selected?.[family]]?.content)
    if (layer.buyables?.respec && layer.buyables.showRespec !== false) visit('noRespecConfirm', 'checkbox')
  }

  PT.project = function (engine) {
    const { player: p, tmp: t } = engine.g, D = engine.g.Decimal
    engine.g.ensurePlayerTimes(p)
    const player = pick(p, globalPlayer), tmp = pick(t, globalTmp)
    player.subtabs = {}
    // Always emit pointGen as a Decimal, so compile()/write() pack its exact
    // [sign, layer, mag] triple every tick instead of a generic object slot.
    for (const k of headerDecimals) if (t[k] instanceof D) tmp[k] = t[k]
    // The `in` challenges (11/12) resolve currencyInternalName through
    // currencyLocation(), which returns the global tmp. Keep those exact Decimal
    // targets in the projection so the bridge can reconstitute the .lt lookup.
    for (const layer of engine.g.LAYERS) {
      const challenges = t[layer]?.challenges
      if (!challenges) continue
      for (const id of Object.keys(challenges)) {
        const c = challenges[id], name = c?.currencyInternalName
        if (!name || !c.currencyLocation) continue
        const location = typeof c.currencyLocation === 'function' ? c.currencyLocation.call(c) : c.currencyLocation
        if (location === t && t[name] instanceof D) tmp[name] = t[name]
      }
    }
    tmp.other = pick(t.other, otherFields)
    // The alternate rate text reads oomps/OOM magnitude; keep the same exact
    // Decimal and value packing for those fields.
    for (const k of otherDecimals) if (t.other?.[k] instanceof D) tmp.other[k] = t.other[k]
    const visible = new Set([p.tab, p.navTab])
    const tree = {}
    if (visible.has('tree-tab')) {
      for (const id of engine.g.LAYERS) {
        const l = t[id]
        if (l?.layerShown) tree[id] = pick(l, treeFields)
      }
    }
    for (const id of visible) {
      if (!id || id === 'none' || !Object.hasOwn(t, id)) continue
      const l = t[id], selected = p.subtabs?.[id] || {}
      player.subtabs[id] = selected
      player[id] = pick(p[id], resources)
      PT.eachInput(engine.g, id, prop => {
        if (typeof prop === 'string' && Object.hasOwn(p[id], prop)) player[id][prop] = p[id][prop]
      })
      const target = tmp[id] = pick(l, layerFields)
      // II upgrades spend a derived balance on tmp.in. Pack the Decimal once,
      // never the currencyLocation back-reference to the whole layer.
      if (id === 'in' && l.getIILeft instanceof D) target.getIILeft = l.getIILeft
      target.tabs = {}
      function include(family, tab) {
        if (!tab) return
        if (tab.embedLayer) visible.add(tab.embedLayer)
        target.tabs[family] = pick(tab, tabFields)
      }
      if (Array.isArray(l.tabFormat)) target.content = l.tabFormat
      else include('mainTabs', l.tabFormat?.[selected.mainTabs])
      for (const family in l.microtabs) include(family, l.microtabs[family][selected[family]])
      for (const kind of ['upgrades', 'buyables', 'clickables', 'challenges', 'milestones', 'achievements', 'bars']) {
        if (!l[kind]) continue
        const list = target[kind] = pick(l[kind], groupFields)
        for (const k of Object.keys(l[kind])) {
          const control = l[kind][k]
          if (!control || typeof control !== 'object' || !/^\d+$/.test(k)) continue
          // Explicit false flags clear stale Vue state on a lock transition.
          // Preserve absent predicates: an upgrade without canAfford uses its cost.
          list[k] = pick(control, control.unlocked === false ? lockedControlKeys : controlKeys)
        }
      }
    }
    if (p.stat) Object.assign(player.stat ||= {}, PT.referenceFields(p.stat))
    return { player, tmp, tree, options: pick(engine.getOptions(), ['notation', 'customAlphabet', 'theme', 'forceOneTab']),
      popups: engine.g.activePopups, particles: engine.g.particles }
  }

  PT.snapshotState = () => ({ schema: 0, tick: 0, strings: [], pool: [] })
  PT.recycle = function (state, numbers, flags) {
    if (numbers instanceof Float64Array && flags instanceof Uint8Array && state.pool.length < 4)
      state.pool.push({ numbers, flags })
  }

  // The bridge extends project() with additional fields. Compile its actual
  // output, so the manual replay and the browser share the same wire format.
  const controlGroups = new Set(['upgrades', 'buyables', 'clickables', 'challenges', 'milestones', 'achievements', 'bars'])
  const kind = (x, D) => x === null ? 'null' : typeof x !== 'object' ? typeof x
    : x instanceof D ? 'decimal' : Array.isArray(x) ? 'array' : 'object'

  function compile(engine, version) {
    const g = engine.g, p = g.player, t = g.tmp, D = g.Decimal
    const view = PT.project(engine)
    const bridge = !Object.hasOwn(view, 'tree')
    const shape = [], objects = [], slots = [], checks = []
    let numbers = 0, flags = 0, strings = 0
    // The engine has no mandatory structure counter. Guard changes made by
    // automation too, including unlocks and in-place subtab/collection edits.
    const watch = (read, initial = read()) => checks.push(() => Object.is(read(), initial))
    const countKeys = obj => {
      let count = 0
      for (const k in obj) if (Object.hasOwn(obj, k)) count++
      return count
    }
    watch(() => g.player)
    watch(() => g.tmp)
    watch(() => Object.hasOwn(p, 'lastSave'))
    watch(() => p.devSpeed !== undefined)
    watch(() => p.tab)
    watch(() => p.navTab)
    watch(() => p.subtabs)
    // The projected keys include embedded layers. The bridge exposes all
    // selections, so its plan still guards every layer.
    for (const id of Object.keys(view.player.subtabs)) {
      const selection = p.subtabs[id]
      watch(() => p.subtabs[id])
      if (!selection) continue
      const keys = Object.keys(selection)
      watch(() => countKeys(selection))
      for (const k of keys) watch(() => selection[k])
    }
    if (bridge) watch(() => countKeys(p.subtabs))
    if (!bridge && (p.navTab === 'tree-tab' || p.tab === 'tree-tab')) {
      for (const id of g.LAYERS) watch(() => !!t[id]?.layerShown)
    }
    // Parent slots precede children, so replacing a nested object never
    // leaves a descriptor pointing at an obsolete owner.
    const roots = { player: p, tmp: t, tree: t, options: engine.getOptions(),
      popups: g.activePopups, particles: g.particles }
    const root = { value: roots }
    function visit(x, path, owner, key) {
      const type = kind(x, D)
      if (type === 'function') { watch(() => typeof owner.value[key]); return }
      const slot = { owner, key, type }
      if (type === 'object' || type === 'array') {
        const raw = owner.value?.[key]
        slot.value = raw
        slot.length = Array.isArray(raw) ? raw.length : -1
        // Layer definitions and control owners have fixed keys within a plan.
        // Mutable collections (particles, popup lists, styles, etc.) can grow
        // without an action. Dense arrays need just their length and slot types.
        const fixed = raw === t || (raw === p && !engine.production) || (!bridge && raw === p.subtabs) ||
          (path[0] === 'tree' && path.length === 2) ||
          (path[0] === 'tmp' && ((path.length === 2 && Object.hasOwn(g.layers, key)) || (path.length === 4 && controlGroups.has(path[2]))))
        slot.keys = null
        if (raw && !fixed) {
          const keys = Object.keys(raw)
          if (slot.length < 0 || keys.length !== slot.length) slot.keys = keys
        }
        slot.identity = fixed
        if (raw && x !== raw && !Array.isArray(raw)) {
          let optional
          if (raw === p) optional = globalPlayer
          else if (raw === t) optional = globalTmp
          else if (path[0] === 'tmp' && path.length === 2) optional = layerFields
          else if (path[0] === 'tmp' && path.length === 4 && controlGroups.has(path[2])) optional = controlFields
          else if (path[0] === 'player' && path.length === 2 && key !== 'subtabs') optional = resources
          if (optional) {
            const missing = optional.filter(k => !Object.hasOwn(x, k) && Object.hasOwn(raw, k) && raw[k] === undefined)
            if (missing.length) slot.missing = missing
          }
        }
        slot.locked = path.length === 4 && path[0] === 'tmp' && controlGroups.has(path[2])
          ? raw?.unlocked === false : undefined
        objects.push(slot)
        // Challenge goal/canComplete are lazy per-layer temp values: they may be
        // computed after the first projection. In worker mode nothing else watches
        // control key presence, so rebuild the shape when these appear or vanish.
        if (path.length === 4 && path[0] === 'tmp' && path[2] === 'challenges') {
          for (const k of challengeFields) watch(() => raw ? Object.hasOwn(raw, k) : false)
        }
        shape.push([path, type === 'array' ? x.length : 'object'])
        if (!bridge && path.length === 3 && path[0] === 'tmp' && controlGroups.has(key)) {
          for (const id of Object.keys(raw)) {
            if (!Object.hasOwn(x, id)) watch(() => raw[id]?.unlocked === false)
          }
        }
        for (const k of Object.keys(x)) {
          let parent = slot, prop = k
          // Phase 2A aliases selected content and the visible tree. The
          // browser bridge instead uses the original tabFormat paths.
          if (!bridge && path[0] === 'tmp' && path.length === 2) {
            const l = t[key]
            if (k === 'content') prop = 'tabFormat'
            if (k === 'tabs') {
              const selected = p.subtabs[key] || {}
              const tabs = {}
              watch(() => l.tabFormat)
              watch(() => l.microtabs)
              for (const family of Object.keys(x.tabs)) {
                const defs = family === 'mainTabs' ? l.tabFormat : l.microtabs[family]
                const choice = selected[family]
                tabs[family] = defs[choice]
                watch(() => defs[choice])
              }
              parent = { value: { tabs } }
            }
          }
          visit(x[k], path.concat(k), parent, prop)
        }
        return
      }
      const code = { decimal: 'd', number: 'n', boolean: 'b', string: 's' }[type] || type
      shape.push([path, code])
      if (code === 'd') numbers += 3
      if (code === 'n') numbers++
      if (code === 'b') flags++
      if (code === 's') strings++
      slot.code = code
      slots.push(slot)
    }
    shape.push([[], 'object'])
    for (const k of Object.keys(view)) visit(view[k], [k], root, k)
    return { roots, shape, objects, slots, checks, numbers, flags, strings, version, project: PT.project }
  }

  function current(plan, engine, version) {
    if (!plan || plan.version !== version || plan.project !== PT.project) return false
    for (const check of plan.checks) if (!check()) return false
    plan.roots.popups = engine.g.activePopups
    plan.roots.particles = engine.g.particles
    for (const slot of plan.objects) {
      const value = slot.owner.value?.[slot.key]
      if (slot.locked !== undefined && (value?.unlocked === false) !== slot.locked) return false
      if (slot.identity && value !== slot.value) return false
      if (slot.missing) for (const k of slot.missing) if (value?.[k] !== undefined) return false
      if (value !== slot.value && kind(value, engine.g.Decimal) !== kind(slot.value, engine.g.Decimal)) return false
      if (slot.length >= 0 && value.length !== slot.length) return false
      if (slot.keys && (value !== slot.value || !Object.isFrozen(value))) {
        // No path construction or JSON schema serialization on an unchanged tick.
        let i = 0
        for (const k in value) {
          if (Object.hasOwn(value, k) && slot.keys[i++] !== k) return false
        }
        if (i !== slot.keys.length) return false
      }
      slot.value = value
    }
    return true
  }

  function write(plan, D, nums, bits, previous, delta) {
    let n = 0, b = 0, s = 0
    for (const slot of plan.slots) {
      const value = slot.owner.value?.[slot.key]
      switch (slot.code) {
        case 'd':
          if (!(value instanceof D)) return false
          nums[n++] = value.sign
          nums[n++] = value.layer
          nums[n++] = value.mag
          break
        case 'n':
          if (typeof value !== 'number') return false
          nums[n++] = value
          break
        case 'b':
          if (typeof value !== 'boolean') return false
          bits[b++] = +value
          break
        case 's':
          if (typeof value !== 'string') return false
          if (value !== previous[s]) delta.push([s, value])
          s++
          break
        default:
          if (kind(value, D) !== slot.type) return false
      }
    }
    return true
  }

  PT.packSnapshot = function (engine, state, tick, ack) {
    const version = engine.structureVersion ?? engine.g.structureVersion ?? 0
    let plan = state.plan
    let rebuild = !current(plan, engine, version)
    const old = state.pool.pop()
    for (;;) {
      if (rebuild) plan = compile(engine, version)
      const nums = old?.numbers.length === plan.numbers ? old.numbers : new Float64Array(plan.numbers)
      const bits = old?.flags.length === plan.flags ? old.flags : new Uint8Array(plan.flags)
      const delta = [], previous = rebuild ? new Array(plan.strings) : state.strings
      if (!write(plan, engine.g.Decimal, nums, bits, previous, delta)) {
        if (rebuild) throw Error('Snapshot descriptor/source mismatch')
        rebuild = true
        continue
      }
      if (rebuild) {
        state.plan = plan
        state.schema++
        state.strings = previous
      }
      for (const [i, value] of delta) previous[i] = value
      return { type: 'snapshot', tick, ack, avgTickMs: engine.avgTickMs, schema: state.schema, shape: rebuild ? plan.shape : undefined,
        numbers: nums, flags: bits, strings: delta, events: engine.events.splice(0) }
    }
  }

  PT.applySnapshot = function (state, message, Decimal) {
    const { tick, shape, schema, flags, numbers, strings } = message
    if (tick !== state.tick + 1 || schema !== state.schema + (shape ? 1 : 0)) throw Error('Snapshot sequence gap')
    if (shape) { state.shape = shape; state.schema = schema; state.strings = [] }
    for (const [i, value] of strings) state.strings[i] = value
    let root, n = 0, b = 0, s = 0
    for (const [path, type] of state.shape) {
      let value
      if (type === 'd') {
        value = Object.create(Decimal.prototype)
        value.sign = numbers[n++]
        value.layer = numbers[n++]
        value.mag = numbers[n++]
      } else if (type === 'n') value = numbers[n++]
      else if (type === 'b') value = Boolean(flags[b++])
      else if (type === 's') value = state.strings[s++]
      else if (type === 'undefined') value = undefined
      else if (type === 'null') value = null
      else value = type === 'object' ? Object.create(null) : new Array(type)
      if (!path.length) root = value
      else {
        let parent = root
        for (let i = 0; i < path.length - 1; i++) parent = parent[path[i]]
        parent[path[path.length - 1]] = value
      }
    }
    if (n !== numbers.length || b !== flags.length || s !== state.strings.length) throw Error('Snapshot length mismatch')
    state.tick = tick
    return root
  }
})(globalThis.PT ||= {})
