import { renewLease, hostCfg } from './engine.ts'
import { inNet } from './ip.ts'
import type { Net, Trip } from './types.ts'

export interface MissionFlags {
  sawFail?: boolean
  openedR1?: boolean
}

export interface Mission {
  id: string
  title: string
  goal: string
  hints: string[]
  /** Teks saat selesai. */
  done: string
  /** Ubah jaringan saat misi dimulai (opsional). */
  start?: (net: Net) => void
  /** Saran isi form kirim paket. */
  suggest?: { src: string; dst: string; kind: Trip['kind'] }
  /** Cek setelah paket selesai. */
  checkTrip?: (t: Trip, net: Net, f: MissionFlags) => boolean
  /** Cek setelah jaringan berubah. */
  checkNet?: (net: Net, f: MissionFlags) => boolean
}

const isClient = (net: Net, id: string) => ['pc', 'laptop'].includes(net.devices[id]?.type ?? '')

export const MISSIONS: Mission[] = [
  {
    id: 'm1',
    title: 'Ping pertama',
    goal: 'Kirim ping dari salah satu PC atau laptop ke Server Kantor dan pastikan balasannya pulang.',
    hints: [
      'Buka panel Kirim Paket di bawah layar.',
      'Pilih PC atau laptop di kolom "Dari", lalu Server Kantor di kolom "Ke".',
      'Pilih jenis Ping (ICMP), lalu tekan Kirim Paket. Perhatikan TTL berkurang saat lewat Router Inti.',
    ],
    done: 'Ping sampai dan balasannya pulang. Kamu baru saja melihat paket menyeberang dari VLAN 10 ke VLAN 30 lewat Router Inti.',
    suggest: { src: 'pc1', dst: 'srv', kind: 'ping' },
    checkTrip: (t, net) => t.ok && t.kind === 'ping' && isClient(net, t.src) && t.dst === 'srv',
  },
  {
    id: 'm2',
    title: 'Dari Wi-Fi ke Internet',
    goal: 'Buka website di Internet dari HP lewat Wi-Fi, lalu temukan langkah NAT di log.',
    hints: [
      'Asalnya HP Tamu atau HP Staf, tujuannya Internet.',
      'Pilih jenis Buka Website. Ada pertanyaan DNS dulu sebelum halamannya diminta.',
      'Di log, cari langkah "NAT: IP privat jadi IP publik" di Router Utama. Klik langkahnya untuk melihat header paket.',
    ],
    done: 'Halaman terbuka. Di Router Utama, IP privat HP diganti jadi IP publik 203.0.113.2 lewat NAT, lalu diterjemahkan balik saat balasan datang.',
    suggest: { src: 'hp1', dst: 'internet', kind: 'web' },
    checkTrip: (t, net) => t.ok && t.kind === 'web' && net.devices[t.src]?.type === 'phone' && t.dst === 'internet' && t.natUsed,
  },
  {
    id: 'm3',
    title: 'Kenapa tidak bisa internet?',
    goal: 'Tiba-tiba kantor tidak bisa internet. Coba kirim paket ke Internet, cari penyebabnya, lalu pulihkan sampai paket ke Internet berhasil lagi.',
    hints: [
      'Kirim ping dari sebuah PC ke Internet dan baca penjelasan kegagalannya.',
      'Perhatikan perangkat yang berwarna abu-abu di kanvas. Buka panel detailnya.',
      'Di panel Router Utama, tekan Nyalakan perangkat. Lalu kirim ping ke Internet sekali lagi.',
    ],
    done: 'Router Utama menyala lagi, OSPF membagikan rute default lagi, dan Internet kembali bisa dijangkau.',
    start: (n) => {
      n.devices['r1'].online = false
    },
    suggest: { src: 'pc4', dst: 'internet', kind: 'ping' },
    checkTrip: (t, net, f) => {
      if (!t.ok && t.dst === 'internet' && !net.devices['r1'].online) f.sawFail = true
      return t.ok && t.dst === 'internet' && net.devices['r1'].online && !!(f.sawFail || f.openedR1)
    },
  },
  {
    id: 'm4',
    title: 'Perbaiki IP manual',
    goal: 'PC Pemasaran diberi IP manual yang salah subnet. Beri IP manual yang benar, lalu buktikan dengan ping ke Server Kantor.',
    hints: [
      'Buka detail PC Pemasaran. Lihat IP, subnet mask, dan gateway-nya.',
      'Gateway VLAN 10 adalah 192.168.10.1, jadi IP-nya harus 192.168.10.x dengan subnet mask 255.255.255.0.',
      'Pakai angka yang belum dipakai dan di luar kolam DHCP (100–199), misalnya 192.168.10.55. Simpan, lalu ping Server Kantor.',
    ],
    done: 'PC Pemasaran sekarang satu "kampung" dengan gatewaynya dan bisa menjangkau jaringan lain.',
    start: (n) => {
      const d = n.devices['pc5']
      d.ipMode = 'static'
      d.ip = '192.168.50.25'
      d.prefix = 24
      d.gateway = '192.168.50.1'
      d.dns = '192.168.30.10'
    },
    suggest: { src: 'pc5', dst: 'srv', kind: 'ping' },
    checkTrip: (t, net) => {
      const d = net.devices['pc5']
      return t.ok && t.src === 'pc5' && d.ipMode === 'static' && !!d.ip && inNet(d.ip, '192.168.10.0', 24) && d.gateway === '192.168.10.1'
    },
  },
  {
    id: 'm5',
    title: 'Pisahkan tamu',
    goal: 'SSID Wi-Fi Tamu keliru dipetakan ke VLAN 10 Staf, jadi HP Tamu bisa masuk ke jaringan kantor. Pindahkan SSID Tamu ke VLAN 20, lalu buktikan HP Tamu tidak bisa menjangkau Server Kantor.',
    hints: [
      'Buka detail Access Point Wi-Fi. Ada pemetaan SSID ke VLAN.',
      'Ubah SSID Tamu ke VLAN 20. HP Tamu akan meminta IP baru dari kolam 192.168.20.x.',
      'Kirim ping dari HP Tamu ke Server Kantor. Paket harus diblokir oleh aturan isolasi tamu di Router Inti.',
    ],
    done: 'Tamu sekarang terisolasi di VLAN 20. Mereka tetap bisa ke Internet, tapi tidak bisa menyentuh server staf.',
    start: (n) => {
      const ap = n.devices['ap']
      ap.ssids = { ...(ap.ssids ?? {}), Tamu: 10 }
      renewLease(n, 'hp1')
    },
    suggest: { src: 'hp1', dst: 'srv', kind: 'ping' },
    checkTrip: (t, net) => {
      const vlan = net.devices['ap']?.ssids?.Tamu
      const c = net.devices['hp1'] ? hostCfg(net, net.devices['hp1']) : null
      return t.src === 'hp1' && !t.ok && t.fail?.code === 'acl-guest' && vlan === 20 && !!c?.ip && inNet(c.ip, '192.168.20.0', 24)
    },
  },
  {
    id: 'm6',
    title: 'Jalur cadangan',
    goal: 'Putuskan salah satu link utama (antar-router atau antar-switch), lalu buktikan paket tetap sampai lewat jalur cadangan.',
    hints: [
      'Ada dua pasang kabel ganda: Router Utama ↔ Router Inti, dan Switch Lantai 1 ↔ Switch Lantai 2. Salah satu dari tiap pasang bertanda "utama".',
      'Buka detail Router Inti atau Switch Lantai 2, lalu putuskan link utama di bagian Link.',
      'Kirim ping yang melewati pasangan kabel itu, misalnya PC Desain ke Internet. Lihat di log: paket lewat link cadangan.',
    ],
    done: 'Paket tetap sampai. Untuk link antar-router, OSPF memilih jalur cost terendah yang tersisa; untuk link antar-switch, STP membuka kabel cadangan yang tadinya diblokir.',
    suggest: { src: 'pc4', dst: 'internet', kind: 'ping' },
    checkTrip: (t, net) => {
      const mainDown = Object.values(net.links).some((l) => l.role === 'utama' && !l.up)
      return t.ok && t.usedBackup && mainDown
    },
  },
]
