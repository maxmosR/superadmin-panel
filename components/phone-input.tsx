"use client"

// Phone field with a searchable country-code picker (flag + dialing code).
// The same file lives in the storefront, admin-panel-shop and superadmin-panel;
// only the useLocale() line differs. Data and parsing: lib/phone-country.ts.
//
// <PhoneInput value onChange> stores one string: "+<code><digits>" (E.164,
// what the existing checks accept), or "" when no digit is typed, so optional
// fields stay empty. <CountryCodePicker> is the picker alone, for forms that
// keep the code and the number apart.

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react"
import { Check, ChevronDown, Search } from "lucide-react"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"
import {
  DEFAULT_COUNTRY,
  countryByIso,
  flagOf,
  joinPhone,
  namedCountries,
  searchCountries,
  splitPhone,
} from "@/lib/phone-country"
import { useI18n } from "@/lib/i18n/client"

const useLocale = (): string => useI18n().lang

type Words = { country: string; search: string; none: string }

const WORDS: Record<string, Words> = {
  it: { country: "Prefisso internazionale", search: "Cerca paese o prefisso", none: "Nessun paese trovato" },
  en: { country: "Country code", search: "Search country or code", none: "No country found" },
  es: { country: "Prefijo internacional", search: "Buscar país o prefijo", none: "Ningún país encontrado" },
  zh: { country: "国家/地区代码", search: "搜索国家或代码", none: "未找到国家" },
}

let englishNames: Map<string, string> | null = null
function english(): Map<string, string> {
  englishNames ??= new Map(namedCountries("en").map((c) => [c.iso, c.name]))
  return englishNames
}

export interface CountryCodePickerProps {
  /** ISO code of the selected country. */
  iso: string
  onSelect: (iso: string) => void
  disabled?: boolean
  className?: string
  /** Focused after a pick (the number field next to the picker). */
  returnFocus?: () => void
}

