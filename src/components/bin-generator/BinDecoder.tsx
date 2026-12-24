import { useState } from 'react'
import { BIN_LENGTH, decode, lotKey } from '../../lib/bin'
import type { BinHistoryApi } from '../../lib/binHistory'
import { BinStrip, SegmentTable } from './BinDisplay'

const EXAMPLE = '004S1P100LVWS00AA27A01001'

export default function BinDecoder({ history }: { history: BinHistoryApi }) {
  const [input, setInput] = useState(EXAMPLE)
  const value = input.trim().toUpperCase()
  const result = value ? decode(value) : null

  const issued = result?.ok === true && history.batches.some(
    (b) => b.lot === lotKey(value) && b.from <= result.fields.sequence && result.fields.sequence <= b.to,
  )

  return (
    <section className="bin-card">
      <h2 className="bin-card-title">Decode a BIN</h2>
      <div className="bin-decode-input">
        <input
          placeholder="Paste a 25-character BIN"
          value={input}
          maxLength={40}
          spellCheck={false}
          aria-label="BIN to decode"
          onChange={(e) => setInput(e.target.value.replace(/\s/g, ''))}
        />
        <span className={value.length === BIN_LENGTH ? 'is-complete' : ''}>{value.length}/{BIN_LENGTH}</span>
      </div>

      {result && !result.ok && (
        <div className="bin-alert bin-alert--warn">
          <strong>Invalid BIN</strong>
          <ul>{result.errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}

      {result?.ok && (
        <div className="bin-decode-result">
          <div className="bin-decode-row">
            <BinStrip segments={result.segments} />
            <span className={`bin-pill${issued ? ' bin-pill--blue' : ''}`}>
              {issued ? 'Issued by this app' : 'Valid format · not in local history'}
            </span>
          </div>
          <SegmentTable segments={result.segments} />
        </div>
      )}
    </section>
  )
}
