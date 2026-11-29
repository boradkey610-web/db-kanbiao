import { MAX_BYTES, type Dataset, type Operation, type Query, type Row } from './types'
import { parseTable } from './parse'
import { exportCsv, operate } from './operations'
import { queryRows } from './read'

export type Job =
  | { type: 'parse'; file: File; encoding: string; delimiter: string }
  | { type: 'parse-workbook'; file: File }
  | { type: 'operate'; datasets: Dataset[]; operation: Operation }
  | { type: 'export'; dataset: Dataset; rows: Row[]; safe: boolean; source: boolean }
  | { type: 'query'; dataset: Dataset; query: Query }

export async function processJob(job: Job, stage: (message: string) => void = () => {}): Promise<unknown> {
  if (job.type === 'parse' || job.type === 'parse-workbook') {
    if (job.file.size > MAX_BYTES) throw new Error('文件超过 50 MB，请拆分后导入。没有读取或上传文件内容。')
    stage('正在读取本地文件')
    const buffer = typeof job.file.arrayBuffer === 'function' ? await job.file.arrayBuffer() : await new Promise<ArrayBuffer>((resolve,reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(reader.result as ArrayBuffer)
      reader.onerror = () => reject(new Error('文件读取失败，请重新选择。'))
      reader.readAsArrayBuffer(job.file)
    })
    if (job.type === 'parse-workbook') {
      stage('正在读取 Excel 工作表')
      const { parseWorkbook } = await import('./excel')
      return parseWorkbook(buffer, job.file.name)
    }
    let text: string
    try { text = new TextDecoder(job.encoding, { fatal: true }).decode(buffer) }
    catch { throw new Error('文件编码无法正确解析。请在导入设置中选择 GB18030 或 UTF-16LE 后重试。') }
    stage('正在解析并保留原始字段')
    return parseTable(text, job.file.name, job.delimiter)
  }
  if (job.type === 'operate') { stage('正在计算预览结果'); return operate(job.datasets, job.operation) }
  if (job.type === 'query') return queryRows(job.dataset, job.query).map(r => r.id)
  stage('正在生成本地 CSV')
  return exportCsv(job.dataset,job.rows,job.safe,job.source)
}
