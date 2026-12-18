import { create } from 'zustand'
import { initialNet, cloneNet } from '../sim/topology.ts'
import { newRuntime, renewLease } from '../sim/engine.ts'
import type { Net, PacketKind, Trip } from '../sim/types.ts'
import { MISSIONS, type MissionFlags } from '../sim/missions.ts'
import { restoreNormal } from '../sim/scenarios.ts'
import { load, save } from '../lib/persist.ts'

export type Quality = 'auto' | 'low' | 'mid' | 'high'
export type ToolPanel = 'send' | 'faults' | 'missions' | 'tour' | 'quiz' | 'concepts' | 'build' | null

export interface Prefs {
  labels: boolean
  links: boolean
  ambient: boolean
  vlanColors: boolean
  mode2d: boolean
  quality: Quality
  sound: boolean
  followPacket: boolean
  speed: number
  hideHelp: boolean
  tipDismissed: boolean
}

const DEFAULT_PREFS: Prefs = {
  labels: true,
  links: true,
  ambient: true,
  vlanColors: true,
  mode2d: false,
  quality: 'auto',
  sound: false,
  followPacket: false,
  speed: 1,
  hideHelp: false,
  tipDismissed: false,
}

export interface LogState {
  trip: Trip | null
  /** Jumlah langkah (gabungan semua leg) yang sudah tampil. */
  shown: number
  running: boolean
  paused: boolean
  /** Hasil kirim banyak paket. */
  burst?: { total: number; ok: number; fail: number }
  selectedStep: number | null
}

interface MissionState {
  done: Record<string, boolean>
  active: string | null
  hint: number
  flags: MissionFlags
  justDone: string | null
}

interface TourState {
  active: boolean
  index: number
  paused: boolean
}

export interface Toast {
  id: number
  text: string
  tone: 'ok' | 'warn' | 'info'
}

interface AppState {
  net: Net
  base: Net
  rev: number
  prefs: Prefs
  selected: string | null
  hovered: string | null
  /** Sorotan sementara dari log/kartu konsep. */
  focus: { device?: string; link?: string } | null
  /** HP: ketukan pertama menyorot, ketukan kedua membuka. */
  tapped: string | null
  panel: ToolPanel
  listOpen: boolean
  settingsOpen: boolean
  helpOpen: boolean
  aboutOpen: boolean
  form: { src: string; dst: string; kind: PacketKind }
  log: LogState
  missions: MissionState
  tour: TourState
  toasts: Toast[]
  build: { connectFrom: string | null; mode: 'move' | 'connect' }
  effQuality: 'low' | 'mid' | 'high'
  isMobile: boolean

  bump: () => void
  setPref: <K extends keyof Prefs>(k: K, v: Prefs[K]) => void
  select: (id: string | null) => void
  setHovered: (id: string | null) => void
  setFocus: (f: AppState['focus']) => void
  setTapped: (id: string | null) => void
  openPanel: (p: ToolPanel) => void
  setForm: (f: Partial<AppState['form']>) => void
  setLog: (l: Partial<LogState>) => void
  mutate: (fn: (n: Net) => void, opts?: { base?: boolean }) => void
  restoreAll: () => void
  resetTopology: () => void
  replaceBase: (n: Net) => void
  toast: (text: string, tone?: Toast['tone']) => void
  dropToast: (id: number) => void
  startMission: (id: string) => void
  stopMission: () => void
  missionTrip: (t: Trip) => void
  setMission: (m: Partial<MissionState>) => void
  setTour: (t: Partial<TourState>) => void
  setBuild: (b: Partial<AppState['build']>) => void
  set: (p: Partial<AppState>) => void
}

const savedBase = load<Net | null>('topologi', null)
const startBase = savedBase && savedBase.devices && savedBase.links ? savedBase : initialNet()

export const RT = newRuntime()

const EMPTY_LOG: LogState = { trip: null, shown: 0, running: false, paused: false, selectedStep: null }
let toastId = 1

