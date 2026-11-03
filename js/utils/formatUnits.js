// =====================================================================================================
//  Long / short unit formatting: formatTimeLong, formatMass, massShort, formatSize, distShort,
//  verse, verseShort, pluralize.   Same names, same output as before.
//
//  Needs (already in your game): Decimal, format, slog, slogadd, and Decimal's eq_tolerance.
//  Replace the old block with this file.
// =====================================================================================================

// ---------- constants, built once (the old code re-parsed "ee9", "6pt9" ... and re-converted every
// ---------- number in the scale arrays to a Decimal on every single call) ----------------------------
const FU_EE9 = new Decimal("ee9")
const FU_P6T9 = new Decimal("6pt9")
const FU_EEE56 = new Decimal("eee56")
const FU_EEE69 = new Decimal("eee69")
const FU_EE120 = new Decimal("ee120")
const FU_EE129 = new Decimal("ee129")
const FU_LOG10_9 = Decimal.log10(9)
const FU_PREFILTER = new Decimal(1e300)          // anything that reaches "ee9" universes/years is far above this
const FU_SEC_PER_YEAR = new Decimal(31556952)
const FU_MASS_UNI = new Decimal(15e55)
const FU_SIZE_UNI = new Decimal(8.8e26)

const FU_VERSE_N = [2, 3, 4, 5]
const FU_VERSE_T = FU_VERSE_N.map((v) => new Decimal(v))
const FU_VERSE_LONG = ["multi", "meta", "xeno", "hyper"]
const FU_VERSE_SHORT = ["mlt", "met", "xen", "hyp"]
const FU_ARV_T = [1, 1e15, 1e30, 1e45, 1e60, 1e75, 1e90, 1e105, 1e120, 1e135].map((v) => new Decimal(v))
const FU_ARV_LONG = ["", "mega", "giga", "tera", "peta", "exa", "zetta", "yotta", "ronna", "quetta"]
const FU_ARV_SHORT = ["", "mg", "gg", "tr", "pt", "ex", "zt", "yt", "rn", "qt"]

function fuDecimal(x) { return x instanceof Decimal ? x : new Decimal(x) }

// Index of the largest entry of the ascending array `arr` that s has reached (0 if none).
// Same answer as the old "while (s.gte(arr[i])) i++; i--" scan, in ~log2(n) comparisons instead of up to n.
function tierIndex(s, arr) {
    const last = arr.length - 1
    if (s.gte(arr[last])) return last
    let lo = 0, hi = last
    while (lo < hi) {
        const mid = (lo + hi + 1) >> 1
        if (s.gte(arr[mid])) lo = mid
        else hi = mid - 1
    }
    return lo
}

// ---------- multiverse tiers --------------------------------------------------------------------------
// [magnitude, tier name]. (The old versions also leaked a global `s`.)
function verseCore(x, names) {
    const s = slog10(new Decimal(x)).sub(FU_LOG10_9)
    const id = tierIndex(s, FU_VERSE_T)
    return [slogadd(x, 1 - FU_VERSE_N[id]).div(1e9), names[id]]
}
function verse(x) { return verseCore(x, FU_VERSE_LONG) }
function verseShort(x) { return verseCore(x, FU_VERSE_SHORT) }

// [number to display, prefix-tier label] for the "...verse" units, long or short names
function verseParts(x, short) {
    const m = verseCore(x, short ? FU_VERSE_SHORT : FU_VERSE_LONG)
    const a = tierIndex(m[0], FU_ARV_T)
    const pre = (short ? FU_ARV_SHORT : FU_ARV_LONG)[a]
    let label = pre + (pre !== "" ? "-" : "") + m[1]
    if (short ? m[1] === "mlt" : m[1] === "multi") {
        label = short ? (pre === "" ? "mlt" : pre + "v") : (pre === "" ? "multi" : pre)
    }
    return [m[0].div(FU_ARV_T[a]), label]
}

// "n omniverses" / "n xeno-verses"... for mass and size. null when the value fits the normal scales.
function universeText(uni, short) {
    if (!uni.gte(FU_EE9)) return null
    if (uni.gte(FU_P6T9)) {
        const o = slog10(uni).pow10().div(9e6)
        return short ? format(o) + " omni" : format(o) + pluralize(o, " omniverse", " omniverses", true)
    }
    const p = verseParts(uni, short)
    return short ? format(p[0]) + " " + p[1] : format(p[0]) + " " + p[1] + pluralize(p[0], "verse", "verses", true)
}

// ---------- unit scales ------------------------------------------------------------------------------
function makeScale(vals, sing, plur, short) {
    return { vals: vals.map((v) => new Decimal(v)), sing, plur, short }
}
function formatScale(s, sc) {
    const i = tierIndex(s, sc.vals)
    const mag = s.div(sc.vals[i])
    return pluralize(mag, sc.sing[i], sc.plur[i])
}
function formatScaleShort(s, sc) {
    const i = tierIndex(s, sc.vals)
    return format(s.div(sc.vals[i])) + sc.short[i]
}

