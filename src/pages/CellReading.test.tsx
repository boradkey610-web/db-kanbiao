// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitForElementToBeRemoved, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Papa from 'papaparse'
import { utils, write } from 'xlsx'
import Workbench from './Workbench'
import { formatTime } from '../core/read'
import { parseTable } from '../core/parse'

beforeEach(()=>vi.stubGlobal('ResizeObserver',class {observe(){} disconnect(){}}))
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
async function open(csv = 'id,name,create_time\n1790000000000,第一条,1790000000000\n000002,第二条,1790000300') {
  render(<Workbench />)
  fireEvent.change(screen.getByLabelText('选择 CSV、TSV 或 Excel 文件'), {target:{files:[new File([csv], 'reading.csv')]}})
  await screen.findByRole('heading',{name:'reading.csv'})
}
const cells = () => screen.getByRole('table').querySelectorAll('tbody tr:first-child td:not(.row-control)')
const inspector = () => screen.getByRole('region',{name:'单元格原值'})
const value = () => screen.getByLabelText('单元格内容')

it('opens Hive Excel files dropped with CSV and formats worksheet JSON in the existing inspector', async () => {
  const user = userEvent.setup()
  const payload = '{"textType":3,"gameName":"测试"}'
  const workbook = utils.book_new()
  utils.book_append_sheet(workbook, utils.aoa_to_sheet([['id','content_json'], ['0007',payload]]), '结果')
  utils.book_append_sheet(workbook, utils.aoa_to_sheet([['status'], ['done']]), '状态')
  const file = new File([write(workbook,{type:'array',bookType:'xlsx'}) as ArrayBuffer], 'Hive导出.xlsx')
  render(<Workbench />)

  fireEvent.drop(screen.getByRole('button',{name:'拖入或选择文件'}), {
    dataTransfer:{files:[file,new File(['id,name\n1,Demo'],'compare.csv')]},
  })
  expect(await screen.findByRole('heading',{name:'Hive导出 · 结果'})).toBeInTheDocument()
  await user.click(screen.getByRole('cell',{name:/textType/}))
  expect(screen.getByRole('button',{name:'格式化'})).toHaveAttribute('aria-pressed','true')
  expect(screen.getByLabelText('单元格内容').textContent).toContain('\n  "textType": 3')
  await user.click(screen.getByRole('button',{name:'原文'}))
  expect(screen.getByLabelText('单元格内容').textContent).toBe(payload)

  await user.click(screen.getByRole('button',{name:'打开 Hive导出 · 状态'}))
  expect(screen.getByRole('cell',{name:'done'})).toBeInTheDocument()
  expect(screen.getByRole('button',{name:'打开 compare.csv'})).toBeInTheDocument()
})

it('starts the workbench with the optional development dataset already selected', () => {
  const fixture = parseTable('id,name\n1,synthetic-preview', 'local-preview.csv')
  render(<Workbench initialDataset={fixture}/>)
  expect(screen.getByRole('heading',{name:'local-preview.csv'})).toBeInTheDocument()
  expect(screen.getByRole('cell',{name:'synthetic-preview'})).toBeInTheDocument()
})

it('starts with data columns and reveals row controls only on request', async () => {
  await open()
  const table=within(screen.getByRole('table'))
  expect(table.getAllByRole('columnheader')[0]).toHaveTextContent('id')
  expect(table.queryByRole('checkbox',{name:'选择记录 1'})).not.toBeInTheDocument()
  fireEvent.focus(cells()[0])
  fireEvent.keyDown(cells()[0],{key:'ArrowRight'})
  expect(cells()[1]).toHaveFocus()

  const rowActions=screen.getByRole('button',{name:'行操作'})
  fireEvent.click(rowActions)
  expect(table.getByRole('checkbox',{name:'选择记录 1'})).toBeInTheDocument()
  expect(table.getByRole('button',{name:'查看记录 1'})).toBeInTheDocument()
  fireEvent.click(rowActions)
  expect(table.queryByRole('button',{name:'查看记录 1'})).not.toBeInTheDocument()
})

