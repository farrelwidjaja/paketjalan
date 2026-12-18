import type { Device, Floor } from '../sim/types.ts'

/** Tinggi lantai di tampilan 3D. */
// Internet melayang di atas dan di luar gedung, bukan di antara lantai.
export const FLOOR_Y: Record<Floor, number> = { l1: 0, l2: 7, net: 11 }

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

/**
 * Geser sejajar untuk link cadangan supaya tidak menumpuk di atas link utama
 * yang menghubungkan pasangan perangkat yang sama.
 */
export const BACKUP_OFFSET = 0.85

/** Vektor tegak lurus (satuan) pada bidang datar untuk garis a ke b. */
export function sideOf(ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax
  const dz = bz - az
  const len = Math.hypot(dx, dz)
  // Link tegak (misalnya antar-lantai di titik yang sama): geser ke arah x.
  if (len < 0.01) return { x: 1, z: 0 }
  return { x: -dz / len, z: dx / len }
}
