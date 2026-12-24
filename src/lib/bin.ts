// Battery Identification Number (BIN) — fixed 25-character format.
// Example: 004S1P100LVWS00AA27A01001

import { daysInMonth, pad, type CodeFormat, type DecodeResult, type Segment } from './codeFormat'

export { daysInMonth, type Segment }

export const BIN_LENGTH = 25

export const MONTH_CODES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'] as const
export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const

export const SHIFTS = ['A', 'B', 'C', 'D'] as const
export type Shift = (typeof SHIFTS)[number]

export const SMART_TYPES = { S: 'Smart', N: 'Non-smart' } as const
export type SmartType = keyof typeof SMART_TYPES

export const LOCATIONS: Record<string, string> = {
  A: 'Khed City Factory 1',
}

export interface ModuleRevision {
  code: string // revision code, positions 14–15
  name: string
  series: number
  parallel: number
}

export const MODULE_REVISIONS: ModuleRevision[] = [
  { code: '00', name: '4S1P MODULE WITH ENDPLATE', series: 4, parallel: 1 },
  { code: '01', name: '7S1P MODULE WITH ENDPLATE', series: 7, parallel: 1 },
  { code: '02', name: '8S1P MODULE WITH ENDPLATE', series: 8, parallel: 1 },
  { code: '03', name: '13S1P MODULE WITH ENDPLATE', series: 13, parallel: 1 },
]

export const findModule = (code: string) => MODULE_REVISIONS.find((r) => r.code === code)

export interface BinFields {
  series: number // 1–999
  parallel: number // 1–9
  capacity: number // 0–999
  batteryCode: string // 3 chars
  smart: SmartType
  revision: string // 2 chars
  shift: Shift
  location: string // 1 char
  year: number // full year, 2000–2099
  month: number // 1–12
  day: number // 1–31
  sequence: number // 1–999
}



export function validateFields(f: BinFields): string[] {
  const e: string[] = []
  const int = (v: number) => Number.isInteger(v)
  if (!int(f.series) || f.series < 1 || f.series > 999) e.push('Series must be 1–999.')
  if (!int(f.parallel) || f.parallel < 1 || f.parallel > 9) e.push('Parallel must be 1–9.')
  if (!int(f.capacity) || f.capacity < 1 || f.capacity > 999) e.push('Capacity must be 1–999.')
  if (!/^[A-Z0-9]{3}$/.test(f.batteryCode)) e.push('Battery code must be exactly 3 letters/digits.')
  if (!(f.smart in SMART_TYPES)) e.push('Smart type must be S or N.')
  if (!/^[A-Z0-9]{2}$/.test(f.revision)) e.push('Revision must be exactly 2 letters/digits.')
  if (!SHIFTS.includes(f.shift)) e.push('Shift must be A–D.')
  if (!(f.location in LOCATIONS)) e.push('Unknown factory location.')
  if (!int(f.year) || f.year < 2000 || f.year > 2099) e.push('Year must be 2000–2099.')
  if (!int(f.month) || f.month < 1 || f.month > 12) e.push('Month must be 1–12.')
  else if (!int(f.day) || f.day < 1 || f.day > daysInMonth(f.year, f.month))
    e.push(`Day must be 1–${daysInMonth(f.year, f.month)} for ${MONTH_NAMES[f.month - 1]} ${f.year}.`)
  if (!int(f.sequence) || f.sequence < 1 || f.sequence > 999) e.push('Serial number must be 1–999.')
  return e
}

export function encode(f: BinFields): string {
  return [
    pad(f.series, 3), 'S',
    pad(f.parallel, 1), 'P',
    pad(f.capacity, 3),
    f.batteryCode,
    f.smart,
    f.revision,
    f.shift,
    f.location,
    pad(f.year % 100, 2),
    MONTH_CODES[f.month - 1],
    pad(f.day, 2),
    pad(f.sequence, 3),
  ].join('')
}

const PATTERN =
  /^(\d{3})S(\d)P(\d{3})([A-Z0-9]{3})([SN])([A-Z0-9]{2})([A-D])([A-Z])(\d{2})([A-L])(\d{2})(\d{3})$/

