import type { DeviceType, PacketKind } from '../sim/types.ts'

/** Penjelasan "Ini apa?" per jenis perangkat. */
export const WHAT_IS: Record<DeviceType, { what: string; analogy: string; fact: string }> = {
  internet: {
    what: 'Jaringan raksasa di luar gedung yang menghubungkan jutaan jaringan lain. Kantor ini tersambung ke Internet lewat penyedia layanan (ISP).',
    analogy: 'Seperti jalan raya antarkota. Jaringan kantor adalah kompleks perumahan, dan Router Utama adalah gerbang kompleksnya.',
    fact: 'Alamat 198.51.100.x dan 203.0.113.x di simulasi ini adalah blok alamat contoh yang memang disediakan untuk dokumentasi (RFC 5737), jadi tidak dipakai siapa pun di Internet sungguhan.',
  },
  router: {
    what: 'Router menghubungkan jaringan yang berbeda dan memilih jalan untuk paket berdasarkan alamat IP tujuan.',
    analogy: 'Seperti kurir paket di persimpangan. Ia membaca alamat tujuan, melihat peta, lalu menentukan belokan berikutnya.',
    fact: 'Setiap kali paket melewati router, nilai TTL berkurang satu. Kalau TTL habis, paket dibuang supaya paket yang tersesat tidak berputar selamanya.',
  },
  switch: {
    what: 'Switch menyambungkan banyak perangkat dalam satu jaringan lokal dan meneruskan frame berdasarkan MAC address.',
    analogy: 'Seperti resepsionis gedung yang hafal siapa duduk di meja mana. Surat langsung diantar ke meja yang benar, tidak dibagikan ke semua orang.',
    fact: 'Switch belajar sendiri. Setiap frame yang masuk, ia mencatat MAC pengirim dan port asalnya. Kalau tujuan belum dikenal, frame dikirim ke semua port di VLAN yang sama.',
  },
  server: {
    what: 'Komputer yang menyediakan layanan untuk perangkat lain, misalnya website internal, berbagi file, DNS, dan chat.',
    analogy: 'Seperti dapur kantor yang melayani pesanan dari semua lantai.',
    fact: 'Satu server bisa menjalankan banyak layanan sekaligus. Tiap layanan dibedakan dengan nomor port, misalnya HTTPS di port 443 dan DNS di port 53.',
  },
  pc: {
    what: 'Komputer meja yang dipakai karyawan. PC ini memakai kabel ke switch dan mendapat alamat IP otomatis dari DHCP.',
    analogy: 'Seperti penghuni kamar kos yang punya nomor kamar (IP address) dan nomor seri pintu (MAC address).',
    fact: 'Kalau DHCP tidak menjawab, Windows dan banyak sistem lain memberi dirinya sendiri alamat 169.254.x.x. Alamat ini hanya bisa dipakai bicara dengan tetangga di jaringan yang sama.',
  },
  laptop: {
    what: 'Komputer jinjing. Di simulasi ini laptop memakai kabel ke switch, sama seperti PC.',
    analogy: 'Seperti penghuni kos yang sering pindah meja. Setiap pindah jaringan, ia bisa mendapat nomor kamar (IP) baru dari DHCP.',
    fact: 'Kartu kabel dan kartu Wi-Fi pada laptop masing-masing punya MAC address sendiri.',
  },
  printer: {
    what: 'Printer yang tersambung ke jaringan sehingga bisa dipakai banyak komputer.',
    analogy: 'Seperti mesin fotokopi bersama di lorong yang alamatnya tidak pernah pindah.',
    fact: 'Printer jaringan biasanya diberi IP statis agar alamatnya tetap, sehingga komputer selalu bisa menemukannya. Pencetakan lewat IPP memakai port 631.',
  },
  ap: {
    what: 'Access point (AP) menyambungkan perangkat Wi-Fi ke jaringan kabel. AP ini memancarkan dua nama Wi-Fi (SSID): Kantor dan Tamu.',
    analogy: 'Seperti pintu samping gedung khusus tamu dan staf yang tidak membawa kabel. Setiap pintu bisa diarahkan ke ruangan (VLAN) yang berbeda.',
    fact: 'Satu AP bisa memancarkan beberapa SSID sekaligus, dan tiap SSID bisa dimasukkan ke VLAN berbeda lewat satu kabel trunk ke switch.',
  },
  phone: {
    what: 'Ponsel yang tersambung lewat Wi-Fi ke access point. Alamat IP-nya diberikan DHCP sesuai VLAN dari SSID yang dipakai.',
    analogy: 'Seperti tamu yang masuk lewat pintu samping, lalu diarahkan resepsionis ke ruang tunggu (VLAN Tamu) atau ruang kerja (VLAN Staf).',
    fact: 'Banyak HP modern memakai MAC address acak untuk tiap jaringan Wi-Fi demi menjaga privasi.',
  },
}

