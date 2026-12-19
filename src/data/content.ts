import type { ConceptId } from '../practice/types.ts'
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
  /** Kosongkan tabel yang dipelajari dulu agar langkah awal (misalnya ARP) terlihat. */
  fresh?: boolean
  /** Perangkat yang dibuka detailnya setelah tombol ditekan. */
  select?: string
  /** Buka jendela Tabel jaringan setelah tombol ditekan. */
  tables?: boolean
  /** Latihan singkat dengan jawaban yang bisa dibuka. */
  exercise?: { q: string; a: string }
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
    note: 'Lihat header paket: selama paket tetap di dalam jaringan kantor, IP asal 192.168.10.101 dan IP tujuan 192.168.30.10 tetap sama di setiap lompatan. Yang berganti hanya MAC. IP asal baru berubah kalau paket keluar ke Internet, karena NAT di Router Utama menggantinya dengan IP publik.',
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
    note: 'Paket bertanda DNS adalah pertanyaan nama. Server Kantor meneruskan pertanyaan ke DNS di Internet, lalu menyimpan jawabannya selama 5 menit. Setelah jawabannya datang, barulah koneksi ke situs dibuka.',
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
    text: 'IP privat (10.x, 172.16–31.x, 192.168.x) hanya berlaku di dalam jaringan lokal dan tidak diteruskan di Internet. IP publik unik di seluruh Internet. Kantor ini punya satu IP publik: 203.0.113.2. Alamat 203.0.113.x dan nama www.example.com di simulasi ini adalah alamat contoh yang memang disediakan untuk dokumentasi, jadi tidak menunjuk ke kantor sungguhan.',
    analogy: 'IP privat seperti nomor kamar kos, IP publik seperti alamat jalan kosnya. Orang luar hanya tahu alamat jalannya.',
    look: ['r1', 'internet'],
    trip: { src: 'pc5', dst: 'internet', kind: 'web' },
    note: 'Lihat header di langkah NAT: IP asal berubah dari 192.168.10.x menjadi 203.0.113.2, dan port asal ikut diganti.',
  },
  {
    id: 'nat',
    title: 'NAT',
    text: 'Router Utama mengganti IP privat pengirim menjadi IP publik saat paket keluar ke Internet, lalu mengembalikannya saat balasan datang. Karena semua perangkat kantor berbagi satu IP publik, router juga mengganti port asal (PAT, Port Address Translation). Setiap pasangan IP privat dan port dicatat di tabel NAT dengan port publik yang berbeda, sehingga balasan selalu kembali ke perangkat yang benar.',
    analogy: 'Seperti satpam kos yang mengirim surat atas nama alamat kos, lalu mengantar balasannya ke kamar yang benar.',
    look: ['r1', 'internet'],
    trip: { src: 'hp2', dst: 'internet', kind: 'web' },
    note: 'Perhatikan tabel NAT di panel Kirim paket: barisnya baru muncul tepat saat paket tiba di Router Utama dan keluar ke Internet. IP dan port privat di kiri, IP publik dan port pengganti di kanan. Saat balasan masuk, baris yang sama disorot lagi.',
  },
  {
    id: 'arp',
    title: 'ARP',
    text: 'Sebelum mengirim frame ke IP di jaringan yang sama, perangkat harus tahu MAC tujuannya. ARP bertanya ke semua perangkat di VLAN itu ("siapa pemilik 192.168.10.20?"), lalu pemiliknya menjawab langsung. Jawabannya disimpan di cache ARP supaya tidak perlu bertanya lagi.',
    analogy: 'Seperti berteriak di lorong menanyakan siapa yang bernama Budi, lalu Budi menjawab dari pintunya. Setelah itu kamu mencatat nomor pintunya.',
    look: ['pc1', 'prn'],
    trip: { src: 'pc1', dst: 'prn', kind: 'ping' },
    fresh: true,
    note: 'Cache ARP dikosongkan dulu, jadi langkah pertama adalah ARP request ke semua perangkat lalu ARP reply. Cache ARP PC baru terisi setelah jawabannya kembali. Kirim sekali lagi: ARP tidak muncul karena MAC sudah tersimpan.',
  },
  {
    id: 'icmp',
    title: 'ICMP dan Ping',
    text: 'ICMP adalah protokol pesan kendali di lapisan IP. Ping memakai ICMP: Echo Request dikirim, Echo Reply kembali. ICMP tidak memakai port; untuk membedakan ping satu dengan yang lain, dipakai nomor ID. Pesan ICMP lain memberi tahu masalah, misalnya tujuan tidak terjangkau atau TTL habis.',
    analogy: 'Ping seperti mengetuk pintu dan menunggu ada yang menyahut. Kalau tidak ada yang menyahut, belum tentu rumahnya kosong; bisa jadi pintunya tidak mau dibuka.',
    look: ['pc1', 'srv'],
    trip: { src: 'pc1', dst: 'srv', kind: 'ping' },
    note: 'Lihat header ping: tidak ada port, yang ada ID ICMP. TTL turun satu di Router Inti. Saat ping ke Internet, ID ini ikut diterjemahkan oleh NAT.',
  },
  {
    id: 'ports',
    title: 'Port TCP dan UDP',
    text: 'Port menunjukkan aplikasi tujuan di dalam satu perangkat. TCP memastikan data sampai dan berurutan, dan dibuka dengan jabat tangan tiga langkah (SYN, SYN-ACK, ACK). UDP lebih ringan tanpa jaminan, cocok untuk pertanyaan singkat seperti DNS di port 53. Pengirim memakai port sementara (misalnya 51003), penerima memakai port layanan yang sudah dikenal.',
    analogy: 'IP adalah alamat gedung, port adalah nomor loket. TCP seperti paket kurir dengan tanda terima, UDP seperti kartu pos yang langsung dikirim.',
    look: ['pc4', 'internet'],
    trip: { src: 'pc4', dst: 'internet', kind: 'web' },
    note: 'Urutan langkahnya: DNS (UDP 53), jabat tangan TCP (SYN, SYN-ACK, ACK), jabat tangan TLS, lalu permintaan HTTPS ke port 443. Klik langkah di log untuk melihat port asal dan tujuan di header.',
  },
  {
    id: 'http',
    title: 'HTTP lawan HTTPS',
    text: 'HTTP memakai TCP port 80 dan mengirim isi halaman tanpa enkripsi, jadi siapa pun di tengah jalan bisa membacanya. HTTPS memakai TCP port 443 dan membungkus HTTP dengan TLS: sebelum data dikirim, browser memeriksa sertifikat server dan kedua pihak membuat kunci rahasia bersama. Router dan switch tetap bisa membaca header IP dan port, tetapi tidak bisa membaca isinya.',
    analogy: 'HTTP seperti kartu pos yang bisa dibaca kurir mana saja. HTTPS seperti surat dalam amplop tersegel yang hanya bisa dibuka penerimanya.',
    look: ['pc4', 'r1', 'internet'],
    trip: { src: 'pc4', dst: 'internet', kind: 'web' },
    note: 'Simulasi ini memakai HTTPS. Perhatikan tahap TLS ClientHello dan ServerHello sebelum permintaan HTTPS. Langkah TLS diringkas.',
  },
  {
    id: 'gateway',
    title: 'Gateway dan Rute Default',
    text: 'Gateway adalah router terdekat yang dipakai saat tujuan berada di luar jaringan sendiri. Di VLAN Staf, gatewaynya 192.168.10.1 milik Router Inti. Router sendiri memakai rute default 0.0.0.0/0 untuk semua tujuan yang tidak ada di tabelnya.',
    analogy: 'Seperti satpam di gerbang kompleks. Surat untuk tetangga diantar sendiri, surat ke luar kompleks dititipkan ke satpam.',
    look: ['pc2', 'r2', 'r1'],
    trip: { src: 'pc2', dst: 'internet', kind: 'ping' },
    note: 'PC Keuangan melihat tujuannya di luar 192.168.10.0/24, jadi paket dikirim ke MAC gateway. Router Inti lalu memakai rute default ke Router Utama.',
  },
  {
    id: 'firewall',
    title: 'Firewall dan ACL',
    text: 'ACL adalah daftar aturan sederhana di router: izinkan atau tolak berdasarkan alamat dan port. Firewall lebih lengkap: mengingat koneksi yang sedang berjalan (stateful), bisa memeriksa isi lalu lintas, dan mencatat percobaan yang mencurigakan. Kantor di simulasi ini hanya punya ACL, belum punya firewall.',
    analogy: 'ACL seperti daftar nama di pos satpam: boleh masuk atau tidak. Firewall seperti tim keamanan yang juga memeriksa tas dan mencatat siapa yang mondar-mandir.',
    look: ['hp1', 'r2', 'srv'],
    trip: { src: 'hp1', dst: 'srv', kind: 'web' },
    note: 'ACL di Router Inti menolak lalu lintas dari VLAN Tamu ke VLAN Server, jadi percobaan ini memang gagal. Detail Router Inti menjelaskan aturan ini di bagian catatan desain.',
  },
  {
    id: 'wifi',
    title: 'Asosiasi Wi-Fi dan Roaming',
    text: 'HP bergabung ke Wi-Fi dalam dua tahap: asosiasi ke SSID di access point, lalu meminta IP lewat DHCP. AP menaruh tiap SSID di VLAN-nya sendiri: SSID Kantor ke VLAN 10, SSID Tamu ke VLAN 20. Roaming terjadi saat HP pindah ke AP lain dengan SSID yang sama tanpa ganti IP.',
    analogy: 'Asosiasi seperti menunjukkan kartu tamu di meja depan. Roaming seperti berpindah ruangan di gedung yang sama dengan kartu yang sama.',
    look: ['hp2', 'ap'],
    select: 'hp2',
    note: 'Kantor ini hanya punya satu access point, jadi roaming belum bisa diperagakan. Detail HP Staf menunjukkan SSID, VLAN, dan IP yang didapatnya.',
  },
  {
    id: 'stp',
    title: 'STP (Spanning Tree)',
    text: 'Dua switch yang tersambung lewat dua kabel bisa membuat frame berputar tanpa henti. STP memilih satu jalur aktif dan memblokir jalur lain. Kalau jalur aktif putus, jalur yang diblokir dibuka otomatis.',
    analogy: 'Seperti menutup salah satu dari dua pintu penghubung agar orang tidak berputar-putar, tetapi pintu itu dibuka lagi kalau pintu utama rusak.',
    look: ['sw1', 'sw2'],
    link: 'L-sw12b',
    select: 'sw2',
    note: 'Link cadangan antar-switch sedang diblokir STP. Coba skenario Loop dan badai broadcast di Mode Gangguan untuk melihat apa yang terjadi tanpa STP.',
  },
  {
    id: 'ipv6',
    title: 'IPv6',
    text: 'IPv6 memakai alamat 128 bit yang ditulis dalam heksadesimal, misalnya 2001:db8::10. Alamatnya sangat banyak, jadi setiap perangkat bisa punya alamat publik sendiri tanpa NAT. Perangkat juga bisa membuat alamatnya sendiri (SLAAC). Simulasi ini hanya memakai IPv4.',
    analogy: 'IPv4 seperti nomor telepon pendek yang mulai habis, IPv6 seperti nomor yang sangat panjang sehingga semua orang kebagian.',
    look: ['r1', 'internet'],
    note: 'Alamat 2001:db8:: adalah awalan IPv6 khusus dokumentasi. Banyak jaringan kini menjalankan IPv4 dan IPv6 sekaligus (dual stack).',
  },
  {
    id: 'subnet',
    title: 'Latihan Subnetting',
    text: 'Subnetting membagi satu jaringan menjadi beberapa jaringan kecil. Ukurannya ditentukan prefix: /24 berisi 256 alamat, /26 berisi 64 alamat. Dua alamat di tiap subnet tidak boleh dipakai perangkat: alamat jaringan (pertama) dan alamat broadcast (terakhir).',
    analogy: 'Seperti membagi satu lantai kantor menjadi beberapa ruangan dengan sekat. Setiap ruangan punya pintu (alamat jaringan) dan pengeras suara (broadcast) sendiri.',
    look: ['pc1'],
    select: 'pc1',
    exercise: {
      q: 'PC Resepsionis memakai 192.168.10.101/24. Apa alamat jaringan dan broadcast-nya, dan berapa perangkat yang bisa dipakai? Kalau jaringan ini dipecah menjadi /26, ada berapa subnet?',
      a: 'Alamat jaringan 192.168.10.0, broadcast 192.168.10.255, dan 254 alamat bisa dipakai perangkat. Jika dipecah menjadi /26, ada 4 subnet (192.168.10.0, .64, .128, dan .192) dengan 62 alamat perangkat di tiap subnet. PC Resepsionis berada di subnet 192.168.10.64/26.',
    },
    note: 'Detail PC Resepsionis menunjukkan IP dan subnet mask-nya. Coba hitung dulu sebelum membuka jawaban.',
  },
  {
    id: 'tables',
    title: 'Tabel yang Tersimpan',
    text: 'Perangkat jaringan mengingat apa yang sudah dipelajari: switch menyimpan tabel MAC (MAC mana di port mana), perangkat menyimpan cache ARP (IP ke MAC), router menyimpan tabel NAT, dan server DNS menyimpan cache nama. Isinya dipakai lagi sampai kedaluwarsa, sehingga paket berikutnya lebih cepat.',
    analogy: 'Seperti buku catatan satpam: tamu yang sudah dikenal tidak perlu ditanya ulang sampai catatannya dibersihkan.',
    look: ['sw1', 'r1'],
    tables: true,
    note: 'Tabel jaringan menampilkan isi tabel MAC, cache ARP, tabel NAT, dan cache DNS. Kalau masih kosong, kirim satu paket dulu. Isinya dikosongkan saat topologi direset.',
  },
]

