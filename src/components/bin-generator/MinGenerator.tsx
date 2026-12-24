import { useState } from 'react'
import { LOCATIONS, MODULE_REVISIONS, findModule, type Shift } from '../../lib/bin'
import { CELL_COMPANIES, validateMinFields, type MinFields } from '../../lib/min'
import type { CodeHistoryApi } from '../../lib/codeHistory'
import CodeGenerator, { Field, ProductionFields, dateParts, digits, num, today } from './CodeGenerator'

interface Form {
  revision: string
  cells: string
  company: string
  capacity: string
  shift: Shift
  location: string
  date: string // yyyy-mm-dd
}

const defaults = (): Form => ({
  revision: '00',
  cells: '4',
  company: 'GP',
  capacity: '100',
  shift: 'A',
  location: 'A',
  date: today(),
})

export default function MinGenerator({ history, onSeeAll }: { history: CodeHistoryApi<MinFields>; onSeeAll: () => void }) {
  const [form, setForm] = useState<Form>(defaults)
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }))

  const base: Omit<MinFields, 'sequence'> = {
    cells: num(form.cells),
    company: form.company,
    capacity: num(form.capacity),
    location: form.location,
    revision: form.revision,
    shift: form.shift,
    ...dateParts(form.date),
  }

  // A module's cells are all in series (4S1P, 7S1P, …), so the revision gives the cell count.
  const mod = findModule(form.revision)
  const cellsInModule = mod ? mod.series * mod.parallel : NaN
  const moduleHint = mod && cellsInModule !== base.cells
    ? `Note: ${base.cells} cells differs from this module (${cellsInModule} cells)`
    : `Revision code ${form.revision} · fills Number of cells`

  return (
    <CodeGenerator
      history={history}
      onSeeAll={onSeeAll}
      title="Module details"
      subtitle="Configure the module, its cells and production specifications"
      base={base}
      baseErrors={validateMinFields({ ...base, sequence: 1 })}
      onReset={() => setForm(defaults())}
      details={
        <>
          <Field label="Module revision" hint={moduleHint}>
            <select
              value={form.revision}
              onChange={(e) => {
                const next = findModule(e.target.value)
                if (next) setForm((f) => ({ ...f, revision: next.code, cells: String(next.series * next.parallel) }))
              }}
            >
              {MODULE_REVISIONS.map((r) => <option key={r.code} value={r.code}>{r.code} — {r.name}</option>)}
            </select>
          </Field>

          <div className="bin-fields">
            <Field label="Number of cells" hint="1–99">
              <input inputMode="numeric" value={form.cells} onChange={(e) => set('cells', digits(e.target.value, 2))} />
            </Field>
            <Field label="Cell company">
              <select value={form.company} onChange={(e) => set('company', e.target.value)}>
                {Object.entries(CELL_COMPANIES).map(([k, v]) => <option key={k} value={k}>{k} — {v}</option>)}
              </select>
            </Field>
            <Field label="Capacity (Ah)" hint="1–999">
              <input inputMode="numeric" value={form.capacity} onChange={(e) => set('capacity', digits(e.target.value, 3))} />
            </Field>
          </div>
        </>
      }
      production={<ProductionFields form={form} onChange={(patch) => setForm((f) => ({ ...f, ...patch }))} locations={{ A: LOCATIONS.A }} />}
    />
  )
}
