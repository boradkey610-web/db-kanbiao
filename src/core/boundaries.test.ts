import { expect, it } from 'vitest'
import { parseTable } from './parse'
import { processJob } from './jobs'
import { operate } from './operations'
import { MAX_BYTES, MAX_ROWS } from './types'

it('rejects a file over the byte limit before reading it', async () => {
  const file = new File([], 'large.csv')
  Object.defineProperty(file,'size',{value:MAX_BYTES+1})
  file.arrayBuffer = async () => {throw new Error('must not read')}
  await expect(processJob({type:'parse',file,encoding:'utf-8',delimiter:''})).rejects.toThrow('50 MB')
})
it('rejects row and column overflow without truncation', () => {
  expect(()=>parseTable('id\n' + 'a\n'.repeat(MAX_ROWS+1))).toThrow(/上限/)
  expect(()=>parseTable(Array(1001).fill('x').join(','))).toThrow(/1000/)
})
it('stops explosive joins before partial output can be created', () => {
  const a = parseTable('id\n' + '1\n'.repeat(500))
  const b = parseTable('id,value\n' + '1,a\n'.repeat(500))
  expect(()=>operate([a,b],{type:'join',left:a.id,right:b.id,leftKey:0,rightKey:0,mode:'left'})).toThrow(/展开过多/)
  expect(a.rows).toHaveLength(500)
})
it('decodes manually selected GB18030 and UTF16LE and rejects invalid UTF8', async () => {
  const gb = new File([new Uint8Array([0x69,0x64,0x0a,0xd6,0xd0,0xce,0xc4])],'gb.csv')
  const data = await processJob({type:'parse',file:gb,encoding:'gb18030',delimiter:''}) as ReturnType<typeof parseTable>
  expect(data.rows[0].cells[0]).toBe('中文')
  await expect(processJob({type:'parse',file:gb,encoding:'utf-8',delimiter:''})).rejects.toThrow(/编码/)
  const utf16 = new File([new Uint8Array([0xff,0xfe,0x69,0,0x64,0,0x0a,0,0x31,0])],'u.csv')
  const second = await processJob({type:'parse',file:utf16,encoding:'utf-16le',delimiter:''}) as ReturnType<typeof parseTable>
  expect(second.rows[0].cells[0]).toBe('1')
})
