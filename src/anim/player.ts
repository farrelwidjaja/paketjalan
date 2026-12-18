import { planTrip, applyLearn, isEndHost } from '../sim/engine.ts'
import type { Header, Leg, PacketKind, Step, Trip } from '../sim/types.ts'
import { useApp, RT } from '../state/store.ts'
import { PACKET_COLOR, PACKET_NAME } from '../lib/colors.ts'
import { sfx } from '../lib/sound.ts'

/** Satu titik cahaya paket yang sedang bergerak di sebuah link. */
export interface Visual {
  link: string
  from: string
  to: string
  t: number
  color: string
  alpha: number
  size: number
  main: boolean
  /** Nama jenis paket untuk penanda teks (paket utama). */
  label: string
}

export interface FlatStep extends Step {
  leg: number
  gsi: number
  idx: number
}

interface Run {
  trip: Trip
  segs: { leg: number; k: number; dur: number }[]
  cursor: number
  elapsed: number
  delay: number
  kind: 'main' | 'burst' | 'ambient'
  done: boolean
}

export const MAX_VISUALS = 48
const MAX_RUNS = 40

const runs: Run[] = []
export const visuals: Visual[] = []
/** Beban per link (jumlah paket yang lewat, meluruh pelan). */
export const load: Record<string, number> = {}
export const player = {
  paused: false,
  mainHdr: null as Header | null,
  /** Posisi paket utama: link, dari, ke, t. */
  main: null as Visual | null,
  ambientTimer: 0,
  frame: 0,
}

export function flatSteps(trip: Trip | null): FlatStep[] {
  if (!trip) return []
  const out: FlatStep[] = []
  let base = 0
  trip.legs.forEach((leg: Leg, li) => {
    const sorted = [...leg.steps].map((s, i) => ({ s, i })).sort((a, b) => a.s.at - b.s.at || a.i - b.i)
    for (const { s } of sorted) out.push({ ...s, leg: li, gsi: base + s.at, idx: out.length })
    base += leg.segs.length
  })
  return out
}

function segDur(trip: Trip, leg: number, k: number) {
  const seg = trip.legs[leg].segs[k]
  const l = useApp.getState().net.links[seg.link]
  const base = !l ? 0.5 : l.medium === 'wan' ? 0.95 : l.medium === 'wifi' ? 0.7 : 0.55
  // ARP dan jabat tangan TCP/TLS diputar lebih cepat supaya inti perjalanan tetap menonjol.
  return seg.ctl || trip.legs[leg].fast ? base * 0.55 : base
}

function makeRun(trip: Trip, kind: Run['kind'], delay = 0): Run {
  const segs: Run['segs'] = []
  trip.legs.forEach((leg, li) => leg.segs.forEach((_, k) => segs.push({ leg: li, k, dur: segDur(trip, li, k) })))
  return { trip, segs, cursor: 0, elapsed: 0, delay, kind, done: false }
}

function colorFor(trip: Trip, leg: number, k: number) {
  const L = trip.legs[leg]
  if (L.segs[k]?.ctl) return PACKET_COLOR.arp
  if (L.kind === 'dns') return PACKET_COLOR.dns
  return PACKET_COLOR[trip.kind]
}

function labelFor(trip: Trip, leg: number, k: number) {
  const L = trip.legs[leg]
  const c = L.segs[k]?.ctl
  if (c) return c === 'arp-req' ? 'ARP request' : 'ARP reply'
  if (L.kind === 'tcp' || L.kind === 'tls') return L.label
  if (L.kind === 'dns') return 'DNS'
  if (L.kind === 'reply') return `${PACKET_NAME[trip.kind]} (balasan)`
  return PACKET_NAME[trip.kind]
}

let mainFlat: FlatStep[] = []
let mainShown = 0

