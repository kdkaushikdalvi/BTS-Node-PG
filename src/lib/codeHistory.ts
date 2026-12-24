import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  FieldPath, collection, doc, getDocs, onSnapshot, runTransaction, writeBatch, type Firestore,
} from 'firebase/firestore'
import type { CodeFormat, Sequenced } from './codeFormat'
import { DATABASE_HINT, db } from './firebase'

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
  /** Allocated / cancelled flags, by serial number (Firestore only). */
  status?: Record<string, CodeStatus>
}

type AnyBatch = Batch<Sequenced>

/** One code stored as its own document (formats with `storage.perCode`). */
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

/** A code document, as the one-code batch the screens work with. */
const docToBatch = <F extends Sequenced>(d: CodeDoc<F>): Batch<F> => ({
  id: d.id, createdAt: d.createdAt, lot: d.lot, from: d.sequence, to: d.sequence, fields: d.fields,
  status: { [d.sequence]: { allocated: !!d.allocated, cancelled: !!d.cancelled } },
})
// History is always read from the configured database: Firestore when enabled,
// otherwise the app's existing json-server API backed by db.json.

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

/** Thrown when another user issued the same serial numbers first. */
class LotChangedError extends Error {}

/** Writes in chunks: one Firestore batch holds at most 500 writes. */
async function commitInChunks(firestore: Firestore, ops: ((batch: ReturnType<typeof writeBatch>) => void)[]) {
  for (let i = 0; i < ops.length; i += 450) {
    const batch = writeBatch(firestore)
    ops.slice(i, i + 450).forEach((op) => op(batch))
    await batch.commit()
  }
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

  // Firestore: live copy of the shared history, so every open page sees new codes at once.
  useEffect(() => {
    if (!db) {
      let active = true
      const load = async () => {
        try {
          const response = await fetch(`/api/${BATCHES}`)
          if (!response.ok) throw new Error('Database read failed')
          const data = await response.json() as (Batch<F> | CodeDoc<F>)[]
          const rows = perCode ? (data as CodeDoc<F>[]).map(docToBatch) : data as Batch<F>[]
          if (active) { setBatches(rows.sort(newestFirst)); setError(null) }
        } catch {
          if (active) setError(`Could not load ${format.name} history. ${DATABASE_HINT}`)
        } finally {
          if (active) setLoading(false)
        }
      }
      void load()
      const timer = window.setInterval(() => { void load() }, 5000)
      return () => { active = false; window.clearInterval(timer) }
    }
    const firestore = db
    return onSnapshot(collection(firestore, BATCHES), (snap) => {
      setBatches(snap.docs.map((d) => perCode
        ? docToBatch({ ...(d.data() as CodeDoc<F>), id: d.id })
        : { ...(d.data() as Batch<F>), id: d.id }).sort(newestFirst))
      setLoading(false)
    }, () => {
      setLoading(false)
      setError(`Could not load ${format.name} history. ${DATABASE_HINT}`)
    })
  }, [BATCHES, perCode, format.name, format.storage, lotLength])

  /** Runs a save; on failure shows why and rethrows, so callers keep what was not stored. */
  const persist = useCallback(async <T,>(action: string, run: () => Promise<T> | T): Promise<T> => {
    try {
      const result = await run()
      setError(null)
      return result
    } catch (e) {
      if (e instanceof LotChangedError) setError(e.message)
      else setError(`Could not ${action}. ${DATABASE_HINT}`)
      throw e
    }
  }, [])

  /** Records a new batch. Resolves once it is stored; rejects if not (nothing is shown as issued). */
  const add = useCallback(
    (b: Omit<Batch<F>, 'id' | 'createdAt' | 'status'>) =>
      persist(`save the new ${format.name}s`, async () => {
        const createdAt = new Date().toISOString()
        if (perCode) {
          // One document per code, named by the code. A code the user chose to issue again on purpose
          // ("Generate anyway") gets a unique name instead.
          const docs: CodeDoc<F>[] = []
          for (let sequence = b.from; sequence <= b.to; sequence++) {
            const code = format.encode({ ...b.fields, sequence } as F)
            const repeat = batches.some((x) => x.lot === b.lot && x.from <= sequence && sequence <= x.to)
            docs.push({ id: repeat ? `${code}-${newId()}` : code, code, lot: b.lot, sequence, createdAt, fields: b.fields, allocated: false, cancelled: false })
          }
          if (!db) {
            for (const d of docs) {
              const response = await fetch(`/api/${BATCHES}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) })
              if (!response.ok) throw new Error('Database write failed')
            }
          } else {
            const firestore = db
            const refs = docs.map((d) => doc(firestore, BATCHES, d.id))
            await runTransaction(firestore, async (tx) => {
              const existing = await Promise.all(refs.map((ref) => tx.get(ref)))
              if (existing.some((snap) => snap.exists()))
                throw new LotChangedError(
                  `Another user just issued some of these ${format.name}s. Check the new serial number and generate again.`,
                )
              docs.forEach((d, i) => tx.set(refs[i], d))
            })
          }
          const added = docs.map(docToBatch)
          setBatches((prev) => [...added.filter((a) => !prev.some((x) => x.id === a.id)), ...prev].sort(newestFirst))
          return added[0]
        }
        if (!db) {
          const saved: Batch<F> = { ...b, id: `${b.lot}-${b.from}-${newId()}`, createdAt, status: {} }
          const response = await fetch(`/api/${BATCHES}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(saved) })
          if (!response.ok) throw new Error('Database write failed')
          const next = [saved, ...batches]
          setBatches(next)
          return saved
        }
        const firestore = db
        // Named by lot and first serial number. A range the user chose to issue again on purpose
        // ("Generate anyway") gets a unique name instead.
        const repeat = batches.some((x) => x.lot === b.lot && x.from === b.from)
        const saved: Batch<F> = { ...b, id: repeat ? `${b.lot}-${b.from}-${newId()}` : `${b.lot}-${b.from}`, createdAt, status: {} }
        const ref = doc(firestore, BATCHES, saved.id)
        await runTransaction(firestore, async (tx) => {
          if ((await tx.get(ref)).exists())
            throw new LotChangedError(
              `Another user just issued ${format.name}s from serial ${b.from} in this lot. Check the new serial number and generate again.`,
            )
          tx.set(ref, saved)
        })
        setBatches((prev) => (prev.some((x) => x.id === saved.id) ? prev : [saved, ...prev]))
        return saved
      }),
    [batches, persist, format, BATCHES, perCode],
  )

  const clear = useCallback(
    () =>
      persist('clear history', async () => {
        if (!db) {
          const response = await fetch(`/api/${BATCHES}`)
          if (!response.ok) throw new Error('Database read failed')
          const current = await response.json() as Batch<F>[]
          for (const batch of current) {
            const removed = await fetch(`/api/${BATCHES}/${encodeURIComponent(batch.id)}`, { method: 'DELETE' })
            if (!removed.ok) throw new Error('Database delete failed')
          }
        } else {
          const firestore = db
          const snap = await getDocs(collection(firestore, BATCHES))
          await commitInChunks(firestore, snap.docs.map((d) => (wb: ReturnType<typeof writeBatch>) => wb.delete(d.ref)))
        }
        setBatches([])
      }),
    [persist, BATCHES],
  )

  /** Saves status changes for one or more codes; flags left out keep their current value. */
  const updateStatus = useCallback(
    (changes: Record<string, CodeStatus>) =>
      persist('save the changes', async () => {
        if (!db) {
          const applied = new Map<string, Record<string, CodeStatus>>()
          const ops: Promise<void>[] = []
          for (const [code, patch] of Object.entries(changes)) {
            for (const { batch, seq } of batchesOf(batches, code, lotLength)) {
              const nextStatus = { ...batch.status, [seq]: { ...batch.status?.[seq], ...patch } }
              applied.set(batch.id, nextStatus)
              if (perCode) {
                ops.push(fetch(`/api/${BATCHES}/${encodeURIComponent(batch.id)}`, {
                  method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch),
                }).then((response) => { if (!response.ok) throw new Error('Database write failed') }))
                continue
              }
              ops.push(fetch(`/api/${BATCHES}/${encodeURIComponent(batch.id)}`, {
                method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: nextStatus }),
              }).then((response) => { if (!response.ok) throw new Error('Database write failed') }))
            }
          }
          await Promise.all(ops)
          setBatches((prev) => prev.map((batch) => applied.has(batch.id) ? { ...batch, status: applied.get(batch.id) } : batch))
          return
        }
        const firestore = db
        const ops: ((wb: ReturnType<typeof writeBatch>) => void)[] = []
        const applied = new Map<string, Record<string, CodeStatus>>()
        for (const [code, patch] of Object.entries(changes))
          for (const { batch, seq } of batchesOf(batches, code, lotLength)) {
            if (Object.keys(patch).length === 0) continue
            const ref = doc(firestore, BATCHES, batch.id)
            if (perCode) {
              // A code document keeps its flags at the top level.
              ops.push((wb) => wb.update(ref, { ...patch }))
            } else {
              // Field paths, so only these flags change and other users' edits to the batch are kept.
              const fields = Object.entries(patch).flatMap(([flag, value]) => [new FieldPath('status', String(seq), flag), value])
              const [first, value, ...more] = fields as [FieldPath, unknown, ...unknown[]]
              ops.push((wb) => wb.update(ref, first, value, ...more))
            }
            const s = applied.get(batch.id) ?? { ...batch.status }
            s[seq] = { ...s[seq], ...patch }
            applied.set(batch.id, s)
          }
        await commitInChunks(firestore, ops)
        setBatches((prev) => prev.map((b) => (applied.has(b.id) ? { ...b, status: applied.get(b.id) } : b)))
      }),
    [persist, batches, lotLength, BATCHES, perCode],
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
