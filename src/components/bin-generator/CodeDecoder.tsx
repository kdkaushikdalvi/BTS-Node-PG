import { useState } from 'react'
import type { Sequenced } from '../../lib/codeFormat'
import type { CodeHistoryApi } from '../../lib/codeHistory'
import { BinStrip, SegmentTable } from './BinDisplay'

export default function CodeDecoder<F extends Sequenced>({ history }: { history: CodeHistoryApi<F> }) {
  const { format } = history
  const [input, setInput] = useState(format.example)
  const value = input.trim().toUpperCase()
  const result = value ? format.decode(value) : null

  const issued = result?.ok === true && history.batches.some(
    (b) => b.lot === value.slice(0, format.lotLength) && b.from <= result.fields.sequence && result.fields.sequence <= b.to,
  )

  return (
    <section className="bin-card">
      <h2 className="bin-card-title">Decode a {format.name}</h2>
      <div className="bin-decode-input">
        <input
          placeholder={`Paste a ${format.length}-character ${format.name}`}
          value={input}
          maxLength={40}
          spellCheck={false}
          aria-label={`${format.name} to decode`}
          onChange={(e) => setInput(e.target.value.replace(/\s/g, ''))}
        />
        <span className={value.length === format.length ? 'is-complete' : ''}>{value.length}/{format.length}</span>
      </div>

      {result && !result.ok && (
        <div className="bin-alert bin-alert--warn">
          <strong>Invalid {format.name}</strong>
          <ul>{result.errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}

      {result?.ok && (
        <div className="bin-decode-result">
          <div className="bin-decode-row">
            <BinStrip segments={result.segments} />
            <span className={`bin-pill${issued ? ' bin-pill--blue' : ''}`}>
              {issued ? 'Issued by this app' : 'Valid format · not in history'}
            </span>
          </div>
          <SegmentTable segments={result.segments} />
        </div>
      )}
    </section>
  )
}
