import type { Net, PacketKind } from '../sim/types.ts'
import { renewLease } from '../sim/engine.ts'
import type { AskQ, ConceptId } from './types.ts'

export interface Diagnosis {
  id: string
  concept: ConceptId
  /** Gejala yang dilihat pengguna. */
  symptom: string
  /** Pertanyaan tebakan sebelum mulai (opsional). */
  pre?: AskQ
  /** Paket uji yang bisa dikirim. */
  tests: { src: string; dst: string; kind: PacketKind; label: string }[]
  /** Tempat yang layak diperiksa. */
  look: { label: string; device?: string; tables?: boolean }[]
  /** Pilih penyebab. */
  cause: AskQ
  /** Bukti di simulasi yang menunjuk ke penyebab. */
  evidence: { text: string; device?: string; link?: string }
  /** Langkah perbaikan, dalam bahasa manusia. */
  fix: string[]
  apply: (net: Net) => void
  /** Paket uji setelah diperbaiki. */
  after: { src: string; dst: string; kind: PacketKind; label: string }
}

const causeOpts = (right: string, wrong: [string, string][]) => {
  const pos = right.length % (wrong.length + 1)
  const options = wrong.map((w) => w[0])
  const traps: (string | undefined)[] = wrong.map((w) => w[1])
  options.splice(pos, 0, right)
  traps.splice(pos, 0, undefined)
  return { options, answer: pos, traps }
}

