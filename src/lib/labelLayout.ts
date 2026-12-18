/**
 * Tata letak label perangkat. Fungsi ini murni (tanpa DOM) supaya bisa diuji:
 * setiap perangkat yang tampak di layar selalu mendapat satu label.
 *
 * Urutan prioritas: Internet, router, switch, server, AP, lalu perangkat ujung.
 * Label yang lebih penting dipasang lebih dulu dan mendapat tempat terbaik.
 * Kalau tempat di dekat perangkat penuh, label digeser lebih jauh dan diberi
 * garis penunjuk ke perangkatnya. Posisi lama dipertahankan selama masih
 * layak (histeresis) agar label tidak melompat-lompat saat kamera bergerak.
 */

export interface LabelIn {
  id: string
  /** Pusat perangkat di layar (px). */
  x: number
  y: number
  /** Jari-jari perangkat di layar (px). */
  r: number
  /** Ukuran label (px). */
  w: number
  h: number
  /** Angka kecil = lebih penting. */
  prio: number
  /** Jarak ke kamera; dipakai sebagai pemecah seri. */
  depth: number
  /** Posisi kandidat yang dipakai pada frame sebelumnya. */
  prev?: number
}

export interface LabelOut {
  id: string
  x: number
  y: number
  cand: number
  /** Label jauh dari perangkatnya sehingga perlu garis penunjuk. */
  leader: boolean
  /** Titik di tepi label tempat garis penunjuk berawal. */
  lx: number
  ly: number
}

export interface Box {
  x: number
  y: number
  w: number
  h: number
}

export const TYPE_PRIO: Record<string, number> = {
  internet: 0,
  router: 1,
  switch: 2,
  server: 3,
  ap: 4,
}

/** Prioritas tipe perangkat; perangkat ujung berada paling belakang. */
export function typePrio(type: string) {
  return TYPE_PRIO[type] ?? 5
}

// Arah kandidat: bawah, atas, kanan, kiri, lalu empat sudut.
const DIRS: [number, number][] = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
]
// Jarak tambahan per cincin; cincin luar memakai garis penunjuk.
const RINGS = [4, 26, 52, 84]

function candidate(it: LabelIn, k: number): Box & { ring: number } {
  const ring = Math.floor(k / DIRS.length)
  const [dx, dy] = DIRS[k % DIRS.length]
  const gap = RINGS[ring]
  const r = Math.max(8, it.r)
  let x: number
  let y: number
  if (dx === 0) x = it.x - it.w / 2
  else x = dx > 0 ? it.x + r + gap : it.x - r - gap - it.w
  if (dy === 0) y = it.y - it.h / 2
  else y = dy > 0 ? it.y + r + gap : it.y - r - gap - it.h
  // Sudut: rapatkan sedikit agar tetap dekat dengan perangkat.
  if (dx !== 0 && dy !== 0) {
    x -= dx * r * 0.45
    y -= dy * r * 0.45
  }
  return { x, y, w: it.w, h: it.h, ring }
}

export const CAND_COUNT = DIRS.length * RINGS.length

function overlap(a: Box, b: Box, pad = 2) {
  const w = Math.min(a.x + a.w + pad, b.x + b.w + pad) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.h + pad, b.y + b.h + pad) - Math.max(a.y, b.y)
  return w > 0 && h > 0 ? w * h : 0
}

function discHit(c: Box, d: { x: number; y: number; r: number }) {
  const cx = Math.max(c.x, Math.min(d.x, c.x + c.w))
  const cy = Math.max(c.y, Math.min(d.y, c.y + c.h))
  const dist = Math.hypot(cx - d.x, cy - d.y)
  const rr = d.r * 0.85
  return dist < rr ? (rr - dist) * 8 : 0
}

/**
 * Pasang label untuk semua perangkat. `bounds` adalah area layar yang boleh
 * dipakai (misalnya di bawah bilah atas). Perangkat di luar layar tidak
 * dilabeli karena perangkatnya pun tidak terlihat.
 */
