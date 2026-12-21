// NumberFormmating.js (Plague Tree)
// Uses the YooA Incremental notation system (YooA / Arin / IS-tropy removed).
// Load AFTER break_eternity.js. Needs `options.notation` (see options.js).

(() => {
  const commaRegex = /\B(?=(\d{3})+(?!\d))/g;
  const illions = [
    ["", "M", "B", "T", "Qa", "Qi", "Sx", "Sp", "Oc", "No"], // tier 1
    ["", "Mi", "Mc", "Na", "Pc", "Fm", "At", "Zp", "Yc", "Rt"], // tier 2
    ["", "Kl", "Mg", "Gi", "Ter", "Pt", "Ex", "Zt", "Yt", "Rn"], // tier 3
    ["", "aL", "eJ", "iJ", "AsT", "uN", "rM", "oV", "oL", "eT", "O", "aX", "uP", "rS", "lT"], // tier 4
  ]
  const ones = [
    ["", "U", "D", "T", "Qa", "Qi", "Sx", "Sp", "Oc", "No"], // tier 1
    ["", "Me", "Du", "Tr", "Te", "Pe", "He", "Hp", "Ot", "En"], // tier 2
    ["", "eN", "oD", "tR", "tE", "pT", "eX", "zE", "yO", "rN"], // tier 3
  ]
  const tens = [
    ["", "Dc", "Vg", "Tg", "Qd", "Qq", "Se", "St", "Og", "Nn"], // tier 1
    ["", "c", "Ic", "TCn", "TeC", "PCn", "HCn", "HpC", "OCn", "ECn"], // tier 2
    ["", "", "I", "Tr", "Te", "P", "E", "Z", "Y", "N"], // tier 3
  ]
  const hundreds = [
    ["", "Ce", "Dn", "Tc", "Qe", "Qu", "Sc", "Si", "Oe", "Ne"], // tier 1
    ["", "Hc", "DHe", "THt", "TeH", "PHc", "HHe", "HpH", "OHt", "EHc"], // tier 2
    ["", "Ho", "Bo", "Tro", "To", "Po", "Exo", "Zo", "Yo", "No"], // tier 3
  ]
  const tier4adds = [
    "", "K", "M", "G", "", "L", "F", "J", "S", "B", "Gl", "G", "S", "V", "M"
  ]
  const tier3teens = [
    "Qt", "Hn", "Dok", "TrD", "TeD", "PeD", "ExD", "ZeD", "YoD", "NeD"
  ]
  const tier3adds = [
    "k", "k", "c", "c", "c", "k", "k", "c", "k", "c"
  ]

  const letters = [
    "abcdefghijklmnopqrstuvwxyz",
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    "@"
  ]
  const emoji = [ // cancer emoji alphabet
    "😠🎂🎄💀🍆👪🌈💯🍦🎃💋😂🌙⛔🐙💩❓🚀🙈👍🔓✌🧇❌😋⚡",
    "🚨👶🍒😈💥👠🔫🏥👀🤹😵💻🔢🌑🍩💍👑🐇💰🏆🦄🌋🤷🩻🟡💤",
    "😲"
  ]

  function isDecimalLike(x) {
    return x && typeof x.sign === "number";
  }

  const dZero = new Decimal(0);
  const dOne = new Decimal(1);
  const SAFE_NUM_MAG = 1e12;

  function toDecimal(x) {
    return isDecimalLike(x) ? x : new Decimal(x);
  }

  // ---- speed: toLocaleString(undefined, {options}) builds a new Intl.NumberFormat on EVERY call (~19 us);
  // a cached formatter gives byte-identical text in ~0.5 us. ----
  const _nfCache = Object.create(null);
  function localeFixed(n, precision) {
    let f = _nfCache[precision];
    if (f === undefined) f = _nfCache[precision] = new Intl.NumberFormat(undefined, { minimumFractionDigits: precision, maximumFractionDigits: precision });
    return f.format(n);
  }
  let _nfWhole;
  function localeWhole(n) {
    if (_nfWhole === undefined) _nfWhole = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
    return _nfWhole.format(n);
  }

  const FORMAT_CACHE_LIMIT = 4096;
  const formatCache = new Map();
  // Direct-mapped front cache. Hash collisions only evict a slot; compare
  // all components before returning text, even for mutable Decimals.
  const scientificCache = new Array(512);
  const magnitude = new Float64Array(1);
  const words = new Uint32Array(magnitude.buffer);

  function decimalCacheKey(x) {
    if (isDecimalLike(x)) return `${x.sign}|${x.layer}|${x.mag}`;
    return typeof x + "|" + String(x);
  }

  function cacheGet(map, key) {
    const value = map.get(key);
    if (value === undefined) return undefined;
    map.delete(key);
    map.set(key, value);
    return value;
  }

  function cacheSet(map, key, value) {
    map.set(key, value);
    if (map.size > FORMAT_CACHE_LIMIT) map.delete(map.keys().next().value);
    return value;
  }

  function pow10(e) { return Decimal.pow(10, e); }

  window.addCommas = function addCommas(s) {
    return String(s).replace(commaRegex, ",");
  };

  // Third argument may be a notation string (YooA style) or a boolean `mantissa` (old Plague Tree style)
  window.exponentialFormat = function exponentialFormat(numIn, precision = 3, notation = "Scientific") {
    let mantissa = true;
    if (typeof notation !== "string") {
      mantissa = notation !== false;
      notation = "Scientific";
    }
    const num = toDecimal(numIn);
    const exp = notation.includes("Scientific") ? 1 : 3
    const e = num.log10().div(exp).floor().mul(exp);
    const m = num.div(pow10(e));
    const mStr = m.toStringWithDecimalPlaces(precision);
    let mant = mStr;
    let expo = e.toStringWithDecimalPlaces(0);
    if (mant == 10 ** (exp)) {
      mant = dOne.toStringWithDecimalPlaces(precision);
      expo = e.add(dOne).toStringWithDecimalPlaces(0);
    }
    let absExpo = expo.replace(/-/g, "");
    if (!absExpo.includes("e")) absExpo = addCommas(absExpo);
    if (e.lt(0)) absExpo = "-" + absExpo;
    if (!mantissa) return `e${absExpo}`;
    return e.abs().lt(1e9) ? `${mant}e${absExpo}` : `e${absExpo}`;
  };

  window.commaFormat = function commaFormat(numIn, precision = 0) {
    const num = toDecimal(numIn);
    if (!num || num.mag < 0.001) return (0).toFixed(precision);
    const init = num.toStringWithDecimalPlaces(precision);
    const portions = init.split(".");
    portions[0] = portions[0].replace(commaRegex, ",");
    if (portions.length == 1) return portions[0];
    return portions[0] + "." + portions[1];
  };

  window.regularFormat = function regularFormat(numIn, precision = 3) {
    const num = toDecimal(numIn);
    if (!num || num.mag < 0.0001) return (0).toFixed(precision);
    if (num.mag < 0.1 && precision) precision = Math.max(precision, 4);
    return num.toStringWithDecimalPlaces(precision);
  };

  window.tetrationalFormat = function tetrationalFormat(numIn, precision = 3, notation = "Scientific") {
    const num = toDecimal(numIn);
    const isSmall = num.lt(1);
    const slog = slog10(isSmall ? num.recip() : num)
    let f = slog.floor();
    let m = pow10(slog.sub(f));
    let mStr = m.toStringWithDecimalPlaces(precision + 1);
    if (mStr == 10) {
      mStr = dOne.toStringWithDecimalPlaces(precision + 1);
      f = f.add(dOne);
    }
    return (isSmall ? "1/" : "") + (slog.gte(SAFE_NUM_MAG) ? `F${formatWhole(f, notation)}` : slog.lt(1e9) ? `${mStr}F${commaFormat(f, 0)}` : `F${commaFormat(f, 0)}`);
  };

  window.fixValue = function fixValue(x, y = 0) {
    return x || new Decimal(y);
  };

  window.sumValues = function sumValues(obj) {
    if (!obj) return dZero;
    const vals = Object.values(obj);
    if (!vals.length) return dZero;
    let acc = dZero;
    for (let i = 0; i < vals.length; ++i) acc = acc.add(toDecimal(vals[i]));
    return acc;
  };

  // Converts a Decimal into [b, e] such that b * (base)^e equals the original value.
  window.scientifify = function scientifify(numIn, base = 10) {
    let valueD = toDecimal(numIn);
    let baseD = toDecimal(base);
    if (valueD.sign === 0) return [new Decimal(0), new Decimal(-Infinity)];
    if (valueD.mag === Infinity) return [new Decimal(valueD.sign < 0 ? -Infinity : Infinity), new Decimal(Infinity)];
    if (!valueD.isFinite()) return [new Decimal(NaN), new Decimal(NaN)];
    if (valueD.sign < 0) {
      const res = scientifify(valueD.neg(), baseD);
      return [res[0].neg(), res[1]];
    }
    if (baseD.eq(1) || baseD.lte(0)) {
      if (baseD.lt(0)) console.log("Negative base in scientifify");
      else console.log("Invalid base in scientifify")
      return [baseD, new Decimal(NaN)];
    }
    let e = valueD.log(baseD).floor();
    let b = baseD.pow(valueD.log(baseD).sub(e));
    return [b, e]
  }

  // ------------------------------------------------------------------
  // Main entry point. Third argument is either:
  //   - a boolean `small` (Plague Tree style, allows tiny numbers), or
  //   - a notation string (YooA style).
  // ------------------------------------------------------------------
  window.format = function format(decimalIn, precision = 3, third) {
    let notation = (typeof options !== "undefined" && options.notation) || "Scientific";
    let small = !!(typeof modInfo !== "undefined" && modInfo.allowSmall);
    if (typeof third === "string") { notation = third; small = true; }
    else if (third) small = true;

    const dec = toDecimal(decimalIn);
    if (isNaN(dec.sign) || isNaN(dec.layer) || isNaN(dec.mag)) {
      if (typeof player !== "undefined") player.hasNaN = true;
      return "NaN";
    }

    if (notation === "Scientific" && decimalIn instanceof Decimal && typeof precision === "number") {
      const { sign, layer, mag } = dec;
      magnitude[0] = mag;
      const hash = words[0] ^ words[1] ^ (layer * 31 + sign * 17 + precision * 7 + small);
      const index = Math.imul(hash, 0x9e3779b1) >>> 23;
      const hit = scientificCache[index];
      if (hit && Object.is(hit.mag, mag) && Object.is(hit.layer, layer) &&
          Object.is(hit.sign, sign) && hit.precision === precision && hit.small === small) return hit.text;
      const text = !small && dec.abs().lt(0.0001) ? regularFormat(dec, precision) : formatSciEng(dec, precision, notation);
      scientificCache[index] = { sign, layer, mag, precision, small, text };
      return text;
    }

    const custom = notation === "Custom" ? CustomNotation.read(options.customAlphabet) : null;
    const customRev = custom ? CustomNotation.revision : 0;

    if (decimalIn instanceof Decimal && typeof precision === "number") {
      const { sign, layer, mag } = dec;
      magnitude[0] = mag;
      const hash = words[0] ^ words[1] ^ (layer * 31 + sign * 17 + precision * 7 + (small ? 3 : 0) + customRev * 13);
      const index = Math.imul(hash, 0x9e3779b1) >>> 23;
      const hit = scientificCache[index];
      if (hit && hit.notation === notation && hit.customRev === customRev &&
          Object.is(hit.mag, mag) && Object.is(hit.layer, layer) &&
          Object.is(hit.sign, sign) && hit.precision === precision && hit.small === small) return hit.text;
      let text;
      if (!small && dec.abs().lt(0.0001)) text = regularFormat(dec, precision);
      else if (notation === "Blind") text = "";
      else if (notation === "YesNo") text = dec.eq(dZero) ? "NO" : "YES";
      else if (notation === "Korean") text = formatKorean(dec, precision);
      else if (notation.includes("Logarithm")) text = formatLog(dec, precision, notation);
      else if (notation.includes("Scientific") || notation.includes("Engineering")) text = formatSciEng(dec, precision, notation);
      else if (notation === "Standard") text = formatStandard(dec, precision, "short");
      else if (notation === "Standard (Long Scale)") text = formatStandard(dec, precision, "long");
      else if (notation === "Letters") text = formatLetters(dec, precision, letters);
      else if (custom) text = formatLetters(dec, precision, custom.config);
      else if (notation === "Cancer") text = formatLetters(dec, precision, emoji);
      else text = formatSciEng(dec, precision, "Scientific");
      scientificCache[index] = { notation, customRev, sign, layer, mag, precision, small, text };
      return text;
    }

    const key = `${notation}|${precision}|${small ? 1 : 0}|${decimalCacheKey(dec)}|${customRev}`;
    const cached = cacheGet(formatCache, key);
    if (cached !== undefined) return cached;

    let out;
    if (!small && dec.abs().lt(0.0001)) out = regularFormat(dec, precision);
    else if (notation === "Blind") out = "";
    else if (notation === "YesNo") out = dec.eq(dZero) ? "NO" : "YES";
    else if (notation === "Korean") out = formatKorean(dec, precision);
    else if (notation.includes("Logarithm")) out = formatLog(dec, precision, notation);
    else if (notation.includes("Scientific") || notation.includes("Engineering")) out = formatSciEng(dec, precision, notation);
    else if (notation === "Standard") out = formatStandard(dec, precision, "short");
    else if (notation === "Standard (Long Scale)") out = formatStandard(dec, precision, "long");
    else if (notation === "Letters") out = formatLetters(dec, precision, letters);
    else if (custom) out = formatLetters(dec, precision, custom.config);
    else if (notation === "Cancer") out = formatLetters(dec, precision, emoji);
    else out = formatSciEng(dec, precision, "Scientific");
    return cacheSet(formatCache, key, out);
  }

  /*
   Korean notation 한국어 표기법
   일=1 십=10 백=100 천=1,000 만=10^4 억=10^8 조=10^12 경=10^16 해=10^20 자=10^24
   양=10^28 구=10^32 간=10^36 정=10^40 재=10^44 극=10^48 항하사=10^52 아승기=10^56
   나유타=10^60 불가사의=10^64 무량대수=10^68
   After that: 중겁 / 대겁 / 고겁 / 장겁 / 광겁 / 영겁 / 무겁 tiers, then 층 and 계층.
   Reciprocals use "분의 일". Negative uses "마이너스". NaN is "오류". Infinity is "무한".
  */

  const koDigits = ["", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"];
  const koSmallUnits = ["", "십", "백", "천"];
  const koGroupUnits = ["", "만", "억", "조", "경", "해", "자", "양", "구", "간", "정", "재", "극", "항하사", "아승기", "나유타", "불가사의", "무량대수"];
  const koTierNames = ["", "중", "대", "고", "장", "광", "영", "무"];

  window.makeKorean = function makeKorean(num) {
    if (num === 0 || num === "0") return "영";

    let str = "";
    const digits = num.toString().split("").reverse();

    for (let i = 0; i < digits.length; i++) {
      const d = Number(digits[i]);

      if (d !== 0) {
        const digitPart = (d === 1 && i > 0) ? "" : koDigits[d];
        str = digitPart + koSmallUnits[i] + str;
      }
    }

    return str || "영";
  }

  window.makeKoreanMan = function makeKoreanMan(num, maxGroups = 0) {
    if (num === 0 || num === "0") return "영";

    let str = "";
    let groupsShown = 0;

    const exp = Math.floor(Math.log10(num) / 4);

    for (let i = exp; i >= 0; i--) {
      const mant = Math.floor(num / (10 ** (i * 4))) % 10000;

      if (mant === 0) continue;

      if (maxGroups > 0 && groupsShown >= maxGroups) break;

      const mantString =
        (mant === 1 && i > 0)
          ? ""
          : makeKorean(mant);

      str += mantString + koGroupUnits[i];
      groupsShown++;
    }

    return str || "영";
  }

  window.makeKoreanTier = function makeKoreanTier(num, precision = 3) {
    const n = toDecimal(num);

    if (n.lt(1e72)) {
      const korSci = scientifify(n, 10000)
      let mant = korSci[0];
      let exp = korSci[1];

      if (mant.toStringWithDecimalPlaces(precision) == 10000) {
        mant = dOne;
        exp = exp.add(dOne);
      }

      const mantString = mant.toStringWithDecimalPlaces(precision);
      const korString = koGroupUnits[exp.toNumber()];
      return mantString + korString;
    }

    const minTier2 = Decimal.pow(1e72, 1e72); // 10^(72 * 10^72)
    let tier = slog10(n).sub(slog10(minTier2)).max(0).floor();
    let tn = tier.eq(0) ? n : slogsub(n, tier)
    while (tn.gte(1e72)) {
      tier = tier.add(1);
      tn = tn.log(1e72)
    }
    let mag = Decimal.pow(1e72, tn.mod(1))
    tn = tn.floor()

    const korSci = scientifify(mag, 10000)
    let mant = korSci[0];
    let exp = korSci[1];

    if (mant.toStringWithDecimalPlaces(precision) == 10000) {
      mant = dOne;
      exp = exp.add(dOne);
    }

    if (exp.eq(18)) {
      mag = dOne;
      tn = tn.add(dOne);
      exp = dZero;
    }

    if (tier.lt(8e12)) {
      const mantString = mant.toStringWithDecimalPlaces(precision);
      const korString = mantString + koGroupUnits[exp.toNumber()];

      const tnString = makeKoreanMan(tn, 3)
      const tierString = tier.lt(8) ? koTierNames[tier] + "겁" : (tn.gt(0) ? "의" : "") + koTierNames[tier.mod(8)] + makeKoreanMan(tier.div(8).floor(), 3) + "층"
      const formatString = korString + (exp.gt(0) ? "수" : "") + tnString + tierString
      return formatString
    }

    return makeKoreanTier(tier.div(8), precision) + "계층"
  }

  window.formatKorean = function formatKorean(decimalIn, precision = 3) {
    const dec = toDecimal(decimalIn);

    if (dec.sign === 0) return dec.toStringWithDecimalPlaces(precision);
    if (isNaN(dec.sign) || isNaN(dec.layer) || isNaN(dec.mag)) return "오류";
    if (dec.sign < 0) return "마이너스 " + formatKorean(dec.neg(), precision);
    if (dec.mag === Number.POSITIVE_INFINITY) return "무한";
    const isSmall = dec.lt(1);
    const value = isSmall ? dec.recip() : dec;

    if (isSmall) return formatKorean(value, precision) + " 분의 일";

    return makeKoreanTier(dec, precision);
  };

  // Alphabet cache
  const alphabetCache = new Map();

  function getAlphabetArray(alphabet) {
    if (Array.isArray(alphabet)) return alphabet;

    const key = String(alphabet);
    let cached = alphabetCache.get(key);
    if (cached) return cached;

    const arr = /^[a-zA-Z0-9@]+$/.test(key)
      ? key.split("")
      : Array.from(key);

    alphabetCache.set(key, arr);
    return arr;
  }

  function bijectiveLetters(nInput, alphaInput, separator = "") {
    if (nInput == null) return "";
    let n = typeof nInput === "number" ? nInput : Number(nInput);
    if (!Number.isFinite(n) || n <= 0) return "";

    n = Math.floor(n);
    const glyphs = getAlphabetArray(alphaInput);
    const base = glyphs.length;
    if (base === 0) return "";

    if (base === 1) {
      return n <= 1000 ? glyphs[0].repeat(n) : glyphs[0] + "×" + n;
    }

    if (n > 1e15) {
      return glyphs[0] + "×" + n.toExponential(2);
    }

    const estLen = Math.max(1, Math.floor(Math.log((n - 1) * (base - 1) + 1) / Math.log(base)) + 1);
    const out = new Array(estLen);
    let writeIndex = estLen;

    while (n > 0) {
      n -= 1;
      const digit = n % base;
      writeIndex -= 1;
      out[writeIndex] = glyphs[digit];
      n = Math.floor(n / base);
    }

    return out.slice(writeIndex).join(separator);
  }

  window.bijectiveLetters = bijectiveLetters;

  // ---- speed (formatLetters / Cancer): per-alphabet constants. The glyph count of an alphabet string and the slog10 threshold that
  // upperLetter is measured from depend only on the alphabet (LETTERS_MAX and LETTER_BASE never change), yet every uncached call rebuilt
  // them ([...str] spread, ~8 Decimal allocations and a Decimal.pow). Same operations, same results, computed once per alphabet. ----
  const LETTERS_MAX = 7;
  const LETTER_BASE = 1000;
  const _alphaBaseCache = new Map();
  function alphabetBase(lowercaseAlphabet) {
    let b = _alphaBaseCache.get(lowercaseAlphabet);
    if (b === undefined) {
      b = [...lowercaseAlphabet].length;
      _alphaBaseCache.set(lowercaseAlphabet, b);
    }
    return b;
  }
  const _letterFloorCache = new Map();
  function letterFloor(base) {
    let d = _letterFloorCache.get(base);
    if (d === undefined) {
      d = slog10(minNumForBijectiveLength(LETTERS_MAX + 1, base).mul(Math.log10(LETTER_BASE)));
      _letterFloorCache.set(base, d);
    }
    return d;
  }

  window.minNumForBijectiveLength = function minNumForBijectiveLength(length, base) {
    const lengthD = toDecimal(length);
    const baseD = toDecimal(base);
    return baseD.pow(lengthD).sub(1).div(baseD.sub(1));
  }

  window.getBijectiveLength = function getBijectiveLength(num, base) {
    const numD = toDecimal(num);
    const baseD = toDecimal(base);
    return numD.sub(1).mul(baseD.sub(1)).add(baseD).log(baseD)
  }

  // Exact first eight-symbol index for a validated base (2..128). Avoid
  // rounding a promotion boundary by passing through a logarithm.
  function promotionIndex(base) {
    let index = 1;
    for (let i = 0; i < LETTERS_MAX; i++) index = index * base + 1;
    return index;
  }

  function customSuffix(dec, precision, { tier1, tier2, tier3, separator1, separator2 }) {
    const small = dec.lt(1);
    const value = small ? dec.recip() : dec;
    const limit = promotionIndex(tier1.length);
    // YooA promotion removes two Decimal layers per step above layer 5.
    // Only evaluate the boundary-sensitive tail, even for extreme towers.
    const skip = Math.max(0, Math.floor((value.layer - 4) / 2));
    const tail = skip ? Decimal.fromComponents(1, 4 + value.layer % 2, value.mag) : value;
    let upper = new Decimal(skip);
    let [mag, index] = scientifify(tail, LETTER_BASE);
    if (small && !skip && index.lt(limit)) {
      [mag, index] = scientifify(dec, LETTER_BASE);
      index = index.neg();
    }
    let text;
    for (;;) {
      text = mag.toStringWithDecimalPlaces(precision);
      if (Number(text) === LETTER_BASE) {
        text = dOne.toStringWithDecimalPlaces(precision);
        index = index.add(1);
      }
      if (!index.gte(limit)) break;
      [mag, index] = scientifify(getBijectiveLength(index, tier1.length), LETTER_BASE);
      upper = upper.add(1);
    }
    const join = small ? "/" : " ";
    if (upper.gte(promotionIndex(tier2.length)))
      return getBijectiveLength(upper, tier2.length).toStringWithDecimalPlaces(precision) + join + tier3;
    return text + join + bijectiveLetters(upper.toNumber(), tier2, separator2) +
      bijectiveLetters(index.toNumber(), tier1, separator1);
  }

  /* Letters notation: a = 10^3, b = 10^6, ... z, aa, ab, ... (bijective base 26), then uppercase A = number of
     lowercase letters, B = number of A-level letters, etc., and finally @ for the number of uppercase letters. */
  window.formatLetters = function formatLetters(decimalIn, precision = 3, alphabet) {
    let dec = toDecimal(decimalIn);

    if (dec.sign === 0) return dec.toStringWithDecimalPlaces(precision);
    if (isNaN(dec.sign) || isNaN(dec.layer) || isNaN(dec.mag)) return "NaN";
    if (dec.sign < 0) return "-" + formatLetters(dec.neg(), precision, alphabet);
    if (dec.mag === Number.POSITIVE_INFINITY) return "Infinity";

    if (dec.layer === 0 && Math.abs(dec.mag) < SAFE_NUM_MAG) {
      const n = dec.mag * Math.sign(dec.sign);
      if (n >= 1000) return addCommas(localeWhole(n));
      if (n < 10 ** -precision) {
        // continue to next section for small numbers
      }
      else return localeFixed(n, precision);
    }

    if (alphabet?.tier1) return customSuffix(dec, precision, alphabet);
    const max_letters = LETTERS_MAX;
    const lowercaseAlphabet = String(alphabet ? alphabet[0] : "abcdefghijklmnopqrstuvwxyz");
    const uppercaseAlphabet = String(alphabet ? alphabet[1] : "ABCDEFGHIJKLMNOPQRSTUVWXYZ");
    const thirdAlphabet = String(alphabet ? alphabet[2] : "@");
    const base = alphabetBase(lowercaseAlphabet);
    const letterBase = LETTER_BASE;
    const isSmall = dec.lt(1);

    const value = isSmall ? dec.recip() : dec;
    const upperLetter = slog10(value).sub(letterFloor(base)).add(1).div(2).floor()
    const thirdLetter = getBijectiveLength(upperLetter, base)

    if (thirdLetter.floor().gt(max_letters)) {
      let magString = thirdLetter.toStringWithDecimalPlaces(precision)
      return magString + (isSmall ? "/" : " ") + thirdAlphabet
    }
    else {
      let [mag, letter] = scientifify(dec, letterBase);
      if (isSmall) letter = letter.neg()

      if (upperLetter.gt(0)) {
        const getLetter = scientifify(slogsub(value, upperLetter.sub(1).mul(2)), letterBase)[1];
        [mag, letter] = scientifify(getBijectiveLength(getLetter, base), letterBase)
      }

      let magString = mag.toStringWithDecimalPlaces(precision);
      if (magString == letterBase) {
        magString = dOne.toStringWithDecimalPlaces(precision);
        letter = letter.add(dOne);
      }

      let lowerString = bijectiveLetters(letter.toNumber(), lowercaseAlphabet);
      let upperString = bijectiveLetters(upperLetter.toNumber(), uppercaseAlphabet);

      return magString + (isSmall ? "/" : " ") + upperString + lowerString
    }
  }

  window.formatStandard = function formatStandard(decimalIn, precision = 3, scale = "short") {
    const dec = toDecimal(decimalIn);

    if (dec.sign === 0) return dec.toStringWithDecimalPlaces(precision);
    if (isNaN(dec.sign) || isNaN(dec.layer) || isNaN(dec.mag)) return "NaN";
    if (dec.sign < 0) return "-" + formatStandard(dec.neg(), precision);
    if (dec.mag === Number.POSITIVE_INFINITY) return "Infinity";

    if (dec.gte("eee3e45") || dec.lte("eee-3e45")) { // limit of standard notation formatting
      return tetrationalFormat(dec, precision, "Standard");
    }

    if (dec.layer === 0 && Math.abs(dec.mag) < SAFE_NUM_MAG) {
      const n = dec.mag * Math.sign(dec.sign);
      if (n >= 1000) return addCommas(localeWhole(n));
      if (n < 10 ** -precision) {
        // continue to next section for small numbers in standard notation
      }
      else return localeFixed(n, precision);
    }

    const isSmall = dec.lt(1);
    const isLong = scale === "long";

    let t1illion_num = isLong ? dec.log10().div(6).floor() : dec.log10().div(3).sub(1).floor(); // sub 1 because thousand is 0 illion
    let mant = dec.div(pow10(isLong ? t1illion_num.mul(6) : t1illion_num.add(1).mul(3)));
    if (mant.toStringWithDecimalPlaces(precision) == (isLong ? 1000000 : 1000)) { // handle rounding edge case
      mant = dOne;
      t1illion_num = t1illion_num.add(dOne);
    }

    if (isSmall) t1illion_num = t1illion_num.neg().sub(isLong ? 0 : 2)
    let t2illion_num = t1illion_num.log10().div(3).floor();
    let t3illion_num = t2illion_num.log10().div(3).floor();
    let t4illion_num = t3illion_num.log10().div(3).floor();

    const mantString = localeFixed(t1illion_num.gte(1e12) ? 1 : mant.toNumber(), precision)

    if (t1illion_num.lt(1e3)) {
      return mantString + (isSmall ? "/" : " ") + makeIllion(1, t1illion_num.toNumber());
    }

    if (t2illion_num.lt(1e3)) {
      let illion = "";
      for (let i = t2illion_num.toNumber(), count = 0; i > 0 && count < 4; i--, count++) {
        const mod1000 = Math.floor(t1illion_num.div(Decimal.pow(1e3, i)).toNumber()) % 1000
        if (mod1000 > 0) illion += (illion === "" ? "" : "-") + makeIllion(2, i, mod1000);
      }
      if (t1illion_num.toNumber() % 1000 > 0 && t2illion_num.toNumber() < 4) illion += (illion === "" ? "" : "-") + makeIllion(1, t1illion_num.toNumber() % 1000)
      return mantString + (isSmall ? "/" : " ") + illion;
    }

    if (t3illion_num.lt(1e3)) {
      let illion = "";
      for (let i = t3illion_num.toNumber(), count = 0; i > 0 && count < 4; i--, count++) {
        const mod1000 = Math.floor(t2illion_num.div(Decimal.pow(1e3, i)).toNumber()) % 1000
        if (mod1000 > 0) illion += (illion === "" ? "" : "a'") + makeIllion(3, i, mod1000);
      }
      if (t2illion_num.toNumber() % 1000 > 0 && t3illion_num.toNumber() < 4) illion += (illion === "" ? "" : "a'") + makeIllion(2, t2illion_num.toNumber() % 1000)
      return mantString + (isSmall ? "/" : " ") + illion;
    }

    let illion = "";
    for (let i = t4illion_num.toNumber(), count = 0; i > 0 && count < 4; i--, count++) {
      const mod1000 = Math.floor(t3illion_num.div(Decimal.pow(1e3, i)).toNumber()) % 1000
      if (mod1000 > 0) illion += (illion === "" ? "" : "`") + makeIllion(4, i, mod1000);
    }
    if (t3illion_num.toNumber() % 1000 > 0 && t4illion_num.toNumber() < 4) illion += (illion === "" ? "" : "`") + makeIllion(3, t3illion_num.toNumber() % 1000, 1, true)
    return mantString + (isSmall ? "/" : " ") + illion;
  }

  window.makeIllion = function makeIllion(tier, index, mult = 1, isT4Add = false) {
    if (tier < 1) return "";
    if (tier === 1 && index === 0) return "K" // thousand special case
    let tierIndex = tier - 1;
    let multName = makeIllionMult(tierIndex, mult);
    if (tierIndex === 3) { // tier 4
      let illionName = "";
      const t4add = mult === 1 ? tier4adds[index] : multName;
      illionName = t4add + illions[3][index];
      return illionName;
    }
    if (index < 10 && !isT4Add) return multName + illions[tierIndex][index]
    if (tierIndex === 2) { // tier 3
      let illionName = "";
      const t3mod100 = index % 100;
      let t3TO
      if (t3mod100 >= 10 && t3mod100 < 20) {
        t3TO = tier3teens[t3mod100 - 10];
      } else {
        t3TO = (t3mod100 < 20 ? "" : tens[2][Math.floor(index / 10) % 10] + tier3adds[index % 10]) + ones[2][index % 10];
      }
      illionName = hundreds[2][Math.floor(index / 100)] + (t3mod100 === 0 ? "T" : "") + t3TO
      return multName + illionName;
    }

    let ot
    if (tierIndex === 1 && index % 100 === 10) ot = "Quc"
    else ot = ones[tierIndex][index % 10] + tens[tierIndex][Math.floor(index / 10) % 10];
    let illionName = "";
    illionName = ot + hundreds[tierIndex][Math.floor(index / 100)];
    return multName + illionName;
  }

  window.makeIllionMult = function makeIllionMult(tier, index) {
    if (tier < 1 || index === 1) return "";
    let tierIndex = tier - 1;
    if (tierIndex === 2) { // tier 3
      const t3mults = ["", "", "D", "Tr", "T", "P", "Ex", "Z", "Y", "N"]
      let illionName = "";
      const t3mod100 = index % 100;
      let t3TO
      if (t3mod100 >= 10 && t3mod100 < 20) {
        t3TO = tier3teens[t3mod100 - 10];
      } else {
        t3TO = (t3mod100 < 20 ? "" : tens[2][Math.floor(index / 10) % 10] + tier3adds[index % 10]) + (index < 10 ? t3mults[index % 10] : ones[2][index % 10]);
      }
      illionName = hundreds[2][Math.floor(index / 100)] + (t3mod100 === 0 ? "T" : "") + t3TO
      return illionName;
    }
    let ot
    if (tierIndex === 1 && index % 100 === 10) ot = "Quc"
    else ot = (tierIndex === 1 && index < 10 ? illions[tierIndex][index] : ones[tierIndex][index % 10]) + tens[tierIndex][Math.floor(index / 10) % 10];
    let illionName = "";
    illionName = ot + hundreds[tierIndex][Math.floor(index / 100)];
    return illionName;
  }

  window.formatLog = function formatLog(decimalIn, precision = 3, notation = "Logarithm") {
    const dec = toDecimal(decimalIn);

    if (dec.sign === 0) return dec.toStringWithDecimalPlaces(precision);
    if (isNaN(dec.sign) || isNaN(dec.layer) || isNaN(dec.mag)) return "NaN";
    if (dec.sign < 0) return "-" + formatLog(dec.neg(), precision, notation);
    if (dec.mag === Number.POSITIVE_INFINITY) return "Infinity";

    const isLong = notation.includes("Long Scale");
    const lim = isLong ? 1e60 : 1e33

    if (notation.startsWith("Mixed") && dec.lt(lim) && dec.gt(1 / lim)) { return formatStandard(dec, precision, isLong ? "long" : "short"); }

    if (dec.layer === 0 && Math.abs(dec.mag) < SAFE_NUM_MAG) {
      const n = dec.mag * Math.sign(dec.sign);
      if (n >= 1000) return addCommas(localeWhole(n));
      if (n < 10 ** -precision) {
        // continue to next section for small numbers in log notation
      }
      else return localeFixed(n, precision);
    }

    const isSmall = dec.lt(1);
    const slog = slog10(isSmall ? dec.recip() : dec)
    const numberOfEs = Math.max(slog.floor().toNumber() - 1, 1)
    const mag = localeFixed(slogsub(isSmall ? dec.recip() : dec, numberOfEs).toNumber(), precision)
    if (numberOfEs > 5) return (isSmall ? "e-(e^" + (numberOfEs - 1) + ")" : "(e^" + numberOfEs + ")") + mag;
    return (isSmall ? "e-" + "e".repeat(numberOfEs - 1) : "e".repeat(numberOfEs)) + mag;
  }

  window.formatSciEng = function formatSciEng(decimalIn, precision = 3, notation = "Scientific") {
    const dec = toDecimal(decimalIn);

    if (dec.sign === 0) return dec.toStringWithDecimalPlaces(precision);
    if (isNaN(dec.sign) || isNaN(dec.layer) || isNaN(dec.mag)) return "NaN";
    if (dec.sign < 0) return "-" + formatSciEng(dec.neg(), precision, notation);
    if (dec.mag === Number.POSITIVE_INFINITY) return "Infinity";

    const isLong = notation.includes("Long Scale");
    const lim = isLong ? 1e60 : 1e33

    if (notation.startsWith("Mixed") && dec.lt(lim) && dec.gt(1 / lim)) { return formatStandard(dec, precision, isLong ? "long" : "short"); }

    if (dec.layer === 0 && Math.abs(dec.mag) < SAFE_NUM_MAG) {
      const n = dec.mag * Math.sign(dec.sign);
      if (n >= 1000) return addCommas(localeWhole(n));
      if (n < 10 ** -precision) return exponentialFormat(dec, precision, notation);
      return localeFixed(n, precision);
    }

    const isLayer3 = dec.layer > 3 || (dec.mag >= 1e10 && dec.layer === 3);
    const isLayer2 = dec.layer > 2 || (Math.abs(dec.mag) > 100 && dec.layer === 2);
    const isLayer1 = dec.layer > 1 || (Math.abs(dec.mag) >= SAFE_NUM_MAG && dec.layer === 1);
    const isLayer0 = dec.layer > 0 || dec.mag >= SAFE_NUM_MAG;

    if (isLayer3) {
      return tetrationalFormat(dec, precision, notation);
    }

    if (isLayer2 || isLayer1) return `e${format(dec.log10(), isLayer2 ? precision : precision + 1)}`;
    if (isLayer0) return exponentialFormat(dec, precision, notation);
    return regularFormat(dec, precision);
  };

  window.formatWhole = function formatWhole(decimalIn, notation = (typeof options !== "undefined" && options.notation) || "Scientific") {
    const dec = toDecimal(decimalIn);
    const absMag = Math.abs(dec.mag);
    if (absMag >= SAFE_NUM_MAG || dec.layer > 0) return format(dec, 3, notation);
    if (absMag < 1 && !dec.eq(0)) return format(dec, 3, notation);
    return format(dec, (notation === "Korean" && absMag >= 1e4) ? 3 : 0, notation);
  };

  window.formatTime = function formatTime(
    sIn,
    precision = 3,
    notation = (typeof options !== "undefined" && options.notation) || "Scientific"
  ) {
    const ko = notation === "Korean";

    const Y = ko ? "년" : "y";
    const D = ko ? "일" : "d";
    const H = ko ? "시간" : "h";
    const M = ko ? "분" : "m";
    const S = ko ? "초" : "s";

    const s = toDecimal(sIn);

    if (s.layer === 0 && s.mag < 1e15) {
      const n = s.mag;

      if (n >= 31556952000) return `${format(s.div(31556952), precision, notation)}${Y}`;
      if (n < 60) return `${format(n, precision, notation)}${S}`;
      if (n < 3600) return `${formatWhole(Math.floor(n / 60), notation)}${M} ${format(n % 60, precision, notation)}${S}`;
      if (n < 86400) return `${formatWhole(Math.floor(n / 3600), notation)}${H} ${formatWhole(Math.floor(n / 60) % 60, notation)}${M} ${format(n % 60, precision, notation)}${S}`;
      if (n < 31536000) return `${formatWhole(Math.floor(n / 86400) % 365, notation)}${D} ${formatWhole(Math.floor(n / 3600) % 24, notation)}${H} ${formatWhole(Math.floor(n / 60) % 60, notation)}${M} ${format(n % 60, precision, notation)}${S}`;
      return `${formatWhole(Math.floor(n / 31536000), notation)}${Y} ${formatWhole(Math.floor(n / 86400) % 365, notation)}${D}`;
    }

    if (s.gte(31556952000)) return `${format(s.div(31556952), precision, notation)}${Y}`;
    if (s.lt(60)) return `${format(s, precision, notation)}${S}`;
    if (s.lt(3600)) return `${formatWhole(s.div(60), notation)}${M} ${format(s.mod(60), precision, notation)}${S}`;
    if (s.lt(86400)) return `${formatWhole(s.div(3600), notation)}${H} ${formatWhole(s.div(60).mod(60), notation)}${M} ${format(s.mod(60), precision, notation)}${S}`;
    if (s.lt(31536000)) return `${formatWhole(s.div(86400).mod(365), notation)}${D} ${formatWhole(s.div(3600).mod(24), notation)}${H} ${formatWhole(s.div(60).mod(60), notation)}${M} ${format(s.mod(60), precision, notation)}${S}`;
    return `${formatWhole(s.div(31536000), notation)}${Y} ${formatWhole(s.div(86400).mod(365), notation)}${D}`;
  };

  window.toPlaces = function toPlaces(xIn, precision = 3, maxAccepted = Infinity) {
    const x = toDecimal(xIn);
    let result = x.toStringWithDecimalPlaces(precision);
    const rdec = toDecimal(result);
    if (rdec.gte(maxAccepted)) {
      result = toDecimal(maxAccepted).sub(Decimal.pow(10, -precision)).toStringWithDecimalPlaces(precision);
    }
    return result;
  };

  // Will also display very small numbers
  window.formatSmall = function formatSmall(x, precision = 3) {
    return format(x, precision, true);
  };

  window.invertOOM = function invertOOM(xIn) {
    const x = toDecimal(xIn);
    const e = x.log10().ceil();
    const m = x.div(pow10(e));
    const negE = e.neg();
    return pow10(negE).times(m);
  };

  const FIRST_NEG_LAYER = 1 / 9e15;
  const EXP_LIMIT = 9e15;
  const LAYER_DOWN = Math.log10(9e15);

  window.norm = function norm(numIn) {
    const num = toDecimal(numIn);
    if (num.sign === 0 || (num.mag === 0 && num.layer === 0)) {
      num.sign = 0; num.mag = 0; num.layer = 0; return num;
    }
    if (!isFinite(num.mag) || !isFinite(num.layer)) return new Decimal(Infinity);

    if (num.layer === 0 && num.mag < FIRST_NEG_LAYER) {
      num.layer = 1; num.mag = Math.log10(num.mag); return num;
    }

    while (num.layer < 0) {
      num.mag = Math.log10(num.mag)
      num.layer++
    }

    let absmag = Math.abs(num.mag);
    let signmag = Math.sign(num.mag);

    if (absmag >= EXP_LIMIT) {
      num.layer++;
      num.mag = signmag * Math.log10(absmag);
      return num;
    }

    while (absmag < LAYER_DOWN && num.layer > 0) {
      num.layer--;
      if (num.layer === 0) num.mag = Math.pow(10, num.mag);
      else {
        num.mag = signmag * Math.pow(10, absmag);
        absmag = Math.abs(num.mag);
        signmag = Math.sign(num.mag);
      }
    }
    if (num.layer === 0) {
      if (num.mag < 0) {
        num.mag = -num.mag;
        num.sign = -num.sign;
      } else if (num.mag === 0) {
        num.sign = 0;
      }
    }
    if (Number.isNaN(num.sign) || Number.isNaN(num.layer) || Number.isNaN(num.mag)) {
      num.sign = NaN; num.mag = NaN; num.layer = NaN;
    }
    return num;
  };

  window.slogadd = function slogadd(n, add) { return tet10(slog10(n).add(add)); };
  window.slogsub = function slogsub(n, sub) { return tet10(slog10(n).sub(sub)); };

  window.tet10 = function tet10(numIn) {
    const num = toDecimal(numIn);
    if (num.lt(-2)) return new Decimal(NaN);
    const numFloor = num.floor();
    //console.log("num:" + num)
    //console.log("numFloor:" + numFloor)
    let result = pow10(num.sub(numFloor));
    result.layer = numFloor.toNumber();
    return norm(result);
  };

  window.slog10 = function slog10(numIn) {
    const num = toDecimal(numIn);
    const m = num.mag;
    const slogmag = m < 1 ? m - 1 : m < 10 ? Math.log10(m) : (m < 1e10 ? 1 + Math.log10(Math.log10(m)) : 2 + Math.log10(Math.log10(Math.log10(m))));
    return new Decimal(num.layer + slogmag);
  };

  window._formatHelpers = {
    toDecimal,
    clearFormatCache() { formatCache.clear(); }
  };
})();

// ---------------- Plague Tree helpers (unchanged) ----------------

function pluralize(n, singular, plural, wordOnly = false) {
	n = n instanceof Decimal ? n : new Decimal(n)
    const numString = wordOnly ? "" : format(n) + " "
	if (n.eq_tolerance(1, 0.0005)) return numString + singular
	return numString + plural
}

function pluralizeWhole(n, singular, plural, wordOnly = false) {
	n = n instanceof Decimal ? n : new Decimal(n)
    const numString = wordOnly ? "" : formatWhole(n) + " "
	if (n.round().eq(1) && n.gte(1)) return numString + singular
	return numString + plural
}

function layerText(elem, layer, text) {
	return "<" + elem + " style='color:" + tmp[layer].color + ";text-shadow:0px 0px 10px;'>" + text + "</" + elem + ">"
}

function colorText(elem, color, text) {
	return "<" + elem + " style='color:" + color + ";text-shadow:0px 0px 10px;'>" + text + "</" + elem + ">"
}
