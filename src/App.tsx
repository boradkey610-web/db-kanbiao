import { Routes, Route } from 'react-router'
import Workbench from '@/pages/Workbench'
import type { Dataset } from './core/types'

function App({ initialDataset }: { initialDataset?: Dataset }) {
  return (
    <Routes>
      <Route path="*" element={<Workbench initialDataset={initialDataset} />} />
    </Routes>
  )
}

export default App