it('pins id by default and respects unpinning and column reset', async () => {
  await open()
  const idHeading=()=>screen.getByRole('columnheader',{name:/^id/})
  expect(idHeading()).toHaveClass('sticky-col')
  expect(idHeading()).toHaveStyle({left:'0px'})

  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'第一条'}})
  expect(idHeading()).toHaveClass('sticky-col')
  fireEvent.click(screen.getByRole('button',{name:'行操作'}))
  expect(idHeading()).toHaveStyle({left:'80px'})

  fireEvent.click(screen.getByRole('button',{name:'列设置'}))
  const dialog = screen.getByRole('dialog',{name:'列设置'})
  const pin = within(dialog).getAllByRole('checkbox',{name:'固定'})[0]
  expect(pin).toBeChecked()
  fireEvent.click(pin)
  expect(idHeading()).not.toHaveClass('sticky-col')
  fireEvent.click(within(dialog).getByRole('button',{name:'恢复默认列'}))
  expect(idHeading()).toHaveClass('sticky-col')
})

it('dismisses the import success notice automatically and keeps the imported data', async () => {
  await open()
  const notice = screen.getByText('已在本机导入 1 个文件')
  await waitForElementToBeRemoved(notice, {timeout:4200})
  expect(screen.getByRole('heading',{name:'reading.csv'})).toBeInTheDocument()
  expect(cells()[1]).toHaveTextContent('第一条')
})

it('selects a cell in the top inspector without opening record details; row number opens details', async () => {
  await open()
  fireEvent.click(cells()[1])
  expect(inspector()).toHaveTextContent('第 1 行')
  expect(inspector()).toHaveTextContent('name')
  expect(value()).toHaveTextContent('第一条')
  expect(cells()[1]).toHaveClass('active-cell')
  expect(screen.queryByRole('complementary',{name:'记录详情'})).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'行操作'}))
  fireEvent.click(screen.getByRole('button',{name:'查看记录 1'}))
  const details = screen.getByRole('complementary',{name:'记录详情'})
  expect(details.querySelectorAll('.raw-value')).toHaveLength(0)
})

it('closes the floating cell inspector and opens it again from the same cell', async () => {
  await open()
  fireEvent.click(cells()[1])
  fireEvent.click(within(inspector()).getByRole('button',{name:'关闭单元格浮窗'}))
  expect(screen.queryByRole('region',{name:'单元格原值'})).not.toBeInTheDocument()
  fireEvent.click(cells()[1])
  expect(value()).toHaveTextContent('第一条')
  fireEvent.keyDown(cells()[1],{key:'Escape'})
  expect(screen.queryByRole('region',{name:'单元格原值'})).not.toBeInTheDocument()
})

it('keeps clicks within the inspector and dismisses it from the table outside the cells', async () => {
  await open()
  fireEvent.click(cells()[1])
  fireEvent.pointerDown(value())
  expect(value()).toHaveTextContent('第一条')

  fireEvent.pointerDown(cells()[0])
  fireEvent.click(cells()[0])
  expect(value()).toHaveTextContent('1790000000000')

  fireEvent.pointerDown(screen.getByRole('table'))
  expect(screen.queryByRole('region',{name:'单元格原值'})).not.toBeInTheDocument()
})

it('selects only the cell value when clicking the reader body or using select all there', async () => {
  const raw = '["第一段","第二段","最后一段"]'
  await open(Papa.unparse([['id','payload'],['1',raw]]))
  fireEvent.click(cells()[1])
  const displayed = value().textContent
  fireEvent.click(value())
  expect(window.getSelection()?.toString()).toBe(displayed)
  window.getSelection()?.removeAllRanges()
  fireEvent.keyDown(value(),{key:'a',metaKey:true})
  expect(window.getSelection()?.toString()).toBe(displayed)
  window.getSelection()?.removeAllRanges()
})

it('toggles only timestamps, not a same-length ID, and keeps the inspector raw', async () => {
  await open()
  const toggle = screen.getByRole('button',{name:'时间戳 → 日期'})
  expect(toggle).toHaveAttribute('aria-pressed','false')
  expect(cells()[2]).toHaveTextContent('1790000000000')
  fireEvent.click(cells()[0])
  expect(screen.queryByLabelText('换算时间')).not.toBeInTheDocument()
  fireEvent.click(cells()[2])
  expect(screen.getByLabelText('换算时间')).toHaveTextContent(formatTime('1790000000000'))
  expect(value().querySelector('pre')).toHaveTextContent('1790000000000')
  fireEvent.click(value())
  expect(window.getSelection()?.toString()).toBe('1790000000000')
  window.getSelection()?.removeAllRanges()
  fireEvent.click(toggle)
  expect(cells()[2]).toHaveTextContent(formatTime('1790000000000'))
  expect(cells()[0]).toHaveTextContent('1790000000000')
  expect(value()).toHaveTextContent('1790000000000')
  fireEvent.click(screen.getByRole('button',{name:'日期 → 时间戳'}))
  expect(cells()[2]).toHaveTextContent('1790000000000')
})

