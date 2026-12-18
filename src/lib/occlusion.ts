/**
 * Hitung bagian layar yang tidak tertutup panel, lalu kembalikan selisih
 * pusat area itu terhadap pusat layar (dalam piksel). Dipakai agar perangkat
 * atau paket yang sedang diikuti tetap terlihat di atas/samping panel.
 */
export interface Rect {
  left: number
  right: number
  top: number
  bottom: number
}

/** Area layar yang tidak tertutup bilah atas, dok, dan panel. Null bila tidak ada panel yang terbuka. */
export function visibleRect(W: number, H: number): Rect | null {
  if (typeof document === 'undefined') return null
  const sheets = Array.from(document.querySelectorAll<HTMLElement>('.sheet')).filter((el) => {
    const r = el.getBoundingClientRect()
    return r.width > 0 && r.height > 0
  })
  if (!sheets.length) return null
  const r: Rect = { left: 0, right: W, top: 60, bottom: H }
  const dock = document.querySelector('.dock')
  if (dock) r.bottom = Math.min(r.bottom, dock.getBoundingClientRect().top)
  for (const el of sheets) {
    const b = el.getBoundingClientRect()
    if (el.classList.contains('mobile') && b.width > W * 0.8) r.bottom = Math.min(r.bottom, b.top)
    else if (b.left + b.width / 2 < W / 2) r.left = Math.max(r.left, b.right)
    else r.right = Math.min(r.right, b.left)
  }
  const ctl = document.querySelector('.viewctl')
  if (ctl) {
    const c = ctl.getBoundingClientRect()
    // Kontrol kamera berupa baris di atas panel bawah: sisakan tingginya.
    if (c.width > c.height && c.bottom > r.bottom - 80) r.bottom = Math.min(r.bottom, c.top)
    // Kontrol kamera berupa kolom di tepi kanan: jangan taruh perangkat di bawahnya.
    else if (c.height >= c.width && c.left > (r.left + r.right) / 2) r.right = Math.min(r.right, c.left - 4)
  }
  if (r.right - r.left < 160 || r.bottom - r.top < 120) return null
  return r
}

export function visibleCenterOffset(W: number, H: number): { dx: number; dy: number } {
  if (typeof document === 'undefined') return { dx: 0, dy: 0 }
  let left = 0
  let right = W
  let top = 56
  let bottom = H
  const dock = document.querySelector('.dock')
  if (dock) bottom = Math.min(bottom, dock.getBoundingClientRect().top)
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('.sheet'))) {
    const r = el.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) continue
    if (el.classList.contains('mobile')) {
      bottom = Math.min(bottom, r.top)
    } else if (r.left + r.width / 2 < W / 2) {
      left = Math.max(left, r.right)
    } else {
      right = Math.min(right, r.left)
    }
  }
  // Jangan sampai area terlalu sempit; kalau iya, pakai pusat layar saja.
  if (right - left < 160 || bottom - top < 140) return { dx: 0, dy: 0 }
  return { dx: (left + right) / 2 - W / 2, dy: (top + bottom) / 2 - H / 2 }
}
