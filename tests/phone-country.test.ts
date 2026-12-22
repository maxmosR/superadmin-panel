import { describe, expect, it } from "vitest"
import { COUNTRIES, flagOf, joinPhone, namedCountries, searchCountries, splitPhone } from "@/lib/phone-country"

// What the existing server checks accept (normalizeIdentifier, WHATSAPP_OK, roles.ts, customers route).
const E164 = /^\+[1-9][0-9]{6,14}$/

describe("phone-country", () => {
  it("has one entry per ISO code, with a numeric code", () => {
    expect(new Set(COUNTRIES.map((c) => c.iso)).size).toBe(COUNTRIES.length)
    for (const c of COUNTRIES) expect(c.dial).toMatch(/^[1-9]\d{0,3}$/)
  })

  it("builds the flag from the ISO code", () => {
    expect(flagOf("IT")).toBe("🇮🇹")
    expect(flagOf("gb")).toBe("🇬🇧")
    expect(flagOf("X")).toBe("")
  })

  it("joins code and number into E.164 the checks accept", () => {
    expect(joinPhone("39", "333 123 4567")).toBe("+393331234567")
    expect(joinPhone("39", "010 123456")).toBe("+39010123456") // Italian landline keeps its 0
    expect(joinPhone("44", "07700 900123")).toBe("+447700900123") // UK trunk 0 dropped
    expect(joinPhone("1", "(212) 555-0100")).toBe("+12125550100")
    for (const v of ["+393331234567", "+39010123456", "+447700900123", "+12125550100"]) expect(v).toMatch(E164)
  })

  it("keeps an empty field empty", () => {
    expect(joinPhone("39", "")).toBe("")
    expect(joinPhone("39", "  ")).toBe("")
    expect(joinPhone("44", "0")).toBe("")
  })

  it("splits a stored E.164 number by the longest code", () => {
    expect(splitPhone("+393331234567")).toEqual({ iso: "IT", national: "3331234567" })
    expect(splitPhone("+447700900123")).toEqual({ iso: "GB", national: "7700900123" })
    expect(splitPhone("+351912345678")).toEqual({ iso: "PT", national: "912345678" })
    expect(splitPhone("+12125550100")).toEqual({ iso: "US", national: "2125550100" })
    expect(splitPhone("+18095551234")).toEqual({ iso: "DO", national: "5551234" })
    expect(splitPhone("+18295551234")).toEqual({ iso: "US", national: "8295551234" })
    expect(splitPhone("0044 7700 900123")).toEqual({ iso: "GB", national: "7700 900123" })
    expect(splitPhone("+39 320 835 7653")).toEqual({ iso: "IT", national: "320 835 7653" })
    expect(splitPhone("+44 (0)7700 900123")).toEqual({ iso: "GB", national: "(0)7700 900123" })
    expect(splitPhone("(+1) 212-555-0100").national).toBe("212-555-0100")
  })

  it("keeps the shown country when it shares the code", () => {
    expect(splitPhone("+14165550100", "CA").iso).toBe("CA")
    expect(splitPhone("+77011234567", "KZ").iso).toBe("KZ")
    expect(splitPhone("+77011234567", "IT").iso).toBe("RU")
  })

  it("shows a number without a code as typed, under the default country", () => {
    expect(splitPhone("333 123 4567")).toEqual({ iso: "IT", national: "333 123 4567" })
    expect(splitPhone("")).toEqual({ iso: "IT", national: "" })
    expect(splitPhone("800 123", "GB")).toEqual({ iso: "GB", national: "800 123" })
  })

  it("round-trips: split then join gives the stored value back", () => {
    for (const v of ["+393331234567", "+39010123456", "+447700900123", "+4915123456789", "+33612345678", "+39 320 835 7653", "0044 (0)7700 900123"]) {
      const { iso, national } = splitPhone(v)
      const dial = COUNTRIES.find((c) => c.iso === iso)!.dial
      expect(joinPhone(dial, national)).toBe(v.replace(/^00/, "+").replace("(0)", "").replace(/[^+\d]/g, ""))
    }
  })

  it("searches by name, accents, ISO code and dialing code", () => {
    const it_ = namedCountries("it")
    expect(it_[0].iso).toBe("IT")
    const en = new Map(namedCountries("en").map((c) => [c.iso, c.name]))
    expect(searchCountries(it_, "germ", en).map((c) => c.iso)).toContain("DE") // English name in an Italian list
    expect(searchCountries(it_, "germania").map((c) => c.iso)).toEqual(["DE"])
    expect(searchCountries(namedCountries("en"), "reunion").map((c) => c.iso)).toContain("RE")
    expect(searchCountries(it_, "+44").map((c) => c.iso).sort()).toEqual(["GB", "GG", "IM", "JE"])
    expect(searchCountries(it_, "gb").map((c) => c.iso)).toContain("GB")
    expect(searchCountries(it_, "")).toHaveLength(COUNTRIES.length)
    expect(searchCountries(it_, "costa d'avorio").map((c) => c.iso)).toEqual(["CI"]) // ICU writes d’Avorio
    expect(searchCountries(it_, "zzzz")).toEqual([])
  })
})
