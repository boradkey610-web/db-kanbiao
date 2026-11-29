// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Workbench from './Workbench'

afterEach(cleanup)
it('uses an actual tab for the manual TSV delimiter', async () => {
  const user = userEvent.setup()
  render(<Workbench />)
  await user.click(screen.getByRole('button',{name:'阅读与导入设置'}))
  const option = screen.getByRole('option',{name:'制表符 Tab'}) as HTMLOptionElement
  expect(option.value).toBe('\t')
  await user.selectOptions(screen.getByLabelText('字段分隔符'), option)
  await user.click(screen.getByRole('button',{name:'应用设置'}))
  fireEvent.change(screen.getByLabelText('选择 CSV、TSV 或 Excel 文件'), {target:{files:[new File(['id\tname\n0007\t手动制表符'], 'tab.csv')]}})
  expect(await screen.findByText('手动制表符')).toBeInTheDocument()
})
it('keeps exact JSON whitespace in the raw-value disclosure', async () => {
  const user = userEvent.setup()
  const raw = '{  "n":9223372036854775807 }'
  render(<Workbench />)
  fireEvent.change(screen.getByLabelText('选择 CSV、TSV 或 Excel 文件'), {target:{files:[new File(['id,json\n1,"{  ""n"":9223372036854775807 }"'], 'raw.csv')]}})
  await user.click(await screen.findByRole('button',{name:'行操作'}))
  await user.click(screen.getAllByRole('button',{name:/查看记录/})[0])
  const fields = screen.getByRole('complementary',{name:'记录详情'}).querySelectorAll('.detail-field')
  expect(fields[1].querySelector('.raw-value pre')?.textContent).toBe(raw)
})
it('opens a clearly marked synthetic sample, searches and reads JSON details', async () => {
  const user = userEvent.setup()
  render(<Workbench />)
  await user.click(screen.getByRole('button',{name:'查看合成示例'}))
  expect(await screen.findByText('星际花园')).toBeInTheDocument()
  await user.type(screen.getByRole('searchbox',{name:'搜索全部字段'}),'星际花园')
  expect(screen.queryByText('纸上远行')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button',{name:'行操作'}))
  await user.click(screen.getAllByRole('button',{name:/查看记录/})[0])
  expect(screen.getByRole('complementary',{name:'记录详情'})).toHaveTextContent('completed_request_payload')
  expect(screen.getByRole('complementary',{name:'记录详情'})).toHaveTextContent('原始值')
})
it('imports a real File without persistence and reports malformed CSV', async () => {
  render(<Workbench />)
  fireEvent.change(screen.getByLabelText('选择 CSV、TSV 或 Excel 文件'), {target:{files:[new File(['id,name\n0007,本地测试'], 'test.csv', {type:'text/csv'})]}})
  expect(await screen.findByText('本地测试')).toBeInTheDocument()
  expect(screen.getByText('0007')).toBeInTheDocument()
  expect(localStorage.length).toBe(0)
  fireEvent.change(screen.getByLabelText('选择 CSV、TSV 或 Excel 文件'), {target:{files:[new File(['a,b\n1,"broken'], 'broken.csv')]}})
  expect(await screen.findByRole('alert')).toHaveTextContent('引号')
})
it('opens the first of multiple CSVs and keeps each schema and field selection independent', async () => {
  const user = userEvent.setup()
  render(<Workbench />)
  expect(screen.getByText('可一次拖入或选择多个文件，导入后在文件栏切换。')).toBeInTheDocument()

  await user.upload(screen.getByLabelText('选择 CSV、TSV 或 Excel 文件'), [
    new File(['id,game_name\n0007,Demo game'], 'games.csv', {type:'text/csv'}),
    new File(['task_id,status,updated_at\nT42,done,2026-01-01'], 'tasks.csv', {type:'text/csv'}),
  ])
  expect(await screen.findByRole('heading',{name:'games.csv'})).toBeInTheDocument()
  const navigation = within(screen.getByRole('complementary',{name:'文件导航'}))
  const columns = () => screen.getAllByRole('columnheader').map(header => within(header).getByRole('button').textContent)
  expect(columns()).toEqual(['id','game_name'])

  await user.click(navigation.getByRole('button',{name:'打开 tasks.csv'}))
  expect(columns()).toEqual(['task_id','status','updated_at'])
  await user.click(screen.getByRole('button',{name:'筛选'}))
  const picker = within(screen.getByRole('dialog',{name:'筛选'}))
  await user.click(picker.getByRole('checkbox',{name:'updated_at'}))
  await user.click(picker.getByRole('button',{name:'完成'}))
  expect(columns()).toEqual(['task_id','status'])

  await user.click(navigation.getByRole('button',{name:'打开 games.csv'}))
  expect(columns()).toEqual(['id','game_name'])
  await user.click(navigation.getByRole('button',{name:'打开 tasks.csv'}))
  expect(columns()).toEqual(['task_id','status'])
  expect(screen.getByRole('cell',{name:'done'})).toBeInTheDocument()
})
it('renames an imported file from the sidebar without changing its cells', async () => {
  const user = userEvent.setup()
  render(<Workbench />)
  await user.upload(screen.getByLabelText('选择 CSV、TSV 或 Excel 文件'),
    new File(['id,name\n0007,Demo game'], 'games.csv', {type:'text/csv'}))
  await screen.findByRole('heading',{name:'games.csv'})
  const navigation = within(screen.getByRole('complementary',{name:'文件导航'}))
  await user.click(navigation.getByRole('button',{name:'重命名 games.csv'}))

  const dialog = within(screen.getByRole('dialog',{name:'重命名文件'}))
  const name = dialog.getByRole('textbox',{name:'显示名称'})
  expect(name).toHaveValue('games.csv')
  await user.clear(name)
  expect(dialog.getByRole('button',{name:'保存名称'})).toBeDisabled()
  await user.type(name,'游戏列表{Enter}')

  expect(await screen.findByRole('heading',{name:'游戏列表'})).toBeInTheDocument()
  expect(navigation.getByRole('button',{name:'打开 游戏列表'})).toBeInTheDocument()
  expect(screen.getByRole('cell',{name:'0007'})).toBeInTheDocument()
  expect(navigation.queryByText('数据不离开你的电脑')).not.toBeInTheDocument()
})
it('previews deduplication before creating a separate result file', async () => {
  const user = userEvent.setup()
  render(<Workbench />)
  await user.click(screen.getByRole('button',{name:'查看合成示例'}))
  await screen.findByText('星际花园')
  await user.click(screen.getByRole('button',{name:'整理数据'}))
  const dialog = screen.getByRole('dialog',{name:'整理数据'})
  await user.click(within(dialog).getByRole('button',{name:'按字段去重'}))
  await user.click(within(dialog).getByRole('button',{name:'预览结果'}))
  expect(await within(dialog).findByText(/移除 1 条重复记录/)).toBeInTheDocument()
  await user.click(within(dialog).getByRole('button',{name:'生成新结果'}))
  expect(await screen.findByRole('heading',{name:'去重结果.csv'})).toBeInTheDocument()
  expect(screen.getByRole('button',{name:/打开 AI 文案/})).toBeInTheDocument()
})
it('filters parsed field visibility with all fields shown by default', async () => {
  const user=userEvent.setup()
  render(<Workbench />)
  fireEvent.change(screen.getByLabelText('选择 CSV、TSV 或 Excel 文件'), {
    target:{files:[new File(['first_key,second_key,other_key\n1,A,X\n2,B,Y'],'columns.csv')]},
  })
  await screen.findByRole('heading',{name:'columns.csv'})
  expect(screen.getAllByRole('columnheader')).toHaveLength(3)
  await user.click(screen.getByRole('button',{name:'筛选'}))
  const picker=within(screen.getByRole('dialog',{name:'筛选'}))
  expect(picker.getByRole('checkbox',{name:'second_key'})).toBeChecked()
  await user.click(picker.getByRole('button',{name:'清空选择'}))
  await user.click(picker.getByRole('checkbox',{name:'second_key'}))
  await user.click(picker.getByRole('button',{name:'完成'}))
  const headers=screen.getAllByRole('columnheader')
  expect(headers).toHaveLength(1)
  expect(headers[0]).toHaveTextContent('second_key')
  expect(screen.getByRole('cell',{name:'A'})).toBeInTheDocument()
  expect(screen.getByRole('cell',{name:'B'})).toBeInTheDocument()

  await user.click(screen.getByRole('button',{name:'筛选'}))
  await user.click(within(screen.getByRole('dialog',{name:'筛选'})).getByRole('button',{name:'全部显示'}))
  await user.click(within(screen.getByRole('dialog',{name:'筛选'})).getByRole('button',{name:'完成'}))
  expect(screen.getAllByRole('columnheader')).toHaveLength(3)
})

it('supports nested JSON filters and comparing exactly two records', async () => {
  const user = userEvent.setup()
  render(<Workbench />)
  await user.click(screen.getByRole('button',{name:'查看合成示例'}))
  await screen.findByText('星际花园')
  await user.click(screen.getByRole('button',{name:'筛选'}))
  await user.click(within(screen.getByRole('dialog',{name:'筛选'})).getByRole('button',{name:'按值筛选'}))
  await user.selectOptions(screen.getByLabelText('筛选字段 1'),'5')
  await user.type(screen.getByLabelText('JSON 路径 1'),'gameType')
  await user.selectOptions(screen.getByLabelText('筛选条件 1'),'equals')
  await user.type(screen.getByLabelText('筛选值 1'),'2')
  expect(screen.queryByText('纸上远行')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button',{name:'行操作'}))
  const checks = screen.getAllByRole('checkbox',{name:/选择记录/})
  await user.click(checks[0]); await user.click(checks[1])
  await user.click(screen.getByRole('button',{name:'对比 2 条记录'}))
  expect(screen.getByRole('dialog',{name:'记录对比'})).toHaveTextContent('不同')
})
