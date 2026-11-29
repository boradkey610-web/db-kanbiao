import { expect, it } from 'vitest'
import { utils, write } from 'xlsx'
import { processJob } from './jobs'
import { exportCsv } from './operations'
import type { Dataset } from './types'

const payload = '{  "id":9223372036854775807, "items":["测试","a,b"] }'

it.each(['xlsx', 'xls'] as const)('reads %s sheets without converting cell JSON or text IDs', async format => {
  const workbook = utils.book_new()
  const results = utils.aoa_to_sheet([
    ['id', 'content_json', 'create_time', '备注'],
    ['0007', payload, 1790000000000, '第一行\n第二行'],
  ])
  utils.book_append_sheet(workbook, utils.aoa_to_sheet([]), '空表')
  utils.book_append_sheet(workbook, results, '查询结果')
  utils.book_append_sheet(workbook, utils.aoa_to_sheet([
    ['task_id', 'status'],
    ['T1', 'done'],
  ]), '任务')

  const file = new File([write(workbook, { type: 'array', bookType: format }) as ArrayBuffer], `Hive结果.${format}`)
  const datasets = await processJob({ type: 'parse-workbook', file }) as Dataset[]
  expect(datasets.map(table => table.name)).toEqual(['Hive结果 · 查询结果', 'Hive结果 · 任务'])
  expect(datasets[0].columns.map(column => column.kind)).toEqual(['number', 'json', 'time', 'text'])
  expect(datasets[0].rows[0].cells).toEqual(['0007', payload, '1790000000000', '第一行\n第二行'])
  expect(datasets[1].columns.map(column => column.name)).toEqual(['task_id', 'status'])
  expect(exportCsv(datasets[0])).toContain(payload.replaceAll('"', '""'))
})

it('keeps Excel dates and formatted ID zeros readable in a single sheet', async () => {
  const sheet = utils.aoa_to_sheet([[], ['id', 'p_date'], [7, 46355]])
  sheet.A3.z = '0000'
  sheet.B3.z = 'yyyy-mm-dd'
  const workbook = utils.book_new()
  utils.book_append_sheet(workbook, sheet, 'Sheet1')
  const file = new File([write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer], 'export.xlsx')
  const [table] = await processJob({ type: 'parse-workbook', file }) as Dataset[]
  expect(table.name).toBe('export.xlsx')
  expect(table.rows[0].cells).toEqual(['0007', '2026-11-29'])
  expect(table.rows[0].source).toContain('记录 3')
})

it('rejects invalid and empty Excel workbooks', async () => {
  const invalid = new File(['not a workbook'], 'broken.xlsx')
  await expect(processJob({ type: 'parse-workbook', file: invalid })).rejects.toThrow('Excel')
  const workbook = utils.book_new()
  utils.book_append_sheet(workbook, utils.aoa_to_sheet([]), '空表')
  const empty = new File([write(workbook, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer], 'empty.xlsx')
  await expect(processJob({ type: 'parse-workbook', file: empty })).rejects.toThrow('表头')
})
