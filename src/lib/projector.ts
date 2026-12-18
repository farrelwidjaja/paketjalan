/** Renderer aktif (2D atau 3D) mengisi fungsi proyeksi ini setiap frame. */
export interface Proj {
  x: number
  y: number
  /** Jari-jari perangkat di layar (px). */
  r: number
  /** Semakin kecil semakin dekat ke kamera. */
  depth: number
  visible: boolean
}

export const projector = {
  project: null as null | ((id: string) => Proj | null),
  /** Dinaikkan setiap kali kamera atau posisi berubah. */
  version: 0,
}

/** Cari perangkat terdekat dari titik layar. */
export function pickAt(ids: string[], x: number, y: number, minR = 26): string | null {
  const p = projector.project
  if (!p) return null
  let best: string | null = null
  let bestScore = Infinity
  for (const id of ids) {
    const q = p(id)
    if (!q || !q.visible) continue
    const d = Math.hypot(q.x - x, q.y - y)
    const r = Math.max(minR, q.r * 1.15)
    if (d > r) continue
    // Utamakan yang paling dekat ke titik, lalu yang paling dekat ke kamera.
    const score = d / r + q.depth * 0.001
    if (score < bestScore) {
      bestScore = score
      best = id
    }
  }
  return best
}
