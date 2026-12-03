/**
 * Client-side helpers shared by the Resources pages (assets, stock, books, loans):
 * CSV download and a print-friendly window that users can "Save as PDF" from.
 */

type Cell = string | number | boolean | null | undefined

function csvCell(value: Cell): string {
  const text = value === null || value === undefined ? '' : String(value)
  return `"${text.replace(/"/g, '""')}"`
}

export function downloadCsv(filename: string, headers: string[], rows: Cell[][]) {
  const csv = [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export function escapeHtml(value: Cell): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export type PrintReportOptions = {
  title: string
  schoolName?: string
  subtitle?: string
  generatedLabel?: string
  kpis?: Array<{ label: string; value: string | number }>
  headers: string[]
  rows: Cell[][]
  /** Indexes of columns that should be right-aligned (e.g. amounts). */
  rightAlignedColumns?: number[]
  footer?: string
}

/** Opens a clean, print-styled document and triggers the browser print dialog (PDF via "Save as PDF"). */
export function printReport(options: PrintReportOptions): boolean {
  const w = window.open('', '_blank', 'width=1100,height=900')
  if (!w) return false

  const right = new Set(options.rightAlignedColumns ?? [])
  const generated = options.generatedLabel ?? new Date().toLocaleString()

  const kpiHtml = options.kpis?.length
    ? `<div class="kpis">${options.kpis
        .map(
          (kpi) =>
            `<div class="kpi"><div class="kpi-label">${escapeHtml(kpi.label)}</div><div class="kpi-value">${escapeHtml(kpi.value)}</div></div>`
        )
        .join('')}</div>`
    : ''

  const head = options.headers
    .map((header, index) => `<th${right.has(index) ? ' class="r"' : ''}>${escapeHtml(header)}</th>`)
    .join('')
  const body = options.rows
    .map(
      (row) =>
        `<tr>${row
          .map((cell, index) => `<td${right.has(index) ? ' class="r"' : ''}>${escapeHtml(cell)}</td>`)
          .join('')}</tr>`
    )
    .join('')

  w.document.write(`<!DOCTYPE html><html><head><meta charset="UTF-8">
<title>${escapeHtml(options.title)}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:system-ui,-apple-system,'Segoe UI',sans-serif;font-size:12px;color:#0a2540;background:#fff;padding:24px}
  @page{size:A4 landscape;margin:12mm}
  .school{font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:#8898aa;font-weight:600}
  h1{font-size:20px;font-weight:600;margin-top:4px}
  .sub{margin-top:4px;color:#8898aa;font-size:12px}
  .kpis{display:flex;gap:12px;margin:16px 0}
  .kpi{border:1px solid #e0e6ed;border-radius:10px;padding:10px 14px;min-width:120px}
  .kpi-label{font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:#8898aa}
  .kpi-value{font-size:18px;font-weight:600;margin-top:4px}
  table{width:100%;border-collapse:collapse;margin-top:12px}
  th{font-size:11px;letter-spacing:.07em;text-transform:uppercase;color:#8898aa;text-align:left;padding:8px 10px;border-bottom:1px solid #e0e6ed}
  td{padding:8px 10px;border-bottom:1px solid #e0e6ed;vertical-align:top}
  .r{text-align:right}
  tr{page-break-inside:avoid}
  .foot{margin-top:16px;color:#8898aa;font-size:11px}
</style></head><body>
  ${options.schoolName ? `<div class="school">${escapeHtml(options.schoolName)}</div>` : ''}
  <h1>${escapeHtml(options.title)}</h1>
  <div class="sub">${escapeHtml(options.subtitle ? `${options.subtitle} · ${generated}` : generated)}</div>
  ${kpiHtml}
  <table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
  ${options.footer ? `<div class="foot">${escapeHtml(options.footer)}</div>` : ''}
</body></html>`)
  w.document.close()
  w.focus()
  setTimeout(() => w.print(), 400)
  return true
}