it('disables the time toggle when there is no time column', async () => {
  await open('id,name\n1790000000000,第一条')
  expect(screen.getByRole('button',{name:'时间戳 → 日期'})).toBeDisabled()
})

it('keeps JSON whitespace and large IDs exact when copying from a formatted view', async () => {
  const user = userEvent.setup()
  const raw = '{  "n":9223372036854775807, "text":"line\\nbreak" }'
  await open(Papa.unparse([['id','payload'],['0001',raw]]))
  expect(cells()[1].textContent).toBe('{"n":9223372036854775807,"text":"line\\nbreak"}')
  fireEvent.click(cells()[1])
  expect(within(inspector()).getByRole('button',{name:'格式化'})).toHaveAttribute('aria-pressed','true')
  expect(value().textContent).toBe('{\n  "n": 9223372036854775807,\n  "text": "line\\nbreak"\n}')
  await user.click(within(inspector()).getByRole('button',{name:'复制原值'}))
  expect(await navigator.clipboard.readText()).toBe(raw)
  await user.click(within(inspector()).getByRole('button',{name:'原文'}))
  expect(value().textContent).toBe(raw)
})

it('masks sensitive cells until revealed, disables copying, and remasks after changing cells', async () => {
  await open('id,secret\n0001,only-synthetic-secret')
  fireEvent.click(cells()[1])
  expect(value()).not.toHaveTextContent('only-synthetic-secret')
  expect(within(inspector()).getByRole('button',{name:'复制原值'})).toBeDisabled()
  fireEvent.click(within(inspector()).getByRole('button',{name:'显示敏感内容'}))
  expect(value()).toHaveTextContent('only-synthetic-secret')
  fireEvent.click(cells()[0]); fireEvent.click(cells()[1])
  expect(value()).not.toHaveTextContent('only-synthetic-secret')
})

it('masks sensitive keys within JSON without losing safe large integers', async () => {
  await open(Papa.unparse([['id','payload'],['0001','{"token":"synthetic-token","n":9223372036854775807}']]))
  fireEvent.click(cells()[1])
  expect(cells()[1].textContent).toBe('{"token":"••••••","n":9223372036854775807}')
  expect(value()).not.toHaveTextContent('synthetic-token')
  expect(value()).toHaveTextContent('9223372036854775807')
  expect(within(inspector()).getByRole('button',{name:'复制原值'})).toBeDisabled()
  fireEvent.click(within(inspector()).getByRole('button',{name:'显示敏感内容'}))
  expect(value()).toHaveTextContent('synthetic-token')
})

it('clears the inspector on filtering and switching files', async () => {
  await open()
  fireEvent.click(cells()[1])
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'第二条'}})
  expect(screen.queryByRole('region',{name:'单元格原值'})).not.toBeInTheDocument()
  expect(screen.queryByRole('textbox',{name:'单元格内容'})).not.toBeInTheDocument()
  fireEvent.click(cells()[1])
  fireEvent.change(screen.getByLabelText('选择 CSV、TSV 或 Excel 文件'), {target:{files:[new File(['id\n0007'], 'other.csv')]}})
  await screen.findByRole('heading',{name:'other.csv'})
  expect(screen.queryByRole('region',{name:'单元格原值'})).not.toBeInTheDocument()
})

it('supports keyboard cell selection, arrow movement and an expandable read-only value', async () => {
  await open()
  fireEvent.focus(cells()[0])
  expect(value()).toHaveTextContent('1790000000000')
  fireEvent.keyDown(cells()[0],{key:'ArrowRight'})
  expect(value()).toHaveTextContent('第一条')
  expect(cells()[1]).toHaveFocus()
  fireEvent.click(within(inspector()).getByRole('button',{name:'展开内容'}))
  expect(within(inspector()).getByRole('button',{name:'收起内容'})).toHaveAttribute('aria-expanded','true')
  expect(value().querySelector('input,textarea,[contenteditable=true]')).toBeNull()
})

it('groups import/organize above reading tools and makes export secondary', async () => {
  await open()
  const toolbar = screen.getByRole('toolbar',{name:'文件操作'})
  expect(within(toolbar).getByRole('button',{name:'导入文件'})).toBeEnabled()
  expect(within(toolbar).getByRole('button',{name:'整理数据'})).toBeEnabled()
  expect(within(screen.getByRole('toolbar',{name:'次级操作'})).getByRole('button',{name:'导出 CSV'})).toBeEnabled()
})