export interface Concept {
  id: string
  title: string
  text: string
  analogy: string
  look: string[]
  link?: string
  trip?: { src: string; dst: string; kind: PacketKind }
  note: string
}

export const CONCEPTS: Concept[] = [
  {
    id: 'ip',
    title: 'IP Address',
    text: 'Alamat logis setiap perangkat di jaringan, misalnya 192.168.10.101. Router memakai IP tujuan untuk memilih jalan.',
    analogy: 'Seperti alamat rumah lengkap: nama jalan menunjukkan kawasan (jaringan), nomor rumah menunjukkan rumahnya (perangkat).',
    look: ['pc1', 'srv'],
    trip: { src: 'pc1', dst: 'srv', kind: 'ping' },
    note: 'Lihat header paket: IP asal 192.168.10.101 dan IP tujuan 192.168.30.10 tidak berubah dari awal sampai akhir.',
  },
  {
    id: 'mac',
    title: 'MAC Address',
    text: 'Alamat fisik kartu jaringan, misalnya 02:57:01:00:00:01. MAC dipakai untuk antar-perangkat di satu jaringan lokal. Setiap kali paket melewati router, MAC asal dan tujuan diganti untuk lompatan berikutnya.',
    analogy: 'Seperti nomor seri pintu kamar. IP adalah alamat tujuan akhir di amplop, MAC adalah nama kurir yang mengantar dari satu titik ke titik berikutnya.',
    look: ['pc1', 'sw1', 'r2'],
    trip: { src: 'pc1', dst: 'srv', kind: 'ping' },
    note: 'Klik langkah di log dan bandingkan MAC asal dan tujuan sebelum dan sesudah Router Inti.',
  },
  {
    id: 'mask',
    title: 'Subnet Mask',
    text: 'Penanda bagian mana dari IP yang menunjukkan jaringan. Dengan mask 255.255.255.0 (/24), tiga angka pertama harus sama agar dua perangkat dianggap satu jaringan.',
    analogy: 'Seperti pagar kompleks. Tetangga di dalam pagar bisa didatangi langsung. Rumah di luar pagar harus lewat gerbang (gateway).',
    look: ['pc1', 'prn'],
    trip: { src: 'pc1', dst: 'prn', kind: 'file' },
    note: 'PC Resepsionis dan Printer Lantai 1 sama-sama 192.168.10.x, jadi paket langsung lewat switch tanpa router.',
  },
  {
    id: 'dhcp',
    title: 'DHCP',
    text: 'Layanan yang membagikan IP, subnet mask, gateway, dan DNS secara otomatis kepada perangkat yang baru tersambung. Di sini DHCP berjalan di Router Inti.',
    analogy: 'Seperti resepsionis kos yang memberi kunci kamar kosong kepada penghuni baru, lengkap dengan alamat dan nomor darurat.',
    look: ['r2', 'pc6'],
    note: 'Buka detail Laptop Magang dan tekan Minta IP baru. Coba juga skenario DHCP mati di Mode Gangguan.',
  },
  {
    id: 'dns',
    title: 'DNS',
    text: 'Layanan yang menerjemahkan nama seperti www.example.com menjadi alamat IP. Staf memakai DNS di Server Kantor, tamu memakai DNS publik.',
    analogy: 'Seperti buku kontak di HP: kita ingat nama, tetapi telepon butuh nomornya.',
    look: ['pc4', 'srv', 'internet'],
    trip: { src: 'pc4', dst: 'internet', kind: 'web' },
    note: 'Paket ungu adalah pertanyaan DNS. Setelah jawabannya datang, barulah halaman diminta.',
  },
  {
    id: 'vlan',
    title: 'VLAN',
    text: 'Cara membagi satu switch fisik menjadi beberapa jaringan terpisah. Di sini ada VLAN 10 Staf, VLAN 20 Tamu, dan VLAN 30 Server. Antar-VLAN harus lewat router.',
    analogy: 'Seperti satu gedung dengan beberapa lantai berkunci. Lift yang sama (switch), tetapi tiap kartu akses hanya membuka lantainya sendiri.',
    look: ['hp1', 'ap', 'srv'],
    trip: { src: 'hp1', dst: 'srv', kind: 'web' },
    note: 'HP Tamu ada di VLAN 20. Router Inti menolak paket dari VLAN Tamu ke VLAN Server, jadi percobaan ini memang gagal.',
  },
  {
    id: 'routing',
    title: 'Routing Dasar',
    text: 'Router menyimpan tabel routing: daftar jaringan tujuan dan arah keluarnya. Untuk tiap paket, router memilih baris yang paling cocok dengan IP tujuan, lalu mengurangi TTL satu.',
    analogy: 'Seperti papan petunjuk di persimpangan. Jakarta belok kiri, Bandung lurus, selain itu ikuti jalan tol.',
    look: ['r2', 'r1'],
    trip: { src: 'pc2', dst: 'internet', kind: 'ping' },
    note: 'Buka detail Router Inti untuk melihat tabel routing-nya. Rute 0.0.0.0/0 adalah jalan "selain itu" menuju Internet.',
  },
  {
    id: 'ospf',
    title: 'OSPF',
    text: 'Protokol yang membuat router saling bertukar peta jalan, lalu masing-masing memilih jalan dengan biaya (cost) paling kecil. Di sini link fiber 1 Gbps punya cost 10, link cadangan 100 Mbps punya cost 100.',
    analogy: 'Seperti aplikasi peta yang memilih rute tercepat. Kalau jalan utama ditutup, aplikasi langsung mencarikan jalan lain.',
    look: ['r1', 'r2'],
    link: 'L-r12a',
    trip: { src: 'pc2', dst: 'internet', kind: 'ping' },
    note: 'Paket memakai link utama (cost 10). Putuskan link utama di panel Router Inti, lalu kirim lagi: OSPF memilih link cadangan.',
  },
  {
    id: 'public',
    title: 'IP Publik vs Privat',
    text: 'IP privat (10.x, 172.16–31.x, 192.168.x) hanya berlaku di dalam jaringan lokal dan tidak diteruskan di Internet. IP publik unik di seluruh Internet. Kantor ini punya satu IP publik: 203.0.113.2.',
    analogy: 'IP privat seperti nomor kamar kos, IP publik seperti alamat jalan kosnya. Orang luar hanya tahu alamat jalannya.',
    look: ['r1', 'internet'],
    trip: { src: 'pc5', dst: 'internet', kind: 'web' },
    note: 'Lihat header di langkah NAT: IP asal berubah dari 192.168.10.x menjadi 203.0.113.2.',
  },
  {
    id: 'nat',
    title: 'NAT',
    text: 'Router Utama mengganti IP privat pengirim menjadi IP publik saat paket keluar ke Internet, mencatatnya di tabel NAT, lalu mengembalikannya saat balasan datang.',
    analogy: 'Seperti satpam kos yang mengirim surat atas nama alamat kos, lalu mengantar balasannya ke kamar yang benar.',
    look: ['r1', 'internet'],
    trip: { src: 'hp2', dst: 'internet', kind: 'web' },
    note: 'Setelah paket selesai, buka detail Router Utama dan lihat tabel NAT-nya.',
  },
]

