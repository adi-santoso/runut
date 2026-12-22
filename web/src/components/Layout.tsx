import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, NavLink, Outlet } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import {
  CheckSquare, Clock, FileText, GitPullRequest, Lightbulb, LayoutDashboard, Monitor, Moon, NotebookPen,
  PanelLeftClose, PanelLeftOpen, Plus, Search, Settings, Sun, Trash2,
} from 'lucide-react'
import { api, unwrap } from '@/api/client'
import { useFollowUps, usePrQueue } from '@/api/hooks'
import { queueActionCount } from '@/components/PrQueue'
import { useCapture } from './capture'
import { SyncStatus } from './SyncStatus'
import { Segmented } from './Segmented'
import { Button } from './ui'
import { setTheme, type ThemeChoice } from '@/lib'

const nav = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/timeline', label: 'Timeline', icon: Clock },
  { to: '/pr', label: 'Review PR', icon: GitPullRequest, badge: 'pr' },
  { to: '/keputusan', label: 'Keputusan Teknis', icon: Lightbulb },
  { to: '/catatan', label: 'Catatan', icon: NotebookPen },
  { to: '/todo', label: 'Todo', icon: CheckSquare, badge: 'todo' },
  { to: '/laporan', label: 'Laporan', icon: FileText },
] as const

const sidebarKey = 'catatanku.sidebar.collapsed'

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" viewTransition aria-label="Runut" title="Dashboard Runut"
      className="inline-flex shrink-0 items-center gap-2.5 rounded-lg text-[21px] font-bold tracking-[-0.045em] text-ink">
      <img src="/runut.png" width="34" height="34" className="size-7 lg:size-[34px]" alt="" />
      {!compact && <span>Runut</span>}
    </Link>
  )
}

function readSidebarCollapsed() {
  try {
    return localStorage.getItem(sidebarKey) === 'true'
  } catch {
    return false
  }
}

export function Layout() {
  const [collapsed, setCollapsed] = useState(readSidebarCollapsed)
  const toggleLabel = collapsed ? 'Perluas sidebar utama' : 'Ciutkan sidebar utama'
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose
  function toggleSidebar() {
    const apply = () => flushSync(() => setCollapsed((value) => !value))
    if (document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.startViewTransition(apply)
    } else {
      apply()
    }
  }
  useEffect(() => {
    try { localStorage.setItem(sidebarKey, String(collapsed)) } catch { /* Preferensi bersifat opsional. */ }
  }, [collapsed])

  const navCls = ({ isActive }: { isActive: boolean }) =>
    `relative flex items-center rounded-lg ${collapsed ? 'justify-center py-2.5' : 'gap-2.5 px-2.5 py-2'} ${
      isActive ? 'bg-accent/10 font-medium text-accent' : 'text-muted hover:bg-sunken hover:text-ink'
    }`
  const { openQuick } = useCapture()
  const follow = useFollowUps()
  const queue = usePrQueue()
  const prCount = queueActionCount(queue.data?.items)
  useEffect(() => {
    document.title = prCount > 0 ? `(${prCount}) Runut` : 'Runut'
  }, [prCount])
  const badges: Record<string, number> = {
    pr: queueActionCount(queue.data?.items),
    todo: follow.data?.open_todos.length ?? 0,
  }
  const health = useQuery({
    queryKey: ['health'],
    queryFn: () => unwrap(api.GET('/healthz')),
    refetchInterval: 60_000,
  })
  return (
    <div className="mx-auto flex min-h-screen max-w-[1440px]" data-sidebar-collapsed={collapsed}>
      <aside aria-label="Sidebar utama" className={`sticky top-0 hidden h-dvh shrink-0 flex-col overflow-y-auto border-r border-line py-5 lg:flex ${collapsed ? 'w-16 px-2' : 'w-60 px-3'}`}>
        <div className={`flex shrink-0 items-center ${collapsed ? 'mb-3 flex-col gap-2' : 'mb-6 justify-between pl-2'}`}>
          <Brand compact={collapsed} />
          <Button variant="ghost" className="size-9 p-0" onClick={toggleSidebar}
            aria-label={toggleLabel} title={toggleLabel} aria-expanded={!collapsed} aria-controls="primary-nav">
            <ToggleIcon className="size-4 shrink-0" />
          </Button>
        </div>
        <button
          onClick={() => openQuick('catat')}
          aria-label="Catat" title={collapsed ? 'Catat (⌘K)' : undefined}
          className={`mb-2 flex h-10 shrink-0 items-center rounded-xl bg-accent px-3 text-sm font-medium text-accent-ink hover:opacity-90 ${collapsed ? 'justify-center' : 'justify-between'}`}
        >
          <span className="flex items-center gap-2"><Plus className="h-4 w-4" />{!collapsed && 'Catat'}</span>
          {!collapsed && <kbd className="rounded bg-white/20 px-1.5 text-[11px]">⌘K</kbd>}
        </button>
        <button
          onClick={() => openQuick('cari')}
          aria-label="Cari" title={collapsed ? 'Cari (⌘/)' : undefined}
          className={`mb-4 flex h-10 shrink-0 items-center rounded-xl border border-line bg-surface px-3 text-sm text-muted hover:text-ink ${collapsed ? 'justify-center' : 'justify-between'}`}
        >
          <span className="flex items-center gap-2"><Search className="h-4 w-4" />{!collapsed && 'Cari…'}</span>
          {!collapsed && <kbd className="text-[11px] text-faint">⌘/</kbd>}
        </button>
        <nav id="primary-nav" aria-label="Navigasi utama" className="space-y-0.5 text-sm">
          {nav.map((n) => {
            const Icon = n.icon
            const count = 'badge' in n ? badges[n.badge] : 0
            return (
              <NavLink viewTransition key={n.to} to={n.to} end={n.to === '/'} className={navCls}
                title={collapsed ? n.label + (count ? ` (${count})` : '') : undefined}>
                <Icon className="h-4 w-4" />
                <span className={collapsed ? 'sr-only' : 'flex-1'}>{n.label}</span>
                {count > 0 && (collapsed
                  ? <span className="absolute right-1 top-0 min-w-3.5 rounded-full bg-accent px-0.5 text-center text-[10px] leading-3.5 text-accent-ink">{count > 99 ? '99+' : count}</span>
                  : <span className="rounded-full bg-sunken px-1.5 text-[11px] text-muted">{count}</span>)}
              </NavLink>
            )
          })}
          {collapsed ? <hr className="mx-2 my-3 border-line" /> :
            <div className="px-2.5 pb-1 pt-5 text-[11px] font-semibold uppercase tracking-wider text-faint">Pengaturan</div>}
          <NavLink viewTransition to="/pengaturan" className={navCls} title={collapsed ? 'Sprint, project & orang' : undefined}>
            <Settings className="h-4 w-4" />
            <span className={collapsed ? 'sr-only' : undefined}>Sprint, project &amp; orang</span>
          </NavLink>
          <NavLink viewTransition to="/sampah" className={navCls} title={collapsed ? 'Sampah' : undefined}>
            <Trash2 className="h-4 w-4" />
            <span className={collapsed ? 'sr-only' : undefined}>Sampah</span>
          </NavLink>
        </nav>
        <div hidden={collapsed} className="mt-auto space-y-3 pt-4">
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
        <nav className="-mx-4 mb-5 flex items-center gap-1 overflow-x-auto border-b border-line px-4 pb-2 text-sm lg:hidden" aria-label="Menu">
          <Brand compact />
          {[...nav, { to: '/pengaturan', label: 'Pengaturan' }, { to: '/sampah', label: 'Sampah' }].map((n) => (
            <NavLink viewTransition key={n.to} to={n.to} end={n.to === '/'}
              className={({ isActive }) => `shrink-0 rounded-lg px-2.5 py-1.5 ${isActive ? 'bg-accent/10 font-medium text-accent' : 'text-muted'}`}>
              {n.label}
            </NavLink>
          ))}
          <button onClick={() => openQuick('cari')} className="ml-auto shrink-0 rounded-lg px-2.5 py-1.5 text-muted" aria-label="Cari"><Search className="h-4 w-4" /></button>
        </nav>
        <div className="page-vt">
          <Outlet />
        </div>
      </main>
      <button
        onClick={() => openQuick('catat')}
        className="fixed bottom-5 right-5 grid h-12 w-12 place-items-center rounded-full bg-accent text-accent-ink shadow-lg lg:hidden"
        aria-label="Catat"
      >
        <Plus className="h-5 w-5" />
      </button>
    </div>
  )
}

