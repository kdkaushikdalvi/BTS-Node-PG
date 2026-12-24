export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    document.body.appendChild(ta)
    ta.select()
    document.execCommand('copy')
    ta.remove()
  }
}

function download(csv: string, filename: string) {
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function downloadBinsCsv(codes: string[], filename: string, column = 'BIN') {
  download([`No,${column}`, ...codes.map((c, i) => `${i + 1},${c}`)].join('\r\n'), filename)
}

export function downloadRowsCsv(header: string[], rows: (string | number)[][], filename: string) {
  const esc = (v: string | number) => (/[",\r\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))
  download([header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n'), filename)
}