export function layoutLabels(items: LabelIn[], bounds: Box, blocked: Box[] = [], view: Box = bounds): LabelOut[] {
  // `view` adalah seluruh layar: perangkat yang masih terlihat walau sebagian
  // di bawah bilah atas tetap dilabeli, labelnya didorong masuk ke `bounds`.
  const inView = items.filter(
    (it) => it.x >= view.x - it.r && it.x <= view.x + view.w + it.r && it.y >= view.y - it.r && it.y <= view.y + view.h + it.r,
  )
  const order = [...inView].sort((a, b) => a.prio - b.prio || a.depth - b.depth || a.id.localeCompare(b.id))
  const placed: Box[] = [...blocked]
  const out: LabelOut[] = []
  const discs = inView.map((it) => ({ id: it.id, x: it.x, y: it.y, r: it.r }))

  const cost = (it: LabelIn, c: Box & { ring: number }) => {
    let p = 0
    if (c.x < bounds.x) p += (bounds.x - c.x) * c.h
    if (c.y < bounds.y) p += (bounds.y - c.y) * c.w
    if (c.x + c.w > bounds.x + bounds.w) p += (c.x + c.w - bounds.x - bounds.w) * c.h
    if (c.y + c.h > bounds.y + bounds.h) p += (c.y + c.h - bounds.y - bounds.h) * c.w
    for (const q of placed) p += overlap(c, q) * 4
    for (const d of discs) if (d.id !== it.id) p += discHit(c, d)
    return p
  }

  for (const it of order) {
    let best = -1
    let bestCost = Infinity
    // Histeresis: posisi lama dipakai lagi selama masih bebas tabrakan,
    // kecuali ada tempat bebas di cincin yang lebih dekat ke perangkat.
    if (it.prev !== undefined && it.prev >= 0 && it.prev < CAND_COUNT) {
      const c = candidate(it, it.prev)
      if (cost(it, c) === 0) {
        best = it.prev
        bestCost = 0
        for (let k = 0; k < c.ring * DIRS.length; k++) {
          if (cost(it, candidate(it, k)) === 0) {
            best = k
            break
          }
        }
      }
    }
    if (best < 0) {
      for (let k = 0; k < CAND_COUNT; k++) {
        const c = candidate(it, k)
        // Cincin luar sedikit lebih mahal agar label tetap dekat bila bisa.
        const v = cost(it, c) + c.ring * 0.5
        if (v < bestCost) {
          bestCost = v
          best = k
        }
        if (v === 0) break
      }
    }
    const c = candidate(it, best)
    const x = Math.round(Math.min(Math.max(c.x, bounds.x), bounds.x + bounds.w - c.w))
    const y = Math.round(Math.min(Math.max(c.y, bounds.y), bounds.y + bounds.h - c.h))
    const box = { x, y, w: c.w, h: c.h }
    placed.push(box)
    // Garis penunjuk dibutuhkan kalau label tidak menempel pada perangkatnya.
    const nx = Math.max(x, Math.min(it.x, x + c.w))
    const ny = Math.max(y, Math.min(it.y, y + c.h))
    const far = Math.hypot(nx - it.x, ny - it.y) > Math.max(8, it.r) + 14
    out.push({ id: it.id, x, y, cand: best, leader: far, lx: nx, ly: ny })
  }
  return out
}

/** Jumlah pasangan label yang saling menimpa; dipakai di pengujian. */
export function countOverlaps(out: LabelOut[], sizes: Record<string, { w: number; h: number }>) {
  let n = 0
  for (let i = 0; i < out.length; i++)
    for (let j = i + 1; j < out.length; j++) {
      const a = { ...out[i], ...sizes[out[i].id] }
      const b = { ...out[j], ...sizes[out[j].id] }
      if (overlap(a, b, 0) > 0) n++
    }
  return n
}
