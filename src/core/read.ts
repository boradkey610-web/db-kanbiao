import { parse, stringify, isLosslessNumber } from 'lossless-json'
import type { Dataset, Query, Row } from './types'
import { isSensitive } from './parse'

export function jsonValue(raw: string): unknown { try { return parse(raw) } catch { return undefined } }
export function prettyJson(raw: string, mask = false, indent = 2): string { try { return stringify(parse(raw), (key, value) => mask && isSensitive(key) ? '••••••' : value, indent) ?? raw } catch { return raw } }
export function timestamp(raw: string): number | null {
  if (!/^(?:0|\d{10}|\d{13})$/.test(raw)) return null
  const value = Number(raw) * (raw.length === 10 ? 1000 : 1)
  return Number.isFinite(new Date(value).getTime()) ? value : null
}
export function formatTime(raw: string, zone = 'Asia/Shanghai'): string {
  const ms = timestamp(raw)
  if (ms === null) return raw
  return new Intl.DateTimeFormat('zh-CN', { timeZone: zone === 'local' ? undefined : zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(ms)
}
export function valueAt(raw: string, path: string): string | undefined {
  if (!path.trim()) return raw
  let value = jsonValue(raw)
  const parts = path.replace(/\[(\d+)\]/g, '.$1').replace(/^\$\.?/, '').split('.')
  for (const key of parts) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) return undefined
    value = (value as Record<string, unknown>)[key]
  }
  if (typeof value === 'string') return value
  if (isLosslessNumber(value)) return value.value
  return stringify(value)
}
const collator = new Intl.Collator('zh-CN')
export function compareValues(a: string, b: string): number {
  if (/^-?\d+(\.\d+)?$/.test(a) && /^-?\d+(\.\d+)?$/.test(b)) {
    const normalize = (v: string) => {
      const [integer, fraction = ''] = v.replace(/^-/, '').split('.')
      const i = integer.replace(/^0+/, '') || '0'
      const f = fraction.replace(/0+$/, '')
      return { i, f, neg: v.startsWith('-') && (i !== '0' || f !== '') }
    }
    const x = normalize(a), y = normalize(b)
    if (x.neg !== y.neg) return x.neg ? -1 : 1
    const length = Math.max(x.f.length, y.f.length)
    const xf = x.f.padEnd(length, '0'), yf = y.f.padEnd(length, '0')
    const result = x.i.length - y.i.length || (x.i < y.i ? -1 : x.i > y.i ? 1 : 0) || (xf < yf ? -1 : xf > yf ? 1 : 0)
    return x.neg ? -result : result
  }
  return collator.compare(a, b)
}
export function queryRows(data: Dataset, query: Query): Row[] {
  const needle = query.search.toLocaleLowerCase()
  const counts = new Map<string, number>()
  if (query.duplicatesOnly) for (const row of data.rows) { const k = JSON.stringify(row.cells); counts.set(k, (counts.get(k) ?? 0) + 1) }
  const rows = data.rows.filter(row => {
    if (needle && !row.cells.some(v => v.toLocaleLowerCase().includes(needle))) return false
    if (query.duplicatesOnly && (counts.get(JSON.stringify(row.cells)) ?? 0) < 2) return false
    return query.filters.every(f => {
      const value = valueAt(row.cells[f.column] ?? '', f.path)
      switch (f.op) {
        case 'missing': return value === undefined
        case 'empty': return value === ''
        case 'equals': return value === f.value
        case 'not': return value !== undefined && value !== f.value
        case 'contains': return value?.toLocaleLowerCase().includes(f.value.toLocaleLowerCase()) ?? false
        case 'gt': return value !== undefined && compareValues(value, f.value) > 0
        case 'lt': return value !== undefined && compareValues(value, f.value) < 0
      }
    })
  })
  if (query.sortColumn !== undefined) {
    const col = query.sortColumn
    rows.sort((a,b) => compareValues(a.cells[col] ?? '', b.cells[col] ?? '') * (query.descending ? -1 : 1))
  }
  return rows
}
export function profile(data: Dataset) {
  const columns = data.columns.map((_, i) => {
    const distinct = new Set<string>(); let empty = 0
    for (const row of data.rows) { const v = row.cells[i]; distinct.add(v); if (v === '') empty++ }
    return { empty, distinct: distinct.size }
  })
  return { columns, empty: columns.reduce((n,c) => n + c.empty, 0), duplicate: data.rows.length - new Set(data.rows.map(r => JSON.stringify(r.cells))).size }
}
export function compareRows(data: Dataset, a: Row, b: Row) {
  return data.columns.map((c,i) => ({ column: c.label, a: a.cells[i], b: b.cells[i], changed: a.cells[i] !== b.cells[i] }))
}
