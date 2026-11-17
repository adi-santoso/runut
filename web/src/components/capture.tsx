import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Activity, ActivityInput, Decision } from '@/api/client'
import { ActivityForm } from './ActivityForm'
import { DecisionForm } from './DecisionForm'
import { QuickCapture } from './QuickCapture'

type State =
  | { kind: 'none' }
  | { kind: 'quick' }
  | { kind: 'activity'; initial?: Partial<ActivityInput>; editing?: Activity }
  | { kind: 'decision'; editing?: Decision }

type Ctx = {
  openQuick: () => void
  openActivity: (opts?: { initial?: Partial<ActivityInput>; editing?: Activity }) => void
  openDecision: (editing?: Decision) => void
}

const CaptureContext = createContext<Ctx | null>(null)

/** Satu tempat untuk semua dialog pencatatan, bisa dibuka dari halaman mana pun (⌘K untuk catat cepat). */
export function CaptureProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ kind: 'none' })
  const close = useCallback(() => setState({ kind: 'none' }), [])
  const ctx: Ctx = {
    openQuick: () => setState({ kind: 'quick' }),
    openActivity: (opts) => setState({ kind: 'activity', ...opts }),
    openDecision: (editing) => setState({ kind: 'decision', editing }),
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setState({ kind: 'quick' })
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
        onClose={close}
        onFullForm={(initial) => setState({ kind: 'activity', initial })}
      />
      <ActivityForm
        open={state.kind === 'activity'}
        onClose={close}
        initial={state.kind === 'activity' ? state.initial : undefined}
        editing={state.kind === 'activity' ? state.editing : undefined}
      />
      <DecisionForm open={state.kind === 'decision'} onClose={close} editing={state.kind === 'decision' ? state.editing : undefined} />
    </CaptureContext.Provider>
  )
}

export function useCapture() {
  const c = useContext(CaptureContext)
  if (!c) throw new Error('useCapture di luar CaptureProvider')
  return c
}
