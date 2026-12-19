export type DeviceType =
  | 'internet'
  | 'router'
  | 'switch'
  | 'server'
  | 'pc'
  | 'laptop'
  | 'printer'
  | 'ap'
  | 'phone'

export type Floor = 'net' | 'l1' | 'l2'

export interface RouterIf {
  id: string
  /** Nama port, mis. Gi0/0.10 */
  name: string
  link: string
  /** VLAN untuk sub-antarmuka (router-on-a-stick). Kosong = tanpa tag. */
  vlan?: number
  ip: string
  prefix: number
  mac: string
}

export interface Device {
  id: string
  name: string
  type: DeviceType
  floor: Floor
  x: number
  z: number
  mac: string
  online: boolean
  /** Konfigurasi IP untuk perangkat ujung dan IP manajemen switch/AP. */
  ipMode?: 'dhcp' | 'static'
  ip?: string
  prefix?: number
  gateway?: string
  dns?: string
  /** VLAN port akses (atau VLAN manajemen). */
  vlan?: number
  /** Untuk HP: SSID yang dipakai; VLAN diambil dari pemetaan SSID di access point. */
  ssid?: string
  services?: Service[]
  ifaces?: RouterIf[]
  /** Untuk access point: SSID -> VLAN. */
  ssids?: Record<string, number>
  /** Dibuat pengguna di mode bangun. */
  custom?: boolean
}

export type Service = 'web' | 'file' | 'dns' | 'chat' | 'print' | 'dhcp'

export type Medium = 'copper' | 'fiber' | 'wifi' | 'wan'

export interface Link {
  id: string
  a: string
  b: string
  aPort: string
  bPort: string
  medium: Medium
  /** Mbps */
  speed: number
  up: boolean
  /** Membawa banyak VLAN (802.1Q). */
  trunk: boolean
  /** Biaya OSPF bila link antar-router. */
  ospfCost?: number
  role?: 'utama' | 'cadangan'
  custom?: boolean
}

export interface NetServices {
  dhcp: boolean
  dns: boolean
  nat: boolean
  stp: boolean
  guestIsolation: boolean
}

export interface Net {
  devices: Record<string, Device>
  links: Record<string, Link>
  services: NetServices
  /** Sewa DHCP: id perangkat -> IP. */
  leases: Record<string, string>
  /** Sewa terakhir yang pernah dipakai (dasar alamat APIPA yang mudah dikenali). */
  lastLeases?: Record<string, string>
}

export type PacketKind = 'ping' | 'web' | 'file' | 'chat'

export interface Header {
  srcIp: string
  dstIp: string
  srcMac: string
  dstMac: string
  ttl: number
  proto: string
  /** Port asal dan tujuan (TCP/UDP), atau nomor ID untuk ICMP (di sport). */
  sport?: number
  dport?: number
  vlan?: number
  /** Catatan NAT di titik ini, bila ada. */
  nat?: string
}

export interface Seg {
  link: string
  from: string
  to: string
  hdr: Header
  /** Pembelajaran tabel MAC yang terjadi saat frame tiba di switch tujuan segmen. */
  learn?: { sw: string; mac: string; port: string }[]
  /** Frame kendali ARP (tidak dihitung sebagai lompatan data). */
  ctl?: 'arp-req' | 'arp-rep'
}

export type StepKind = 'start' | 'arp' | 'switch' | 'ap' | 'route' | 'nat' | 'dns' | 'tcp' | 'tls' | 'arrive' | 'fail' | 'info'

export interface Step {
  kind: StepKind
  title: string
  text: string
  device?: string
  link?: string
  /** Langkah tampil setelah sekian segmen selesai dianimasikan. */
  at: number
  hdr?: Header
}

export interface Failure {
  code: string
  title: string
  why: string
  fix: string
  device?: string
  link?: string
  /** Gangguan yang bisa dipulihkan tombol Perbaiki otomatis. */
  fixable: boolean
}

export interface Leg {
  label: string
  kind: PacketKind | 'dns' | 'reply' | 'tcp' | 'tls'
  /** Dianimasikan lebih cepat (jabat tangan TCP/TLS). */
  fast?: boolean
  segs: Seg[]
  steps: Step[]
  ok: boolean
  fail?: Failure
  /** Simulasi milidetik. */
  ms: number
  natUsed: boolean
  /** Perubahan tabel (ARP, NAT, DNS) yang terjadi tepat saat langkah `step` di leg ini tampil. */
  events?: { step: number; ev: TableEvent }[]
}

/** Satu perubahan tabel yang terikat pada satu langkah. */
export type TableEvent =
  | { t: 'arp'; dev: string; ip: string; mac: string }
  | { t: 'nat'; key: string; inside: string; insidePort?: number; outside: string; outsidePort?: number; proto: string; dest: string; destPort?: number }
  | { t: 'nat-hit'; key: string }
  | { t: 'nat-end'; key: string }
  | { t: 'dns'; name: string; ip: string }

export interface Trip {
  kind: PacketKind
  src: string
  dst: string
  legs: Leg[]
  ok: boolean
  fail?: Failure
  hops: number
  path: string[]
  ms: number
  natUsed: boolean
  usedBackup: boolean
  routers: string[]
}
