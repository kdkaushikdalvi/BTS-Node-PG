import { useState } from 'react'
import { MODULE_REVISIONS, SMART_TYPES, findModule, validateFields, type BinFields, type Shift, type SmartType } from '../../lib/bin'
import type { CodeHistoryApi } from '../../lib/codeHistory'
import CodeGenerator, { Field, ProductionFields, dateParts, digits, num, today } from './CodeGenerator'

interface Form {
  series: string
  parallel: string
  capacity: string
  batteryCode: string
  smart: SmartType
  revision: string
  shift: Shift
  location: string
  date: string // yyyy-mm-dd
}

const defaults = (): Form => ({
  series: '4',
  parallel: '1',
  capacity: '100',
  batteryCode: 'LVW',
  smart: 'S',
  revision: '00',
  shift: 'A',
  location: 'A',
  date: today(),
})

export default function BinGenerator({ history, onSeeAll }: { history: CodeHistoryApi<BinFields>; onSeeAll: () => void }) {
  const [form, setForm] = useState<Form>(defaults)
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }))

  const base: Omit<BinFields, 'sequence'> = {
    series: num(form.series),
    parallel: num(form.parallel),
    capacity: num(form.capacity),
    batteryCode: form.batteryCode.toUpperCase(),
    smart: form.smart,
    revision: form.revision.toUpperCase(),
    shift: form.shift,
    location: form.location,
    ...dateParts(form.date),
  }

  const mod = findModule(form.revision)
  const moduleHint = mod && (mod.series !== base.series || mod.parallel !== base.parallel)
    ? `Note: Series/Parallel (${base.series}S${base.parallel}P) differ from this module (${mod.series}S${mod.parallel}P)`
    : `Revision code ${form.revision} · fills Series and Parallel`

  return (
    <CodeGenerator
      history={history}
      onSeeAll={onSeeAll}
      title="Battery details"
      subtitle="Configure the module and production specifications"
      base={base}
      baseErrors={validateFields({ ...base, sequence: 1 })}
      onReset={() => setForm(defaults())}
      details={
        <>
          <Field label="Module revision" hint={moduleHint}>
            <select
              value={form.revision}
              onChange={(e) => {
                const next = findModule(e.target.value)
                if (next) setForm((f) => ({ ...f, revision: next.code, series: String(next.series), parallel: String(next.parallel) }))
              }}
            >
              {MODULE_REVISIONS.map((r) => <option key={r.code} value={r.code}>{r.code} — {r.name}</option>)}
            </select>
          </Field>

          <div className="bin-fields">
            <Field label="Series (S)" hint="1–999">
              <input inputMode="numeric" value={form.series} onChange={(e) => set('series', digits(e.target.value, 3))} />
            </Field>
            <Field label="Parallel (P)" hint="1–9">
              <input inputMode="numeric" value={form.parallel} onChange={(e) => set('parallel', digits(e.target.value, 1))} />
            </Field>
            <Field label="Capacity (Ah)" hint="1–999">
              <input inputMode="numeric" value={form.capacity} onChange={(e) => set('capacity', digits(e.target.value, 3))} />
            </Field>
            <Field label="Battery code" hint="3 chars">
              <input className="bin-mono" value={form.batteryCode}
                onChange={(e) => set('batteryCode', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3))} />
            </Field>
            <Field label="Type">
              <select value={form.smart} onChange={(e) => set('smart', e.target.value as SmartType)}>
                {Object.entries(SMART_TYPES).map(([k, v]) => <option key={k} value={k}>{k} — {v}</option>)}
              </select>
            </Field>
          </div>
        </>
      }
      production={<ProductionFields form={form} onChange={(patch) => setForm((f) => ({ ...f, ...patch }))} />}
    />
  )
}