export const DIAGNOSES: Record<string, Diagnosis> = {
  'dx-dhcp': {
    id: 'dx-dhcp',
    concept: 'dhcp',
    symptom: 'Laptop Magang baru dinyalakan ulang dan tidak bisa membuka apa pun, padahal PC lain di lantai yang sama masih jalan.',
    pre: {
      id: 'dx-dhcp-tebak',
      concept: 'dhcp',
      q: 'Tebak dulu: kalau DHCP mati, alamat apa yang didapat laptop yang baru menyala?',
      ...causeOpts('Alamat 169.254.x.x (APIPA) tanpa gateway', [
        ['Alamat lamanya tetap dipakai selamanya', 'Jebakannya: sewa alamat yang sudah dilepas saat menyala ulang tidak bisa dipakai lagi tanpa jawaban DHCP.'],
        ['192.168.10.1, alamat gateway', 'Jebakannya: itu alamat Router Inti. Perangkat tidak mengambil alamat milik router.'],
        ['Tidak dapat alamat sama sekali', 'Jebakannya: perangkat membuat alamat cadangan sendiri, yaitu APIPA.'],
      ]),
      why: 'Tanpa jawaban DHCP, perangkat memberi dirinya sendiri alamat 169.254.x.x (APIPA). Alamat ini tidak punya gateway dan DNS.',
      hints: ['Perangkat tidak diam saja kalau tidak ada yang menjawab.', 'Alamat cadangan itu diawali 169.254.'],
    },
    tests: [
      { src: 'pc6', dst: 'srv', kind: 'ping', label: 'Ping Laptop Magang ke Server Kantor' },
      { src: 'pc5', dst: 'srv', kind: 'ping', label: 'Ping PC Pemasaran ke Server Kantor' },
    ],
    look: [
      { label: 'Buka detail Laptop Magang', device: 'pc6' },
      { label: 'Buka detail Router Inti', device: 'r2' },
    ],
    cause: {
      id: 'dx-dhcp-sebab',
      concept: 'dhcp',
      q: 'Apa penyebab Laptop Magang tidak bisa ke mana-mana?',
      ...causeOpts('Layanan DHCP di Router Inti mati', [
        ['Server Kantor mati sehingga tidak menjawab', 'Jebakannya: PC Pemasaran masih bisa ping Server Kantor, jadi server hidup.'],
        ['Kabel dari Switch Lantai 2 ke lantai 1 putus', 'Jebakannya: PC Pemasaran di switch yang sama masih jalan.'],
        ['DNS di Server Kantor tidak menjawab', 'Jebakannya: ping ke alamat IP juga gagal, padahal ping tidak butuh DNS.'],
      ]),
      why: 'Laptop Magang hanya punya alamat 169.254.x.x. Artinya tidak ada jawaban DHCP. PC lain masih punya sewa alamat lama, jadi untuk sementara masih jalan.',
      hints: ['Lihat alamat IP di detail Laptop Magang.', 'Alamat 169.254.x.x berarti perangkat tidak mendapat jawaban dari pembagi alamat.'],
      proof: { device: 'pc6', text: 'Detail Laptop Magang: alamat APIPA, tanpa gateway dan DNS.' },
    },
    evidence: { device: 'pc6', text: 'Laptop Magang memakai alamat APIPA 169.254.x.x tanpa gateway. Di panel Router Inti, layanan DHCP mati.' },
    fix: ['Nyalakan lagi layanan DHCP di Router Inti.', 'Minta Laptop Magang meminta alamat ulang (DHCP).'],
    apply: (n) => {
      n.services.dhcp = false
      renewLease(n, 'pc6')
    },
    after: { src: 'pc6', dst: 'srv', kind: 'ping', label: 'Ping Laptop Magang ke Server Kantor' },
  },
  'dx-dns': {
    id: 'dx-dns',
    concept: 'dns',
    symptom: 'PC Desain bisa ping 198.51.100.80 (alamat contoh di Internet), tetapi www.example.com tidak mau terbuka.',
    tests: [
      { src: 'pc4', dst: 'internet', kind: 'ping', label: 'Ping PC Desain ke Internet' },
      { src: 'pc4', dst: 'internet', kind: 'web', label: 'Buka website dari PC Desain' },
    ],
    look: [
      { label: 'Buka detail Server Kantor', device: 'srv' },
      { label: 'Buka tabel jaringan', tables: true },
    ],
    cause: {
      id: 'dx-dns-sebab',
      concept: 'dns',
      q: 'Ping ke alamat IP berhasil, tetapi membuka nama situs gagal. Apa penyebabnya?',
      ...causeOpts('Layanan DNS di Server Kantor mati', [
        ['NAT di Router Utama berhenti bekerja', 'Jebakannya: ping ke Internet berhasil, dan ping juga melewati NAT. Jadi NAT bekerja.'],
        ['Kabel WAN ke penyedia internet putus', 'Jebakannya: kalau kabel WAN putus, ping ke Internet juga gagal.'],
        ['PC Desain tidak punya gateway', 'Jebakannya: tanpa gateway, ping ke Internet juga gagal.'],
      ]),
      why: 'Ping memakai alamat IP langsung, jadi tidak butuh DNS. Membuka situs butuh DNS untuk menerjemahkan nama menjadi IP. Hanya bagian itu yang gagal.',
      hints: ['Apa bedanya ping ke IP dan membuka nama situs?', 'Siapa yang menerjemahkan nama menjadi alamat IP?'],
      proof: { device: 'srv', text: 'Log pengiriman website berhenti di langkah DNS di Server Kantor.' },
    },
    evidence: { device: 'srv', text: 'Log Buka website berhenti di pertanyaan DNS: Server Kantor tidak menjawab karena layanan DNS-nya mati.' },
    fix: ['Nyalakan lagi layanan DNS di Server Kantor.'],
    apply: (n) => {
      n.services.dns = false
    },
    after: { src: 'pc4', dst: 'internet', kind: 'web', label: 'Buka website dari PC Desain' },
  },
  'dx-acl': {
    id: 'dx-acl',
    concept: 'vlan',
    symptom: 'HP Staf tiba-tiba tidak bisa membuka website intranet di Server Kantor, padahal Internet tetap jalan.',
    tests: [
      { src: 'hp2', dst: 'srv', kind: 'web', label: 'Buka website intranet dari HP Staf' },
      { src: 'hp2', dst: 'internet', kind: 'web', label: 'Buka website Internet dari HP Staf' },
    ],
    look: [
      { label: 'Buka detail HP Staf', device: 'hp2' },
      { label: 'Buka aturan di Router Inti', device: 'r2' },
    ],
    cause: {
      id: 'dx-acl-sebab',
      concept: 'vlan',
      q: 'Kenapa HP Staf ditolak ke Server Kantor tetapi bisa ke Internet?',
      ...causeOpts('HP Staf tersambung ke SSID Tamu (VLAN 20)', [
        ['Server Kantor mati sejak pagi', 'Jebakannya: perangkat staf lain masih bisa ke Server Kantor.'],
        ['DNS tidak bisa menjawab nama apa pun', 'Jebakannya: website Internet dari HP yang sama terbuka, jadi DNS bekerja.'],
        ['Access point Wi-Fi rusak dan putus-putus', 'Jebakannya: HP Staf masih bisa ke Internet lewat access point yang sama.'],
      ]),
      why: 'Detail HP Staf menunjukkan alamat 192.168.20.x dari SSID Tamu. Router Inti menolak lalu lintas dari VLAN 20 ke VLAN Server, tetapi tetap mengizinkan ke Internet.',
      hints: ['Lihat alamat IP HP Staf sekarang. Jaringan mana itu?', 'Aturan ACL di Router Inti menolak VLAN 20 ke VLAN 10 dan 30.'],
      proof: { device: 'hp2', text: 'HP Staf memakai alamat 192.168.20.x dari SSID Tamu.' },
    },
    evidence: { device: 'r2', text: 'HP Staf tersambung ke SSID Tamu dan mendapat 192.168.20.x. ACL di Router Inti menolak VLAN 20 ke Server Kantor.' },
    fix: ['Sambungkan HP Staf kembali ke SSID Kantor.', 'Biarkan HP Staf meminta alamat baru dari VLAN 10.'],
    apply: (n) => {
      n.devices['hp2'].ssid = 'Tamu'
      renewLease(n, 'hp2')
    },
    after: { src: 'hp2', dst: 'srv', kind: 'web', label: 'Buka website intranet dari HP Staf' },
  },
  'dx-cable': {
    id: 'dx-cable',
    concept: 'diagnosis',
    symptom: 'Semua perangkat di kantor tidak bisa ke Server Kantor dan Internet, tetapi PC Resepsionis masih bisa mengirim file ke Printer Lantai 1.',
    tests: [
      { src: 'pc1', dst: 'srv', kind: 'ping', label: 'Ping PC Resepsionis ke Server Kantor' },
      { src: 'pc1', dst: 'prn', kind: 'ping', label: 'Ping PC Resepsionis ke Printer Lantai 1' },
    ],
    look: [
      { label: 'Buka detail Switch Lantai 1', device: 'sw1' },
      { label: 'Buka detail Router Inti', device: 'r2' },
    ],
    cause: {
      id: 'dx-cable-sebab',
      concept: 'diagnosis',
      q: 'Paket di dalam satu VLAN berhasil, tetapi semua yang perlu router gagal. Apa penyebabnya?',
      ...causeOpts('Kabel Switch Lantai 1 ke Router Inti putus', [
        ['Printer Lantai 1 rusak dan membanjiri jaringan', 'Jebakannya: justru ping ke printer yang berhasil.'],
        ['Layanan DHCP mati sehingga tidak ada alamat', 'Jebakannya: PC Resepsionis masih punya alamat 192.168.10.x yang sah.'],
        ['Router Utama mati total', 'Jebakannya: kalau hanya Router Utama yang mati, PC masih bisa ke Server Kantor lewat Router Inti.'],
      ]),
      why: 'Switch masih bisa menyambungkan perangkat satu VLAN, jadi ping ke printer berhasil. Gateway semua VLAN ada di Router Inti, dan jalan ke sana hanya satu kabel. Kalau kabel itu putus, semua yang perlu router gagal.',
      hints: ['Apa bedanya ping ke printer dan ke server?', 'Satu-satunya jalan dari switch ke gateway adalah satu kabel.'],
      proof: { link: 'L-r2sw1', text: 'Link Router Inti ke Switch Lantai 1 tampil putus di peta.' },
    },
    evidence: { link: 'L-r2sw1', text: 'Link Router Inti ke Switch Lantai 1 putus. Log ping ke Server Kantor berhenti saat mencari gateway.' },
    fix: ['Sambungkan lagi kabel Router Inti ke Switch Lantai 1.', 'Di jaringan sungguhan, pasang kabel kedua supaya tidak ada titik gagal tunggal.'],
    apply: (n) => {
      n.links['L-r2sw1'].up = false
    },
    after: { src: 'pc1', dst: 'srv', kind: 'ping', label: 'Ping PC Resepsionis ke Server Kantor' },
  },
  'dx-dup': {
    id: 'dx-dup',
    concept: 'diagnosis',
    symptom: 'PC Keuangan tidak mendapat balasan saat ping Server Kantor, padahal PC Resepsionis lancar. Seseorang baru saja mengatur Laptop Admin secara manual.',
    tests: [
      { src: 'pc2', dst: 'srv', kind: 'ping', label: 'Ping PC Keuangan ke Server Kantor' },
      { src: 'pc1', dst: 'srv', kind: 'ping', label: 'Ping PC Resepsionis ke Server Kantor' },
    ],
    look: [
      { label: 'Buka detail PC Keuangan', device: 'pc2' },
      { label: 'Buka detail Laptop Admin', device: 'pc3' },
    ],
    cause: {
      id: 'dx-dup-sebab',
      concept: 'diagnosis',
      q: 'Kenapa balasan untuk PC Keuangan tidak sampai?',
      ...causeOpts('Laptop Admin memakai IP yang sama', [
        ['Server Kantor memblokir PC Keuangan', 'Jebakannya: Server Kantor menjawab, tetapi jawabannya tidak sampai ke perangkat yang benar.'],
        ['Kabel PC Keuangan ke switch putus', 'Jebakannya: paket dari PC Keuangan berhasil sampai ke server, jadi kabelnya tersambung.'],
        ['DNS gagal menerjemahkan nama server', 'Jebakannya: ping ke alamat IP tidak butuh DNS.'],
      ]),
      why: 'Laptop Admin diberi IP manual 192.168.10.102, sama dengan alamat PC Keuangan. Saat Router Inti bertanya lewat ARP siapa pemilik alamat itu, ada dua yang menjawab.',
      hints: ['Bandingkan alamat IP PC Keuangan dan Laptop Admin.', 'Setiap perangkat di satu jaringan butuh alamat yang unik.'],
      proof: { devices: ['pc2', 'pc3'], device: 'pc3', text: 'PC Keuangan dan Laptop Admin sama-sama 192.168.10.102.' },
    },
    evidence: { device: 'pc3', text: 'Laptop Admin dan PC Keuangan sama-sama memakai 192.168.10.102. Log balasan berhenti di Router Inti karena ARP mendapat dua jawaban.' },
    fix: ['Kembalikan Laptop Admin ke DHCP, atau beri IP manual yang belum dipakai.'],
    apply: (n) => {
      const d = n.devices['pc3']
      d.ipMode = 'static'
      d.ip = '192.168.10.102'
      d.prefix = 24
      d.gateway = '192.168.10.1'
      d.dns = '192.168.30.10'
      delete n.leases['pc3']
    },
    after: { src: 'pc2', dst: 'srv', kind: 'ping', label: 'Ping PC Keuangan ke Server Kantor' },
  },
  'dx-gw': {
    id: 'dx-gw',
    concept: 'gateway',
    symptom: 'PC Pemasaran diatur manual. Ia bisa ping PC Desain di jaringan yang sama, tetapi tidak bisa ke Server Kantor atau Internet.',
    tests: [
      { src: 'pc5', dst: 'pc4', kind: 'ping', label: 'Ping PC Pemasaran ke PC Desain' },
      { src: 'pc5', dst: 'srv', kind: 'ping', label: 'Ping PC Pemasaran ke Server Kantor' },
    ],
    look: [{ label: 'Buka detail PC Pemasaran', device: 'pc5' }],
    cause: {
      id: 'dx-gw-sebab',
      concept: 'gateway',
      q: 'Satu jaringan berhasil, beda jaringan gagal. Apa penyebabnya?',
      ...causeOpts('Gateway PC Pemasaran salah ketik', [
        ['IP PC Pemasaran berada di subnet lain', 'Jebakannya: ping ke PC Desain di 192.168.10.x berhasil, jadi IP-nya satu jaringan.'],
        ['Server Kantor mati atau dimatikan', 'Jebakannya: perangkat lain masih bisa ke Server Kantor.'],
        ['Switch Lantai 2 rusak dan membuang frame', 'Jebakannya: ping ke PC Desain lewat switch yang sama berhasil.'],
      ]),
      why: 'Untuk tujuan di jaringan lain, PC mengirim ke gateway. Gateway 192.168.10.254 tidak dimiliki perangkat mana pun, jadi pertanyaan ARP tidak dijawab dan paket tidak pernah berangkat. Gateway yang benar 192.168.10.1.',
      hints: ['Lihat isi kolom gateway di detail PC Pemasaran.', 'Gateway VLAN 10 adalah alamat Router Inti di jaringan itu.'],
      proof: { device: 'pc5', text: 'Detail PC Pemasaran: gateway 192.168.10.254.' },
    },
    evidence: { device: 'pc5', text: 'Gateway PC Pemasaran tertulis 192.168.10.254. Log ping ke Server Kantor berhenti karena tidak ada yang memiliki alamat gateway itu.' },
    fix: ['Ganti gateway PC Pemasaran menjadi 192.168.10.1, atau kembalikan ke DHCP.'],
    apply: (n) => {
      const d = n.devices['pc5']
      d.ipMode = 'static'
      d.ip = '192.168.10.55'
      d.prefix = 24
      d.gateway = '192.168.10.254'
      d.dns = '192.168.30.10'
      delete n.leases['pc5']
    },
    after: { src: 'pc5', dst: 'srv', kind: 'ping', label: 'Ping PC Pemasaran ke Server Kantor' },
  },
}
