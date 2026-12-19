import type { PacketKind } from '../sim/types.ts'
import type { ConceptId } from './types.ts'

export type Level = 'pemula' | 'menengah' | 'tantangan'

export const LEVELS: { id: Level; title: string; prereq: string; concepts: ConceptId[] }[] = [
  { id: 'pemula', title: 'Pemula', prereq: 'Tanpa prasyarat. Cukup tahu cara memilih asal dan tujuan paket.', concepts: ['ip', 'mac', 'arp'] },
  { id: 'menengah', title: 'Menengah', prereq: 'Sudah paham alamat IP, switch dan MAC, serta ARP.', concepts: ['gateway', 'vlan', 'dhcp', 'dns'] },
  { id: 'tantangan', title: 'Tantangan', prereq: 'Sudah paham gateway, VLAN, DHCP, dan DNS.', concepts: ['nat', 'diagnosis'] },
]

export type ItemKind = 'predict' | 'mission' | 'diagnose' | 'drill'

export interface PracticeItem {
  id: string
  kind: ItemKind
  level: Level
  concept: ConceptId
  title: string
  /** Tujuan dalam satu kalimat. */
  goal: string
  /** Perkiraan langkah yang dikerjakan pengguna. */
  steps: number
  /** Kartu konsep yang dibaca sesudahnya. */
  card: string
  /** Untuk latihan prediksi: paket yang dikirim, dengan tabel dikosongkan dulu bila fresh. */
  trip?: { src: string; dst: string; kind: PacketKind; fresh?: boolean }
}

export const KIND_NAME: Record<ItemKind, string> = {
  predict: 'Tebak',
  mission: 'Misi',
  diagnose: 'Diagnosis',
  drill: 'Hitung',
}

