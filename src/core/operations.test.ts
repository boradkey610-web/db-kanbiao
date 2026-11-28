import { expect, it } from 'vitest'
import { parseTable } from './parse'
import { exportCsv, operate } from './operations'
import type { Operation } from './types'

it('whole-row deduplication includes identical empty cells', () => {
  const d = parseTable('id,name,optional\n1,a,\n1,a,')
  expect(operate([d],{type:'dedupe',id:d.id,keys:[],keep:'first',timeColumn:0,groupEmpty:false}).rows).toHaveLength(1)
})

it('appends reordered and missing columns, preserving sources and duplicate headers', () => {
  const a = parseTable('id,name,name\n01,a,b','a.csv'), b = parseTable('name,id,extra\nx,02,c','b.csv')
  const result = operate([a,b],{type:'append',ids:[a.id,b.id]})
  expect(result.columns.map(c=>c.name)).toEqual(['id','name','name','extra'])
  expect(result.rows.map(r=>r.cells)).toEqual([['01','a','b',''],['02','x','','c']])
  expect(result.rows[1].source).toContain('b.csv')
  expect(result.id).not.toBe(a.id)
  expect(a.rows[0].cells).toEqual(['01','a','b'])
})
it.each(['first','last','latest'] as const)('deduplicates keys retaining %s deterministically', keep => {
  const d = parseTable('id,time,name\n1,1790000000000,old\n1,1790000001000,new\n2,1790000000000,other')
  const r = operate([d],{type:'dedupe',id:d.id,keys:[0],keep,timeColumn:1,groupEmpty:false})
  expect(r.rows.map(r=>r.cells[2])).toEqual([keep === 'first' ? 'old' : 'new','other'])
  expect(d.rows).toHaveLength(3)
})
it('treats an empty key as unique unless grouping was explicitly requested', () => {
  const d = parseTable('id,name\n,a\n,b')
  const op: Operation = {type:'dedupe',id:d.id,keys:[0],keep:'first',timeColumn:0,groupEmpty:false}
  expect(operate([d],op).rows).toHaveLength(2)
  expect(operate([d],{...op,groupEmpty:true}).rows).toHaveLength(1)
})
it('rejects invalid times for latest instead of silently choosing arbitrary records', () => {
  const d = parseTable('id,time\n1,bad\n1,0')
  expect(()=>operate([d],{type:'dedupe',id:d.id,keys:[0],keep:'latest',timeColumn:1,groupEmpty:false})).toThrow(/时间/)
})
it('deduplicates entire rows when no keys are selected, not game names', () => {
  const d = parseTable('id,name\n1,same\n2,same\n1,same')
  expect(operate([d],{type:'dedupe',id:d.id,keys:[],keep:'first',timeColumn:0,groupEmpty:false}).rows).toHaveLength(2)
})
it('left joins different keys with one-to-many expansion, collisions, and unmatched records', () => {
  const a = parseTable('app_id,name\n01,A\n02,B\n,empty'), b = parseTable('app,name,text\n01,R,x\n01,R,y\n,no,z')
  const r = operate([a,b],{type:'join',left:a.id,right:b.id,leftKey:0,rightKey:0,mode:'left'})
  expect(r.columns.map(c=>c.name)).toEqual(['app_id','name','right.name','text'])
  expect(r.rows.map(r=>r.cells)).toEqual([['01','A','R','x'],['01','A','R','y'],['02','B','',''],['','empty','','']])
  expect(r.summary).toContain('2')
})
it('supports inner join and exact-text key comparisons', () => {
  const a = parseTable('id\n01\n1'), b = parseTable('id,text\n01,yes')
  expect(operate([a,b],{type:'join',left:a.id,right:b.id,leftKey:0,rightKey:0,mode:'inner'}).rows.map(r=>r.cells)).toEqual([['01','yes']])
})
it('exports a lossless CSV roundtrip including header names and quoted newlines', () => {
  const d = parseTable('id,text\n0001,"a,b\nc"\n9223372036854775807,"a""b"')
  expect(parseTable(exportCsv(d)).rows.map(r=>r.cells)).toEqual(d.rows.map(r=>r.cells))
})
it('makes spreadsheet sanitization explicit and preserves raw mode', () => {
  const d = parseTable('text\n=1+1\n@evil\n-17')
  expect(parseTable(exportCsv(d,undefined,true)).rows[0].cells[0]).toBe("'=1+1")
  expect(parseTable(exportCsv(d)).rows[0].cells[0]).toBe('=1+1')
  expect(parseTable(exportCsv(d,undefined,false,true)).columns.at(-1)?.name).toContain('来源')
})
it('handles prototype-named columns without side effects', () => {
  const d = parseTable('__proto__,constructor\na,b')
  expect(parseTable(exportCsv(d)).rows[0].cells).toEqual(['a','b'])
  expect(Object.prototype).not.toHaveProperty('polluted')
})
