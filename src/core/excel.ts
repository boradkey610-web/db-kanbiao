import { read, set_cptable, utils, type CellObject, type WorkBook } from 'xlsx'
import { datasetFromRows, validateTableSize } from './parse'
import { MAX_ROWS, type Dataset } from './types'

function cellText(cell: CellObject | undefined): string {
  if (!cell || cell.v === undefined) return ''
  if (cell.t === 'd' || cell.t === 'e') return cell.w ?? String(cell.v)
  if (cell.t === 'n' && cell.w && /^-?0\d+$/.test(cell.w) && Number(cell.w) === cell.v) return cell.w
  return String(cell.v)
}

export async function parseWorkbook(buffer: ArrayBuffer, name: string): Promise<Dataset[]> {
  const xlsx = /\.xlsx$/i.test(name)
  const bytes = new Uint8Array(buffer)
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4
  const ole = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0
  const biff = bytes[0] === 9 && [0, 2, 4, 8].includes(bytes[1])
  if (xlsx ? !zip : !ole && !biff) throw new Error('文件内容不是有效的 Excel 工作簿，请检查下载的文件。')

  if (!xlsx) set_cptable(await import('xlsx/dist/cpexcel.full.mjs'))
  let workbook: WorkBook
  try {
    workbook = read(buffer, {
      dense: true, cellDates: true, cellHTML: false, cellFormula: false, sheetRows: MAX_ROWS + 2,
    })
  } catch {
    throw new Error('无法读取 Excel 工作簿，请检查文件是否完整或有密码保护。')
  }
  if (xlsx && workbook.bookType !== 'xlsx') throw new Error('文件内容不是有效的 .xlsx 工作簿。')

  const datasets: Dataset[] = []
  const base = name.replace(/\.xlsx?$/i, '')
  let totalRows = 0
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName]
    const range = sheet?.['!fullref'] ?? sheet?.['!ref']
    const cells = sheet?.['!data']
    if (!range || !cells) continue
    const headerIndex = cells.findIndex(row => row?.some(cell => cell?.v !== undefined && cell.v !== ''))
    if (headerIndex < 0) continue

    const { s, e } = utils.decode_range(range)
    const rowCount = e.r - headerIndex
    const width = e.c - s.c + 1
    totalRows += rowCount
    validateTableSize(totalRows, width)
    const readRow = (index: number) => Array.from({ length: width }, (_, col) => cellText(cells[index]?.[s.c + col]))
    const headers = readRow(headerIndex)
    const records = Array.from({ length: rowCount }, (_, offset) => readRow(headerIndex + offset + 1))
    datasets.push(datasetFromRows(headers, records, {
      name: workbook.SheetNames.length === 1 ? name : `${base} · ${sheetName}`,
      width,
      delimiter: ',',
      headerRow: headerIndex + 1,
    }))
  }
  if (!datasets.length) throw new Error('Excel 工作簿没有可读取的表头。')
  return datasets
}
