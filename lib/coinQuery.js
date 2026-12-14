/**
 * Language-agnostic coin query helpers.
 *
 * Tokenizes any script (not only ASCII), optionally expands Cyrillic
 * letters to Latin phonetics (script conversion — not phrase lists), and
 * ranks coin-id candidates so «Цена Солана» can resolve like “Solana price”.
 */

const CYRILLIC = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'e',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'sch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
  // Ukrainian / mixed
  є: 'ye',
  і: 'i',
  ї: 'yi',
  ґ: 'g'
}

/** Lowercase, NFKC, collapse whitespace. */
export function normalizeText (text) {
  return String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Word tokens from any alphabet (letters + digits / hyphen inside). */
export function tokenizeWords (text) {
  const norm = normalizeText(text)
  return norm.match(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu) || []
}

/** Cyrillic → Latin letters (phonetic). Latin input returns null. */
export function transliterate (token) {
  const src = normalizeText(token)
  if (!src) return ''
  if (!/[а-яёєіїґ]/i.test(src)) return ''
  let out = ''
  for (const ch of src) out += CYRILLIC[ch] ?? ch
  return out.replace(/[^a-z0-9-]+/g, '')
}

/** Stable key for alias tables: ascii letters or original. */
export function tokenKey (token) {
  return transliterate(token) || normalizeText(token)
}

/**
 * Ranked coin-id hints from free text (any language).
 * Order: known alias, Latin form of the token, raw token, other expansions.
 */
export function coinHints (text, aliases) {
  const words = tokenizeWords(text)
  const map = aliases instanceof Map
    ? aliases
    : new Map(Object.entries(aliases || {}))
  const seen = new Set()
  const hints = []
  const known = new Set(map.values())

  const push = (value, rank) => {
    const v = normalizeText(value)
    if (!v || seen.has(v)) return
    seen.add(v)
    hints.push({ value: v, rank })
  }

  for (const word of words) {
    const latin = transliterate(word)
    const key = latin || word
    if (map.has(key)) push(map.get(key), 0)
    else if (map.has(word)) push(map.get(word), 0)
    if (known.has(key)) push(key, 0)
    if (latin && latin !== word && known.has(latin)) push(latin, 0)
    if (latin && latin !== word) push(latin, 2)
    push(word, 3)
    if (/^[a-z]{2,6}$/.test(key) && !known.has(key)) push(key, 4)
  }

  hints.sort((a, b) => a.rank - b.rank)
  return hints.map(h => h.value)
}
