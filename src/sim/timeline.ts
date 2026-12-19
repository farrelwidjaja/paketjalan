import { applyEvent, applyLearn, cloneRuntime, type Runtime } from './engine.ts'
import type { Seg, Step, TableEvent, Trip } from './types.ts'

/** Langkah yang sudah diratakan dari semua tahap (leg) perjalanan, berurutan seperti di log. */
export interface FlatStep extends Step {
  /** Nomor tahap. */
  leg: number
  /** Indeks langkah di dalam tahapnya. */
  si: number
  /** Jumlah segmen (gabungan semua tahap) yang sudah selesai saat langkah ini tampil. */
  gsi: number
  /** Urutan langkah di log. */
  idx: number
}

export interface Timeline {
  flat: FlatStep[]
  segCount: number
  /** Perubahan tabel ARP, NAT, dan DNS, masing-masing terikat ke satu langkah log. */
  evs: { idx: number; ev: TableEvent }[]
  /** Pembelajaran tabel MAC, terikat ke segmen ke-g yang selesai. */
  learns: { g: number; seg: Seg }[]
}

export function flatSteps(trip: Trip | null): FlatStep[] {
  if (!trip) return []
  const out: FlatStep[] = []
  let base = 0
  trip.legs.forEach((leg, li) => {
    const sorted = leg.steps.map((s, i) => ({ s, i })).sort((a, b) => a.s.at - b.s.at || a.i - b.i)
    for (const { s, i } of sorted) out.push({ ...s, leg: li, si: i, gsi: base + s.at, idx: out.length })
    base += leg.segs.length
  })
  return out
}

export function buildTimeline(trip: Trip): Timeline {
  const flat = flatSteps(trip)
  const where = new Map<string, number>()
  for (const f of flat) where.set(`${f.leg}:${f.si}`, f.idx)
  const evs: Timeline['evs'] = []
  const learns: Timeline['learns'] = []
  let g = 0
  trip.legs.forEach((leg, li) => {
    for (const e of leg.events ?? []) {
      // Peristiwa di ujung tahap tanpa langkah terikat ke langkah terakhir tahap itu.
      const idx = where.get(`${li}:${e.step}`) ?? where.get(`${li}:${leg.steps.length - 1}`)
      if (idx !== undefined) evs.push({ idx, ev: e.ev })
    }
    for (const s of leg.segs) {
      if (s.learn) learns.push({ g, seg: s })
      g++
    }
  })
  evs.sort((a, b) => a.idx - b.idx)
  return { flat, segCount: g, evs, learns }
}

export interface TableView {
  rt: Runtime
  /** Pemetaan NAT yang baru dibuat di langkah ini. */
  freshNat: Set<string>
  /** Pemetaan NAT yang dipakai lagi (dicocokkan) di langkah ini. */
  hitNat: Set<string>
  /** Pemetaan NAT yang dibuat oleh perjalanan ini (sudah terjadi). */
  tripNat: Set<string>
  /** Baris ARP baru di langkah ini: "perangkat|IP". */
  freshArp: Set<string>
  /** Baris MAC baru di segmen terakhir: "switch|MAC". */
  freshMac: Set<string>
}

export function emptyView(rt: Runtime): TableView {
  return { rt, freshNat: new Set(), hitNat: new Set(), tripNat: new Set(), freshArp: new Set(), freshMac: new Set() }
}

/**
 * Isi tabel pada posisi langkah tertentu: keadaan sebelum perjalanan, ditambah semua
 * peristiwa yang langkahnya sudah tampil (`shown` langkah) dan pembelajaran MAC dari
 * segmen yang sudah selesai (`seg`). Murni dan deterministik: posisi yang sama selalu
 * memberi tabel yang sama, maju maupun mundur.
 */
export function tablesAt(base: Runtime, tl: Timeline, shown: number, seg: number, now = 0): TableView {
  const v = emptyView(cloneRuntime(base))
  for (const l of tl.learns) {
    if (l.g >= seg) break
    applyLearn(v.rt, l.seg, now)
    if (l.g === seg - 1) for (const x of l.seg.learn ?? []) v.freshMac.add(`${x.sw}|${x.mac}`)
  }
  for (const e of tl.evs) {
    if (e.idx >= shown) break
    applyEvent(v.rt, e.ev, now)
    const cur = e.idx === shown - 1
    if (e.ev.t === 'nat') {
      v.tripNat.add(e.ev.key)
      if (cur) v.freshNat.add(e.ev.key)
    } else if (e.ev.t === 'nat-hit' && cur) v.hitNat.add(e.ev.key)
    else if (e.ev.t === 'arp' && cur) v.freshArp.add(`${e.ev.dev}|${e.ev.ip}`)
  }
  return v
}

/** Keadaan akhir untuk disimpan sebagai dasar perjalanan berikutnya: semua pemetaan dianggap selesai. */
export function settle(v: TableView): Runtime {
  const rt = cloneRuntime(v.rt)
  for (const e of rt.nat) e.state = 'selesai'
  return rt
}
