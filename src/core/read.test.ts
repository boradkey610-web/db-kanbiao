import { expect, it } from 'vitest'
import { parseTable } from './parse'
import { compareRows, compareValues, formatTime, jsonValue, prettyJson, profile, queryRows, timestamp, valueAt } from './read'

it('formats JSON without losing nested big integer precision', () => {
  const pretty = prettyJson('{"id":9223372036854775807,"items":["a","b"]}')
  expect(pretty).toContain('  "id": 9223372036854775807')
  expect(pretty).toContain('\n')
  expect(jsonValue('{broken')).toBeUndefined()
})
it('converts only valid second/millisecond timestamps and preserves zero', () => {
  expect(timestamp('1790000000')).toBe(1790000000000)
  expect(timestamp('1790000000000')).toBe(1790000000000)
  expect(timestamp('0')).toBe(0)
  expect(timestamp('0017')).toBeNull()
  expect(formatTime('0','Asia/Shanghai')).toContain('08:00:00')
  expect(formatTime('0','UTC')).toContain('00:00:00')
})
it('resolves own JSON paths without prototype traversal and distinguishes missing/null/empty', () => {
  expect(valueAt('{"a":{"b":[9223372036854775807]},"n":null}', 'a.b[0]')).toBe('9223372036854775807')
  expect(valueAt('{"n":null}', 'n')).toBe('null')
  expect(valueAt('{"n":""}', 'n')).toBe('')
  expect(valueAt('{}','n')).toBeUndefined()
  expect(valueAt('{}','constructor')).toBeUndefined()
})
it('sorts large integers and decimals exactly', () => {
  expect(compareValues('9223372036854775806','9223372036854775807')).toBeLessThan(0)
  expect(compareValues('-10.3','-2')).toBeLessThan(0)
  expect(compareValues('1.0000000000000000001','1')).toBeGreaterThan(0)
  expect(compareValues('0007','7')).toBe(0)
})
it('combines global search and JSON field conditions', () => {
  const d = parseTable('name,payload\nA,"{""type"":2}"\nB,"{""type"":1}"\nAA,"{""type"":2}"')
  expect(queryRows(d,{search:'A',filters:[{column:1,path:'type',op:'equals',value:'2'}]}).map(r=>r.cells[0])).toEqual(['A','AA'])
  expect(queryRows(d,{search:'',filters:[{column:1,path:'missing',op:'missing',value:''}]})).toHaveLength(3)
})
it('sorts and flags duplicates without modifying the dataset', () => {
  const d = parseTable('id,name\n2,a\n1,b\n2,a')
  expect(queryRows(d,{search:'',filters:[],sortColumn:0}).map(r=>r.cells[0])).toEqual(['1','2','2'])
  expect(queryRows(d,{search:'',filters:[],duplicatesOnly:true})).toHaveLength(2)
  expect(d.rows[0].cells[0]).toBe('2')
})
it('profiles empty cells, distinct values and removable duplicate rows', () => {
  const d = parseTable('id,name\n1,\n2,same\n2,same\n3,same')
  expect(profile(d)).toEqual({empty:1,duplicate:1,columns:[{empty:0,distinct:3},{empty:1,distinct:2}]})
})
it('compares fields using exact values, distinguishing empty from literal null', () => {
  const d = parseTable('id,text\n01,\n01,null')
  expect(compareRows(d,d.rows[0],d.rows[1]).map(c=>c.changed)).toEqual([false,true])
})