export interface Question {
  q: string
  options: string[]
  answer: number
  why: string
}

export const QUIZ: Question[] = [
  {
    q: 'Perangkat mana yang meneruskan frame berdasarkan MAC address?',
    options: ['Router', 'Switch', 'Server DNS', 'Modem ISP'],
    answer: 1,
    why: 'Switch bekerja di jaringan lokal dan memakai tabel MAC. Router memakai IP address.',
  },
  {
    q: 'Saat paket melewati router, apa yang biasanya berubah?',
    options: ['IP asal dan tujuan', 'MAC asal dan tujuan, serta TTL berkurang satu', 'Isi pesan', 'Tidak ada yang berubah'],
    answer: 1,
    why: 'Router membuat frame baru untuk lompatan berikutnya, jadi MAC berganti, dan TTL berkurang satu. IP tetap, kecuali kena NAT.',
  },
  {
    q: 'Sebuah PC mendapat IP 169.254.12.7. Apa penyebab yang paling mungkin?',
    options: ['DNS mati', 'PC tidak mendapat jawaban dari DHCP', 'Router salah tabel', 'Kabel terlalu panjang'],
    answer: 1,
    why: 'Alamat 169.254.x.x (APIPA) dibuat sendiri oleh perangkat saat tidak ada jawaban DHCP.',
  },
  {
    q: 'Ping ke 198.51.100.80 berhasil, tetapi membuka www.example.com gagal. Layanan apa yang kemungkinan bermasalah?',
    options: ['DHCP', 'DNS', 'NAT', 'Switch'],
    answer: 1,
    why: 'Kalau IP bisa dijangkau tetapi nama tidak, berarti penerjemah nama (DNS) yang bermasalah.',
  },
  {
    q: 'Dengan subnet mask 255.255.255.0, mana yang satu jaringan dengan 192.168.10.101?',
    options: ['192.168.10.20', '192.168.20.101', '192.168.30.10', '10.0.0.1'],
    answer: 0,
    why: 'Dengan /24, tiga angka pertama harus sama: 192.168.10.',
  },
  {
    q: 'Apa tugas NAT di Router Utama?',
    options: [
      'Membagikan IP ke PC',
      'Menerjemahkan nama ke IP',
      'Mengganti IP privat menjadi IP publik saat keluar ke Internet',
      'Memisahkan VLAN',
    ],
    answer: 2,
    why: 'NAT mengganti IP privat ke IP publik dan mencatatnya agar balasan bisa dikembalikan ke perangkat yang benar.',
  },
  {
    q: 'Dua link menghubungkan dua router: cost 10 dan cost 100. Link mana yang dipilih OSPF?',
    options: ['Cost 100, karena lebih besar', 'Cost 10, karena biayanya paling kecil', 'Keduanya bergantian setiap paket', 'Yang kabelnya lebih pendek'],
    answer: 1,
    why: 'OSPF memilih total cost paling kecil. Link cost 100 baru dipakai kalau link cost 10 putus.',
  },
  {
    q: 'Kenapa HP Tamu tidak bisa membuka website di Server Kantor?',
    options: ['Karena HP tidak punya MAC', 'Karena VLAN Tamu sengaja diblokir ke VLAN Staf dan Server', 'Karena server mati', 'Karena Wi-Fi lebih lambat dari kabel'],
    answer: 1,
    why: 'Jaringan tamu dipisah dengan VLAN dan dibatasi aturan di router agar tamu hanya bisa ke Internet.',
  },
  {
    q: 'Mana yang termasuk IP privat?',
    options: ['8.8.8.8', '203.0.113.2', '192.168.30.10', '198.51.100.80'],
    answer: 2,
    why: '192.168.x.x termasuk rentang privat. Alamat ini tidak diteruskan di Internet.',
  },
  {
    q: 'Switch menerima frame untuk MAC yang belum ada di tabelnya. Apa yang dilakukan switch?',
    options: ['Membuang frame', 'Mengirim frame ke semua port di VLAN yang sama', 'Mengirim ke router', 'Menunggu sampai MAC dikenal'],
    answer: 1,
    why: 'Ini disebut flooding. Setelah tujuan menjawab, switch mencatat MAC-nya dan berikutnya mengirim langsung.',
  },
  {
    q: 'Apa fungsi gateway pada konfigurasi IP sebuah PC?',
    options: ['Alamat router untuk paket ke luar jaringan sendiri', 'Alamat server DNS', 'Nama Wi-Fi', 'Alamat MAC switch'],
    answer: 0,
    why: 'Paket ke jaringan lain dikirim dulu ke gateway, yaitu alamat router di jaringan PC itu.',
  },
  {
    q: 'Dua switch disambung dengan dua kabel dan STP dimatikan. Apa yang terjadi?',
    options: ['Kecepatan jadi dua kali lipat', 'Frame broadcast berputar terus dan jaringan banjir (broadcast storm)', 'Tidak ada pengaruh', 'Switch otomatis menjadi router'],
    answer: 1,
    why: 'Tanpa STP, frame broadcast berputar di lingkaran kabel tanpa henti. STP memblokir salah satu jalur untuk mencegahnya.',
  },
]

