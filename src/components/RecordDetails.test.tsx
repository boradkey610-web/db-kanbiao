// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { expect, it, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { ComparePanel } from './RecordDetails'
import { parseTable } from '../core/parse'

afterEach(cleanup)
it('masks nested sensitive JSON keys in comparison until explicitly revealed', () => {
  const data = parseTable('payload\n"{""token"":""sensitive-one"",""id"":9223372036854775807}"\n"{""token"":""sensitive-two""}"')
  render(<ComparePanel data={data} rows={data.rows} onClose={()=>{}}/>)
  expect(screen.getByRole('dialog')).not.toHaveTextContent('sensitive-one')
  expect(screen.getByRole('dialog')).toHaveTextContent('9223372036854775807')
  fireEvent.click(screen.getByLabelText('显示敏感字段'))
  expect(screen.getByRole('dialog')).toHaveTextContent('sensitive-one')
})