it('clears selection on pagination and column hiding, with the correct new page row number', async () => {
  const user=userEvent.setup()
  await open('id,name\n'+Array.from({length:101},(_,i)=>`${i},item-${i}`).join('\n'))
  fireEvent.click(cells()[1])
  fireEvent.click(screen.getByRole('button',{name:'下一页'}))
  expect(screen.queryByRole('region',{name:'单元格原值'})).not.toBeInTheDocument()
  fireEvent.click(cells()[1])
  expect(inspector()).toHaveTextContent('第 101 行')
  expect(value()).toHaveTextContent('item-100')
  await user.click(screen.getByRole('button',{name:'列设置'}))
  const dialog=screen.getByRole('dialog',{name:'列设置'})
  await user.click(within(dialog).getByRole('checkbox',{name:/name/}))
  await user.click(within(dialog).getByRole('button',{name:'返回浏览'}))
  expect(screen.queryByRole('region',{name:'单元格原值'})).not.toBeInTheDocument()
})

it('keeps an empty string distinct from zero and reports clipboard denial without changing the value', async () => {
  const user=userEvent.setup()
  await open('id,name\n0,')
  fireEvent.click(cells()[1])
  expect(value()).toHaveTextContent('（空字符串）')
  fireEvent.click(cells()[0])
  expect(value()).toHaveTextContent('0')
  vi.spyOn(navigator.clipboard,'writeText').mockRejectedValueOnce(new Error('NotAllowedError'))
  await user.click(within(inspector()).getByRole('button',{name:'复制原值'}))
  expect(await screen.findByRole('status')).toHaveTextContent('手动选择复制')
  expect(value()).toHaveTextContent('0')
})

it('renders the entire ten-item preview before expanding', async () => {
  const raw=JSON.stringify([...Array.from({length:9},(_,i)=>'合成文案 '+(i+1)),'最后一段文案'])
  await open(Papa.unparse([['id','content'],['0001',raw]]))
  expect(screen.queryByRole('region',{name:'单元格原值'})).not.toBeInTheDocument()
  expect(cells()[1].textContent).toBe(raw)
  fireEvent.click(cells()[1])
  expect(value().textContent).toContain('[\n  "合成文案 1",')
  fireEvent.click(within(inspector()).getByRole('button',{name:'预览'}))
  expect(inspector()).toHaveTextContent('10 项')
  expect(within(value()).getAllByRole('listitem')).toHaveLength(10)
  expect(value()).toHaveTextContent('最后一段文案')
  fireEvent.click(within(inspector()).getByRole('button',{name:'展开内容'}))
  expect(within(value()).getAllByRole('listitem')).toHaveLength(10)
  expect(value()).toHaveTextContent('最后一段文案')
  fireEvent.click(within(inspector()).getByRole('button',{name:'原文'}))
  expect(value().textContent).toBe(raw)
  fireEvent.click(cells()[0])
  expect(inspector()).toHaveClass('is-expanded')
  fireEvent.click(cells()[1])
  expect(within(inspector()).getByRole('button',{name:'格式化'})).toHaveAttribute('aria-pressed','true')
})

it('uses current view row numbers in the inspector, details and comparison after sorting', async () => {
  await open('id,name\n2,B\n1,A')
  fireEvent.click(screen.getByRole('button',{name:'id'}))
  fireEvent.click(cells()[1])
  expect(inspector()).toHaveTextContent('第 1 行')
  expect(value()).toHaveTextContent('A')
  fireEvent.click(screen.getByRole('button',{name:'行操作'}))
  fireEvent.click(screen.getByRole('button',{name:'查看记录 1'}))
  expect(within(screen.getByRole('complementary',{name:'记录详情'})).getByRole('heading')).toHaveTextContent('第 1 行')
  fireEvent.click(screen.getByRole('button',{name:'关闭记录详情'}))
  fireEvent.click(screen.getByRole('checkbox',{name:'选择记录 2'}))
  fireEvent.click(screen.getByRole('checkbox',{name:'选择记录 1'}))
  fireEvent.click(screen.getByRole('button',{name:'对比 2 条记录'}))
  const headings=within(screen.getByRole('dialog',{name:'记录对比'})).getAllByRole('columnheader')
  expect(headings[1]).toHaveTextContent('第 1 行')
  expect(headings[1]).toHaveTextContent('reading.csv · 记录 3')
  expect(headings[2]).toHaveTextContent('第 2 行')
})

