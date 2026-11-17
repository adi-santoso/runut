import { Route, Routes } from 'react-router'
import { Layout } from './components/Layout'
import { Home } from './pages/Home'
import { Soon } from './pages/Soon'
import { Todo } from './pages/Todo'
import { Decisions } from './pages/Decisions'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="timeline" element={<Soon title="Timeline" stage="M3" />} />
        <Route path="pr" element={<Soon title="Review PR" stage="M2–M3" />} />
        <Route path="keputusan" element={<Decisions />} />
        <Route path="todo" element={<Todo />} />
        <Route path="laporan" element={<Soon title="Laporan" stage="M4" />} />
        <Route path="pengaturan" element={<Soon title="Pengaturan" stage="M3" />} />
        <Route path="*" element={<Soon title="Halaman tidak ada" />} />
      </Route>
    </Routes>
  )
}
