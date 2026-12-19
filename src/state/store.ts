import { create } from 'zustand'
import { initialNet, cloneNet } from '../sim/topology.ts'
import { renewLease, clearRuntime } from '../sim/engine.ts'
import { RT, editTables } from './tables.ts'
import type { Net, PacketKind, Trip } from '../sim/types.ts'
import { MISSIONS, type MissionFlags } from '../sim/missions.ts'
import { restoreNormal } from '../sim/scenarios.ts'
import { load, save } from '../lib/persist.ts'
import { loadProgress, saveProgress, withAnswer, withDone, emptyProgress, type Progress } from '../practice/progress.ts'
import type { AskQ, AskResult } from '../practice/types.ts'
import { ITEMS } from '../practice/catalog.ts'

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
  /** Kurangi gerakan: kamera berpindah langsung dan animasi hiasan berhenti. */
  calm: boolean
  followPacket: boolean
  speed: number
  hideHelp: boolean
  tipDismissed: boolean
  /** Mode prediksi: paket berhenti di titik penting dan bertanya dulu. */
  predict: boolean
  /** Versi preferensi, untuk memperbarui nilai bawaan lama. */
  v?: number
}

const DEFAULT_PREFS: Prefs = {
  labels: true,
  links: true,
  ambient: true,
  vlanColors: true,
  mode2d: false,
  quality: 'auto',
  sound: false,
  calm: false,
  followPacket: true,
  speed: 1,
  hideHelp: false,
  tipDismissed: false,
  predict: true,
  v: 3,
}

function loadPrefs(): Prefs {
  const saved = load<Partial<Prefs>>('preferensi', {})
  const p = { ...DEFAULT_PREFS, ...saved }
  if ((saved.v ?? 1) < 2) {
    // Versi 2: kamera mengikuti paket secara bawaan.
    p.followPacket = true
    p.v = 2
  }
  if ((p.v ?? 1) < 3) {
    // Versi 3: mode prediksi menyala secara bawaan.
    p.predict = true
    p.v = 3
  }
  return p
}