let themeVtId = 0

function ThemeSwitch() {
  const [theme, setThemeState] = useState<ThemeChoice>(
    () => (document.documentElement.dataset.theme as ThemeChoice) || 'system',
  )
  const ref = useRef<HTMLDivElement>(null)
  const opts: { v: ThemeChoice; icon: typeof Sun; label: string }[] = [
    { v: 'system', icon: Monitor, label: 'Ikuti sistem' },
    { v: 'light', icon: Sun, label: 'Luminous (terang)' },
    { v: 'dark', icon: Moon, label: 'Aurora (gelap)' },
  ]
  const choose = (v: ThemeChoice) => {
    if (v === theme) return
    let guard = 0
    const apply = () => {
      clearTimeout(guard)
      flushSync(() => setThemeState(v))
      setTheme(v)
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!document.startViewTransition || reduce) return apply()
    // Tema baru menyebar melingkar dari tombol yang diklik.
    const btn = ref.current?.querySelector<HTMLElement>(`[data-theme-opt="${v}"]`)?.getBoundingClientRect()
    const x = btn ? btn.left + btn.width / 2 : 0
    const y = btn ? btn.top + btn.height / 2 : window.innerHeight
    const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
    const root = document.documentElement
    root.classList.add('theme-vt')
    const vt = document.startViewTransition(apply)
    // Bila browser tidak sedang menggambar (tab/jendela tersembunyi), transisi tertahan: langsung ganti saja.
    guard = window.setTimeout(() => vt.skipTransition(), 400)
    vt.ready
      .then(() =>
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
          { duration: 480, easing: 'cubic-bezier(.2, 0, 0, 1)', pseudoElement: '::view-transition-new(root)' },
        ),
      )
      .catch(() => {})
    const id = ++themeVtId
    vt.finished.finally(() => id === themeVtId && root.classList.remove('theme-vt'))
  }
  return (
    <div ref={ref}>
      <Segmented
        role="radio"
        label="Tema"
        className="flex rounded-lg border border-line bg-surface p-0.5"
        items={opts.map(({ v, icon: Icon, label }) => ({
          value: v,
          title: label,
          label: <Icon className="h-4 w-4" data-theme-opt={v} />,
          className: 'flex-1',
        }))}
        value={theme}
        onChange={choose}
        itemClassName={(on) => `flex justify-center rounded-md py-1.5 ${on ? 'text-ink' : 'text-faint hover:text-ink'}`}
      />
    </div>
  )
}
