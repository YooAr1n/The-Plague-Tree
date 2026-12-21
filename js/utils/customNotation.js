// Shared by the options editor and the simulation worker. Only validated
// symbols can reach formatted strings, some of which are rendered as HTML.
window.CustomNotation = (() => {
  const format = 'yooa-incremental-custom-notation'
  const maxBytes = 128 * 1024
  const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null

  function symbol(raw, label, separator = false) {
    if (typeof raw !== 'string' || raw.length > 128) throw Error(label + ' must be short text.')
    const text = (separator ? raw : raw.trim()).normalize('NFC')
    if (separator && text === '') return ''
    if (!text || /[<>&"'\x60\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(text) ||
        (/^[\p{Mark}\p{Format}\s]+$/u.test(text) && !(separator && /^\p{Zs}+$/u.test(text)))) {
      throw Error(label + ' cannot be blank or contain markup, quotes or control characters.')
    }
    if (Array.from(text).length > 64 || Array.from(segmenter ? segmenter.segment(text) : text).length > 16)
      throw Error(label + ' must fit in 16 characters and 64 Unicode code points.')
    return text
  }

  function tier(list, label) {
    if (!Array.isArray(list) || list.length < 2 || list.length > 128)
      throw Error(label + ' needs 2–128 symbols, one per line.')
    const tokens = list.map((item, i) => symbol(item, label + ', line ' + (i + 1)))
    const sorted = tokens.slice().sort()
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].startsWith(sorted[i - 1]))
        throw Error(label + ' has a duplicate or overlapping prefix: ' + sorted[i - 1])
    }
    return Object.freeze(tokens)
  }

  function validate(input) {
    const config = {
      tier1: tier(input?.tier1, 'Tier 1'),
      tier2: tier(input.tier2, 'Tier 2'),
      tier3: symbol(input.tier3, 'Final marker'),
      separator1: symbol(input.separator1 === undefined ? '' : input.separator1, 'Tier 1 separator', true),
      separator2: symbol(input.separator2 === undefined ? '' : input.separator2, 'Tier 2 separator', true)
    }
    // Match YooA's ASCII-safe settings encoding, including multi-code-point emoji.
    const encoded = JSON.stringify(config).replace(/[\u007f-\uffff]/g,
      ch => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'))
    if (encoded.length > 100000) throw Error('This alphabet is too large to save.')
    return Object.freeze({ config: Object.freeze(config), encoded })
  }

  function parse(raw) {
    if (typeof raw !== 'string' || raw.length > maxBytes || new TextEncoder().encode(raw).length > maxBytes)
      throw Error('Use a notation JSON export of at most 128 KiB.')
    let data
    try { data = JSON.parse(raw.replace(/^\uFEFF/, '')) }
    catch { throw Error('Invalid JSON. Choose or paste a Custom notation export.') }
    const keys = ['format', 'version', 'name', 'tier1', 'tier2', 'tier3', 'separator1', 'separator2']
    if (data?.format !== format || data.version !== 1 || Object.keys(data).some(k => !keys.includes(k)))
      throw Error('Choose a Custom notation v1 export. Game saves use a different format.')
    if (data.name !== undefined) symbol(data.name, 'Preset name', true)
    return validate(data)
  }

  const defaults = validate({ tier1: [...'abcdefghijklmnopqrstuvwxyz'], tier2: [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'], tier3: '@' })
  let last = '', current = defaults, revision = 0
  function read(raw) {
    if (raw !== last) {
      last = raw
      revision++
      try { current = typeof raw === 'string' && raw.length <= 100000 ? validate(JSON.parse(raw)) : defaults }
      catch { current = defaults }
    }
    return current
  }
  return { defaults, validate, parse, read, maxBytes, get revision() { return revision },
    exportJSON(config) { return JSON.stringify({ format, version: 1, ...validate(config).config }, null, 2) } }
})()
