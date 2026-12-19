import type { Header } from '../sim/types.ts'

/** Konsep latihan, berurutan sesuai alur belajar. */
export type ConceptId = 'ip' | 'mac' | 'arp' | 'gateway' | 'vlan' | 'dhcp' | 'dns' | 'nat' | 'diagnosis'

export const CONCEPT_ORDER: ConceptId[] = ['ip', 'mac', 'arp', 'gateway', 'vlan', 'dhcp', 'dns', 'nat', 'diagnosis']

export const CONCEPT_NAME: Record<ConceptId, string> = {
  ip: 'Alamat IP',
  mac: 'Switch dan MAC',
  arp: 'ARP',
  gateway: 'Gateway dan router',
  vlan: 'VLAN',
  dhcp: 'DHCP',
  dns: 'DNS',
  nat: 'NAT',
  diagnosis: 'Diagnosis campuran',
}

/** Satu soal yang mengajar: pilihan, penjelasan, jebakan, dan petunjuk bertahap. */
export interface AskQ {
  id: string
  concept: ConceptId
  q: string
  options: string[]
  answer: number
  /** Kenapa jawaban benar itu benar, satu atau dua kalimat. */
  why: string
  /** Penjelasan jebakan bila pilihan tertentu dipilih. */
  traps?: (string | undefined)[]
  /** Petunjuk kecil dulu, lalu petunjuk yang lebih jelas. */
  hints: [string, string]
  /** Perangkat atau link yang membuktikan jawaban, disorot di peta. */
  proof?: { device?: string; link?: string; devices?: string[]; text?: string }
  /** Tampilan pendukung: header paket atau tabel pada satu momen. */
  header?: Header
  table?: { caption: string; head: string[]; rows: string[][]; note?: string }
}

/** Hasil satu soal. Skor: 1 tanpa bantuan, 0,5 dengan petunjuk atau percobaan kedua, 0 bila jawaban dibuka. */
export interface AskResult {
  correct: boolean
  tries: number
  hints: number
  revealed: boolean
  skipped?: boolean
  points: number
}
