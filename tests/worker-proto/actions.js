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
    if (kind === 'text-input' && typeof value === 'string') {
      // A numeric value in a legacy save must not determine the input type.
      const plainText = layer === 'stat' && (prop === 'customName' || prop === 'customHeightCm')
      target[prop] = plainText ? value : g.toValue(value, target[prop])
    }
    else if (kind === 'slider' && typeof value === 'string') target[prop] = value
    else if (kind === 'checkbox' && typeof value === 'boolean') target[prop] = value
    else if (kind === 'drop-down' && ['number', 'string', 'boolean'].includes(typeof value)) target[prop] = value
  }

  function saveSnapshot(engine, name, automatic) {
    const { g } = engine
    if (name === 'exportSave') {
      engine.events.push({ type: name, save: PT.encodeExport(g.player, engine.getOptions()) })
      return
    }
    // The action runs before clock advance. Use the same clock as tick() to
    // avoid changing its next elapsed-time calculation.
    if (!engine.production) g.player.time = g.Date.now()
    if (!g.save()) {
      g.saveFeedback('failed')
      return
    }
    engine.events.push({ ...engine.records(name), automatic, reference: PT.referenceFields(g.player.stat) })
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
      saveSnapshot(engine, name, name === 'save' && layer === 'autosave')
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
    } else if (name === 'importSave') {
      if (engine.production && id !== true) throw Error('Missing confirmation')
      const { player, settings } = PT.decodeExport(layer, g.getStartOptions())
      if (engine.production) {
        engine.restartMessage = engine.restart(name, PT.encodeExport(player))
        if (engine.restartMessage) {
          engine.restartMessage.imported = true
          if (settings) engine.restartMessage.options = PT.encodeRecord(settings)
        }
      } else {
        engine.restore(PT.encodeRecord(player), settings || engine.getOptions())
        g.saveFeedback('imported')
      }
    } else if (name === 'hardReset') {
      if (id !== true) throw Error('Explicit reset confirmation required')
      if (engine.production) engine.restartMessage = engine.restart(name, layer)
      else {
        engine.restore(null, layer ? {} : engine.getOptions())
      }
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
