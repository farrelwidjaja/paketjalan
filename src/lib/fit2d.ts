import { pos2 } from './layout.ts'
import type { Device, Net } from '../sim/types.ts'

const R_MAJOR = 1.05
const R_MINOR = 0.82
const MAJOR = new Set(['internet', 'router', 'switch', 'server', 'ap'])

export function devR(d: Device) {
  return MAJOR.has(d.type) ? R_MAJOR : R_MINOR
}

export interface VB {
  cx: number
  cy: number
  w: number
}

export function fitAll(net: Net, W: number, H: number, mobile: boolean): VB {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const d of Object.values(net.devices)) {
    const p = pos2(d)
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
  }
  minX -= 2.5
  maxX += 2.5
  minY -= 2.5
  maxY += 3
  // Sisakan ruang untuk bilah atas dan bawah.
  const landscapePhone = W > H && H < 500
  const usableH = H - (landscapePhone ? 124 : mobile ? 150 : 140)
  const w = Math.max(maxX - minX, ((maxY - minY) * W) / Math.max(200, usableH))
  const cy = (minY + maxY) / 2 + ((landscapePhone ? 2 : mobile ? 20 : 10) / H) * ((w * H) / W)
  return { cx: (minX + maxX) / 2, cy, w }
}

/** Muatkan seluruh jaringan ke dalam area layar tertentu (misalnya di atas panel bawah). */
export function fitRect(net: Net, W: number, H: number, r: { left: number; right: number; top: number; bottom: number }): VB {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const d of Object.values(net.devices)) {
    const p = pos2(d)
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
  }
  minX -= 2
  maxX += 2
  minY -= 2
  maxY += 2.2
  const k = Math.min((r.right - r.left - 12) / (maxX - minX), (r.bottom - r.top - 12) / (maxY - minY))
  const w = Math.min(70, W / Math.max(k, 1e-3))
  const kk = W / w
  const cx = (minX + maxX) / 2 - ((r.left + r.right) / 2 - W / 2) / kk
  const cy = (minY + maxY) / 2 - ((r.top + r.bottom) / 2 - H / 2) / kk
  return { cx, cy, w }
}

/** Ubah koordinat peta 2D ke piksel layar untuk viewBox tertentu. */
export function toScreen2d(v: VB, W: number, H: number, x: number, y: number) {
  const h = (v.w * H) / W
  return { x: ((x - (v.cx - v.w / 2)) / v.w) * W, y: ((y - (v.cy - h / 2)) / h) * H, k: W / v.w }
}
