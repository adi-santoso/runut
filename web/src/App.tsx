import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router'
import { Layout } from './components/Layout'
import { Home } from './pages/Home'
import { Soon } from './pages/Soon'
import { Todo } from './pages/Todo'
import { Decisions } from './pages/Decisions'
import { Timeline } from './pages/Timeline'
import { PullRequests } from './pages/PullRequests'
import { Settings } from './pages/Settings'
import { Trash } from './pages/Trash'
import { Reports } from './pages/Reports'

const NotesPage = lazy(() => import('./catatan/NotesPage'))

function NotesRoute() {
  return (
    <Suspense fallback={
      <div className="card h-[calc(100dvh-7.25rem)] animate-pulse lg:h-[calc(100dvh-3rem)]" role="status" aria-label="Memuat Catatan" />
    }>
      <NotesPage />
    </Suspense>
  )
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="timeline" element={<Timeline />} />
        <Route path="pr" element={<PullRequests />} />
        <Route path="keputusan" element={<Decisions />} />
        <Route path="catatan/:id?" element={<NotesRoute />} />
        <Route path="todo" element={<Todo />} />
        <Route path="laporan" element={<Reports />} />
        <Route path="pengaturan" element={<Settings />} />
        <Route path="sampah" element={<Trash />} />
        <Route path="*" element={<Soon title="Halaman tidak ada" />} />
      </Route>
    </Routes>
  )
}
