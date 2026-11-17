import { Route, Routes } from 'react-router'
import { Layout } from './components/Layout'
import { Home } from './pages/Home'
import { Soon } from './pages/Soon'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="timeline" element={<Soon title="Timeline" stage="M3" />} />
        <Route path="pr" element={<Soon title="Review PR" stage="M2–M3" />} />
        <Route path="keputusan" element={<Soon title="Keputusan Teknis" stage="M2" />} />
        <Route path="todo" element={<Soon title="Todo" stage="M2" />} />
        <Route path="laporan" element={<Soon title="Laporan" stage="M4" />} />
        <Route path="pengaturan" element={<Soon title="Pengaturan" stage="M2" />} />
        <Route path="*" element={<Soon title="Halaman tidak ada" />} />
      </Route>
    </Routes>
  )
}
