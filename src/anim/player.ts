import { planTrip, applyLearn, applyEvent, applyTrip, isEndHost, cloneRuntime } from '../sim/engine.ts'
import type { Header, PacketKind, Trip } from '../sim/types.ts'
import { useApp } from '../state/store.ts'
import { RT, tableLink } from '../state/tables.ts'
import { buildTimeline, tablesAt, settle, emptyView, flatSteps, type FlatStep, type Timeline, type TableView } from '../sim/timeline.ts'
import { buildPredictions } from '../practice/predict.ts'
import type { AskQ } from '../practice/types.ts'
import { PACKET_COLOR, PACKET_NAME } from '../lib/colors.ts'
import { sfx } from '../lib/sound.ts'

export { flatSteps }
export type { FlatStep }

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

interface Run {
  trip: Trip
  segs: { leg: number; k: number; dur: number }[]
  cursor: number
  elapsed: number
  delay: number
  kind: 'burst' | 'ambient'
  done: boolean
}

/** Perjalanan utama yang dicatat di log dan bisa dimajukan atau dimundurkan per langkah. */
interface Main {
  trip: Trip
  tl: Timeline
  segs: { leg: number; k: number; dur: number }[]
  /** Jumlah segmen yang sudah selesai dianimasikan. */
  cursor: number
  elapsed: number
  /** Jumlah langkah log yang sudah tampil. */
  shown: number
  paused: boolean
  /** Sampai di akhir, atau dihentikan pengguna. */
  done: boolean
  stopped: boolean
  /** Pertanyaan prediksi per langkah log, dan langkah yang pertanyaannya sudah dijawab atau dilewati. */
  preds: Map<number, AskQ>
  answered: Set<number>
  /** Menunggu jawaban pertanyaan untuk langkah ini. */
  wait: number | null
  reported: boolean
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

let main: Main | null = null
/** Kiriman banyak paket: peristiwa tabel tiap paket diterapkan saat paket itu selesai. */
const burstEvents = new Map<Run, Trip>()

function segDurFor(trip: Trip, leg: number, k: number) {
  const seg = trip.legs[leg].segs[k]
  const l = useApp.getState().net.links[seg.link]
  const base = !l ? 0.5 : l.medium === 'wan' ? 0.95 : l.medium === 'wifi' ? 0.7 : 0.55
  // ARP dan jabat tangan TCP/TLS diputar lebih cepat supaya inti perjalanan tetap menonjol.
  return seg.ctl || trip.legs[leg].fast ? base * 0.55 : base
}

function segList(trip: Trip) {
  const segs: Run['segs'] = []
  trip.legs.forEach((leg, li) => leg.segs.forEach((_, k) => segs.push({ leg: li, k, dur: segDurFor(trip, li, k) })))
  return segs
}

function makeRun(trip: Trip, kind: Run['kind'], delay = 0): Run {
  return { trip, segs: segList(trip), cursor: 0, elapsed: 0, delay, kind, done: false }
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

/* ------------------------------------------------------------------ */
/* Tabel yang tampil                                                   */
/* ------------------------------------------------------------------ */

let viewCache: { key: string; trip: Trip; v: TableView } | null = null

/** Isi tabel MAC, ARP, NAT, dan DNS tepat pada langkah yang sedang tampil. */
export function viewTables(): TableView {
  if (!main || !tableLink.attached) return emptyView(RT)
  const key = `${tableLink.version}|${main.shown}|${main.cursor}`
  if (viewCache && viewCache.key === key && viewCache.trip === main.trip) return viewCache.v
  const v = tablesAt(RT, main.tl, main.shown, main.cursor)
  viewCache = { key, trip: main.trip, v }
  return v
}

/** Perjalanan yang tabelnya sedang tampil (untuk penjelasan keadaan kosong). */
export function viewTrip(): Trip | null {
  return main && tableLink.attached ? main.trip : null
}

/** Simpan isi tabel di posisi sekarang sebagai dasar perjalanan berikutnya. */
function commitMain() {
  if (main && tableLink.attached) {
    const next = settle(tablesAt(RT, main.tl, main.shown, main.cursor))
    RT.mac = next.mac
    RT.arp = next.arp
    RT.nat = next.nat
    RT.dns = next.dns
    tableLink.version++
  }
  tableLink.attached = false
  main = null
  viewCache = null
}

/* ------------------------------------------------------------------ */
/* Posisi langkah                                                      */
/* ------------------------------------------------------------------ */

function headerAt(m: Main): Header | null {
  for (let i = m.shown - 1; i >= 0; i--) {
    const h = m.tl.flat[i]?.hdr
    if (h) return h
  }
  return null
}

function sync() {
  const st = useApp.getState()
  if (!main) return
  player.paused = main.paused
  st.setLog({
    shown: main.shown,
    seg: main.cursor,
    running: !main.done,
    paused: main.paused,
    stopped: main.stopped,
    ask: main.wait,
  })
  st.bump()
}

/** Tampilkan langkah yang sudah terjadi, berhenti di pertanyaan prediksi yang belum dijawab. */
function reveal(m: Main) {
  let changed = false
  while (m.shown < m.tl.flat.length && m.tl.flat[m.shown].gsi <= m.cursor) {
    const idx = m.shown
    if (m.preds.has(idx) && !m.answered.has(idx)) {
      // Paket berhenti tepat di perangkat langkah itu sampai pertanyaannya dijawab.
      m.wait = idx
      m.paused = true
      m.elapsed = 0
      break
    }
    m.shown++
    changed = true
  }
  if (changed) {
    const h = headerAt(m)
    if (h) player.mainHdr = h
  }
  if (m.cursor >= m.segs.length && m.shown >= m.tl.flat.length && !m.done) finish(m)
}

function finish(m: Main) {
  m.done = true
  m.paused = false
  player.main = null
  if (!m.reported) {
    m.reported = true
    if (m.trip.ok) sfx.ok()
    else sfx.fail()
    sync()
    useApp.getState().missionTrip(m.trip)
    useApp.getState().practiceTrip(m.trip)
  }
}

/** Kirim satu paket yang dicatat lengkap di log. */
export function sendMain(src: string, dst: string, kind: PacketKind, opts?: { predict?: boolean; fresh?: boolean }) {
  commitMain()
  for (let i = runs.length - 1; i >= 0; i--) if (runs[i].kind === 'burst') runs.splice(i, 1)
  const st = useApp.getState()
  if (opts?.fresh) {
    RT.mac = {}
    RT.arp = {}
    RT.nat = []
    RT.dns = {}
    RT.port = 0
    tableLink.version++
  }
  const trip = planTrip(st.net, RT, src, dst, kind, performance.now())
  const tl = buildTimeline(trip)
  const predictOn = opts?.predict ?? st.prefs.predict
  main = {
    trip,
    tl,
    segs: segList(trip),
    cursor: 0,
    elapsed: 0,
    shown: 0,
    paused: false,
    done: false,
    stopped: false,
    preds: predictOn ? buildPredictions(trip, st.net) : new Map(),
    answered: new Set(),
    wait: null,
    reported: false,
  }
  tableLink.attached = true
  tableLink.version++
  player.mainHdr = null
  st.setLog({ trip, shown: 0, seg: 0, running: true, paused: false, stopped: false, ask: null, burst: undefined, selectedStep: null })
  reveal(main)
  sync()
  return trip
}

/** Pertanyaan prediksi yang sedang menunggu jawaban. */
export function pendingAsk(): { idx: number; q: AskQ } | null {
  if (!main || main.wait === null) return null
  const q = main.preds.get(main.wait)
  return q ? { idx: main.wait, q } : null
}

/** Pertanyaan selesai dijawab atau dilewati: langkahnya tampil dan animasi lanjut. */
export function answerAsk() {
  if (!main || main.wait === null) return
  main.answered.add(main.wait)
  main.wait = null
  main.paused = false
  reveal(main)
  sync()
}

/** Lewati semua pertanyaan yang tersisa di perjalanan ini. */
export function skipAllAsks() {
  if (!main) return
  for (const k of main.preds.keys()) main.answered.add(k)
  answerAsk()
}

/** Kirim 10 paket sekaligus untuk melihat beban link. */
export function sendBurst(src: string, dst: string, kind: PacketKind, count = 10) {
  commitMain()
  for (let i = runs.length - 1; i >= 0; i--) if (runs[i].kind === 'burst') runs.splice(i, 1)
  const st = useApp.getState()
  let ok = 0
  let firstTrip: Trip | null = null
  // Paket berikutnya direncanakan dengan tabel yang sudah dipelajari paket sebelumnya.
  const chain = cloneRuntime(RT)
  for (let i = 0; i < count; i++) {
    const trip = planTrip(st.net, chain, src, dst, kind, performance.now())
    applyTrip(chain, trip)
    if (!firstTrip) firstTrip = trip
    if (trip.ok) ok++
    if (runs.length < MAX_RUNS) {
      const r = makeRun(trip, 'burst', i * 0.22)
      runs.push(r)
      burstEvents.set(r, trip)
    }
  }
  RT.port = chain.port
  st.setLog({ trip: firstTrip, shown: firstTrip ? flatSteps(firstTrip).length : 0, seg: 0, running: true, paused: false, stopped: false, ask: null, burst: { total: count, ok, fail: count - ok }, selectedStep: null })
  if (firstTrip) useApp.getState().missionTrip(firstTrip)
}

/** Hentikan paket utama di posisinya. Tabel tetap menampilkan yang sudah terjadi saja. */
export function cancelMain() {
  for (let i = runs.length - 1; i >= 0; i--) if (runs[i].kind === 'burst') runs.splice(i, 1)
  player.main = null
  player.paused = false
  const st = useApp.getState()
  if (main && !main.done) {
    main.done = true
    main.stopped = true
    main.paused = false
    main.wait = null
    sync()
  } else if (st.log.running) st.setLog({ running: false, paused: false })
}

export function setPaused(p: boolean) {
  if (!main || main.done) return
  if (!p && main.wait !== null) return
  main.paused = p
  sync()
}

/** Maju satu langkah (berhenti di pertanyaan prediksi bila ada). */
export function stepNext() {
  const m = main
  if (!m || m.wait !== null) return
  if (m.shown >= m.tl.flat.length) return
  m.done = false
  m.stopped = false
  m.paused = true
  const idx = m.shown
  if (m.preds.has(idx) && !m.answered.has(idx)) {
    m.cursor = Math.max(m.cursor, m.tl.flat[idx].gsi)
    m.elapsed = 0
    m.wait = idx
    sync()
    return
  }
  m.shown++
  const g = m.tl.flat[idx].gsi
  if (g > m.cursor || m.elapsed > 0) {
    m.cursor = Math.max(g, m.cursor)
    m.elapsed = 0
  }
  if (m.shown >= m.tl.flat.length) m.cursor = m.segs.length
  const h = headerAt(m)
  if (h) player.mainHdr = h
  if (m.cursor >= m.segs.length && m.shown >= m.tl.flat.length) finish(m)
  sync()
}

/** Mundur satu langkah. Tabel ikut kembali: peristiwa yang belum terjadi hilang lagi. */
export function stepPrev() {
  const m = main
  if (!m) return
  if (m.wait !== null) m.wait = null
  if (m.shown <= 0) return
  m.shown--
  m.cursor = m.shown > 0 ? m.tl.flat[m.shown - 1].gsi : 0
  m.elapsed = 0
  m.done = false
  m.stopped = false
  m.paused = true
  player.mainHdr = headerAt(m)
  sync()
}

/** Putar ulang perjalanan yang sama dari awal: port, urutan, dan isi tabel sama persis. */
export function replayMain() {
  const m = main
  if (!m) return
  tableLink.attached = true
  tableLink.version++
  m.shown = 0
  m.cursor = 0
  m.elapsed = 0
  m.done = false
  m.stopped = false
  m.paused = false
  m.wait = null
  player.mainHdr = null
  useApp.getState().setLog({ burst: undefined })
  reveal(m)
  sync()
}

export function hasMain() {
  return !!main
}

/** Jumlah langkah log seluruh perjalanan utama. */
export function mainTotal() {
  return main ? main.tl.flat.length : 0
}

/* ------------------------------------------------------------------ */
/* Lalu lintas latar                                                   */
/* ------------------------------------------------------------------ */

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

function tickMain(dt: number, speed: number) {
  const st = useApp.getState()
  const m = main
  if (!m) return
  // Log dikosongkan dari tempat lain (misalnya saat jaringan dipulihkan): simpan tabelnya dan lepaskan.
  if (st.log.trip !== m.trip) {
    commitMain()
    player.main = null
    return
  }
  if (!m.done && !m.paused && m.wait === null && m.cursor < m.segs.length) {
    m.elapsed += dt * speed
    const cur = m.segs[m.cursor]
    if (m.elapsed >= cur.dur) {
      m.elapsed -= cur.dur
      const seg = m.trip.legs[cur.leg].segs[cur.k]
      load[seg.link] = (load[seg.link] ?? 0) + 0.6
      m.cursor++
      sfx.hop()
      reveal(m)
      sync()
    }
  } else if (!m.done && !m.paused && m.wait === null && m.cursor >= m.segs.length) {
    reveal(m)
    sync()
  }
  if (m.done || m.cursor >= m.segs.length) {
    player.main = null
    return
  }
  const cur = m.segs[m.cursor]
  const seg = m.trip.legs[cur.leg].segs[cur.k]
  const v: Visual = {
    link: seg.link,
    from: seg.from,
    to: seg.to,
    t: Math.min(1, m.elapsed / cur.dur),
    color: colorFor(m.trip, cur.leg, cur.k),
    label: labelFor(m.trip, cur.leg, cur.k),
    alpha: 1,
    size: 1,
    main: true,
  }
  visuals.push(v)
  player.main = v
  // Header mengikuti paket yang sedang bergerak; saat berhenti di sebuah langkah, header langkah itu yang tampil.
  if (m.elapsed > 0 && !m.paused && m.wait === null && seg.hdr) player.mainHdr = seg.hdr
}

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
  tickMain(dt, speed)
  let burstLeft = false
  for (let i = runs.length - 1; i >= 0; i--) {
    const r = runs[i]
    const sp = r.kind === 'ambient' ? 1 : speed
    if (r.delay > 0) {
      r.delay -= dt * sp
    } else if (r.cursor < r.segs.length) {
      r.elapsed += dt * sp
      const cur = r.segs[r.cursor]
      if (r.elapsed >= cur.dur) {
        r.elapsed -= cur.dur
        const seg = r.trip.legs[cur.leg].segs[cur.k]
        if (r.kind === 'burst') {
          applyLearn(RT, seg, now)
          tableLink.version++
          load[seg.link] = (load[seg.link] ?? 0) + 1
        } else {
          load[seg.link] = (load[seg.link] ?? 0) + 0.15
        }
        r.cursor++
      }
    }
    if (r.cursor >= r.segs.length || r.done) {
      if (r.kind === 'burst') {
        // Paket ini selesai: catatan ARP, NAT, dan DNS-nya baru masuk tabel sekarang.
        const t = burstEvents.get(r)
        if (t) for (const l of t.legs) for (const e of l.events ?? []) applyEvent(RT, e.ev, now)
        burstEvents.delete(r)
        tableLink.version++
        st.bump()
      }
      runs.splice(i, 1)
      continue
    }
    if (r.kind === 'burst') burstLeft = true
    if (r.delay > 0) continue
    const cur = r.segs[r.cursor]
    const seg = r.trip.legs[cur.leg].segs[cur.k]
    if (visuals.length < MAX_VISUALS) {
      visuals.push({
        link: seg.link,
        from: seg.from,
        to: seg.to,
        t: Math.min(1, r.elapsed / cur.dur),
        color: colorFor(r.trip, cur.leg, cur.k),
        label: '',
        alpha: r.kind === 'ambient' ? 0.45 : 1,
        size: r.kind === 'ambient' ? 0.55 : 0.85,
        main: false,
      })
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