const FU_TIME = makeScale(
    [5.39121e-44, 1e-30, 1e-27, 1e-24, 1e-21, 1e-18, 1e-15, 1e-12, 1e-9, 1e-6, 0.001, 1, 60, 3600, 86400, 31556952, 31556952e3, 31556952e9, 435e15, 31556952e40, 31556952e100],
    [" Planck Time", " quectosecond", " rontosecond", " yoctosecond", " zeptosecond", " attosecond", " femtosecond", " picosecond", " nanosecond", " microsecond", " millisecond", " second", " minute", " hour", " day", " year", " millenium", " aeon", " universe age", " degenerate era", " black hole era"],
    [" Planck Times", " quectoseconds", " rontoseconds", " yoctoseconds", " zeptoseconds", " attoseconds", " femtoseconds", " picoseconds", " nanoseconds", " microseconds", " milliseconds", " seconds", " minutes", " hours", " days", " years", " millenia", " aeons", " universe ages", " degenerate eras", " black hole eras"]
)

const FU_MASS = makeScale(
    [1.06959715e-64, 1.78266192e-33, 1e-30, 1e-27, 1e-24, 1.6605390666e-24, 1e-21, 1e-18, 1e-15, 1e-12, 1e-9, 1e-6, 2.176434e-5, 0.001, 1, 1e3, 1e6, 1e9, 1e12, 1e15, 1e18, 1.619e20, 5.972e27, 1.989e33, 2.9835e45, 15e55],
    [" graviton", " electronvolt mass", " quectogram", " rontogram", " yoctogram", " dalton (atomic mass)", " zeptogram", " attogram", " femtogram", " picogram", " nanogram", " microgram", " Planck Mass", " milligram", " gram", " kilogram", " tonne", " kilotonne", " megatonne", " gigatonne", " teratonne", " Mount Everest", " Earth", " Sun", " Milky Way", " observable universe"],
    [" gravitons", " electronvolt masses", " quectograms", " rontograms", " yoctograms", " daltons (atomic mass)", " zeptograms", " attograms", " femtograms", " picograms", " nanograms", " micrograms", " Planck Masses", " milligrams", " grams", " kilograms", " tonnes", " kilotonnes", " megatonnes", " gigatonnes", " teratonnes", " Mount Everests", " Earths", " Suns", " Milky Ways", " observable universes"],
    [" G", " eV/c<sup>2</sup>", " qg", " rg", " yg", " u", " zg", " ag", " fg", " pg", " ng", " µg", " PM", " mg", " g", " kg", " t", " kt", " Mt", " Gt", " Tt", " MME", " M🜨", " M☉", " MMWG", " uni"]
)

const FU_SIZE = makeScale(
    [1.616255e-35, 1e-30, 1e-27, 1e-24, 1e-21, 1e-18, 1e-15, 1e-12, 1e-9, 1e-6, 0.001, 0.01, 1, 1e3, 1e6, 1e9, 1.495978707e11, 9.46e15, 8.8e26],
    [" Planck Length", " quectometer", " rontometer", " yoctometer", " zeptometer", " attometer", " femtometer", " picometer", " nanometer", " micrometer", " millimeter", " centimeter", " meter", " kilometer", " megameter", " gigameter", " astronomical unit", " light-year", " observable universe"],
    [" Planck Lengths", " quectometers", " rontometers", " yoctometers", " zeptometers", " attometers", " femtometers", " picometers", " nanometers", " micrometers", " millimeters", " centimeters", " meters", " kilometers", " megameters", " gigameters", " astronomical units", " light-years", " observable universes"],
    [" PL", " qm", " rm", " ym", " zm", " am", " fm", " pm", " nm", " µm", " mm", " cm", " m", " km", " Mm", " Gm", " AU", " ly", " uni"]
)

// ---------- the public functions ------------------------------------------------------------------------
function formatTimeLong(s) {
    s = fuDecimal(s)
    // the verse / bang / rip units only start at e(1e9) years: skip all that work for ordinary times
    if (s.gte(FU_PREFILTER)) {
        const years = s.div(FU_SEC_PER_YEAR)
        if (years.gte(FU_EE9)) {
            if (years.gte(FU_P6T9)) {
                const o = slog10(years).pow10().div(9e6)
                return format(o) + " omniverse " + pluralize(o, "age", "ages", true)
            }
            if (years.gte(FU_EEE56) && years.lt(FU_EEE69)) {
                const b = years.log10().log10().div(1e56)
                return format(b) + " new big " + pluralize(b, "bang", "bangs", true)
            }
            if (years.gte(FU_EE120) && years.lt(FU_EE129)) {
                const r = years.log10().div(1e120)
                return format(r) + " big " + pluralize(r, "rip", "rips", true)
            }
            const p = verseParts(years, false)
            return format(p[0]) + " " + p[1] + "verse " + pluralize(p[0], "age", "ages", true)
        }
    }
    return formatScale(s, FU_TIME)
}

function formatMass(s) {
    s = fuDecimal(s)
    if (s.gte(FU_PREFILTER)) {
        const t = universeText(s.div(FU_MASS_UNI), false)
        if (t !== null) return t
    }
    return formatScale(s, FU_MASS)
}

function massShort(s) {
    s = fuDecimal(s)
    if (s.gte(FU_PREFILTER)) {
        const t = universeText(s.div(FU_MASS_UNI), true)
        if (t !== null) return t
    }
    return formatScaleShort(s, FU_MASS)
}

function formatSize(s) {
    s = fuDecimal(s)
    if (s.gte(FU_PREFILTER)) {
        const t = universeText(s.div(FU_SIZE_UNI), false)
        if (t !== null) return t
    }
    return formatScale(s, FU_SIZE)
}

function distShort(s) {
    s = fuDecimal(s)
    if (s.gte(FU_PREFILTER)) {
        const t = universeText(s.div(FU_SIZE_UNI), true)
        if (t !== null) return t
    }
    return formatScaleShort(s, FU_SIZE)
}