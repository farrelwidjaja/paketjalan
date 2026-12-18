import type { Device } from '../sim/types.ts'
import { FLOOR_Y } from './layout.ts'

/** Tinggi titik tengah model, dipakai untuk label dan link. */
export const MODEL_H: Record<Device['type'], number> = {
  router: 0.3,
  switch: 0.2,
  server: 1,
  pc: 0.6,
  laptop: 0.35,
  printer: 0.35,
  ap: 0.75,
  phone: 0.45,
  internet: 0.8,
}

export const MODEL_R: Record<Device['type'], number> = {
  router: 1.0,
  switch: 1.15,
  server: 1.0,
  pc: 0.9,
  laptop: 0.75,
  printer: 0.75,
  ap: 0.8,
  phone: 0.5,
  internet: 1.9,
}

/** Titik tengah model perangkat di dunia 3D (untuk label, link, dan kamera). */
export function center3(d: Device) {
  return { x: d.x, y: FLOOR_Y[d.floor] + 0.06 + MODEL_H[d.type], z: d.z }
}
