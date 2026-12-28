import { useSearchParams } from 'react-router-dom'
import { Clock, Plus, Search, X } from 'lucide-react'
import type { ReactNode } from 'react'
import AppLayout from '../layout/AppLayout'
import CodeDecoder from './CodeDecoder'
import CodeHistory from './CodeHistory'
import type { Sequenced } from '../../lib/codeFormat'
import type { CodeHistoryApi } from '../../lib/codeHistory'

type Tab = 'generate' | 'decode' | 'history'

const TABS: { tab: Tab; label: string; icon: ReactNode }[] = [
  { tab: 'generate', label: 'Generate', icon: <Plus size={15} /> },
  { tab: 'decode', label: 'Decode', icon: <Search size={15} /> },
  { tab: 'history', label: 'History', icon: <Clock size={15} /> },
]

const isTab = (v: string | null): v is Tab => TABS.some((t) => t.tab === v)

interface CodeGeneratorPageProps<F extends Sequenced> {
  title: string
  subtitle: string
  history: CodeHistoryApi<F>
  /** The format's generator form; onSeeAll switches to the History tab. */
  renderGenerator: (onSeeAll: () => void) => ReactNode
}

/** Generate / Decode / History tabs and the issued-allocated-cancelled counts, for any code format. */
export default function CodeGeneratorPage<F extends Sequenced>({ title, subtitle, history, renderGenerator }: CodeGeneratorPageProps<F>) {
  const [params, setParams] = useSearchParams()
  const tabParam = params.get('tab')
  const tab: Tab = isTab(tabParam) ? tabParam : 'generate'
  const go = (t: Tab) => setParams(t === 'generate' ? {} : { tab: t })

  const issued = history.batches.reduce((n, b) => n + b.to - b.from + 1, 0)
  const statuses = Object.values(history.status)
  const allocated = statuses.filter((s) => s.allocated && !s.cancelled).length
  const cancelled = statuses.filter((s) => s.cancelled).length

  return (
    <AppLayout title={title}>
      <section className="entry-content bin-page">
        <div className="entries-heading">
          <div className="page-heading">
            <h1>{title}</h1>
            <p className="bin-subtitle">{subtitle}</p>
          </div>
          <div className="bin-tabs" role="tablist" aria-label={`${title} sections`}>
            {TABS.map((t) => (
              <button key={t.tab} type="button" role="tab" aria-selected={tab === t.tab}
                className={tab === t.tab ? 'is-active' : ''} onClick={() => go(t.tab)}>
                {t.icon}{t.label}
                {t.tab === 'history' && issued > 0 && <span className="bin-tab-count">{issued}</span>}
              </button>
            ))}
          </div>
        </div>

        <div className="bin-stats">
          <Stat label="Issued" value={issued} tone="blue" />
          <Stat label="Allocated" value={allocated} tone="green" />
          <Stat label="Cancelled" value={cancelled} tone="orange" />
          <Stat label="Available" value={Math.max(0, issued - allocated - cancelled)} tone="purple" />
        </div>

        {history.error && (
          <div role="alert" className="bin-alert bin-alert--error bin-alert--row">
            <span>{history.error}</span>
            <button type="button" className="icon-button" aria-label="Dismiss" onClick={history.dismissError}><X size={15} /></button>
          </div>
        )}

        {tab === 'generate' && renderGenerator(() => go('history'))}
        {tab === 'decode' && <CodeDecoder history={history} />}
        {tab === 'history' && <CodeHistory history={history} />}
      </section>
    </AppLayout>
  )
}

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className={`bin-stat bin-stat--${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}