export interface TourStop {
  id: string
  title: string
  text: string
}

export const TOUR: TourStop[] = [
  {
    id: 'internet',
    title: 'Internet',
    text: 'Semua dimulai dari sini. Internet adalah jaringan di luar gedung. Kantor tersambung lewat satu IP publik: 203.0.113.2.',
  },
  {
    id: 'r1',
    title: 'Router Utama',
    text: 'Gerbang kantor ke Internet. Router ini menjalankan NAT: IP privat di dalam kantor diganti menjadi IP publik saat keluar.',
  },
  {
    id: 'r2',
    title: 'Router Inti',
    text: 'Menghubungkan VLAN Staf, Tamu, dan Server, membagikan IP lewat DHCP, dan bertukar peta jalan dengan Router Utama lewat OSPF. Ada dua link ke Router Utama: utama dan cadangan.',
  },
  {
    id: 'sw1',
    title: 'Switch Lantai 1',
    text: 'Menyambungkan perangkat di lantai 1 dan meneruskan frame berdasarkan MAC address. Dua kabel ke Switch Lantai 2 dijaga STP agar tidak membuat putaran.',
  },
  {
    id: 'srv',
    title: 'Server Kantor',
    text: 'Ada di VLAN 30 dengan IP statis 192.168.30.10. Melayani website internal, berbagi file, DNS, dan chat.',
  },
  {
    id: 'pc1',
    title: 'PC Resepsionis',
    text: 'PC staf di VLAN 10. IP-nya didapat otomatis dari DHCP. Paket ke jaringan lain dikirim dulu ke gateway 192.168.10.1.',
  },
  {
    id: 'ap',
    title: 'Access Point Wi-Fi',
    text: 'Memancarkan Wi-Fi Kantor (VLAN 10) dan Wi-Fi Tamu (VLAN 20). Garis putus-putus menandakan sambungan tanpa kabel.',
  },
]

export const HELP = [
  { k: 'Putar tampilan', v: 'Seret dengan klik kiri, atau geser dengan satu jari.' },
  { k: 'Perbesar dan perkecil', v: 'Gulir roda mouse, cubit dengan dua jari, atau pakai tombol + dan −.' },
  { k: 'Geser tampilan', v: 'Seret dengan klik kanan, atau geser dengan dua jari.' },
  { k: 'Lihat perangkat', v: 'Klik perangkat atau labelnya. Di HP, ketuk sekali untuk menyorot, ketuk lagi untuk membuka detail.' },
  { k: 'Kembali ke awal', v: 'Tekan tombol Seluruh jaringan atau logo PaketJalan.' },
  { k: 'Papan ketik', v: 'Tab untuk berpindah, Enter untuk memilih, Esc untuk menutup panel.' },
]
