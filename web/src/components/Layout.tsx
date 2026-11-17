import { useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import {
  CheckSquare, Clock, FileText, GitPullRequest, Lightbulb, LayoutDashboard, Monitor, Moon, Plus, Settings, Sun,
} from 'lucide-react'
import { api, unwrap } from '@/api/client'
import { useCapture } from './capture'
import { SyncStatus } from './SyncStatus'
import { setTheme, type ThemeChoice } from '@/lib'

const nav = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/timeline', label: 'Timeline', icon: Clock },
  { to: '/pr', label: 'Review PR', icon: GitPullRequest },
  { to: '/keputusan', label: 'Keputusan Teknis', icon: Lightbulb },
  { to: '/todo', label: 'Todo', icon: CheckSquare },
  { to: '/laporan', label: 'Laporan', icon: FileText },
]

export function Layout() {
  const { openQuick } = useCapture()
  const health = useQuery({
    queryKey: ['health'],
    queryFn: () => unwrap(api.GET('/healthz')),
    refetchInterval: 60_000,
  })
  return (
    <div className="mx-auto flex min-h-screen max-w-[1440px]">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line px-3 py-5 lg:flex">
        <div className="mb-6 flex items-center gap-2.5 px-2">
          <div className="grid h-8 w-8 place-items-center rounded-xl bg-accent text-sm font-bold text-accent-ink">c</div>
          <div>
            <div className="text-[15px] font-semibold leading-tight">catatanku</div>
            <div className="text-[11px] text-faint">log kerja tech lead</div>
          </div>
        </div>
        <button
          onClick={openQuick}
          className="mb-4 flex items-center justify-between rounded-xl bg-accent px-3 py-2.5 text-sm font-medium text-accent-ink hover:opacity-90"
        >
          <span className="flex items-center gap-2"><Plus className="h-4 w-4" /> Catat</span>
          <kbd className="rounded bg-white/20 px-1.5 text-[11px]">⌘K</kbd>
        </button>
        <nav className="space-y-0.5 text-sm">
          {nav.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-lg px-2.5 py-2 ${
                  isActive ? 'bg-accent/10 font-medium text-accent' : 'text-muted hover:bg-sunken hover:text-ink'
                }`
              }
            >
              <Icon className="h-4 w-4" />
              {label}
            </NavLink>
          ))}
          <div className="px-2.5 pb-1 pt-5 text-[11px] font-semibold uppercase tracking-wider text-faint">Pengaturan</div>
          <NavLink
            to="/pengaturan"
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-lg px-2.5 py-2 ${isActive ? 'bg-accent/10 font-medium text-accent' : 'text-muted hover:bg-sunken hover:text-ink'}`
            }
          >
            <Settings className="h-4 w-4" />
            Sprint, project &amp; kategori
          </NavLink>
        </nav>
        <div className="mt-auto space-y-3">
          <ThemeSwitch />
          <SyncStatus />
          <div className="rounded-xl border border-line bg-sunken/60 p-3 text-xs">
            <div className="flex items-center gap-2 font-medium">
              <span className={`h-2 w-2 rounded-full ${health.data?.database === 'ok' ? 'bg-ok' : 'bg-bad'}`} />
              {health.isError ? 'Server tidak menjawab' : health.data?.database === 'ok' ? 'Server & database aktif' : 'Memeriksa…'}
            </div>
            <div className="mt-1 text-faint">versi {health.data?.version ?? '–'} · backup harian 03:00</div>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <Outlet />
      </main>
      <button
        onClick={openQuick}
        className="fixed bottom-5 right-5 grid h-12 w-12 place-items-center rounded-full bg-accent text-accent-ink shadow-lg lg:hidden"
        aria-label="Catat"
      >
        <Plus className="h-5 w-5" />
      </button>
    </div>
  )
}

function ThemeSwitch() {
  const [theme, setThemeState] = useState<ThemeChoice>(
    () => (document.documentElement.dataset.theme as ThemeChoice) || 'system',
  )
  useEffect(() => setTheme(theme), [theme])
  const opts: { v: ThemeChoice; icon: typeof Sun; label: string }[] = [
    { v: 'system', icon: Monitor, label: 'Ikuti sistem' },
    { v: 'light', icon: Sun, label: 'Luminous (terang)' },
    { v: 'dark', icon: Moon, label: 'Aurora (gelap)' },
  ]
  return (
    <div className="flex rounded-lg border border-line bg-surface p-0.5" role="radiogroup" aria-label="Tema">
      {opts.map(({ v, icon: Icon, label }) => (
        <button
          key={v}
          role="radio"
          aria-checked={theme === v}
          title={label}
          onClick={() => setThemeState(v)}
          className={`flex flex-1 justify-center rounded-md py-1.5 ${theme === v ? 'bg-sunken text-ink' : 'text-faint hover:text-ink'}`}
        >
          <Icon className="h-4 w-4" />
        </button>
      ))}
    </div>
  )
}
