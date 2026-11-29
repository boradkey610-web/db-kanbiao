import Papa from 'papaparse'
import { parse } from 'lossless-json'
import { MAX_ROWS, type Dataset, type Kind } from './types'

export const isSensitive = (name: string) => /secret|password|passwd|token|credential|api[_-]?key|密码|密钥/i.test(name)

function inferKind(name: string, values: string[]): Kind {
  const filled = values.filter(v => v !== '').slice(0, 100)
  if (!filled.length || isSensitive(name)) return 'text'
  if (filled.every(v => (v.trim().startsWith('[') || v.trim().startsWith('{')) && (() => { try { parse(v); return true } catch { return false } })())) return 'json'
  if (/(time|date|_at$|时间|日期)/i.test(name) && filled.every(v => /^(?:0|\d{10}|\d{13})$/.test(v))) return 'time'
  if (filled.every(v => /^-?\d+(\.\d+)?$/.test(v))) return 'number'
  return 'text'
}

export function parseTable(text: string, name = 'data.csv', delimiter = ''): Dataset {
  const input = text.replace(/^\uFEFF/, '')
  if (!input) throw new Error('文件为空，请选择包含表头的 CSV 或 TSV。')
  const parsed = Papa.parse<string[]>(input, { delimiter: delimiter || (/\.tsv$/i.test(name) ? '\t' : ''), skipEmptyLines: false, dynamicTyping: false })
  const fatal = parsed.errors.find(e => e.code !== 'UndetectableDelimiter')
  if (fatal) throw new Error(`逻辑记录 ${(fatal.row ?? 0) + 1}：CSV 引号或格式错误（${fatal.code}），请修复原文件后重试。`)
  const records = parsed.data
  if (/[\r\n]$/.test(input) && records.at(-1)?.length === 1 && records.at(-1)?.[0] === '') records.pop()
  const headers = records.shift() ?? []
  if (!headers.length) throw new Error('没有可读取的表头。')
  const width = records.reduce((n, row) => Math.max(n, row.length), headers.length)
  validateTableSize(records.length, width)
  return datasetFromRows(headers, records, { name, width, delimiter: parsed.meta.delimiter || ',' })
}

export function validateTableSize(rows: number, columns: number) {
  if (rows > MAX_ROWS) throw new Error(`超过单次 ${MAX_ROWS.toLocaleString()} 行保护上限，请分批导入。没有截断或导入部分数据。`)
  if (columns > 1000) throw new Error('超过 1000 列保护上限，请检查分隔符或拆分文件。')
}

export function datasetFromRows(
  headers: string[],
  records: string[][],
  { name, width, delimiter, headerRow = 1 }: { name: string; width: number; delimiter: string; headerRow?: number },
): Dataset {
  const issues: string[] = []
  const names = new Map<string, number>()
  const columns = Array.from({ length: width }, (_, i) => {
    const original = headers[i] ?? `额外列_${i + 1}`
    const count = (names.get(original) ?? 0) + 1
    names.set(original, count)
    if (!original.trim()) issues.push(`第 ${i + 1} 列表头为空，已保留独立列。`)
    if (count > 1) issues.push(`第 ${i + 1} 列表头重复，已独立保留，没有覆盖。`)
    return { id: `c${i}`, name: original, label: `${original || `未命名列 ${i + 1}`}${count > 1 ? ` (${count})` : ''}`, kind: inferKind(original, records.slice(0, 100).map(r => r[i] ?? '')), sensitive: isSensitive(original) }
  })
  const id = crypto.randomUUID()
  let ragged = 0
  const rows = records.map((cells, i) => {
    if (cells.length !== headers.length) {
      ragged++
      if (ragged <= 20) issues.push(`逻辑记录 ${i + headerRow + 1}：${cells.length} 列，表头 ${headers.length} 列；多余值已保留，缺少值补为空字符串。`)
    }
    return { id: `${id}:${i}`, cells: Array.from({ length: width }, (_, j) => cells[j] ?? ''), source: `${name} · 记录 ${i + headerRow + 1}` }
  })
  if (ragged > 20) issues.push(`另有 ${ragged - 20} 条列数异常记录，全部保留。`)
  return { id, name, columns, rows, issues, delimiter }
}
