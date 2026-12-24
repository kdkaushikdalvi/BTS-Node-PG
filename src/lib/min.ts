// Module Identification Number (MIN) — fixed 19-character format.
// Example: 04GP100A00A27A01001
//
// Pos    Field                     Example
// 1–2    Number of cells           04
// 3–4    Cell company              GP
// 5–7    Capacity (Ah)             100
// 8      Manufacturing location    A
// 9–10   Module revision           00
// 11     Shift                     A
// 12–13  Year (last 2 digits)      27
// 14     Month code (A–L)          A
// 15–16  Day                       01
// 17–19  Serial number             001
//
// The layout follows the sample barcode; the source spreadsheet's position table
// does not add up to 19 characters.

import { LOCATIONS, MONTH_CODES, MONTH_NAMES, SHIFTS, findModule, type Shift } from './bin'
import { daysInMonth, pad, toSegments, type CodeFormat, type DecodeResult, type Segment } from './codeFormat'

export const MIN_LENGTH = 19

export const CELL_COMPANIES: Record<string, string> = {
  GF: 'GF',
  HS: 'HS',
  EV: 'EVE',
  GP: 'GP',
  HP: 'HS', // as listed in the spreadsheet
}

export interface MinFields {
  cells: number // 1–99
  company: string // 2 letters, a CELL_COMPANIES key
  capacity: number // 1–999 Ah
  location: string // 1 letter
  revision: string // 2 chars
  shift: Shift
  year: number // full year, 2000–2099
  month: number // 1–12
  day: number // 1–31
  sequence: number // 1–999
}

export function validateMinFields(f: MinFields): string[] {
  const e: string[] = []
  const int = (v: number) => Number.isInteger(v)
  if (!int(f.cells) || f.cells < 1 || f.cells > 99) e.push('Number of cells must be 1–99.')
  if (!(f.company in CELL_COMPANIES)) e.push('Unknown cell company.')
  if (!int(f.capacity) || f.capacity < 1 || f.capacity > 999) e.push('Capacity must be 1–999.')
  if (!(f.location in LOCATIONS)) e.push('Unknown factory location.')
  if (!/^[A-Z0-9]{2}$/.test(f.revision)) e.push('Module revision must be exactly 2 letters/digits.')
  if (!SHIFTS.includes(f.shift)) e.push('Shift must be A–D.')
  if (!int(f.year) || f.year < 2000 || f.year > 2099) e.push('Year must be 2000–2099.')
  if (!int(f.month) || f.month < 1 || f.month > 12) e.push('Month must be 1–12.')
  else if (!int(f.day) || f.day < 1 || f.day > daysInMonth(f.year, f.month))
    e.push(`Day must be 1–${daysInMonth(f.year, f.month)} for ${MONTH_NAMES[f.month - 1]} ${f.year}.`)
  if (!int(f.sequence) || f.sequence < 1 || f.sequence > 999) e.push('Serial number must be 1–999.')
  return e
}

export function encodeMin(f: MinFields): string {
  return [
    pad(f.cells, 2),
    f.company,
    pad(f.capacity, 3),
    f.location,
    f.revision,
    f.shift,
    pad(f.year % 100, 2),
    MONTH_CODES[f.month - 1],
    pad(f.day, 2),
    pad(f.sequence, 3),
  ].join('')
}

const PATTERN = /^(\d{2})([A-Z]{2})(\d{3})([A-Z])([A-Z0-9]{2})([A-D])(\d{2})([A-L])(\d{2})(\d{3})$/

export function decodeMin(raw: string): DecodeResult<MinFields> {
  const min = raw.trim().toUpperCase()
  if (min.length !== MIN_LENGTH)
    return { ok: false, errors: [`Expected ${MIN_LENGTH} characters, got ${min.length}.`] }
  const m = PATTERN.exec(min)
  if (!m) return { ok: false, errors: diagnose(min) }

  const fields: MinFields = {
    cells: +m[1],
    company: m[2],
    capacity: +m[3],
    location: m[4],
    revision: m[5],
    shift: m[6] as Shift,
    year: 2000 + +m[7],
    month: MONTH_CODES.indexOf(m[8] as (typeof MONTH_CODES)[number]) + 1,
    day: +m[9],
    sequence: +m[10],
  }
  const errors = validateMinFields(fields)
  if (errors.length) return { ok: false, errors }
  return { ok: true, fields, segments: minSegments(fields) }
}

/** Per-position check so the user sees which field is wrong. */
function diagnose(min: string): string[] {
  const checks: [number, number, RegExp, string][] = [
    [1, 2, /^\d{2}$/, 'Number of cells (1–2) must be 2 digits'],
    [3, 4, /^[A-Z]{2}$/, 'Cell company (3–4) must be 2 letters'],
    [5, 7, /^\d{3}$/, 'Capacity (5–7) must be 3 digits'],
    [8, 8, /^[A-Z]$/, 'Location (8) must be a letter'],
    [9, 10, /^[A-Z0-9]{2}$/, 'Module revision (9–10) must be 2 letters/digits'],
    [11, 11, /^[A-D]$/, 'Shift (11) must be A–D'],
    [12, 13, /^\d{2}$/, 'Year (12–13) must be 2 digits'],
    [14, 14, /^[A-L]$/, 'Month (14) must be A–L'],
    [15, 16, /^\d{2}$/, 'Day (15–16) must be 2 digits'],
    [17, 19, /^\d{3}$/, 'Serial number (17–19) must be 3 digits'],
  ]
  const errs = checks
    .filter(([s, e, re]) => !re.test(min.slice(s - 1, e)))
    .map(([s, e, , msg]) => `${msg} — found "${min.slice(s - 1, e)}".`)
  return errs.length ? errs : ['Invalid MIN.']
}

export function minSegments(f: MinFields): Segment[] {
  const mod = findModule(f.revision)
  return toSegments(encodeMin(f), [
    ['cells', 'Number of cells', 2, `${f.cells} cells`],
    ['company', 'Cell company', 2, CELL_COMPANIES[f.company] ?? 'Unknown'],
    ['capacity', 'Capacity', 3, `${f.capacity} Ah`],
    ['location', 'Location', 1, LOCATIONS[f.location] ?? 'Unknown'],
    ['revision', 'Module revision', 2, mod ? `Rev ${f.revision} — ${mod.name}` : `Rev ${f.revision} (not in module list)`],
    ['shift', 'Shift', 1, `Shift ${f.shift}`],
    ['year', 'Year', 2, String(f.year)],
    ['month', 'Month', 1, MONTH_NAMES[f.month - 1]],
    ['day', 'Day', 2, `Day ${f.day}`],
    ['sequence', 'Serial number', 3, `#${f.sequence}`],
  ])
}

export const MIN_FORMAT: CodeFormat<MinFields> = {
  name: 'MIN',
  length: MIN_LENGTH,
  lotLength: 16,
  maxSequence: 999,
  example: '04GP100A00A27A01001',
  encode: encodeMin,
  decode: decodeMin,
  segments: minSegments,
  storage: {
    batches: 'minBatches',
    status: 'minStatus',
    lots: 'minLots',
    localBatchesKey: 'min-generator.history.v1',
    localStatusKey: 'min-generator.status.v1',
  },
}
