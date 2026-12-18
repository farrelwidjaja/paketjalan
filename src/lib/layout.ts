import type { Device, Floor } from '../sim/types.ts'

/** Tinggi lantai di tampilan 3D. */
export const FLOOR_Y: Record<Floor, number> = { l1: 0, l2: 7, net: 3.5 }

export interface P3 {
  x: number
  y: number
  z: number
}

export function pos3(d: Device): P3 {
  return { x: d.x, y: FLOOR_Y[d.floor] + 0.55, z: d.z }
}

/** Tampilan 2D: dua lantai berdampingan dilihat dari atas. */
export const FLOOR2D_OFFSET: Record<Floor, { x: number; y: number }> = {
  l1: { x: 0, y: 8.5 },
  l2: { x: 0, y: -8.5 },
  net: { x: 0, y: 0 },
}

export function pos2(d: Device): { x: number; y: number } {
  if (d.floor === 'net') return { x: d.x, y: 0 }
  const o = FLOOR2D_OFFSET[d.floor]
  return { x: d.x + o.x, y: d.z + o.y }
}

export const FLOOR_NAME: Record<Floor, string> = { l1: 'Lantai 1', l2: 'Lantai 2', net: 'Luar gedung' }

/** Batas lantai (koordinat x,z) untuk gambar pelat lantai. */
export const FLOOR_BOUNDS = { minX: -12.5, maxX: 12.5, minZ: -7.5, maxZ: 7 }
