import { describe, expect, it } from 'vitest'
import { parseTable } from './parse'

describe('lossless CSV import', () => {
  it('preserves leading zeros and huge integers', () => {
    expect(parseTable('id,num\r\n0007,9223372036854775807').rows.map(r => r.cells)).toEqual([['0007','9223372036854775807']])
  })
  it('reads UTF-8 BOM, commas, newlines and doubled quotes', () => {
    expect(parseTable('\uFEFFid,text\r\n1,"中文,第一行\n第二行"\r\n2,"say ""hello"""\r\n').rows.map(r => r.cells)).toEqual([['1','中文,第一行\n第二行'],['2','say "hello"']])
  })
  it('detects TSV and allows explicit semicolons', () => {
    expect(parseTable('id\tname\n01\tx','a.tsv').delimiter).toBe('\t')
    expect(parseTable('id;name\n01;x','a.csv',';').rows[0]?.cells).toEqual(['01','x'])
  })
  it('retains duplicate and blank headers without overwriting', () => {
    const d = parseTable('name,name,\na,b,c')
    expect(d.columns.map(c => c.name)).toEqual(['name','name',''])
    expect(new Set(d.columns.map(c => c.id)).size).toBe(3)
    expect(d.issues.length).toBeGreaterThan(0)
  })
  it('retains ragged rows and reports record positions', () => {
    const d = parseTable('a,b\n1\n2,3,4')
    expect(d.rows.map(r => r.cells)).toEqual([['1','',''],['2','3','4']])
    expect(d.issues.join()).toContain('2')
    expect(d.columns).toHaveLength(3)
  })
  it('rejects unclosed quotes instead of silently losing records', () => {
    expect(() => parseTable('a,b\n1,"unfinished')).toThrow(/记录|引号/)
  })
  it('keeps empty cells and literal null variants separate', () => {
    expect(parseTable('a,b,c,d\n,NULL,null,\\N').rows[0]?.cells).toEqual(['','NULL','null','\\N'])
  })
  it('keeps all-empty records inside a table', () => {
    expect(parseTable('a,b\n,\nx,y').rows.map(r => r.cells)).toEqual([['',''],['x','y']])
  })
  it('handles one-column/header-only files and rejects empty input', () => {
    expect(parseTable('name\nhello').rows[0]?.cells).toEqual(['hello'])
    expect(parseTable('name').columns).toHaveLength(1)
    expect(() => parseTable('')).toThrow()
  })
  it('identifies JSON, time, and sensitive fields without interpreting enums', () => {
    const d = parseTable('content_json,create_time,secret,status\n"[""text""]",1790000000000,synthetic,1')
    expect(d.columns.map(c => c.kind)).toEqual(['json','time','text','number'])
    expect(d.columns[2].sensitive).toBe(true)
  })
  it('does not treat a large numeric id as a timestamp', () => {
    expect(parseTable('id\n1790000000000').columns[0]?.kind).toBe('number')
  })
})