export const ITEMS: PracticeItem[] = [
  { id: 'pr-ping', kind: 'predict', level: 'pemula', concept: 'ip', title: 'Tebak jalan ping', goal: 'Tebak ke mana ping PC Resepsionis pergi dan apa yang berubah di tiap hop sebelum animasinya lanjut.', steps: 4, card: 'ip', trip: { src: 'pc1', dst: 'srv', kind: 'ping', fresh: true } },
  { id: 'm1', kind: 'mission', level: 'pemula', concept: 'ip', title: 'Ping pertama', goal: 'Kirim ping dari PC atau laptop ke Server Kantor sampai balasannya pulang.', steps: 3, card: 'ip' },
  { id: 'dr-subnet', kind: 'drill', level: 'pemula', concept: 'ip', title: 'Hitung subnet singkat', goal: 'Tentukan alamat jaringan, jumlah host, dan apakah dua perangkat satu subnet.', steps: 5, card: 'subnet' },
  { id: 'pr-arp', kind: 'predict', level: 'pemula', concept: 'arp', title: 'ARP dari nol', goal: 'Tebak bagaimana PC Resepsionis mencari MAC printer saat cache ARP masih kosong.', steps: 3, card: 'arp' },
  { id: 'dr-header', kind: 'drill', level: 'pemula', concept: 'mac', title: 'Baca header', goal: 'Lihat header di satu hop, lalu tebak bagian yang berubah di hop berikutnya.', steps: 3, card: 'mac' },
  { id: 'm4', kind: 'mission', level: 'menengah', concept: 'gateway', title: 'Perbaiki IP manual', goal: 'Beri PC Pemasaran IP manual yang benar, lalu buktikan dengan ping ke Server Kantor.', steps: 4, card: 'gateway' },
  { id: 'dx-gw', kind: 'diagnose', level: 'menengah', concept: 'gateway', title: 'Gateway yang salah', goal: 'Temukan kenapa PC Pemasaran hanya bisa bicara dengan tetangganya.', steps: 4, card: 'gateway' },
  { id: 'm3', kind: 'mission', level: 'menengah', concept: 'gateway', title: 'Kenapa tidak bisa internet?', goal: 'Cari penyebab kantor putus dari Internet, lalu pulihkan.', steps: 4, card: 'routing' },
  { id: 'pr-vlan', kind: 'predict', level: 'menengah', concept: 'vlan', title: 'Tamu dan VLAN', goal: 'Tebak apakah paket HP Tamu boleh masuk ke jaringan kantor.', steps: 2, card: 'vlan', trip: { src: 'hp1', dst: 'srv', kind: 'ping' } },
  { id: 'm5', kind: 'mission', level: 'menengah', concept: 'vlan', title: 'Pisahkan tamu', goal: 'Pindahkan SSID Tamu ke VLAN 20, lalu buktikan HP Tamu tidak bisa ke Server Kantor.', steps: 4, card: 'vlan' },
  { id: 'dx-acl', kind: 'diagnose', level: 'menengah', concept: 'vlan', title: 'HP Staf ditolak server', goal: 'Temukan kenapa HP Staf bisa ke Internet tetapi tidak ke Server Kantor.', steps: 4, card: 'firewall' },
  { id: 'dx-dhcp', kind: 'diagnose', level: 'menengah', concept: 'dhcp', title: 'Laptop tanpa alamat', goal: 'Temukan kenapa Laptop Magang tidak bisa ke mana-mana setelah dinyalakan ulang.', steps: 5, card: 'dhcp' },
  { id: 'dx-dns', kind: 'diagnose', level: 'menengah', concept: 'dns', title: 'Ping bisa, situs tidak', goal: 'Temukan kenapa nama situs tidak terbuka padahal ping ke IP berhasil.', steps: 4, card: 'dns' },
  { id: 'pr-nat', kind: 'predict', level: 'tantangan', concept: 'nat', title: 'Kapan NAT terjadi?', goal: 'Tebak siapa yang membuat pemetaan NAT dan kapan, lalu cocokkan dengan tabel NAT.', steps: 4, card: 'nat', trip: { src: 'pc1', dst: 'internet', kind: 'web', fresh: true } },
  { id: 'm2', kind: 'mission', level: 'tantangan', concept: 'nat', title: 'Dari Wi-Fi ke Internet', goal: 'Buka website di Internet dari HP lewat Wi-Fi, lalu temukan langkah NAT di log.', steps: 3, card: 'nat' },
  { id: 'dr-table', kind: 'drill', level: 'tantangan', concept: 'nat', title: 'Baca tabel', goal: 'Baca tabel MAC, cache ARP, tabel routing, dan tabel NAT pada satu momen, lalu tebak keputusan perangkat.', steps: 4, card: 'tables' },
  { id: 'm6', kind: 'mission', level: 'tantangan', concept: 'diagnosis', title: 'Jalur cadangan', goal: 'Putuskan satu link utama, lalu buktikan paket tetap sampai lewat jalur cadangan.', steps: 3, card: 'ospf' },
  { id: 'dx-cable', kind: 'diagnose', level: 'tantangan', concept: 'diagnosis', title: 'Kabel yang putus', goal: 'Temukan kenapa semua yang perlu router gagal, tetapi satu VLAN tetap jalan.', steps: 4, card: 'routing' },
  { id: 'dx-dup', kind: 'diagnose', level: 'tantangan', concept: 'diagnosis', title: 'IP kembar', goal: 'Temukan kenapa balasan untuk PC Keuangan tidak pernah sampai.', steps: 4, card: 'ip' },
]

// Latihan ARP dari nol memakai ping ke printer dengan tabel kosong.
ITEMS.find((x) => x.id === 'pr-arp')!.trip = { src: 'pc1', dst: 'prn', kind: 'ping', fresh: true }

/** Latihan yang disarankan untuk tiap kartu konsep. */
export const CARD_PRACTICE: Record<string, string> = {
  ip: 'pr-ping',
  mac: 'dr-header',
  mask: 'dr-subnet',
  subnet: 'dr-subnet',
  arp: 'pr-arp',
  icmp: 'pr-ping',
  gateway: 'dx-gw',
  routing: 'm3',
  ospf: 'm6',
  vlan: 'pr-vlan',
  firewall: 'dx-acl',
  dhcp: 'dx-dhcp',
  dns: 'dx-dns',
  public: 'pr-nat',
  nat: 'pr-nat',
  ports: 'pr-nat',
  http: 'pr-nat',
  tables: 'dr-table',
  wifi: 'm2',
  stp: 'm6',
  ipv6: 'dr-subnet',
}
