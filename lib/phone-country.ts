// Country dialing codes for the phone fields (components/phone-input.tsx).
// Pure data and helpers, no React, so the unit tests can cover them.
//
// The same file lives in the storefront, admin-panel-shop and superadmin-panel:
// keep the three copies identical.
//
// A phone field stores one string in E.164 form: "+" + dialing code + national
// digits, no spaces ("+393331234567"). That is what the existing checks
// (normalizeIdentifier, WHATSAPP_OK, the profile routes) already accept.

export interface Country {
  /** ISO 3166-1 alpha-2, upper case. */
  iso: string
  /** Dialing code without "+". */
  dial: string
}

export const DEFAULT_COUNTRY = "IT"

// ISO code and dialing code of every country and territory with its own flag.
// Names come from Intl.DisplayNames at render time, in the page's language.
const RAW =
  "AF93 AL355 DZ213 AS1684 AD376 AO244 AI1264 AG1268 AR54 AM374 AW297 AU61 AT43 AZ994 BS1242 BH973 BD880 BB1246 BY375 BE32 BZ501 " +
  "BJ229 BM1441 BT975 BO591 BA387 BW267 BR55 IO246 VG1284 BN673 BG359 BF226 BI257 KH855 CM237 CA1 CV238 KY1345 CF236 TD235 CL56 " +
  "CN86 CX61 CC61 CO57 KM269 CG242 CD243 CK682 CR506 CI225 HR385 CU53 CW599 CY357 CZ420 DK45 DJ253 DM1767 DO1809 EC593 EG20 SV503 " +
  "GQ240 ER291 EE372 SZ268 ET251 FK500 FO298 FJ679 FI358 FR33 GF594 PF689 GA241 GM220 GE995 DE49 GH233 GI350 GR30 GL299 GD1473 " +
  "GP590 GU1671 GT502 GG44 GN224 GW245 GY592 HT509 VA39 HN504 HK852 HU36 IS354 IN91 ID62 IR98 IQ964 IE353 IM44 IL972 IT39 JM1876 " +
  "JP81 JE44 JO962 KZ7 KE254 KI686 XK383 KW965 KG996 LA856 LV371 LB961 LS266 LR231 LY218 LI423 LT370 LU352 MO853 MG261 MW265 MY60 " +
  "MV960 ML223 MT356 MH692 MQ596 MR222 MU230 YT262 MX52 FM691 MD373 MC377 MN976 ME382 MS1664 MA212 MZ258 MM95 NA264 NR674 NP977 " +
  "NL31 NC687 NZ64 NI505 NE227 NG234 NU683 NF672 KP850 MK389 MP1670 NO47 OM968 PK92 PW680 PS970 PA507 PG675 PY595 PE51 PH63 PL48 " +
  "PT351 PR1787 QA974 RE262 RO40 RU7 RW250 BL590 SH290 KN1869 LC1758 MF590 PM508 VC1784 WS685 SM378 ST239 SA966 SN221 RS381 SC248 " +
  "SL232 SG65 SX1721 SK421 SI386 SB677 SO252 ZA27 KR82 SS211 ES34 LK94 SD249 SR597 SJ47 SE46 CH41 SY963 TW886 TJ992 TZ255 TH66 " +
  "TL670 TG228 TK690 TO676 TT1868 TN216 TR90 TM993 TC1649 TV688 VI1340 UG256 UA380 AE971 GB44 US1 UY598 UZ998 VU678 VE58 VN84 " +
  "WF681 EH212 YE967 ZM260 ZW263 AX358 BQ599"

export const COUNTRIES: Country[] = RAW.split(" ").map((s) => ({ iso: s.slice(0, 2), dial: s.slice(2) }))

const BY_ISO = new Map(COUNTRIES.map((c) => [c.iso, c]))

// Several countries share a code (+1, +7, +44, +39 ...). A number typed with
// that code shows this country unless the field already shows another one
// with the same code.
const MAIN: Record<string, string> = {
  "1": "US", "7": "RU", "39": "IT", "44": "GB", "47": "NO", "61": "AU", "212": "MA",
  "262": "RE", "358": "FI", "590": "GP", "599": "CW",
}

// Longest code first, so +1 809 is the Dominican Republic before +1 the US.
// (Its other area codes, 829 and 849, show as +1: the digits stay right.)
const DIALS = [...COUNTRIES].sort((a, b) => b.dial.length - a.dial.length)

