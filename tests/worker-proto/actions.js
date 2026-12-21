;(function (PT) {
  'use strict'
  const controls = { buyUpgrade: 'upgrades', buyBuyable: 'buyables', clickClickable: 'clickables' }
  function setPlayerProp(g, layer, prop, value, kind) {
    if (typeof prop !== 'string' || !Object.hasOwn(g.layers, layer) ||
        !g.player[layer] || !Object.hasOwn(g.player[layer], prop)) return
    let allowed = false
    PT.eachInput(g, layer, (field, type) => {
      if (field === prop && type === kind) allowed = true
    })
    if (!allowed) return // a preceding action can close the editor
    const target = g.player[layer]
    if (kind === 'text-input' && typeof value === 'string') target[prop] = g.toValue(value, target[prop])
    else if (kind === 'slider' && typeof value === 'string') target[prop] = value
    else if (kind === 'checkbox' && typeof value === 'boolean') target[prop] = value
    else if (kind === 'drop-down' && ['number', 'string', 'boolean'].includes(typeof value)) target[prop] = value
  }

  function saveSnapshot(engine, name) {
    const { g } = engine
    if (engine.production) {
      if (name === 'exportSave') {
        engine.events.push({ type: name, save: btoa(JSON.stringify(g.player)) })
      } else {
        g.save()
        if (!g.NaNalert) engine.events.push(engine.records(name))
      }
      return
    }
    // The action runs before clock advance. Use the same clock as tick() to
    // avoid changing its next elapsed-time calculation.
    g.player.time = g.Date.now()
    g.save()
    if (g.NaNalert) return
    const encode = value => btoa(unescape(encodeURIComponent(JSON.stringify(value))))
    engine.events.push({ type: name, save: encode(g.player), options: encode(engine.getOptions()) })
  }

  function dispatch(engine, { name, args }) {
    const { g } = engine
    const [layer, id, tabs] = args
    if (Object.hasOwn(controls, name)) {
      const list = g.layers[layer]?.[controls[name]]
      if (!list || !Number.isSafeInteger(id) || !Object.hasOwn(list, id)) throw Error('Unknown control')
      // Game functions perform the purchase/eligibility checks themselves.
      g[name](layer, id)
    } else if (name === 'setPlayerProp') {
      setPlayerProp(g, layer, id, tabs, args[3])
    } else if (name === 'save' || name === 'exportSave') {
      saveSnapshot(engine, name)
    } else if (name === 'doReset') {
      if (!Object.hasOwn(g.layers, layer)) throw Error('Unknown layer')
      g.doReset(layer)
    } else if (name === 'switchTab') {
      for (const tab of [layer, id]) {
        if (tab != null && tab !== 'none' && !Object.hasOwn(g.layers, tab)) throw Error('Unknown tab')
      }
      if (layer != null && !(engine.production && tabs)) g.showTab(layer)
      if (id != null) g.showNavTab(id, args[3])
      if (tabs) {
        for (const [family, tab] of Object.entries(tabs)) {
          const fields = g.player.subtabs[layer]
          const allowed = family === 'mainTabs' ? g.layers[layer].tabFormat : g.layers[layer].microtabs?.[family]
          if (!allowed || !Object.hasOwn(allowed, tab) || !Object.hasOwn(fields, family)) throw Error('Unknown subtab')
          fields[family] = tab
        }
        g.updateTabFormats()
        g.needCanvasUpdate = true
      }
    } else if (engine.production && (name === 'importSave' || name === 'hardReset')) {
      if (id !== true) throw Error('Missing confirmation')
      engine.restartMessage = engine.restart(name, layer)
    } else if (name === 'importSave') {
      if (!layer) throw Error('Missing save')
      engine.restore(layer, engine.getOptions())
    } else if (name === 'hardReset') {
      if (id !== true) throw Error('Explicit reset confirmation required')
      engine.restore(null, layer ? {} : engine.getOptions())
    } else throw Error('Unknown action ' + name)
  }

  PT.actions = function (engine) {
    const queue = []
    let received = 0, ack = 0, lastTick = 0
    return {
      enqueue(a, tick) {
        if (a.seq !== received + 1 || !Number.isSafeInteger(a.applyTick) ||
            a.applyTick <= tick || a.applyTick < lastTick || !Array.isArray(a.args)) {
          throw Error('Invalid action sequence or tick')
        }
        received = a.seq
        lastTick = a.applyTick
        queue.push(a)
      },
      drain(tick) {
        while (queue.length && queue[0].applyTick === tick) {
          const a = queue.shift()
          dispatch(engine, a)
          ack = a.seq
        }
        return ack // Processed through this sequence, including gameplay no-ops.
      }
    }
  }
})(globalThis.PT ||= {})
