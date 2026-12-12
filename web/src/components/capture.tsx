import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { api, unwrap, type Activity, type ActivityInput, type Decision } from '@/api/client'
import { ActivityForm } from './ActivityForm'
import { DecisionForm } from './DecisionForm'
import { PrDetail } from './PrDetail'
import { QuickCapture, type PaletteMode } from './QuickCapture'
import type { SearchSelection } from './SearchPanel'

type State =
  | { kind: 'none' }
  | { kind: 'quick'; mode: PaletteMode }
  | { kind: 'activity'; initial?: Partial<ActivityInput>; editing?: Activity }
  | { kind: 'decision'; editing?: Decision }

type Ctx = {
  openQuick: (mode?: PaletteMode) => void
  openPr: (id: number) => void
  openActivity: (opts?: { initial?: Partial<ActivityInput>; editing?: Activity }) => void
  openDecision: (editing?: Decision) => void
}

const CaptureContext = createContext<Ctx | null>(null)

/** Satu tempat untuk semua dialog pencatatan, bisa dibuka dari halaman mana pun (⌘K untuk catat cepat). */
export function CaptureProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate()
  const [state, setState] = useState<State>({ kind: 'none' })
  const [prId, setPrId] = useState<number | null>(null)
  const close = useCallback(() => setState({ kind: 'none' }), [])
  const openResult = async (r: SearchSelection) => {
    if (r.kind === 'pull_request') {
      close()
      setPrId(r.id)
    } else if (r.kind === 'activity') {
      const a = await unwrap(api.GET('/activities/{id}', { params: { path: { id: r.id } } }))
      setState({ kind: 'activity', editing: a })
    } else if (r.kind === 'note') {
      close()
      navigate('/catatan/' + r.id, { state: r.focusTitle ? { focusNoteTitle: true } : undefined })
    } else {
      const d = await unwrap(api.GET('/decisions/{id}', { params: { path: { id: r.id } } }))
      setState({ kind: 'decision', editing: d })
    }
  }
  const ctx: Ctx = {
    openQuick: (mode = 'catat') => setState({ kind: 'quick', mode }),
    openPr: (id) => setPrId(id),
    openActivity: (opts) => setState({ kind: 'activity', ...opts }),
    openDecision: (editing) => setState({ kind: 'decision', editing }),
  }
  // Dari notifikasi pengingat sore: /?catat=1 langsung membuka catat cepat.
  useEffect(() => {
    const u = new URL(window.location.href)
    if (u.searchParams.get('catat') === '1') {
      u.searchParams.delete('catat')
      window.history.replaceState(null, '', u.pathname + u.search)
      setState({ kind: 'quick', mode: 'catat' })
    }
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return
      if (e.key.toLowerCase() === 'k') {
        if (e.defaultPrevented || (e.target instanceof Element && e.target.closest('[data-note-editor]'))) return
        e.preventDefault()
        setState({ kind: 'quick', mode: 'catat' })
      } else if (e.key === '/') {
        e.preventDefault()
        setState({ kind: 'quick', mode: 'cari' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <CaptureContext.Provider value={ctx}>
      {children}
      <QuickCapture
        open={state.kind === 'quick'}
        mode={state.kind === 'quick' ? state.mode : 'catat'}
        onMode={(mode) => setState({ kind: 'quick', mode })}
        onOpenResult={openResult}
        onClose={close}
        onFullForm={(initial) => setState({ kind: 'activity', initial })}
      />
      <ActivityForm
        open={state.kind === 'activity'}
        onClose={close}
        initial={state.kind === 'activity' ? state.initial : undefined}
        editing={state.kind === 'activity' ? state.editing : undefined}
      />
      <PrDetail id={prId} onClose={() => setPrId(null)} />
      <DecisionForm open={state.kind === 'decision'} onClose={close} editing={state.kind === 'decision' ? state.editing : undefined} />
    </CaptureContext.Provider>
  )
}

export function useCapture() {
  const c = useContext(CaptureContext)
  if (!c) throw new Error('useCapture di luar CaptureProvider')
  return c
}