export interface Question {
  q: string
  options: string[]
  answer: number
  why: string
  /** Konsep latihan yang diuji soal ini. */
  concept: ConceptId
  /** Petunjuk kecil, lalu petunjuk yang lebih jelas. */
  hints: [string, string]
  /** Penjelasan jebakan per pilihan (kosong untuk jawaban benar). */
  traps: (string | undefined)[]
}

export const QUIZ: Question[] = [
  {
    q: 'Perangkat mana yang meneruskan frame berdasarkan MAC address?',
    options: ['Router', 'Switch', 'Server DNS', 'Modem ISP'],
    answer: 1,
    why: 'Switch bekerja di jaringan lokal dan memakai tabel MAC. Router memakai IP address.',
    concept: 'mac',
    hints: ['Perangkat ini punya tabel berisi MAC dan port.', 'Perangkat ini ada di setiap lantai dan menyambungkan PC dengan kabel.'],
    traps: ['Router memakai IP, bukan MAC, untuk memilih jalan.', undefined, 'Server DNS menerjemahkan nama, tidak meneruskan frame.', 'Modem ISP menyambungkan kantor ke Internet, bukan menyalurkan frame di dalam kantor.'],
  },
  {
    q: 'Saat paket melewati router, apa yang biasanya berubah?',
    options: ['IP asal dan tujuan', 'MAC asal dan tujuan, serta TTL berkurang satu', 'Isi pesan', 'Tidak ada yang berubah'],
    answer: 1,
    why: 'Router membuat frame baru untuk lompatan berikutnya, jadi MAC berganti, dan TTL berkurang satu. IP tetap, kecuali kena NAT.',
    concept: 'gateway',
    hints: ['Pikirkan amplop luar (MAC) dan alamat di surat (IP).', 'MAC hanya berlaku satu lompatan.'],
    traps: ['IP hanya berubah kalau kena NAT. Di dalam kantor IP tetap.', undefined, 'Isi pesan tidak diubah oleh router.', 'Router selalu membuat frame baru dan mengurangi TTL.'],
  },
  {
    q: 'Sebuah PC mendapat IP 169.254.12.7. Apa penyebab yang paling mungkin?',
    options: ['DNS mati', 'PC tidak mendapat jawaban dari DHCP', 'Router salah tabel', 'Kabel terlalu panjang'],
    answer: 1,
    why: 'Alamat 169.254.x.x (APIPA) dibuat sendiri oleh perangkat saat tidak ada jawaban DHCP.',
    concept: 'dhcp',
    hints: ['Alamat 169.254.x.x punya nama khusus.', 'Alamat ini dibuat sendiri oleh perangkat saat tidak ada yang membagikan alamat.'],
    traps: ['DNS mati tidak mengubah alamat IP perangkat.', undefined, 'Tabel routing tidak membagikan alamat ke PC.', 'Panjang kabel tidak menghasilkan alamat 169.254.'],
  },
  {
    q: 'Ping ke 198.51.100.80 berhasil, tetapi membuka www.example.com gagal. Layanan apa yang kemungkinan bermasalah?',
    options: ['DHCP', 'DNS', 'NAT', 'Switch'],
    answer: 1,
    why: 'Kalau IP bisa dijangkau tetapi nama tidak, berarti penerjemah nama (DNS) yang bermasalah.',
    concept: 'dns',
    hints: ['Ping memakai alamat IP langsung.', 'Siapa yang menerjemahkan nama menjadi alamat?'],
    traps: ['DHCP mati membuat perangkat kehilangan alamat, sehingga ping juga gagal.', undefined, 'Kalau NAT mati, ping ke Internet juga gagal.', 'Kalau switch rusak, ping juga gagal.'],
  },
  {
    q: 'Dengan subnet mask 255.255.255.0, mana yang satu jaringan dengan 192.168.10.101?',
    options: ['192.168.10.20', '192.168.20.101', '192.168.30.10', '10.0.0.1'],
    answer: 0,
    why: 'Dengan /24, tiga angka pertama harus sama: 192.168.10.',
    concept: 'ip',
    hints: ['Dengan /24, tiga angka pertama harus sama.', 'Cari yang diawali 192.168.10.'],
    traps: [undefined, 'Angka ketiga berbeda (20 dan 10), jadi beda jaringan.', 'Angka ketiga berbeda (30 dan 10), jadi beda jaringan.', 'Jaringannya sama sekali berbeda.'],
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
    concept: 'nat',
    hints: ['Ini terjadi di perbatasan kantor dengan Internet.', 'IP privat tidak boleh keluar ke Internet apa adanya.'],
    traps: ['Itu tugas DHCP.', 'Itu tugas DNS.', undefined, 'Itu tugas VLAN dan switch.'],
  },
  {
    q: 'Dua link menghubungkan dua router: cost 10 dan cost 100. Link mana yang dipilih OSPF?',
    options: ['Cost 100, karena lebih besar', 'Cost 10, karena biayanya paling kecil', 'Keduanya bergantian setiap paket', 'Yang kabelnya lebih pendek'],
    answer: 1,
    why: 'OSPF memilih total cost paling kecil. Link cost 100 baru dipakai kalau link cost 10 putus.',
    concept: 'gateway',
    hints: ['OSPF memilih jalan dengan biaya terkecil.', 'Bandingkan 10 dan 100.'],
    traps: ['OSPF justru menghindari cost besar.', undefined, 'OSPF tidak bergantian per paket di jaringan ini.', 'Panjang kabel tidak dipakai OSPF secara langsung.'],
  },
  {
    q: 'Kenapa HP Tamu tidak bisa membuka website di Server Kantor?',
    options: ['Karena HP tidak punya MAC', 'Karena VLAN Tamu sengaja diblokir ke VLAN Staf dan Server', 'Karena server mati', 'Karena Wi-Fi lebih lambat dari kabel'],
    answer: 1,
    why: 'Jaringan tamu dipisah dengan VLAN dan dibatasi aturan di router agar tamu hanya bisa ke Internet.',
    concept: 'vlan',
    hints: ['Jaringan tamu sengaja dipisah.', 'Ada aturan di Router Inti untuk VLAN 20.'],
    traps: ['Semua perangkat jaringan punya MAC.', undefined, 'Server Kantor hidup dan melayani staf.', 'Kecepatan Wi-Fi tidak membuat paket ditolak.'],
  },
  {
    q: 'Mana yang termasuk IP privat?',
    options: ['8.8.8.8', '203.0.113.2', '192.168.30.10', '198.51.100.80'],
    answer: 2,
    why: '192.168.x.x termasuk rentang privat. Alamat ini tidak diteruskan di Internet.',
    concept: 'ip',
    hints: ['Rentang privat antara lain 10.x, 172.16 sampai 31.x, dan 192.168.x.', 'Cari yang diawali 192.168.'],
    traps: ['8.8.8.8 adalah alamat publik.', '203.0.113.2 adalah alamat publik contoh milik Router Utama.', undefined, '198.51.100.80 adalah alamat publik contoh di Internet.'],
  },
  {
    q: 'Switch menerima frame untuk MAC yang belum ada di tabelnya. Apa yang dilakukan switch?',
    options: ['Membuang frame', 'Mengirim frame ke semua port di VLAN yang sama', 'Mengirim ke router', 'Menunggu sampai MAC dikenal'],
    answer: 1,
    why: 'Ini disebut flooding. Setelah tujuan menjawab, switch mencatat MAC-nya dan berikutnya mengirim langsung.',
    concept: 'mac',
    hints: ['Istilahnya flooding.', 'Switch mengirim ke semua port di VLAN yang sama, lalu belajar dari jawabannya.'],
    traps: ['Switch tidak membuang frame hanya karena belum kenal tujuannya.', undefined, 'Switch tidak menyerahkan frame lokal ke router.', 'Switch tidak menunggu; ia langsung mengirim ke semua port.'],
  },
  {
    q: 'Apa fungsi gateway pada konfigurasi IP sebuah PC?',
    options: ['Alamat router untuk paket ke luar jaringan sendiri', 'Alamat server DNS', 'Nama Wi-Fi', 'Alamat MAC switch'],
    answer: 0,
    why: 'Paket ke jaringan lain dikirim dulu ke gateway, yaitu alamat router di jaringan PC itu.',
    concept: 'gateway',
    hints: ['Gateway dipakai untuk tujuan di luar jaringan sendiri.', 'Alamatnya milik router.'],
    traps: [undefined, 'Alamat DNS diatur di kolom tersendiri.', 'Nama Wi-Fi disebut SSID, bukan gateway.', 'Switch tidak dipakai sebagai gateway.'],
  },
  {
    q: 'Dua switch disambung dengan dua kabel dan STP dimatikan. Apa yang terjadi?',
    options: ['Kecepatan jadi dua kali lipat', 'Frame broadcast berputar terus dan jaringan banjir (broadcast storm)', 'Tidak ada pengaruh', 'Switch otomatis menjadi router'],
    answer: 1,
    why: 'Tanpa STP, frame broadcast berputar di lingkaran kabel tanpa henti. STP memblokir salah satu jalur untuk mencegahnya.',
    concept: 'diagnosis',
    hints: ['Frame broadcast bisa berputar di lingkaran kabel.', 'STP memblokir salah satu jalur untuk mencegahnya.'],
    traps: ['Dua kabel tanpa STP tidak menggandakan kecepatan; justru membuat loop.', undefined, 'Loop sangat berpengaruh.', 'Switch tidak berubah jadi router.'],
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
