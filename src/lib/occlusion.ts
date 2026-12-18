/**
 * Hitung bagian layar yang tidak tertutup panel, lalu kembalikan selisih
 * pusat area itu terhadap pusat layar (dalam piksel). Dipakai agar perangkat
 * atau paket yang sedang diikuti tetap terlihat di atas/samping panel.
 */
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
