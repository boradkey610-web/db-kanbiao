import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('excludes the whole application from host platform automatic screenshots', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url),'utf8')
  expect(html).toMatch(/<div\s+id="root"\s+data-fc-screenshot-ignore(?:="")?>/)
})