function revealMain(run: Run) {
  const completed = run.cursor
  let n = 0
  for (const s of mainFlat) if (s.gsi <= completed) n++
  if (run.done) n = mainFlat.length
  if (n !== mainShown) {
    mainShown = n
    const last = mainFlat[n - 1]
    useApp.getState().setLog({ shown: n })
    if (last?.hdr) player.mainHdr = last.hdr
  }
}

/** Kirim satu paket yang dicatat lengkap di log. */
export function sendMain(src: string, dst: string, kind: PacketKind) {
  cancelMain()
  const st = useApp.getState()
  const trip = planTrip(st.net, RT, src, dst, kind, performance.now())
  mainFlat = flatSteps(trip)
  mainShown = 0
  player.mainHdr = null
  player.paused = false
  const run = makeRun(trip, 'main')
  runs.push(run)
  st.setLog({ trip, shown: 0, running: true, paused: false, burst: undefined, selectedStep: null })
  revealMain(run)
  if (run.segs.length === 0) finishMain(run)
  return trip
}

/** Kirim 10 paket sekaligus untuk melihat beban link. */
export function sendBurst(src: string, dst: string, kind: PacketKind, count = 10) {
  cancelMain()
  const st = useApp.getState()
  let ok = 0
  let firstTrip: Trip | null = null
  for (let i = 0; i < count; i++) {
    const trip = planTrip(st.net, RT, src, dst, kind, performance.now())
    if (!firstTrip) firstTrip = trip
    if (trip.ok) ok++
    if (runs.length < MAX_RUNS) runs.push(makeRun(trip, 'burst', i * 0.22))
  }
  mainFlat = flatSteps(firstTrip)
  mainShown = mainFlat.length
  st.setLog({ trip: firstTrip, shown: mainFlat.length, running: true, paused: false, burst: { total: count, ok, fail: count - ok }, selectedStep: null })
  if (firstTrip) useApp.getState().missionTrip(firstTrip)
}

export function cancelMain() {
  for (let i = runs.length - 1; i >= 0; i--) if (runs[i].kind !== 'ambient') runs.splice(i, 1)
  player.main = null
  player.paused = false
  const st = useApp.getState()
  if (st.log.running) st.setLog({ running: false, paused: false, shown: mainFlat.length })
}

export function setPaused(p: boolean) {
  player.paused = p
  useApp.getState().setLog({ paused: p })
}

function finishMain(run: Run) {
  run.done = true
  revealMain(run)
  const st = useApp.getState()
  st.setLog({ running: false, paused: false })
  player.main = null
  if (run.trip.ok) sfx.ok()
  else sfx.fail()
  st.missionTrip(run.trip)
}

const AMBIENT_FLOWS: { kind: PacketKind; to: 'srv' | 'internet' | 'prn' }[] = [
  { kind: 'web', to: 'srv' },
  { kind: 'web', to: 'internet' },
  { kind: 'chat', to: 'srv' },
  { kind: 'file', to: 'prn' },
  { kind: 'ping', to: 'srv' },
]

function spawnAmbient() {
  const st = useApp.getState()
  const hosts = Object.values(st.net.devices).filter((d) => isEndHost(d) && d.type !== 'server' && d.type !== 'printer' && d.online)
  if (!hosts.length) return
  const h = hosts[Math.floor(Math.random() * hosts.length)]
  const f = AMBIENT_FLOWS[Math.floor(Math.random() * AMBIENT_FLOWS.length)]
  if (!st.net.devices[f.to]) return
  if (h.type === 'phone' && f.to === 'prn') return
  const trip = planTrip(st.net, RT, h.id, f.to, f.kind, performance.now(), true)
  // Latar cukup memperlihatkan perjalanan pertama.
  const first = trip.legs.find((l) => l.kind === trip.kind && l.segs.length) ?? trip.legs.find((l) => l.kind !== 'dns' && l.segs.length) ?? trip.legs[0]
  if (!first || !first.segs.length) return
  const t2: Trip = { ...trip, legs: [first] }
  runs.push(makeRun(t2, 'ambient'))
}

let last = 0
let started = false

