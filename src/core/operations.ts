import Papa from 'papaparse'
import { MAX_ROWS, type Column, type Dataset, type Operation, type Row } from './types'
import { timestamp } from './read'

function derived(name: string, columns: Column[], rows: Row[], summary: string, issues: string[] = []): Dataset {
  if (rows.length > MAX_ROWS) throw new Error(`结果超过 ${MAX_ROWS.toLocaleString()} 行，请缩小输入范围。未生成部分结果。`)
  const id = crypto.randomUUID()
  return { id, name, columns: columns.map((c,i) => ({ ...c, id: `c${i}` })), rows: rows.map((r,i) => ({ ...r, id: `${id}:${i}`, cells: [...r.cells] })), summary, issues, delimiter: ',', generated: true }
}

export function operate(data: Dataset[], op: Operation): Dataset {
  const find = (id: string) => { const d = data.find(d => d.id === id); if (!d) throw new Error('所选文件已不存在，请重新选择。'); return d }
  const index = (d: Dataset, i: number) => { if (!Number.isInteger(i) || i < 0 || i >= d.columns.length) throw new Error('请重新选择有效字段。') }
  if (op.type === 'append') {
    if (new Set(op.ids).size < 2) throw new Error('追加合并至少需要两个不同文件。')
    const inputs = [...new Set(op.ids)].map(find)
    if (inputs.reduce((n,d) => n + d.rows.length, 0) > MAX_ROWS) throw new Error('合并结果超过行数保护上限，请分批操作。')
    const columns: Column[] = [], positions = new Map<string, number>()
    const mappings = inputs.map(d => {
      const occurrences = new Map<string, number>()
      return d.columns.map(c => {
        const count = occurrences.get(c.name) ?? 0
        occurrences.set(c.name, count + 1)
        const key = JSON.stringify([c.name, count])
        let to = positions.get(key)
        if (to === undefined) { to = columns.length; positions.set(key, to); columns.push({ ...c }) }
        else if (columns[to].kind !== c.kind) columns[to].kind = 'text'
        return to
      })
    })
    const rows = inputs.flatMap((d,i) => d.rows.map(row => {
      const cells = Array<string>(columns.length).fill('')
      mappings[i].forEach((to,from) => { cells[to] = row.cells[from] })
      return { ...row, cells }
    }))
    return derived('合并结果.csv', columns, rows, `${inputs.length} 个文件 · ${rows.length} 行；按原始列名及同名列出现次序对齐，缺少列补为空。`, inputs.flatMap(d => d.issues.map(x => `${d.name}：${x}`)))
  }
  if (op.type === 'dedupe') {
    const d = find(op.id)
    const keys = op.keys.length ? op.keys : d.columns.map((_,i) => i)
    keys.forEach(i => index(d,i))
    const times = new Map<string, number>()
    if (op.keep === 'latest') {
      index(d,op.timeColumn)
      for (const row of d.rows) {
        const t = timestamp(row.cells[op.timeColumn])
        if (t === null) throw new Error(`${row.source}：时间字段不是有效秒/毫秒时间戳，请修复或改用首条/末条策略。`)
        times.set(row.id,t)
      }
    }
    const groups = new Map<string,Row>()
    for (const row of d.rows) {
      const values = keys.map(i => row.cells[i])
      const key = op.keys.length > 0 && !op.groupEmpty && values.some(v => v === '') ? JSON.stringify(['unique',row.id]) : JSON.stringify(['key',...values])
      const old = groups.get(key)
      if (!old || op.keep === 'last' || (op.keep === 'latest' && times.get(row.id)! > times.get(old.id)!)) groups.set(key,row)
    }
    const rows = [...groups.values()]
    return derived('去重结果.csv', d.columns, rows, `原始 ${d.rows.length} 行 → 保留 ${rows.length} 行，移除 ${d.rows.length - rows.length} 条重复记录。相同时间保留首条，分组按首次出现排序。`, d.issues)
  }
  const left = find(op.left), right = find(op.right)
  index(left,op.leftKey); index(right,op.rightKey)
  const additional = right.columns.map((_,i) => i).filter(i => i !== op.rightKey)
  const used = new Set(left.columns.map(c => c.name))
  const columns = [...left.columns, ...additional.map(i => {
    const c = right.columns[i]; let name = c.name || `right.列${i+1}`
    if (used.has(name)) name = `right.${name}`
    const stem = name; let n = 2
    while (used.has(name)) name = `${stem}_${n++}`
    used.add(name)
    return { ...c, name, label: name }
  })]
  const lookup = new Map<string,Row[]>()
  for (const row of right.rows) {
    const key = row.cells[op.rightKey]
    if (key === '') continue
    const group = lookup.get(key) ?? []; group.push(row); lookup.set(key,group)
  }
  const rows: Row[] = []; let unmatched = 0
  const duplicated = [...lookup.values()].filter(g => g.length > 1).length
  for (const row of left.rows) {
    const matches = row.cells[op.leftKey] === '' ? [] : lookup.get(row.cells[op.leftKey]) ?? []
    if (!matches.length) unmatched++
    const selected: (Row | undefined)[] = matches.length ? matches : op.mode === 'left' ? [undefined] : []
    if (rows.length + selected.length > MAX_ROWS) throw new Error(`关联结果超过 ${MAX_ROWS.toLocaleString()} 行，右表重复键导致展开过多。请选择更唯一的关联键。`)
    for (const match of selected) rows.push({ ...row, cells: [...row.cells, ...additional.map(i => match?.cells[i] ?? '')], source: `${row.source} ↔ ${match?.source ?? '未匹配'}` })
  }
  return derived('关联结果.csv', columns, rows, `左表 ${left.rows.length} 行 → 结果 ${rows.length} 行；未匹配 ${unmatched} 行，右表 ${duplicated} 个重复键按一对多展开。空键不匹配。`, [...left.issues,...right.issues])
}

export function exportCsv(data: Dataset, rows = data.rows, safe = false, source = false): string {
  let sourceName = '来源记录'
  while (data.columns.some(c => c.name === sourceName)) sourceName = `_${sourceName}`
  const matrix = [
    [...data.columns.map(c => c.name), ...(source ? [sourceName] : [])],
    ...rows.map(r => [...r.cells, ...(source ? [r.source] : [])]),
  ]
  const sanitize = (v: string) => safe && /^(?:[\s\uFEFF]*[=+\-@]|[\t\r])/.test(v) ? `'${v}` : v
  return '\uFEFF' + Papa.unparse(matrix.map(r => r.map(sanitize)), { quotes: true, newline: '\r\n' })
}