export function decode(raw: string): DecodeResult<BinFields> {
  const bin = raw.trim().toUpperCase()
  if (bin.length !== BIN_LENGTH)
    return { ok: false, errors: [`Expected ${BIN_LENGTH} characters, got ${bin.length}.`] }
  const m = PATTERN.exec(bin)
  if (!m) return { ok: false, errors: diagnose(bin) }

  const fields: BinFields = {
    series: +m[1],
    parallel: +m[2],
    capacity: +m[3],
    batteryCode: m[4],
    smart: m[5] as SmartType,
    revision: m[6],
    shift: m[7] as Shift,
    location: m[8],
    year: 2000 + +m[9],
    month: MONTH_CODES.indexOf(m[10] as (typeof MONTH_CODES)[number]) + 1,
    day: +m[11],
    sequence: +m[12],
  }
  const errors = validateFields(fields)
  if (errors.length) return { ok: false, errors }
  return { ok: true, fields, segments: segments(fields) }
}

/** Per-position check so the user sees which field is wrong. */
function diagnose(bin: string): string[] {
  const checks: [number, number, RegExp, string][] = [
    [1, 3, /^\d{3}$/, 'Series (1–3) must be 3 digits'],
    [4, 4, /^S$/, 'Position 4 must be the series marker "S"'],
    [5, 5, /^\d$/, 'Parallel (5) must be a digit'],
    [6, 6, /^P$/, 'Position 6 must be the parallel marker "P"'],
    [7, 9, /^\d{3}$/, 'Capacity (7–9) must be 3 digits'],
    [10, 12, /^[A-Z0-9]{3}$/, 'Battery code (10–12) must be 3 letters/digits'],
    [13, 13, /^[SN]$/, 'Smart flag (13) must be S or N'],
    [14, 15, /^[A-Z0-9]{2}$/, 'Revision (14–15) must be 2 letters/digits'],
    [16, 16, /^[A-D]$/, 'Shift (16) must be A–D'],
    [17, 17, /^[A-Z]$/, 'Location (17) must be a letter'],
    [18, 19, /^\d{2}$/, 'Year (18–19) must be 2 digits'],
    [20, 20, /^[A-L]$/, 'Month (20) must be A–L'],
    [21, 22, /^\d{2}$/, 'Day (21–22) must be 2 digits'],
    [23, 25, /^\d{3}$/, 'Serial number (23–25) must be 3 digits'],
  ]
  const errs = checks
    .filter(([s, e, re]) => !re.test(bin.slice(s - 1, e)))
    .map(([s, e, , msg]) => `${msg} — found "${bin.slice(s - 1, e)}".`)
  return errs.length ? errs : ['Invalid BIN.']
}

export function segments(f: BinFields): Segment[] {
  const bin = encode(f)
  const seg = (key: string, label: string, start: number, end: number, meaning: string): Segment => ({
    key, label, start, end, value: bin.slice(start - 1, end), meaning,
  })
  return [
    seg('series', 'Series', 1, 3, `${f.series} cells in series`),
    seg('sMarker', 'Series marker', 4, 4, 'S'),
    seg('parallel', 'Parallel', 5, 5, `${f.parallel} in parallel`),
    seg('pMarker', 'Parallel marker', 6, 6, 'P'),
    seg('capacity', 'Capacity', 7, 9, `${f.capacity} Ah`),
    seg('batteryCode', 'Battery code', 10, 12, f.batteryCode),
    seg('smart', 'Smart / Non-smart', 13, 13, SMART_TYPES[f.smart]),
    seg('revision', 'Module revision', 14, 15,
      findModule(f.revision) ? `Rev ${f.revision} — ${findModule(f.revision)!.name}` : `Rev ${f.revision} (not in module list)`),
    seg('shift', 'Shift', 16, 16, `Shift ${f.shift}`),
    seg('location', 'Location', 17, 17, LOCATIONS[f.location] ?? 'Unknown'),
    seg('year', 'Year', 18, 19, String(f.year)),
    seg('month', 'Month', 20, 20, MONTH_NAMES[f.month - 1]),
    seg('day', 'Day', 21, 22, `Day ${f.day}`),
    seg('sequence', 'Serial number', 23, 25, `#${f.sequence}`),
  ]
}

/** The part of a BIN that identifies one production lot (everything except the sequence). */
export const lotKey = (bin: string) => bin.slice(0, 22)

export const BIN_FORMAT: CodeFormat<BinFields> = {
  name: 'BIN',
  length: BIN_LENGTH,
  lotLength: 22,
  maxSequence: 999,
  example: '004S1P100LVWS00AA27A01001',
  encode,
  decode,
  segments,
  storage: {
    batches: 'binBatches',
    status: 'binStatus',
    lots: 'binLots',
    localBatchesKey: 'bin-generator.history.v1',
    localStatusKey: 'bin-generator.status.v1',
  },
}