// Italy, San Marino and the Vatican keep the leading 0 of landlines after the
// code (+39 010 ...). Everywhere else a leading 0 is the trunk prefix, dropped
// in international form (UK 07700 → +44 7700).
const KEEPS_ZERO = new Set(["39", "378"])

export function countryByIso(iso: string | null | undefined): Country | undefined {
  return iso ? BY_ISO.get(iso.toUpperCase()) : undefined
}

/** The flag emoji of an ISO code (regional indicator letters). */
export function flagOf(iso: string): string {
  if (!/^[A-Za-z]{2}$/.test(iso)) return ""
  return String.fromCodePoint(...[...iso.toUpperCase()].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65))
}

/**
 * Splits a stored phone into the country shown in the picker and the rest the
 * user typed. A value without "+" or "00" (an old profile, "333 123 4567") is
 * kept as typed and shown under `current`.
 */
export function splitPhone(value: string, current: string = DEFAULT_COUNTRY): { iso: string; national: string } {
  const raw = value.trim()
  const compact = raw.replace(/[\s().-]/g, "")
  const intl = compact.startsWith("+") ? compact.slice(1) : compact.startsWith("00") ? compact.slice(2) : null
  if (intl === null || !/^\d/.test(intl)) return { iso: countryByIso(current)?.iso ?? DEFAULT_COUNTRY, national: raw }
  const hit = DIALS.find((c) => intl.startsWith(c.dial))
  if (!hit) return { iso: countryByIso(current)?.iso ?? DEFAULT_COUNTRY, national: raw }
  const dial = hit.dial
  const keep = countryByIso(current)
  const iso = keep && keep.dial === dial ? keep.iso : (MAIN[dial] ?? hit.iso)
  return { iso, national: afterCode(raw, dial.length) }
}

// What follows the code in the text as typed, spacing kept:
// "+39 320 835 7653" → "320 835 7653", "0044 (0)7700 900123" → "(0)7700 900123".
function afterCode(raw: string, dialDigits: number): string {
  let skip = (raw.replace(/^[\s(]+/, "").startsWith("00") ? 2 : 0) + dialDigits
  let i = 0
  while (i < raw.length && skip > 0) {
    if (/\d/.test(raw[i])) skip--
    i++
  }
  return raw.slice(i).replace(/^[\s.)-]+/, "")
}

/** The national digits only, with the trunk 0 dropped where E.164 drops it. */
export function nationalDigits(dial: string, national: string): string {
  const digits = national.replace(/\D/g, "")
  return KEEPS_ZERO.has(dial) ? digits : digits.replace(/^0+/, "")
}

/** "+<dial><digits>", or "" when no digit was typed (an empty field stays empty). */
export function joinPhone(dial: string, national: string): string {
  const digits = nationalDigits(dial, national)
  return digits ? `+${dial}${digits}` : ""
}

/** Lower case without accents, for search. */
export function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u2018\u2019\u02bc`´]/g, "'")
    .toLowerCase()
}

export interface NamedCountry extends Country {
  name: string
}

/** Countries with names in `locale`, the default country first, then by name. */
export function namedCountries(locale: string, first: string = DEFAULT_COUNTRY): NamedCountry[] {
  let names: Intl.DisplayNames | null = null
  try {
    names = new Intl.DisplayNames([locale, "en"], { type: "region" })
  } catch {
    names = null
  }
  const list = COUNTRIES.map((c) => ({ ...c, name: names?.of(c.iso) ?? c.iso }))
  list.sort((a, b) => (a.iso === first ? -1 : b.iso === first ? 1 : a.name.localeCompare(b.name, locale)))
  return list
}

/** Matches a name (any accents or case), an ISO code, or a dialing code ("+44", "44"). */
export function searchCountries(list: NamedCountry[], query: string, englishNames?: Map<string, string>): NamedCountry[] {
  const q = fold(query.trim())
  if (!q) return list
  const digits = q.replace(/^\+/, "").replace(/\s/g, "")
  if (/^\d+$/.test(digits)) return list.filter((c) => c.dial.startsWith(digits))
  return list.filter((c) => {
    const en = englishNames?.get(c.iso)
    return fold(c.name).includes(q) || c.iso.toLowerCase() === q || (en !== undefined && fold(en).includes(q))
  })
}
