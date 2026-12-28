import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CodeFormat, Sequenced } from './codeFormat'
import { STORAGE_HINT, clearCollection, listCollection, putRecord, putRecords, subscribeCollection } from './storage'

export interface CodeStatus {
  allocated?: boolean
  cancelled?: boolean
}

/** One generated range of codes: serial numbers `from`–`to` of one lot. */
export interface Batch<F extends Sequenced> {
  id: string
  createdAt: string // ISO
  lot: string // the code without its serial number
  from: number
  to: number
  fields: Omit<F, 'sequence'>
  /** Allocated / cancelled flags, by serial number. */
  status?: Record<string, CodeStatus>
}

type AnyBatch = Batch<Sequenced>

/** One code stored as its own record (formats with `storage.perCode`). */
interface CodeDoc<F extends Sequenced> {
  id: string
  code: string
  lot: string
  sequence: number
  createdAt: string // ISO
  fields: Omit<F, 'sequence'>
  allocated: boolean
  cancelled: boolean
}

/** A code record, as the one-code batch the screens work with. */
const docToBatch = <F extends Sequenced>(d: CodeDoc<F>): Batch<F> => ({
  id: d.id, createdAt: d.createdAt, lot: d.lot, from: d.sequence, to: d.sequence, fields: d.fields,
  status: { [d.sequence]: { allocated: !!d.allocated, cancelled: !!d.cancelled } },
})
// History is kept in PostgreSQL through the backend (see storage.ts).

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`

// Ties (codes generated together) put the highest serial number first.
const newestFirst = (a: AnyBatch, b: AnyBatch) => b.createdAt.localeCompare(a.createdAt) || b.from - a.from

/** Batches that contain this code. */
const batchesOf = <B extends AnyBatch>(batches: B[], code: string, lotLength: number) => {
  const lot = code.slice(0, lotLength)
  const seq = Number(code.slice(lotLength))
  return batches.filter((b) => b.lot === lot && b.from <= seq && seq <= b.to).map((b) => ({ batch: b, seq }))
}

export function useCodeHistory<F extends Sequenced>(format: CodeFormat<F>) {
  const { collection: BATCHES, perCode = false } = format.storage
  const { lotLength } = format
  const [batches, setBatches] = useState<Batch<F>[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  /** Allocated / cancelled flags by code. */
  const status = useMemo(() => {
    const byCode: Record<string, CodeStatus> = {}
    for (const b of batches)
      for (const [seq, s] of Object.entries(b.status ?? {})) {
        const code = format.encode({ ...b.fields, sequence: Number(seq) } as F)
        byCode[code] = { ...byCode[code], ...s }
      }
    return byCode
  }, [batches, format])

  /** Reads the stored history, as batches. */
  const read = useCallback(async (): Promise<Batch<F>[]> => perCode
    ? (await listCollection<CodeDoc<F>>(BATCHES)).map(docToBatch)
    : listCollection<Batch<F>>(BATCHES), [BATCHES, perCode])

  // Load once, and again periodically so codes issued on other devices show up.
  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const next = await read()
        if (active) setBatches(next.sort(newestFirst))
      } catch {
        if (active) setError(`Could not load the ${format.name} history. ${STORAGE_HINT}`)
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    const unsubscribe = subscribeCollection(BATCHES, () => { void load() })
    return () => { active = false; unsubscribe() }
  }, [BATCHES, read, format.name])

  /** Runs a save; on failure shows why and rethrows, so callers keep what was not stored. */
  const persist = useCallback(async <T,>(action: string, run: () => Promise<T> | T): Promise<T> => {
    try {
      const result = await run()
      setError(null)
      return result
    } catch (e) {
      setError(`Could not ${action}. ${STORAGE_HINT}`)
      throw e
    }
  }, [])

  /** Records a new batch. Resolves once it is stored; rejects if not (nothing is shown as issued). */
  const add = useCallback(
    (b: Omit<Batch<F>, 'id' | 'createdAt' | 'status'>) =>
      persist(`save the new ${format.name}s`, async () => {
        const createdAt = new Date().toISOString()
        // Read the stored history, not state, so codes issued elsewhere are counted.
        const current = await read()
        if (perCode) {
          // One record per code, named by the code. A code the user chose to issue again on purpose
          // ("Generate anyway") gets a unique name instead.
          const docs: CodeDoc<F>[] = []
          for (let sequence = b.from; sequence <= b.to; sequence++) {
            const code = format.encode({ ...b.fields, sequence } as F)
            const repeat = current.some((x) => x.lot === b.lot && x.from <= sequence && sequence <= x.to)
            docs.push({ id: repeat ? `${code}-${newId()}` : code, code, lot: b.lot, sequence, createdAt, fields: b.fields, allocated: false, cancelled: false })
          }
          await putRecords(BATCHES, docs)
          const added = docs.map(docToBatch)
          setBatches([...added, ...current].sort(newestFirst))
          return added[0]
        }
        const repeat = current.some((x) => x.lot === b.lot && x.from === b.from)
        const saved: Batch<F> = { ...b, id: repeat ? `${b.lot}-${b.from}-${newId()}` : `${b.lot}-${b.from}`, createdAt, status: {} }
        await putRecord(BATCHES, saved)
        const next = [saved, ...current]
        setBatches(next.sort(newestFirst))
        return saved
      }),
    [persist, format, BATCHES, perCode, read],
  )

  const clear = useCallback(
    () =>
      persist('clear history', async () => {
        await clearCollection(BATCHES)
        setBatches([])
      }),
    [persist, BATCHES],
  )

  /** Saves status changes for one or more codes; flags left out keep their current value. */
  const updateStatus = useCallback(
    (changes: Record<string, CodeStatus>) =>
      persist('save the changes', async () => {
        const current = await read()
        const applied = new Map<string, Record<string, CodeStatus>>()
        for (const [code, patch] of Object.entries(changes))
          for (const { batch, seq } of batchesOf(current, code, lotLength)) {
            if (Object.keys(patch).length === 0) continue
            const s = applied.get(batch.id) ?? { ...batch.status }
            s[seq] = { ...s[seq], ...patch }
            applied.set(batch.id, s)
          }
        if (perCode) {
          const docs = (await listCollection<CodeDoc<F>>(BATCHES)).flatMap((d) => {
            const s = applied.get(d.id)?.[d.sequence]
            return s ? [{ ...d, allocated: !!s.allocated, cancelled: !!s.cancelled }] : []
          })
          await putRecords(BATCHES, docs)
        } else {
          await putRecords(BATCHES, current.filter((b) => applied.has(b.id)).map((b) => ({ ...b, status: applied.get(b.id) })))
        }
        setBatches(current.map((b) => (applied.has(b.id) ? { ...b, status: applied.get(b.id) } : b)).sort(newestFirst))
      }),
    [persist, lotLength, BATCHES, perCode, read],
  )

  /** Next free sequence number for a lot (1 if none issued). */
  const nextSequence = useCallback(
    (lot: string) => batches.filter((b) => b.lot === lot).reduce((max, b) => Math.max(max, b.to), 0) + 1,
    [batches],
  )

  /** Previously issued batches whose range overlaps [from, to] in this lot. */
  const overlaps = useCallback(
    (lot: string, from: number, to: number) => batches.filter((b) => b.lot === lot && b.from <= to && from <= b.to),
    [batches],
  )

  const dismissError = useCallback(() => setError(null), [])

  return { format, batches, status, loading, error, add, clear, updateStatus, nextSequence, overlaps, dismissError }
}

export type CodeHistoryApi<F extends Sequenced> = ReturnType<typeof useCodeHistory<F>>
