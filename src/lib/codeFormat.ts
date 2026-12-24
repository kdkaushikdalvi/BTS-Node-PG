// What the generator, decoder and history screens need to know about one code format (BIN, MIN, …).

export interface Segment {
  key: string // also picks its colour: .bin-seg--{key}
  label: string
  start: number // 1-based position
  end: number
  value: string
  meaning: string
}

/** The fields of a code; every format ends in a serial number. */
export interface Sequenced {
  sequence: number
}

export type DecodeResult<F extends Sequenced> =
  | { ok: true; fields: F; segments: Segment[] }
  | { ok: false; errors: string[] }

export interface CodeFormat<F extends Sequenced> {
  /** Short name shown in the UI, e.g. "BIN". */
  name: string
  length: number
  /** Characters before the serial number: codes sharing them are one lot. */
  lotLength: number
  maxSequence: number
  example: string
  encode(fields: F): string
  decode(raw: string): DecodeResult<F>
  segments(fields: F): Segment[]
  /**
   * Where this format's history is stored. By default one document holds each generated range;
   * with `perCode`, every code is its own document, named by the code.
   */
  storage: { collection: string; perCode?: boolean }
}

export const pad = (n: number, width: number) => String(n).padStart(width, '0')

export const daysInMonth = (year: number, month: number) => new Date(year, month, 0).getDate()

/** Splits an encoded code into segments from [key, label, width, meaning] parts. */
export function toSegments(code: string, parts: [key: string, label: string, width: number, meaning: string][]): Segment[] {
  let start = 1
  return parts.map(([key, label, width, meaning]) => {
    const seg = { key, label, start, end: start + width - 1, value: code.slice(start - 1, start - 1 + width), meaning }
    start += width
    return seg
  })
}