function tick(now: number) {
  requestAnimationFrame(tick)
  const dtRaw = last ? (now - last) / 1000 : 0
  last = now
  const dt = Math.min(dtRaw, 0.06)
  player.frame++
  const st = useApp.getState()
  const speed = st.prefs.speed

  // Lalu lintas latar.
  if (st.prefs.ambient && !document.hidden) {
    player.ambientTimer -= dt
    const ambientCount = runs.filter((r) => r.kind === 'ambient').length
    if (player.ambientTimer <= 0 && ambientCount < 6) {
      player.ambientTimer = 0.9 + Math.random() * 1.2
      spawnAmbient()
    }
  } else {
    for (let i = runs.length - 1; i >= 0; i--) if (runs[i].kind === 'ambient') runs.splice(i, 1)
  }

  for (const k of Object.keys(load)) {
    load[k] *= Math.exp(-dt / 2.2)
    if (load[k] < 0.02) delete load[k]
  }

  visuals.length = 0
  let burstLeft = false
  for (let i = runs.length - 1; i >= 0; i--) {
    const r = runs[i]
    const isUser = r.kind !== 'ambient'
    if (!(isUser && player.paused)) {
      const sp = r.kind === 'ambient' ? 1 : speed
      if (r.delay > 0) {
        r.delay -= dt * sp
      } else if (r.cursor < r.segs.length) {
        r.elapsed += dt * sp
        const cur = r.segs[r.cursor]
        if (r.elapsed >= cur.dur) {
          r.elapsed -= cur.dur
          const seg = r.trip.legs[cur.leg].segs[cur.k]
          if (r.kind !== 'ambient') {
            applyLearn(RT, seg, now)
            load[seg.link] = (load[seg.link] ?? 0) + (r.kind === 'burst' ? 1 : 0.6)
          } else {
            load[seg.link] = (load[seg.link] ?? 0) + 0.15
          }
          r.cursor++
          if (r.kind === 'main') {
            sfx.hop()
            st.bump()
            revealMain(r)
            if (r.cursor >= r.segs.length) finishMain(r)
          }
        }
      }
    }
    if (r.cursor >= r.segs.length || r.done) {
      if (r.kind === 'burst') st.bump()
      runs.splice(i, 1)
      continue
    }
    if (r.kind === 'burst') burstLeft = true
    if (r.delay > 0) continue
    const cur = r.segs[r.cursor]
    const seg = r.trip.legs[cur.leg].segs[cur.k]
    if (visuals.length < MAX_VISUALS) {
      const v: Visual = {
        link: seg.link,
        from: seg.from,
        to: seg.to,
        t: Math.min(1, r.elapsed / cur.dur),
        color: colorFor(r.trip, cur.leg, cur.k),
        label: r.kind === 'main' ? labelFor(r.trip, cur.leg, cur.k) : '',
        alpha: r.kind === 'ambient' ? 0.45 : 1,
        size: r.kind === 'ambient' ? 0.55 : r.kind === 'burst' ? 0.85 : 1,
        main: r.kind === 'main',
      }
      visuals.push(v)
      if (r.kind === 'main') {
        player.main = v
        if (seg.hdr) player.mainHdr = seg.hdr
      }
    }
  }
  if (st.log.running && st.log.burst && !burstLeft) st.setLog({ running: false })
}

export function startPlayer() {
  if (started) return
  started = true
  requestAnimationFrame(tick)
}

export function loadLevel(): 'low' | 'mid' | 'high' {
  let m = 0
  for (const v of Object.values(load)) m = Math.max(m, v)
  return m >= 5 ? 'high' : m >= 2.2 ? 'mid' : 'low'
}

export function linkLoadLevel(id: string): 'none' | 'low' | 'mid' | 'high' {
  const v = load[id] ?? 0
  if (v < 0.5) return 'none'
  return v >= 5 ? 'high' : v >= 2.2 ? 'mid' : 'low'
}
