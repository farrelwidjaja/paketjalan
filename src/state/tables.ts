import { newRuntime, type Runtime } from '../sim/engine.ts'

/**
 * Tabel yang sudah dipelajari jaringan (MAC, ARP, NAT, DNS) sebelum perjalanan yang sedang
 * ditampilkan. Isi yang tampil di layar dihitung dari sini ditambah langkah yang sudah terjadi.
 */
export const RT: Runtime = newRuntime()

export const tableLink = {
  /** True bila tabel yang tampil mengikuti langkah perjalanan utama. */
  attached: false,
  /** Naik setiap kali RT diubah langsung, supaya tampilan menghitung ulang. */
  version: 0,
}

/** Ubah tabel langsung (misalnya mengosongkan). Tampilan berhenti mengikuti perjalanan lama. */
export function editTables(fn: (rt: Runtime) => void) {
  tableLink.attached = false
  fn(RT)
  tableLink.version++
}
