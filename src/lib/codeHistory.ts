import { useCallback, useEffect, useState } from 'react'
import {
  collection, doc, getDocs, onSnapshot, runTransaction, writeBatch,
  type DocumentReference, type Firestore,
} from 'firebase/firestore'
import type { CodeFormat, Sequenced } from './codeFormat'
import { DATABASE_HINT, db } from './firebase'

/** One generated range of codes: serial numbers `from`–`to` of one lot. */
export interface Batch<F extends Sequenced> {
  id: string
  createdAt: string // ISO
  lot: string // the code without its serial number
  from: number
  to: number
  fields: Omit<F, 'sequence'>
}

type AnyBatch = Batch<Sequenced>

export interface CodeStatus {
  allocated?: boolean
  cancelled?: boolean
}

// With Firebase configured, each format's history is shared through Firestore (names from format.storage):
//   {batches}/{batchId}  one generated range
//   {status}/{code}      allocated / cancelled flags of one code
//   {lots}/{lot}         { maxTo }: highest serial issued in the lot, so two users can't issue the same numbers
// Without Firebase it lives only in this browser's localStorage.
type Storage = CodeFormat<Sequenced>['storage']

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  localStorage.setItem(key, JSON.stringify(value))
}

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`

const newestFirst = (a: AnyBatch, b: AnyBatch) => b.createdAt.localeCompare(a.createdAt)

const maxTo = (batches: AnyBatch[], lot: string) =>
  batches.filter((b) => b.lot === lot).reduce((max, b) => Math.max(max, b.to), 0)

/** Thrown when another user issued codes in the same lot after this page last saw it. */
class LotChangedError extends Error {}

/** Writes in chunks: one Firestore batch holds at most 500 writes. */
async function commitInChunks(firestore: Firestore, ops: ((batch: ReturnType<typeof writeBatch>) => void)[]) {
  for (let i = 0; i < ops.length; i += 450) {
    const batch = writeBatch(firestore)
    ops.slice(i, i + 450).forEach((op) => op(batch))
    await batch.commit()
  }
}

/** Uploads history saved in this browser before Firestore was used, then removes the local copy. */
async function migrateLocalHistory(firestore: Firestore, { batches: BATCHES, status: STATUS, lots: LOTS, localBatchesKey: BATCHES_KEY, localStatusKey: STATUS_KEY }: Storage) {
  const batches = read<AnyBatch[]>(BATCHES_KEY, [])
  const status = read<Record<string, CodeStatus>>(STATUS_KEY, {})
  if (batches.length === 0 && Object.keys(status).length === 0) return

  const lots = [...new Set(batches.map((b) => b.lot))]
  await runTransaction(firestore, async (tx) => {
    const refs = lots.map((lot) => doc(firestore, LOTS, lot))
    const snaps = await Promise.all(refs.map((ref) => tx.get(ref)))
    snaps.forEach((snap, i) => {
      const stored = (snap.data()?.maxTo as number | undefined) ?? 0
      tx.set(refs[i], { maxTo: Math.max(stored, maxTo(batches, lots[i])) })
    })
  })
  // Batch ids are UUIDs and status docs are keyed by code, so a repeated upload changes nothing.
  await commitInChunks(firestore, [
    ...batches.map((b) => (wb: ReturnType<typeof writeBatch>) => wb.set(doc(firestore, BATCHES, b.id), b)),
    ...Object.entries(status).map(([bin, s]) => (wb: ReturnType<typeof writeBatch>) => wb.set(doc(firestore, STATUS, bin), s, { merge: true })),
  ])
  localStorage.removeItem(BATCHES_KEY)
  localStorage.removeItem(STATUS_KEY)
}

export function useCodeHistory<F extends Sequenced>(format: CodeFormat<F>) {
  const { batches: BATCHES, status: STATUS, lots: LOTS, localBatchesKey: BATCHES_KEY, localStatusKey: STATUS_KEY } = format.storage
  // Batches are kept newest first.
  const [batches, setBatches] = useState<Batch<F>[]>(() => (db ? [] : read(BATCHES_KEY, [])))
  const [status, setStatus] = useState<Record<string, CodeStatus>>(() => (db ? {} : read(STATUS_KEY, {})))
  const [loading, setLoading] = useState(Boolean(db))
  const [error, setError] = useState<string | null>(null)

  // Firestore: live copy of the shared history, so every open page sees new codes at once.
  useEffect(() => {
    if (!db) return
    const firestore = db
    let loaded = { batches: false, status: false }
    const done = (part: keyof typeof loaded) => {
      loaded = { ...loaded, [part]: true }
      if (loaded.batches && loaded.status) setLoading(false)
    }
    const fail = () => {
      setLoading(false)
      setError(`Could not load ${format.name} history. ${DATABASE_HINT}`)
    }

    migrateLocalHistory(firestore, format.storage).catch(() =>
      setError(`Could not upload the ${format.name} history saved in this browser; it is kept here and retried next time. ${DATABASE_HINT}`),
    )

    const stopBatches = onSnapshot(collection(firestore, BATCHES), (snap) => {
      setBatches(snap.docs.map((d) => ({ ...(d.data() as Batch<F>), id: d.id })).sort(newestFirst))
      done('batches')
    }, fail)
    const stopStatus = onSnapshot(collection(firestore, STATUS), (snap) => {
      setStatus(Object.fromEntries(snap.docs.map((d) => [d.id, d.data() as CodeStatus])))
      done('status')
    }, fail)
    return () => {
      stopBatches()
      stopStatus()
    }
  }, [BATCHES, STATUS, format.name, format.storage])

  // localStorage: another tab changed the history, pick up its copy.
  useEffect(() => {
    if (db) return
    function onStorage(e: StorageEvent) {
      if (e.key === BATCHES_KEY) setBatches(read(BATCHES_KEY, []))
      if (e.key === STATUS_KEY) setStatus(read(STATUS_KEY, {}))
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [BATCHES_KEY, STATUS_KEY])

  /** Runs a save; on failure shows why and rethrows, so callers keep what was not stored. */
  const persist = useCallback(async <T,>(action: string, run: () => Promise<T> | T): Promise<T> => {
    try {
      const result = await run()
      setError(null)
      return result
    } catch (e) {
      if (e instanceof LotChangedError) setError(e.message)
      else if (db) setError(`Could not ${action}. ${DATABASE_HINT}`)
      else setError(`Could not ${action}: browser storage is full or blocked.`)
      throw e
    }
  }, [])

  /** Records a new batch. Resolves once it is stored; rejects if not (nothing is shown as issued). */
  const add = useCallback(
    (b: Omit<Batch<F>, 'id' | 'createdAt'>) =>
      persist(`save the new ${format.name}s`, async () => {
        const saved: Batch<F> = { ...b, id: newId(), createdAt: new Date().toISOString() }
        if (!db) {
          const next = [saved, ...read<Batch<F>[]>(BATCHES_KEY, [])]
          write(BATCHES_KEY, next)
          setBatches(next)
          return saved
        }
        const firestore = db
        const known = maxTo(batches, b.lot)
        const lotRef: DocumentReference = doc(firestore, LOTS, b.lot)
        await runTransaction(firestore, async (tx) => {
          const stored = ((await tx.get(lotRef)).data()?.maxTo as number | undefined) ?? 0
          // The numbers were picked from what this page knew; someone else issued more since.
          if (stored > known)
            throw new LotChangedError(
              `Another user just issued ${format.name}s in this lot (up to serial ${stored}). Check the new serial number and generate again.`,
            )
          tx.set(lotRef, { maxTo: Math.max(stored, b.to) })
          tx.set(doc(firestore, BATCHES, saved.id), saved)
        })
        setBatches((prev) => (prev.some((x) => x.id === saved.id) ? prev : [saved, ...prev]))
        return saved
      }),
    [batches, persist, format.name, BATCHES, LOTS, BATCHES_KEY],
  )

  const clear = useCallback(
    () =>
      persist('clear history', async () => {
        if (!db) {
          write(BATCHES_KEY, [])
          write(STATUS_KEY, {})
        } else {
          const firestore = db
          const snaps = await Promise.all([BATCHES, STATUS, LOTS].map((name) => getDocs(collection(firestore, name))))
          await commitInChunks(firestore, snaps.flatMap((s) => s.docs.map((d) => (wb: ReturnType<typeof writeBatch>) => wb.delete(d.ref))))
        }
        setBatches([])
        setStatus({})
      }),
    [persist, BATCHES, STATUS, LOTS, BATCHES_KEY, STATUS_KEY],
  )

  /** Saves status changes for one or more codes; flags left out keep their current value. */
  const updateStatus = useCallback(
    (changes: Record<string, CodeStatus>) =>
      persist('save the changes', async () => {
        if (!db) {
          const next = { ...read<Record<string, CodeStatus>>(STATUS_KEY, {}) }
          for (const [bin, patch] of Object.entries(changes)) next[bin] = { ...next[bin], ...patch }
          write(STATUS_KEY, next)
          setStatus(next)
          return
        }
        const firestore = db
        await commitInChunks(firestore, Object.entries(changes).map(([bin, patch]) =>
          (wb: ReturnType<typeof writeBatch>) => wb.set(doc(firestore, STATUS, bin), patch, { merge: true })))
        setStatus((prev) => {
          const next = { ...prev }
          for (const [bin, patch] of Object.entries(changes)) next[bin] = { ...next[bin], ...patch }
          return next
        })
      }),
    [persist, STATUS, STATUS_KEY],
  )

  /** Next free sequence number for a lot (1 if none issued). */
  const nextSequence = useCallback((lot: string) => maxTo(batches, lot) + 1, [batches])

  /** Previously issued batches whose range overlaps [from, to] in this lot. */
  const overlaps = useCallback(
    (lot: string, from: number, to: number) => batches.filter((b) => b.lot === lot && b.from <= to && from <= b.to),
    [batches],
  )

  const dismissError = useCallback(() => setError(null), [])

  return { format, batches, status, loading, error, add, clear, updateStatus, nextSequence, overlaps, dismissError }
}

export type CodeHistoryApi<F extends Sequenced> = ReturnType<typeof useCodeHistory<F>>