export interface LogState {
  trip: Trip | null
  /** Jumlah langkah (gabungan semua leg) yang sudah tampil. */
  shown: number
  /** Jumlah segmen yang sudah selesai dianimasikan. */
  seg: number
  /** Dihentikan pengguna sebelum sampai. */
  stopped: boolean
  /** Langkah yang sedang menunggu jawaban pertanyaan prediksi. */
  ask: number | null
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

export interface PracticeState {
  active: string | null
  /** Poin dan jumlah soal di latihan yang sedang berjalan. */
  pts: number
  qs: number
  justDone: string | null
  /** Saat diagnosis belum dijawab, tanda peringatan di peta disembunyikan agar penyebabnya tidak langsung terlihat. */
  hideIssues?: boolean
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
  tablesOpen: boolean
  form: { src: string; dst: string; kind: PacketKind }
  log: LogState
  missions: MissionState
  practice: PracticeState
  progress: Progress
  /** Kartu konsep yang dibuka saat panel kartu konsep tampil. */
  conceptOpen: string | null
  tour: TourState
  toasts: Toast[]
  build: { connectFrom: string | null; mode: 'move' | 'connect' }
  effQuality: 'low' | 'mid' | 'high'
  isMobile: boolean
  /** Layar sempit (di bawah 1200 px): panel kiri dan kanan tidak tampil bersamaan. */
  isNarrow: boolean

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
  setPractice: (p: Partial<PracticeState>) => void
  recordAnswer: (q: AskQ, r: AskResult) => void
  completeItem: (id: string, pts?: number, of?: number) => void
  practiceTrip: (t: Trip) => void
  resetProgress: () => void
  setTour: (t: Partial<TourState>) => void
  setBuild: (b: Partial<AppState['build']>) => void
  set: (p: Partial<AppState>) => void
}

/** Perbarui topologi tersimpan dari versi lama: MAC antarmuka router mengikuti topologi awal terbaru. */
function migrateNet(n: Net): Net {
  const fresh = initialNet()
  for (const d of Object.values(n.devices)) {
    const f = fresh.devices[d.id]
    if (!f || d.type !== 'router' || !d.ifaces || !f.ifaces) continue
    for (const i of d.ifaces) {
      const fi = f.ifaces.find((x) => x.id === i.id)
      if (fi) i.mac = fi.mac
    }
  }
  n.lastLeases ||= {}
  return n
}

const savedBase = load<Net | null>('topologi', null)
const startBase = savedBase && savedBase.devices && savedBase.links ? migrateNet(savedBase) : initialNet()

export { RT }

const EMPTY_LOG: LogState = { trip: null, shown: 0, seg: 0, stopped: false, ask: null, running: false, paused: false, selectedStep: null }
let toastId = 1

export const useApp = create<AppState>((set, get) => ({
  net: cloneNet(startBase),
  base: startBase,
  rev: 0,
  prefs: loadPrefs(),
  selected: null,
  hovered: null,
  focus: null,
  tapped: null,
  panel: null,
  listOpen: false,
  settingsOpen: false,
  helpOpen: false,
  aboutOpen: false,
  tablesOpen: false,
  form: { src: 'pc1', dst: 'srv', kind: 'ping' },
  log: EMPTY_LOG,
  missions: { done: load<Record<string, boolean>>('misi', {}), active: null, hint: 0, flags: {}, justDone: null },
  tour: { active: false, index: 0, paused: false },
  practice: { active: null, pts: 0, qs: 0, justDone: null },
  progress: loadProgress(),
  conceptOpen: null,
  toasts: [],
  build: { connectFrom: null, mode: 'move' },
  effQuality: 'mid',
  isMobile: typeof window !== 'undefined' ? window.matchMedia('(max-width: 760px)').matches : false,
  isNarrow: typeof window !== 'undefined' ? window.matchMedia('(max-width: 1199px)').matches : false,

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
  // Di layar sempit, membuka panel alat menutup panel detail perangkat.
  openPanel: (p) => set((s) => ({ panel: s.panel === p ? null : p, selected: s.isNarrow && s.panel !== p && p !== 'tour' ? null : s.selected })),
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
    editTables(clearRuntime)
    set((s) => ({ base: fresh, net: cloneNet(fresh), rev: s.rev + 1, selected: null }))
  },
  replaceBase: (n) => {
    save('topologi', n)
    editTables(clearRuntime)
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
    editTables((rt) => {
      rt.arp = {}
    })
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
      get().completeItem(m.id)
      get().toast(`Misi selesai: ${m.title}`, 'ok')
    } else {
      set({ missions: { ...missions, flags } })
    }
  },
  setMission: (m) => set((s) => ({ missions: { ...s.missions, ...m } })),
  setPractice: (p) => set((s) => ({ practice: { ...s.practice, ...p } })),
  recordAnswer: (q, r) => {
    const progress = withAnswer(get().progress, q, r)
    saveProgress(progress)
    const pr = get().practice
    set({ progress, practice: pr.active && !r.skipped ? { ...pr, pts: pr.pts + r.points, qs: pr.qs + 1 } : pr })
  },
  completeItem: (id, pts, of) => {
    const item = ITEMS.find((x) => x.id === id)
    let progress = withDone(get().progress, id, pts, of)
    if (item) progress = { ...progress, tried: { ...progress.tried, [item.level]: true } }
    saveProgress(progress)
    set((s) => ({ progress, practice: s.practice.active === id ? { ...s.practice, justDone: id } : s.practice }))
  },
  practiceTrip: (t) => {
    const pr = get().practice
    const item = ITEMS.find((x) => x.id === pr.active)
    if (!item || item.kind !== 'predict' || !item.trip) return
    if (t.src !== item.trip.src || t.dst !== item.trip.dst || t.kind !== item.trip.kind) return
    get().completeItem(item.id, pr.pts, pr.qs)
    get().toast(`Latihan selesai: ${item.title}`, 'ok')
  },
  resetProgress: () => {
    saveProgress(emptyProgress())
    save('misi', {})
    save('kuis-terbaik', null)
    set((s) => ({ progress: emptyProgress(), missions: { ...s.missions, done: {} }, practice: { active: null, pts: 0, qs: 0, justDone: null } }))
  },
  setTour: (t) => set((s) => ({ tour: { ...s.tour, ...t } })),
  setBuild: (b) => set((s) => ({ build: { ...s.build, ...b } })),
  set: (p) => set(p),
}))

export const getNet = () => useApp.getState().net
