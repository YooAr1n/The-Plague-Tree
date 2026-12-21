// Classic scripts in a dedicated browser worker, or an isolated Node realm.
// Host timers are owned by sim.worker.js. Never mount Vue or access real storage.
;(function (PT) {
  'use strict'
  const scripts = [
    'technical/break_eternity', 'technical/layerSupport', 'buyables',
    'fatality/fatalityDimensions', 'fatality/fatalityBuyables', 'fatality/fatalityAutobuyers',
    'fatality/fatalityBars', 'fatality/fatalityCasuals', 'infecters/infecterBuyables',
    'mod', 'technical/loader', 'technical/temp', 'technical/displays', 'game', 'utils',
    'utils/easyAccess', 'technical/systemComponents', 'components', 'technical/canvas',
    'technical/particleSystem', 'utils/customNotation', 'utils/NumberFormating', 'utils/formatUnits', 'utils/options',
    'utils/save', 'utils/themes', 'newsTicker', 'incMath', 'staticBulk'
  ].map(name => 'js/' + name + '.js')

  PT.boot = function (init) {
    const node = typeof require === 'function'
    let g = globalThis, loadScript, getOptions, modId
    if (node) {
      const vm = require('node:vm'), fs = require('node:fs'), path = require('node:path')
      g = vm.createContext({ console, btoa, atob, TextEncoder })
      loadScript = file => vm.runInContext(fs.readFileSync(path.resolve(__dirname, '../..', file), 'utf8'), g, { filename: file })
      getOptions = () => vm.runInContext('options', g)
      modId = () => vm.runInContext('getModID()', g)
    } else {
      // Use the same cache key for game.js on both sides of the worker boundary.
      loadScript = file => {
        const query = file === 'js/game.js' && init.gameQuery?.startsWith('?') ? init.gameQuery : self.location.search
        importScripts('../../' + file + query)
      }
      getOptions = () => options
      modId = () => getModID()
    }
    let rng = (init.seed ?? 51) >>> 0, time = 0
    const origin = init.startMs ?? 1800000000000
    const events = [], queued = [], storage = new Map()
    const noop = () => {}, style = { setProperty: noop }
    const tree = { scrollTop: 0 }
    function viewport(v = {}) {
      g.innerWidth = v.width ?? g.innerWidth ?? 1528
      g.innerHeight = v.height ?? g.innerHeight ?? 732
      tree.scrollTop = v.scrollTop ?? tree.scrollTop
    }
    const NativeDate = Date
    class SimDate extends NativeDate {
      constructor(...args) { super(...(args.length ? args : [SimDate.now()])) }
      static now() { return origin + time }
    }
    const math = Object.create(Math)
    math.random = () => (rng = (Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296
    if (node) { g.self = g; g.addEventListener = noop }
    if (!init.production) Object.defineProperty(g, 'performance', { configurable: true, value: { now: () => time } })
    else if (node) g.performance = { now: performance.now.bind(performance) }
    Object.assign(g, {
      window: g, Date: init.production ? NativeDate : SimDate, Math: init.production ? Math : math,
      document: {
        hidden: false, body: { style }, documentElement: { style }, addEventListener: noop,
        activeElement: { blur: () => events.push({ type: 'blur' }) },
        head: { appendChild: noop, insertBefore: script => queued.push(script.src) },
        createElement: () => ({ style: {}, setAttribute(k, v) { this[k] = v } }),
        getElementById: id => id === 'treeTab' ? tree : null, querySelector: () => null
      },
      Vue: {
        set(obj, k, v) {
          if (Array.isArray(obj) && Number.isInteger(+k) && +k >= 0) {
            obj.length = Math.max(obj.length, +k)
            obj.splice(+k, 1, v)
          } else obj[k] = v
          return v
        },
        delete(obj, k) { if (Array.isArray(obj)) obj.splice(+k, 1); else delete obj[k] },
        component: noop, directive: noop
      },
      localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)) },
      requestAnimationFrame: noop, setInterval: noop, clearInterval: noop, setTimeout: noop,
      alert: message => { throw Error(String(message)) }, confirm: () => false, prompt: () => null
    })
    viewport(init.viewport)
    for (const file of scripts) loadScript(file)
    // Before loading a player, getGameSpeed() returns the unmodified base.
    if (init.pageBaseSpeed != null && g.getGameSpeed().toString() !== init.pageBaseSpeed)
      throw Error('Worker and page loaded different base game speeds')
    for (const file of queued) loadScript(file)
    g.loadVue = noop
    g.resizeCanvas = () => events.push({ type: 'canvas' })
    const popup = g.doPopup
    g.doPopup = function (...args) {
      popup.apply(this, args)
      events.push({ type: 'popup', ...g.activePopups[g.activePopups.length - 1] })
    }
    for (const name of ['makeParticles', 'clearParticles']) {
      const original = g[name]
      g[name] = function (...args) {
        const result = original.apply(this, args)
        events.push({ type: name, ids: Object.keys(g.particles) })
        return result
      }
    }
    // setupBuyables wraps cost/effect during load. Reloads need the original functions.
    const originals = []
    for (const l of Object.values(g.layers)) {
      for (const b of Object.values(l.buyables || {})) {
        if (b && typeof b === 'object') originals.push([b, b.cost, b.effect])
      }
    }
    const encode = data => btoa(unescape(encodeURIComponent(JSON.stringify(data))))
    function restore(save, opts) {
      const key = modId()
      const raw = typeof save === 'string' ? save : encode(save ?? null)
      const parsed = JSON.parse(decodeURIComponent(escape(atob(raw))))
      if (parsed === null && save != null) throw Error('Cannot import a null save')
      if (parsed !== null && (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) ||
          (parsed.versionType && parsed.versionType !== key))) throw Error('Invalid game save')
      // Cross-realm data must enter through the game's own JSON revival path.
      storage.set(key, parsed === null ? encode(g.getStartPlayer()) : raw)
      storage.set(key + '_options', encode({ offlineProd: false, updateRate: 60, ...opts }))
      g.activePopups.length = 0
      g.particles = {}
      g._dueAt = {}
      g._notifyCache = {}
      g.NaNalert = false
      for (const [b, cost, effect] of originals) {
        if (!Object.hasOwn(b, 'actualCostFunction')) continue
        b.cost = cost
        b.effect = effect
        delete b.actualCostFunction
        delete b.actualEffectFunction
      }
      g.load()
      g.needCanvasUpdate = true
      events.push({ type: 'reload' })
    }
    if (init.production) {
      // Mirror the two original records verbatim. load() owns fresh games,
      // legacy revival, version checks and offline progress using wall time.
      const key = modId()
      if (init.save != null) storage.set(key, init.save)
      if (init.optionsSave != null) storage.set(key + '_options', init.optionsSave)
      g.load()
      g.needCanvasUpdate = true
    } else restore(init.save, init.options)

    function records(type) {
      const key = modId()
      return { type, save: storage.get(key), options: storage.get(key + '_options') }
    }
    // Run the game's original save migration/reset routines after the page
    // confirms. Only the page can persist the result and reload the document.
    function restart(name, arg) {
      const previous = g.player, confirm = g.confirm
      let reload = false
      g.window = { location: { reload() { reload = true } } }
      try {
        if (name === 'hardReset') {
          g.confirm = () => true
          g.hardReset(arg)
        } else g.importSave(arg, true)
      } finally {
        g.window = g
        g.confirm = confirm
        if (!reload) g.player = previous
      }
      if (reload && !g.NaNalert) return records('restart')
    }
    return {
      g, restore, viewport, events, getOptions, production: init.production, records, restart,
      get seed() { return rng },
      get time() { return time },
      advance(ms) {
        if (!Number.isFinite(ms) || ms <= 0) throw Error('Invalid elapsed time')
        const old = time
        time += ms
        if (Math.floor(time / 500) !== Math.floor(old / 500)) g.needCanvasUpdate = true
      }
    }
  }
})(globalThis.PT ||= {})
