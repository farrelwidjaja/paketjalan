import { Component, Suspense, lazy, useEffect, useState, type ReactNode } from 'react'
import { useApp } from './state/store.ts'
import { startPlayer } from './anim/player.ts'
import { View2D } from './view2d/View2D.tsx'
import { Labels } from './ui/Labels.tsx'
import { TopBar, ViewControls, Dock, TapChip, Toasts, Tip, FollowChip, PredictChip } from './ui/Chrome.tsx'
import { DevicePanel } from './ui/DevicePanel.tsx'
import { SendPanel } from './ui/SendPanel.tsx'
import { FaultPanel, QuizPanel, ConceptPanel } from './ui/ToolPanels.tsx'
import { PracticePanel } from './ui/PracticePanel.tsx'
import { TourCard, BuildPanel } from './ui/TourAndBuild.tsx'
import { SettingsModal, HelpModal, AboutModal, DeviceListModal, TablesModal } from './ui/Modals.tsx'
import { cmd } from './lib/bus.ts'

const Scene3D = lazy(() => import('./three/Scene3D.tsx'))

function hasWebGL() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

class Guard extends Component<{ children: ReactNode; onFail: () => void }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  componentDidCatch() {
    this.props.onFail()
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

export default function App() {
  const [webgl, setWebgl] = useState(() => hasWebGL())
  const mode2d = useApp((s) => s.prefs.mode2d)
  const panel = useApp((s) => s.panel)
  const selected = useApp((s) => s.selected)
  const mobile = useApp((s) => s.isMobile)
  const settingsOpen = useApp((s) => s.settingsOpen)
  const helpOpen = useApp((s) => s.helpOpen)
  const aboutOpen = useApp((s) => s.aboutOpen)
  const listOpen = useApp((s) => s.listOpen)
  const tablesOpen = useApp((s) => s.tablesOpen)
  const use3d = webgl && !mode2d
  const calm = useApp((s) => s.prefs.calm)

  useEffect(() => {
    if (calm) document.documentElement.dataset.calm = '1'
    else delete document.documentElement.dataset.calm
  }, [calm])

  // Setelah paket yang diikuti kamera selesai, tampilkan lagi seluruh jaringan
  // supaya hasilnya bisa dibaca bersama peta yang utuh.
  useEffect(() => {
    let t = 0
    const unsub = useApp.subscribe((s, p) => {
      if (!p.log.running || s.log.running || !s.prefs.followPacket) return
      clearTimeout(t)
      t = window.setTimeout(() => {
        const st = useApp.getState()
        if (st.log.running || st.selected || st.focus || st.panel === 'tour') return
        cmd({ type: 'reset' })
      }, 700)
    })
    return () => {
      clearTimeout(t)
      unsub()
    }
  }, [])

  useEffect(() => {
    startPlayer()
    const st = useApp.getState()
    if (!st.prefs.hideHelp) st.set({ helpOpen: true })
    if (!webgl) st.toast('Browser ini belum mendukung tampilan 3D (WebGL), jadi PaketJalan memakai tampilan 2D.', 'info')
    const mq = window.matchMedia('(max-width: 760px)')
    const nq = window.matchMedia('(max-width: 1199px)')
    const onMq = () => useApp.getState().set({ isMobile: mq.matches, isNarrow: nq.matches })
    mq.addEventListener('change', onMq)
    nq.addEventListener('change', onMq)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const s = useApp.getState()
      if (s.helpOpen) s.set({ helpOpen: false })
      else if (s.tablesOpen) s.set({ tablesOpen: false })
      else if (s.settingsOpen) s.set({ settingsOpen: false })
      else if (s.aboutOpen) s.set({ aboutOpen: false })
      else if (s.listOpen) s.set({ listOpen: false })
      else if (s.selected) {
        s.select(null)
        cmd({ type: 'stopFollow' })
      } else if (s.tour.active) {
        s.setTour({ active: false })
        s.set({ panel: null })
      } else if (s.panel) s.set({ panel: null })
      else if (s.tapped) s.setTapped(null)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      mq.removeEventListener('change', onMq)
      nq.removeEventListener('change', onMq)
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const narrow = useApp((s) => s.isNarrow)
  // Di HP dan layar sempit hanya satu panel yang tampil supaya peta tidak terjepit:
  // detail perangkat lebih dulu, panel alat kembali setelah detail ditutup.
  const showTool = panel && panel !== 'tour' && !((mobile || narrow) && selected)
  return (
    <div className={`app${selected ? ' has-right' : ''}${showTool ? ' has-left' : ''}${mobile ? ' is-mobile' : ''}`}>
      <main className="stage" aria-label="Simulasi jaringan">
        {use3d ? (
          <Guard
            onFail={() => {
              setWebgl(false)
              useApp.getState().toast('Tampilan 3D gagal dimuat, jadi PaketJalan memakai tampilan 2D.', 'warn')
            }}
          >
            <Suspense fallback={helpOpen ? null : <div className="loading">Menyiapkan tampilan 3D…</div>}>
              <Scene3D />
            </Suspense>
          </Guard>
        ) : (
          <View2D />
        )}
        <Labels />
      </main>
      <TopBar />
      <ViewControls webgl={webgl} />
      <Tip />
      {showTool && panel === 'send' && <SendPanel />}
      {showTool && panel === 'faults' && <FaultPanel />}
      {showTool && panel === 'missions' && <PracticePanel />}
      {showTool && panel === 'quiz' && <QuizPanel />}
      {showTool && panel === 'concepts' && <ConceptPanel />}
      {showTool && panel === 'build' && <BuildPanel />}
      {panel === 'tour' && !(mobile && selected) && <TourCard />}
      <DevicePanel />
      <TapChip />
      <FollowChip />
      <PredictChip />
      <Dock />
      <Toasts />
      {settingsOpen && <SettingsModal webgl={webgl} />}
      {helpOpen && <HelpModal />}
      {aboutOpen && <AboutModal />}
      {listOpen && <DeviceListModal />}
      {tablesOpen && <TablesModal />}
    </div>
  )
}