export function CountryCodePicker({ iso, onSelect, disabled, className, returnFocus }: CountryCodePickerProps) {
  const locale = useLocale()
  const words = WORDS[locale] ?? WORDS.en
  const country = countryByIso(iso) ?? countryByIso(DEFAULT_COUNTRY)!
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const listId = useId()

  const all = useMemo(() => (open ? namedCountries(locale) : []), [open, locale])
  const shown = useMemo(() => searchCountries(all, query, open ? english() : undefined), [all, query, open])

  // Close on a click or tap outside the picker.
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener("pointerdown", onDown)
    return () => document.removeEventListener("pointerdown", onDown)
  }, [open])

  // Keep the highlighted row in view while moving with the arrow keys.
  useEffect(() => {
    if (!open) return
    list.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" })
  }, [active, open])

  const show = () => {
    if (disabled) return
    setQuery("")
    setActive(0)
    setOpen(true)
  }

  const pick = (next: string) => {
    setOpen(false)
    onSelect(next)
    if (returnFocus) returnFocus()
    else button.current?.focus()
  }

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActive((i) => Math.min(i + 1, shown.length - 1))
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActive((i) => Math.max(i - 1, 0))
    } else if (e.key === "Enter") {
      e.preventDefault()
      const c = shown[active]
      if (c) pick(c.iso)
    } else if (e.key === "Escape") {
      e.preventDefault()
      setOpen(false)
      button.current?.focus()
    } else if (e.key === "Tab") {
      setOpen(false)
    }
  }

  return (
    <div ref={root} className={cn("relative shrink-0", className)}>
      <button
        ref={button}
        type="button"
        disabled={disabled}
        aria-label={`${words.country}: +${country.dial}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault()
            show()
          }
        }}
        className={cn(
          "border-input dark:bg-input/30 flex h-full items-center gap-1 rounded-md rounded-r-none border border-r-0 bg-transparent px-2.5 text-sm shadow-xs outline-none",
          "focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:relative focus-visible:z-10 focus-visible:ring-[3px]",
          "disabled:cursor-not-allowed disabled:opacity-50",
        )}
      >
        <span aria-hidden className="text-base leading-none">
          {flagOf(country.iso)}
        </span>
        <span className="tabular-nums">+{country.dial}</span>
        <ChevronDown aria-hidden className="text-muted-foreground size-3.5" />
      </button>

      {open && (
        <div className="bg-popover text-popover-foreground absolute top-full left-0 z-50 mt-1 w-72 max-w-[calc(100vw-2rem)] rounded-md border shadow-md">
          <div className="flex items-center gap-2 border-b px-2.5">
            <Search aria-hidden className="text-muted-foreground size-4 shrink-0" />
            <input
              autoFocus
              role="combobox"
              aria-label={words.search}
              aria-controls={listId}
              aria-expanded
              aria-autocomplete="list"
              aria-activedescendant={shown[active] ? `${listId}-${shown[active].iso}` : undefined}
              value={query}
              placeholder={words.search}
              onChange={(e) => {
                setQuery(e.target.value)
                setActive(0)
              }}
              onKeyDown={onSearchKey}
              className="placeholder:text-muted-foreground h-10 w-full bg-transparent text-sm outline-none"
            />
          </div>
          <ul ref={list} id={listId} role="listbox" aria-label={words.country} className="max-h-64 overflow-y-auto p-1">
            {shown.length === 0 && <li className="text-muted-foreground px-2 py-3 text-center text-sm">{words.none}</li>}
            {shown.map((c, i) => (
              <li
                key={c.iso}
                id={`${listId}-${c.iso}`}
                data-index={i}
                role="option"
                aria-selected={c.iso === country.iso}
                onPointerMove={() => setActive(i)}
                onClick={() => pick(c.iso)}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm",
                  i === active && "bg-accent text-accent-foreground",
                )}
              >
                <span aria-hidden className="text-base leading-none">
                  {flagOf(c.iso)}
                </span>
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
                <span className="text-muted-foreground tabular-nums">+{c.dial}</span>
                {c.iso === country.iso && <Check aria-hidden className="size-4" />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

export interface PhoneInputProps {
  value: string
  onChange: (value: string) => void
  id?: string
  name?: string
  disabled?: boolean
  required?: boolean
  placeholder?: string
  maxLength?: number
  autoFocus?: boolean
  autoComplete?: string
  /** Shown when the value has no "+code" yet. Default IT. */
  defaultCountry?: string
  /** Height and width of the whole field, e.g. "h-11". Default h-9. */
  className?: string
  "aria-invalid"?: boolean
  "aria-describedby"?: string
}

export function PhoneInput({
  value,
  onChange,
  defaultCountry = DEFAULT_COUNTRY,
  className,
  disabled,
  autoComplete = "tel",
  maxLength,
  ...input
}: PhoneInputProps) {
  const first = splitPhone(value, defaultCountry)
  const [iso, setIso] = useState(first.iso)
  const [national, setNational] = useState(first.national)
  // The value this field last sent up. A different value from the parent (a
  // reset, a loaded profile) is split again; our own echo is not, so what the
  // user typed (spaces included) stays as typed.
  const [synced, setSynced] = useState(value)
  const field = useRef<HTMLInputElement>(null)

  if (value !== synced) {
    const next = splitPhone(value, iso)
    setIso(next.iso)
    setNational(next.national)
    setSynced(value)
  }

  const emit = (nextIso: string, nextNational: string) => {
    const dial = countryByIso(nextIso)?.dial ?? "39"
    const out = joinPhone(dial, nextNational)
    setSynced(out)
    if (out !== value) onChange(out)
  }

  const type = (text: string) => {
    // A pasted or autofilled international number picks its country.
    const compact = text.replace(/[\s().-]/g, "")
    if (compact.startsWith("+") || (compact.startsWith("00") && compact.length > 3)) {
      const next = splitPhone(text, iso)
      if (next.national !== text.trim()) {
        setIso(next.iso)
        setNational(next.national)
        emit(next.iso, next.national)
        return
      }
    }
    setNational(text)
    emit(iso, text)
  }

  return (
    <div className={cn("flex h-9 w-full items-stretch", className)}>
      <CountryCodePicker
        iso={iso}
        disabled={disabled}
        returnFocus={() => field.current?.focus()}
        onSelect={(next) => {
          setIso(next)
          emit(next, national)
        }}
      />
      <Input
        {...input}
        ref={field}
        type="tel"
        inputMode="tel"
        autoComplete={autoComplete}
        disabled={disabled}
        maxLength={maxLength}
        value={national}
        onChange={(e) => type(e.target.value)}
        className="h-full min-w-0 flex-1 rounded-l-none md:h-full"
      />
    </div>
  )
}
