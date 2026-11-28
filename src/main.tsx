import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import App from './App'
import type { Dataset } from './core/types'
import { runJob } from './lib/run-job'
import './index.css'
import './styles.css'

async function start() {
  let initialDataset: Dataset | undefined
  if (import.meta.env.DEV && import.meta.env.CSV_LENS_DEV_PRELOAD) {
    try {
      const response = await fetch('/__csv_lens_dev_fixture')
      const filename = response.headers.get('X-CSV-Lens-Filename')
      if (!response.ok || !filename) throw new Error('默认 CSV 文件不可读取')

      const name = decodeURIComponent(filename)
      const file = new File([await response.blob()], name)
      initialDataset = await runJob<Dataset>({ type: 'parse', file, encoding: 'utf-8', delimiter: '' })
    } catch (error) {
      console.warn('本地预览默认数据加载失败', error)
    }
  }

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter>
        <App initialDataset={initialDataset} />
      </BrowserRouter>
    </StrictMode>,
  )
}

void start()
