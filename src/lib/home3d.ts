import * as THREE from 'three'
import type { Net } from '../sim/types.ts'
import { center3 } from './dims.ts'

export const HOME_TARGET = new THREE.Vector3(-1.5, 4, 0)
const DIR_WIDE = new THREE.Vector3(14.5, 20, 31).normalize()
const DIR_TALL = new THREE.Vector3(11.5, 30, 41).normalize()
export const FOV = 42

/**
 * Posisi kamera awal yang memuat seluruh jaringan di layar ukuran apa pun.
 * Jarak dinaikkan sedikit demi sedikit sampai semua perangkat masuk ke area
 * aman (di bawah bilah atas dan di atas dok).
 */
export function homeCamera(net: Net, W: number, H: number, mobile: boolean) {
  const dir = W / H < 0.9 ? DIR_TALL : DIR_WIDE
  const cam = new THREE.PerspectiveCamera(FOV, W / H, 0.5, 400)
  const pts = Object.values(net.devices).map((d) => {
    const c = center3(d)
    return new THREE.Vector3(c.x, c.y, c.z)
  })
  // Batas aman dalam koordinat NDC: sisakan ruang untuk label, bilah atas, dan dok.
  const topPx = mobile ? 70 : 74
  const botPx = mobile ? 130 : 110
  const sidePx = mobile ? 34 : 90
  const yMax = 1 - (2 * topPx) / H
  const yMin = -1 + (2 * botPx) / H
  const xMax = 1 - (2 * sidePx) / W
  const v = new THREE.Vector3()
  let dist = 30
  for (let i = 0; i < 80; i++) {
    cam.position.copy(HOME_TARGET).addScaledVector(dir, dist)
    cam.lookAt(HOME_TARGET)
    cam.updateMatrixWorld()
    const fits = pts.every((p) => {
      v.copy(p).project(cam)
      return v.x > -xMax && v.x < xMax && v.y > yMin && v.y < yMax
    })
    if (fits) break
    dist *= 1.05
  }
  return { pos: cam.position.clone(), target: HOME_TARGET.clone() }
}
