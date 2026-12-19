import { renewLease } from './engine.ts'
import type { Net, PacketKind } from './types.ts'

export interface Scenario {
  id: string
  title: string
  short: string
  /** Apa yang terjadi dan kenapa. */
  what: string
  why: string
  fixHint: string
  /** Contoh paket untuk mencoba akibatnya. */
  tries: { src: string; dst: string; kind: PacketKind; note: string }[]
  apply: (net: Net) => void
  restore: (net: Net, base: Net) => void
  active: (net: Net) => boolean
  /** Perangkat atau link yang disorot. */
  focus: { device?: string; link?: string }
}

function restoreLink(net: Net, base: Net, id: string) {
  if (net.links[id] && base.links[id]) net.links[id].up = base.links[id].up
}
function restoreDevice(net: Net, base: Net, id: string) {
  const d = net.devices[id]
  const b = base.devices[id]
  if (!d || !b) return
  d.online = b.online
  d.ipMode = b.ipMode
  d.ip = b.ip
  d.prefix = b.prefix
  d.gateway = b.gateway
  d.dns = b.dns
  d.vlan = b.vlan
  if (b.ssids) d.ssids = { ...b.ssids }
  d.ssid = b.ssid
}

export const SCENARIOS: Scenario[] = [
  {
    id: 'cable-nobackup',
    title: 'Kabel putus tanpa cadangan',
    short: 'Link Router Inti ↔ Switch Lantai 1 putus.',
    what: 'Satu-satunya kabel dari Router Inti ke Switch Lantai 1 putus. Semua paket yang perlu router (antar-VLAN dan ke Internet) gagal. Paket di dalam satu VLAN, misalnya PC Resepsionis ke Printer Lantai 1, tetap jalan karena cukup lewat switch.',
    why: 'Switch bekerja di Layer 2 dan masih bisa menyambungkan perangkat satu VLAN. Tapi gateway semua VLAN ada di Router Inti, dan jalan ke sana hanya lewat kabel itu. Tidak ada jalur cadangan, jadi paket gagal.',
    fixHint: 'Sambungkan lagi kabelnya. Di jaringan sungguhan, kabel kedua (redundansi) mencegah satu titik kegagalan seperti ini.',
    tries: [
      { src: 'pc1', dst: 'srv', kind: 'ping', note: 'Gagal: perlu router' },
      { src: 'pc1', dst: 'prn', kind: 'ping', note: 'Berhasil: satu VLAN' },
    ],
    apply: (n) => {
      n.links['L-r2sw1'].up = false
    },
    restore: (n, b) => restoreLink(n, b, 'L-r2sw1'),
    active: (n) => !n.links['L-r2sw1']?.up,
    focus: { link: 'L-r2sw1' },
  },
  {
    id: 'cable-backup',
    title: 'Kabel putus, ada jalur cadangan',
    short: 'Link utama Router Utama ↔ Router Inti putus.',
    what: 'Link serat optik utama antar-router putus. OSPF di kedua router menyadari tetangganya hilang di link itu, menghitung ulang peta jalan, dan memakai link cadangan 100 Mbps. Paket ke Internet tetap sampai, hanya lewat jalan yang lebih lambat.',
    why: 'OSPF memilih jalur dengan cost total terendah. Normalnya link utama (cost 10) menang atas link cadangan (cost 100). Saat link utama hilang, hanya jalur cadangan yang tersisa, jadi itu yang dipakai.',
    fixHint: 'Sambungkan lagi link utama. OSPF akan kembali memilih jalur cost 10.',
    tries: [{ src: 'pc2', dst: 'internet', kind: 'ping', note: 'Berhasil lewat link cadangan' }],
    apply: (n) => {
      n.links['L-r12a'].up = false
    },
    restore: (n, b) => restoreLink(n, b, 'L-r12a'),
    active: (n) => !n.links['L-r12a']?.up,
    focus: { link: 'L-r12a' },
  },
  {
    id: 'router-down',
    title: 'Router mati',
    short: 'Router Utama (gateway ke Internet) mati.',
    what: 'Router Utama mati. Semua paket ke Internet gagal, karena hanya router ini yang terhubung ke penyedia internet dan melakukan NAT. Jaringan lokal tetap jalan: PC ke Server Kantor masih bisa, karena antar-VLAN dilayani Router Inti.',
    why: 'Router Inti kehilangan tetangga OSPF-nya, sehingga rute default 0.0.0.0/0 yang biasa dibagikan Router Utama hilang dari tabel routing. Tanpa rute, paket ke alamat Internet dibuang.',
    fixHint: 'Nyalakan lagi Router Utama.',
    tries: [
      { src: 'pc3', dst: 'internet', kind: 'ping', note: 'Gagal: tidak ada rute ke Internet' },
      { src: 'pc3', dst: 'srv', kind: 'ping', note: 'Berhasil: lokal tetap jalan' },
    ],
    apply: (n) => {
      n.devices['r1'].online = false
    },
    restore: (n, b) => restoreDevice(n, b, 'r1'),
    active: (n) => !n.devices['r1']?.online,
    focus: { device: 'r1' },
  },
  {
    id: 'dhcp-down',
    title: 'DHCP mati',
    short: 'Layanan DHCP di Router Inti dimatikan.',
    what: 'DHCP dimatikan, lalu Laptop Magang dinyalakan ulang. Laptop meminta alamat (DHCP Discover), tapi tidak ada yang menjawab. Akhirnya laptop memberi dirinya sendiri alamat APIPA 169.254.x.x yang tidak punya gateway, jadi tidak bisa ke mana-mana. Perangkat lain masih punya sewa alamat lama, jadi untuk sementara masih jalan.',
    why: 'DHCP adalah resepsionis yang membagikan nomor kamar (IP), gateway, dan DNS ke perangkat baru. Alamat 169.254.x.x berarti "saya tidak dapat jawaban dari DHCP".',
    fixHint: 'Nyalakan lagi DHCP, lalu Laptop Magang meminta alamat ulang.',
    tries: [{ src: 'pc6', dst: 'srv', kind: 'ping', note: 'Gagal: hanya punya APIPA' }],
    apply: (n) => {
      n.services.dhcp = false
      renewLease(n, 'pc6')
    },
    restore: (n, b) => {
      n.services.dhcp = b.services.dhcp
      renewLease(n, 'pc6')
    },
    active: (n) => !n.services.dhcp,
    focus: { device: 'pc6' },
  },
  {
    id: 'wrong-subnet',
    title: 'IP salah subnet',
    short: 'PC Keuangan diberi IP manual 192.168.50.25.',
    what: 'PC Keuangan diberi IP manual 192.168.50.25/24, padahal kabelnya ada di VLAN 10 Staf (192.168.10.0/24) dan gatewaynya 192.168.10.1. PC jadi terisolasi: ia menganggap gatewaynya ada di jaringan lain, dan perangkat lain di VLAN 10 juga tidak menganggapnya tetangga.',
    why: 'Subnet mask 255.255.255.0 seperti pagar kampung: tiga angka pertama alamat adalah nama kampung. 192.168.50.x dan 192.168.10.x beda kampung, jadi harus lewat router. Tapi PC tidak bisa menjangkau router-nya sendiri karena router itu ada di kampung lain.',
    fixHint: 'Kembalikan PC Keuangan ke DHCP, atau beri IP manual di 192.168.10.x yang belum dipakai.',
    tries: [{ src: 'pc2', dst: 'srv', kind: 'ping', note: 'Gagal: gateway beda jaringan' }],
    apply: (n) => {
      const d = n.devices['pc2']
      d.ipMode = 'static'
      d.ip = '192.168.50.25'
      d.prefix = 24
      d.gateway = '192.168.10.1'
      d.dns = '192.168.30.10'
    },
    restore: (n, b) => {
      restoreDevice(n, b, 'pc2')
      renewLease(n, 'pc2')
    },
    active: (n) => n.devices['pc2']?.ip === '192.168.50.25' && n.devices['pc2']?.ipMode === 'static',
    focus: { device: 'pc2' },
  },
  {
    id: 'dns-down',
    title: 'DNS mati',
    short: 'Layanan DNS di Server Kantor dimatikan.',
    what: 'Layanan DNS di Server Kantor mati. Ping ke alamat IP tetap berhasil, karena tidak butuh DNS. Tapi membuka website dengan nama, misalnya www.example.com, gagal karena nama itu tidak bisa diterjemahkan menjadi IP. HP Tamu tidak terpengaruh karena memakai DNS publik.',
    why: 'DNS adalah buku kontak jaringan: kita mengingat nama, komputer butuh nomor (IP). Kalau buku kontaknya hilang, kita masih bisa menelepon asal hafal nomornya.',
    fixHint: 'Nyalakan lagi layanan DNS di Server Kantor.',
    tries: [
      { src: 'pc4', dst: 'internet', kind: 'web', note: 'Gagal: nama tidak bisa diterjemahkan' },
      { src: 'pc4', dst: 'internet', kind: 'ping', note: 'Berhasil: ping langsung ke IP' },
    ],
    apply: (n) => {
      n.services.dns = false
    },
    restore: (n, b) => {
      n.services.dns = b.services.dns
    },
    active: (n) => !n.services.dns,
    focus: { device: 'srv' },
  },
  {
    id: 'loop',
    title: 'Loop dan badai broadcast',
    short: 'STP dimatikan di dua switch yang dihubungkan dua kabel.',
    what: 'Switch Lantai 1 dan Lantai 2 terhubung dua kabel (utama dan cadangan). Tanpa STP, frame broadcast (misalnya pertanyaan ARP) berputar terus di antara dua kabel itu, makin lama makin banyak. Kedua switch kebanjiran, dan paket biasa yang melewatinya gagal.',
    why: 'Frame Ethernet tidak punya TTL, jadi tidak pernah "kedaluwarsa" seperti paket IP. STP (Spanning Tree Protocol) mencegah ini dengan memblokir salah satu kabel. Kabel itu baru dibuka kalau kabel utama putus.',
    fixHint: 'Nyalakan lagi STP. Satu kabel diblokir lagi dan putaran berhenti.',
    tries: [
      { src: 'pc4', dst: 'srv', kind: 'ping', note: 'Gagal: switch kebanjiran' },
    ],
    apply: (n) => {
      n.services.stp = false
    },
    restore: (n, b) => {
      n.services.stp = b.services.stp
    },
    active: (n) => !n.services.stp,
    focus: { link: 'L-sw12b' },
  },
]

/** Kembalikan semua keadaan gangguan ke kondisi dasar (topologi bangunan pengguna tetap). */
export function restoreNormal(net: Net, base: Net) {
  for (const id of Object.keys(net.devices)) restoreDevice(net, base, id)
  for (const id of Object.keys(net.links)) restoreLink(net, base, id)
  net.services = { ...base.services }
  for (const [id, d] of Object.entries(net.devices)) {
    if (d.ipMode !== 'dhcp') {
      delete net.leases[id]
      continue
    }
    if (base.leases[id]) net.leases[id] = base.leases[id]
  }
  for (const [id, d] of Object.entries(net.devices)) {
    if (d.ipMode === 'dhcp') renewLease(net, id)
  }
}