it('collapses the file navigation without resetting current file, search or cell selection', async () => {
  await open()
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'第一条'}})
  fireEvent.click(cells()[1])
  const table=screen.getByRole('table')
  const collapse=screen.getByRole('button',{name:'收起文件栏'})
  fireEvent.pointerDown(collapse)
  fireEvent.click(collapse)
  expect(document.querySelector('.app-shell')).toHaveClass('nav-collapsed')
  const expand=screen.getByRole('button',{name:'展开文件栏'})
  expect(expand).toHaveAttribute('aria-expanded','false')
  fireEvent.pointerDown(expand)
  fireEvent.click(expand)
  expect(document.querySelector('.app-shell')).not.toHaveClass('nav-collapsed')
  expect(screen.getByRole('table')).toBe(table)
  expect(screen.getByRole('searchbox')).toHaveValue('第一条')
  expect(cells()[1]).toHaveClass('active-cell')
  expect(value()).toHaveTextContent('第一条')
})

it('sizes columns from representative values and caps long text and JSON previews', async () => {
  const long='很长的合成文本'.repeat(50)
  const rows=Array.from({length:10},(_,i)=>[
    String(i), 'k', i===9?long:'brief', 'descriptive value', '["a"]', JSON.stringify({body:long}),
  ])
  await open(Papa.unparse([['id','key','mixed','notes','items','payload'],...rows]))
  const widths=[...screen.getByRole('table').querySelectorAll('col')].map(col=>Number.parseInt(col.style.width))
  expect(widths[1]).toBeLessThan(100)
  expect(widths[2]).toBeLessThan(110)
  expect(widths[3]).toBeGreaterThan(widths[2])
  expect(widths[4]).toBeLessThan(widths[5])
  expect(widths[5]).toBeLessThanOrEqual(240)
})

it('renders nested JSON only when its branch is explicitly opened', async () => {
  await open(Papa.unparse([['id','payload'],['1','{"nested":{"description":"DEEP_SYNTHETIC_VALUE"}}']]))
  fireEvent.click(cells()[1])
  fireEvent.click(within(inspector()).getByRole('button',{name:'预览'}))
  expect(value()).not.toHaveTextContent('DEEP_SYNTHETIC_VALUE')
  const branch=value().querySelector('details')!
  branch.open=true
  fireEvent(branch,new Event('toggle'))
  expect(value()).toHaveTextContent('DEEP_SYNTHETIC_VALUE')
})

it('does not widen a minimum-width numeric column when pressing ArrowLeft', async () => {
  await open('id,name\n1,A')
  const column=screen.getByRole('table').querySelectorAll('col')[0]
  const before=column.style.width
  fireEvent.keyDown(screen.getByRole('separator',{name:'调整 id 列宽'}),{key:'ArrowLeft'})
  expect(column.style.width).toBe(before)
})

it('pages a large JSON array without hiding the total or losing access to the last item', async () => {
  const items=Array.from({length:120},(_,i)=>'synthetic-item-'+i)
  await open(Papa.unparse([['id','payload'],['1',JSON.stringify(items)]]))
  fireEvent.click(cells()[1])
  fireEvent.click(within(inspector()).getByRole('button',{name:'预览'}))
  expect(inspector()).toHaveTextContent('120 项')
  fireEvent.click(within(inspector()).getByRole('button',{name:'展开内容'}))
  expect(within(value()).getAllByRole('listitem')).toHaveLength(50)
  fireEvent.click(within(value()).getByRole('button',{name:'继续显示（剩余 70 项）'}))
  expect(value()).toHaveTextContent('synthetic-item-119')
})

it('labels a selected but filtered-out comparison row instead of assigning a false number', async () => {
  await open('id,name\n1,A\n2,B')
  fireEvent.click(screen.getByRole('button',{name:'行操作'}))
  fireEvent.click(screen.getByRole('checkbox',{name:'选择记录 1'}))
  fireEvent.click(screen.getByRole('checkbox',{name:'选择记录 2'}))
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'B'}})
  fireEvent.click(screen.getByRole('button',{name:'对比 2 条记录'}))
  const headings=within(screen.getByRole('dialog',{name:'记录对比'})).getAllByRole('columnheader')
  expect(headings[1]).toHaveTextContent('当前表格第 1 行')
  expect(headings[1]).toHaveTextContent('记录 3')
  expect(headings[2]).toHaveTextContent('未在当前结果中')
  expect(headings[2]).toHaveTextContent('记录 2')
})