export const useApp = create<AppState>((set, get) => ({
  net: cloneNet(startBase),
  base: startBase,
  rev: 0,
  prefs: { ...DEFAULT_PREFS, ...load<Partial<Prefs>>('preferensi', {}) },
  selected: null,
  hovered: null,
  focus: null,
  tapped: null,
  panel: null,
  listOpen: false,
  settingsOpen: false,
  helpOpen: false,
  aboutOpen: false,
  form: { src: 'pc1', dst: 'srv', kind: 'ping' },
  log: EMPTY_LOG,
  missions: { done: load<Record<string, boolean>>('misi', {}), active: null, hint: 0, flags: {}, justDone: null },
  tour: { active: false, index: 0, paused: false },
  toasts: [],
  build: { connectFrom: null, mode: 'move' },
  effQuality: 'mid',
  isMobile: typeof window !== 'undefined' ? window.matchMedia('(max-width: 760px)').matches : false,

  bump: () => set((s) => ({ rev: s.rev + 1 })),
  setPref: (k, v) => {
    const prefs = { ...get().prefs, [k]: v }
    save('preferensi', prefs)
    set({ prefs })
  },
  select: (id) => {
    set({ selected: id, tapped: null })
    if (id === 'r1') set((s) => ({ missions: { ...s.missions, flags: { ...s.missions.flags, openedR1: true } } }))
  },
  setHovered: (id) => set({ hovered: id }),
  setFocus: (f) => set({ focus: f }),
  setTapped: (id) => set({ tapped: id }),
  openPanel: (p) => set((s) => ({ panel: s.panel === p ? null : p })),
  setForm: (f) => set((s) => ({ form: { ...s.form, ...f } })),
  setLog: (l) => set((s) => ({ log: { ...s.log, ...l } })),
  mutate: (fn, opts) => {
    const net = get().net
    fn(net)
    if (opts?.base) {
      const base = get().base
      fn(base)
      save('topologi', base)
    }
    set((s) => ({ rev: s.rev + 1 }))
  },
  restoreAll: () => {
    const { net, base } = get()
    restoreNormal(net, base)
    set((s) => ({ rev: s.rev + 1, log: s.log.running ? s.log : EMPTY_LOG }))
  },
  resetTopology: () => {
    const fresh = initialNet()
    save('topologi', null)
    RT.mac = {}
    RT.arp = {}
    RT.nat = []
    set((s) => ({ base: fresh, net: cloneNet(fresh), rev: s.rev + 1, selected: null }))
  },
  replaceBase: (n) => {
    save('topologi', n)
    RT.mac = {}
    RT.arp = {}
    RT.nat = []
    const net = cloneNet(n)
    for (const id of Object.keys(net.devices)) if (net.devices[id].ipMode === 'dhcp') renewLease(net, id)
    set((s) => ({ base: n, net, rev: s.rev + 1, selected: null }))
  },
  toast: (text, tone = 'info') => {
    const id = toastId++
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, tone }] }))
    setTimeout(() => get().dropToast(id), 5200)
  },
  dropToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  startMission: (id) => {
    const m = MISSIONS.find((x) => x.id === id)
    if (!m) return
    const { net, base } = get()
    restoreNormal(net, base)
    RT.arp = {}
    m.start?.(net)
    set((s) => ({
      rev: s.rev + 1,
      log: s.log.running ? s.log : EMPTY_LOG,
      missions: { ...s.missions, active: id, hint: 0, flags: {}, justDone: null },
      form: m.suggest ? { ...s.form, ...m.suggest } : s.form,
    }))
  },
  stopMission: () => set((s) => ({ missions: { ...s.missions, active: null, hint: 0, flags: {} } })),
  missionTrip: (t) => {
    const { missions, net } = get()
    if (!missions.active) return
    const m = MISSIONS.find((x) => x.id === missions.active)
    if (!m?.checkTrip) return
    const flags = { ...missions.flags }
    const done = m.checkTrip(t, net, flags)
    if (done) {
      const all = { ...missions.done, [m.id]: true }
      save('misi', all)
      set({ missions: { ...missions, done: all, flags, justDone: m.id } })
      get().toast(`Misi selesai: ${m.title}`, 'ok')
    } else {
      set({ missions: { ...missions, flags } })
    }
  },
  setMission: (m) => set((s) => ({ missions: { ...s.missions, ...m } })),
  setTour: (t) => set((s) => ({ tour: { ...s.tour, ...t } })),
  setBuild: (b) => set((s) => ({ build: { ...s.build, ...b } })),
  set: (p) => set(p),
}))

export const getNet = () => useApp.getState().net
