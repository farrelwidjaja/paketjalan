import type { Header, Net } from '../sim/types.ts'
import { planTrip, newRuntime, applyTrip, hostCfg, routingTable, nm } from '../sim/engine.ts'
import { cidr, intToIp, ipToInt, isDocIp, sameSubnet } from '../sim/ip.ts'
import { buildTimeline, tablesAt } from '../sim/timeline.ts'
import type { AskQ } from './types.ts'

const ipOf = (net: Net, id: string) => hostCfg(net, net.devices[id]).ip ?? '-'
const docTag = (ip: string) => (isDocIp(ip) ? `${ip} (alamat contoh)` : ip)

/** Letakkan jawaban benar di posisi tetap yang ditentukan dari teksnya. */
function place(right: string, wrong: [string, string][]) {
  const pos = right.length % (wrong.length + 1)
  const options = wrong.map((w) => w[0])
  const traps: (string | undefined)[] = wrong.map((w) => w[1])
  options.splice(pos, 0, right)
  traps.splice(pos, 0, undefined)
  return { options, answer: pos, traps }
}

/** Latihan subnetting singkat dengan alamat dari topologi yang tampil. */
function subnet(net: Net): AskQ[] {
  const pc = ipOf(net, 'pc1')
  const prn = ipOf(net, 'prn')
  const srv = ipOf(net, 'srv')
  const netw = cidr(pc, 24).split('/')[0]
  const sub26 = intToIp(ipToInt(pc) & 0xffffffc0)
  return [
    {
      id: 'dr-sub-jaringan',
      concept: 'ip',
      q: `PC Resepsionis memakai ${pc}/24. Apa alamat jaringannya?`,
      ...place(netw, [
        [pc, 'Jebakannya: itu alamat PC-nya sendiri. Alamat jaringan selalu diakhiri bagian host yang semuanya nol.'],
        ['192.168.0.0', 'Jebakannya: /24 berarti tiga angka pertama adalah bagian jaringan, jadi 192.168.10 tetap utuh.'],
        ['192.168.10.255', 'Jebakannya: itu alamat broadcast, alamat terakhir di jaringan.'],
      ]),
      why: `Dengan /24, tiga angka pertama (192.168.10) adalah nama jaringan, dan angka terakhir dibuat nol: ${netw}.`,
      hints: ['/24 sama dengan 255.255.255.0.', 'Ganti angka terakhir menjadi 0.'],
      proof: { device: 'pc1', text: `Detail PC Resepsionis menunjukkan ${pc} dengan mask 255.255.255.0.` },
    },
    {
      id: 'dr-sub-host',
      concept: 'ip',
      q: 'Berapa alamat yang bisa dipakai perangkat di satu jaringan /24?',
      ...place('254', [
        ['256', 'Jebakannya: dua alamat tidak boleh dipakai perangkat, yaitu alamat jaringan dan alamat broadcast.'],
        ['255', 'Jebakannya: alamat jaringan juga tidak boleh dipakai, bukan hanya broadcast.'],
        ['62', 'Jebakannya: 62 adalah jumlah untuk /26, bukan /24.'],
      ]),
      why: '/24 berisi 256 alamat. Dikurangi alamat jaringan (pertama) dan broadcast (terakhir), tersisa 254 untuk perangkat.',
      hints: ['/24 menyisakan 8 bit untuk host: 2 pangkat 8.', 'Ingat dua alamat yang tidak boleh dipakai perangkat.'],
    },
    {
      id: 'dr-sub-sama',
      concept: 'ip',
      q: `Apakah PC Resepsionis (${pc}/24) dan Printer Lantai 1 (${prn}/24) satu subnet?`,
      ...place(sameSubnet(pc, prn, 24) ? 'Ya, tiga angka pertamanya sama' : 'Tidak, beda jaringan', [
        [sameSubnet(pc, prn, 24) ? 'Tidak, karena angka terakhirnya beda' : 'Ya, karena satu lantai', 'Jebakannya: dengan /24 yang menentukan hanya tiga angka pertama. Angka terakhir menunjuk perangkatnya.'],
        ['Tergantung kabelnya', 'Jebakannya: subnet ditentukan oleh alamat dan mask, bukan oleh kabel.'],
      ]),
      why: `${pc} dan ${prn} sama-sama diawali 192.168.10, jadi satu subnet. Paket di antara keduanya cukup lewat switch tanpa router.`,
      hints: ['Bandingkan tiga angka pertama.', 'Dengan mask 255.255.255.0, angka keempat tidak ikut dibandingkan.'],
      proof: { devices: ['pc1', 'prn'], device: 'prn', text: 'Kedua perangkat disorot di peta: satu jaringan 192.168.10.0/24.' },
    },
    {
      id: 'dr-sub-beda',
      concept: 'ip',
      q: `Apakah PC Resepsionis (${pc}/24) dan Server Kantor (${srv}/24) satu subnet?`,
      ...place('Tidak, paket harus lewat router (gateway)', [
        ['Ya, karena sama-sama 192.168', 'Jebakannya: dengan /24, tiga angka pertama harus sama. 192.168.10 dan 192.168.30 berbeda.'],
        ['Ya, karena satu lantai', 'Jebakannya: lantai yang sama tidak membuat jaringan sama. Yang menentukan alamat dan mask.'],
      ]),
      why: `${pc} ada di 192.168.10.0/24, sedangkan ${srv} di 192.168.30.0/24. Beda jaringan, jadi PC mengirim lewat gateway 192.168.10.1 di Router Inti.`,
      hints: ['Bandingkan angka ketiga.', 'Kalau beda jaringan, siapa yang harus mengantar?'],
      proof: { devices: ['pc1', 'srv', 'r2'], device: 'r2', text: 'Router Inti menghubungkan VLAN 10 dan VLAN 30.' },
    },
    {
      id: 'dr-sub-26',
      concept: 'ip',
      q: `Jaringan 192.168.10.0/24 dipecah menjadi /26. Di subnet mana PC Resepsionis (${pc}) berada?`,
      ...place(`${sub26}/26`, [
        ['192.168.10.0/26', 'Jebakannya: subnet /26 pertama hanya sampai .63.'],
        ['192.168.10.128/26', 'Jebakannya: subnet ini dimulai dari .128, sedangkan alamat PC lebih kecil.'],
        ['192.168.10.100/26', 'Jebakannya: awal subnet /26 selalu kelipatan 64: .0, .64, .128, .192.'],
      ]),
      why: `/26 berisi 64 alamat: .0, .64, .128, dan .192. Angka ${pc.split('.')[3]} berada di antara 64 dan 127, jadi subnetnya ${sub26}/26 dengan 62 alamat perangkat.`,
      hints: ['/26 berisi 64 alamat per subnet.', 'Cari kelipatan 64 terbesar yang tidak melebihi angka terakhir IP.'],
      proof: { device: 'pc1', text: `Angka terakhir ${pc.split('.')[3]} masuk rentang .64 sampai .127.` },
    },
  ]
}

const hdrDiff = (a: Header, b: Header) => ({
  ip: a.srcIp !== b.srcIp || a.dstIp !== b.dstIp,
  mac: a.srcMac !== b.srcMac || a.dstMac !== b.dstMac,
  ttl: a.ttl !== b.ttl,
  vlan: a.vlan !== b.vlan,
})

/** Latihan baca header: header pada satu hop, apa yang berubah di hop berikutnya. */
function header(net: Net): AskQ[] {
  const t = planTrip(net, newRuntime(), 'pc1', 'srv', 'ping')
  const data = t.legs[0].segs.filter((s) => !s.ctl)
  const out: AskQ[] = []
  if (data.length >= 3) {
    const [h0, h1, h2] = [data[0].hdr, data[1].hdr, data[2].hdr]
    const d01 = hdrDiff(h0, h1)
    const right01 = !d01.mac && !d01.ip && !d01.ttl && d01.vlan ? 'Hanya tag VLAN ditambahkan. IP, MAC, dan TTL tetap' : 'MAC dan TTL berubah'
    out.push({
      id: 'dr-hdr-switch',
      concept: 'mac',
      q: `Ini header ping saat keluar dari PC Resepsionis menuju ${nm(net, data[0].to)}. Di hop berikutnya (${nm(net, data[1].from)} ke ${nm(net, data[1].to)}), bagian mana yang berubah?`,
      header: h0,
      ...place(right01, [
        ['MAC asal dan tujuan berganti, TTL turun satu', 'Jebakannya: itu yang terjadi di router. Switch tidak membuat amplop baru dan tidak mengubah TTL.'],
        ['IP tujuan berganti ke IP switch', 'Jebakannya: switch tidak punya peran di alamat IP paket. IP tujuan tetap Server Kantor.'],
      ]),
      why: `Switch hanya meneruskan frame. Karena kabel ke ${nm(net, data[1].to)} adalah trunk, frame diberi tag 802.1Q VLAN ${h1.vlan}. IP, MAC, dan TTL tidak berubah.`,
      hints: ['Switch bekerja dengan MAC dan tidak membuat frame baru.', 'Kabel antara switch dan router membawa banyak VLAN sekaligus.'],
      proof: { link: data[1].link, text: `Di link ini header membawa tag VLAN ${h1.vlan}.` },
    })
    const d12 = hdrDiff(h1, h2)
    out.push({
      id: 'dr-hdr-router',
      concept: 'gateway',
      q: `Ini header saat frame tiba di ${nm(net, data[1].to)}. Setelah router meneruskannya ke ${nm(net, data[2].to)}, bagian mana yang berubah?`,
      header: h1,
      ...place(d12.mac && d12.ttl && !d12.ip ? `MAC asal dan tujuan berganti, TTL turun dari ${h1.ttl} ke ${h2.ttl}, IP tetap` : 'Semua tetap', [
        ['IP asal berganti menjadi IP router', 'Jebakannya: router tidak mengganti IP asal di dalam kantor. Itu hanya terjadi di NAT saat keluar ke Internet.'],
        ['Tidak ada yang berubah', 'Jebakannya: router selalu membuat amplop Ethernet baru dan mengurangi TTL.'],
      ]),
      why: `Router membuka amplop Ethernet, mengurangi TTL dari ${h1.ttl} ke ${h2.ttl}, lalu membuat amplop baru: MAC asal ${h2.srcMac} (port router) dan MAC tujuan ${h2.dstMac} (Server Kantor). IP asal dan tujuan tetap.`,
      hints: ['Router membaca IP dan mengurangi TTL.', 'MAC hanya berlaku satu lompatan.'],
      proof: { device: data[1].to, text: 'Klik langkah Router Inti di log untuk membandingkan header.' },
    })
  }
  const w = planTrip(net, newRuntime(), 'pc1', 'internet', 'ping')
  const wd = w.legs[0].segs.filter((s) => !s.ctl)
  const wanIdx = wd.findIndex((s) => net.links[s.link]?.medium === 'wan')
  if (wanIdx > 0) {
    const before = wd[wanIdx - 1].hdr
    const after = wd[wanIdx].hdr
    out.push({
      id: 'dr-hdr-nat',
      concept: 'nat',
      q: `Ini header ping dari PC Resepsionis saat tiba di Router Utama. Setelah Router Utama mengirimnya ke Internet, bagian mana yang berubah?`,
      header: before,
      ...place(`IP asal jadi ${after.srcIp}, ID ICMP ${before.sport} jadi ${after.sport}, MAC berganti, TTL turun`, [
        ['Hanya TTL yang turun', 'Jebakannya: ini router perbatasan dengan NAT, jadi IP dan ID asal juga diganti.'],
        [`IP tujuan jadi ${after.srcIp}`, 'Jebakannya: NAT keluar mengganti alamat asal. Tujuan tetap alamat server di Internet.'],
      ]),
      why: `Router Utama melakukan NAT/PAT: IP asal privat ${before.srcIp} diganti IP publik ${after.srcIp} (alamat contoh), nomor ID ICMP ikut diganti, MAC diganti untuk link ke penyedia internet, dan TTL turun satu. Tujuan ${docTag(after.dstIp)} tidak berubah.`,
      hints: ['Ini satu-satunya router yang terhubung ke Internet.', 'IP privat tidak boleh keluar ke Internet apa adanya.'],
      proof: { device: 'r1', text: 'Pemetaan NAT dibuat di Router Utama tepat di langkah ini.' },
    })
  }
  return out
}

/** Latihan baca tabel pada satu momen. Tabel NAT mengikuti aturan waktu: hanya yang sudah terjadi. */
function tables(net: Net): AskQ[] {
  const out: AskQ[] = []
  // Tabel MAC dan cache ARP setelah satu ping PC Resepsionis ke Server Kantor.
  const rt = newRuntime()
  const t = planTrip(net, rt, 'pc1', 'srv', 'ping')
  applyTrip(rt, t)
  const pcMac = net.devices['pc1'].mac
  const macRows = Object.entries(rt.mac['sw1'] ?? {})
  const pcPort = rt.mac['sw1']?.[pcMac]?.port
  if (pcPort && macRows.length) {
    const others = [...new Set(macRows.map(([, v]) => v.port).filter((p) => p !== pcPort))]
    out.push({
      id: 'dr-tbl-mac',
      concept: 'mac',
      q: `Ini tabel MAC Switch Lantai 1 setelah satu ping. Frame berikutnya untuk MAC ${pcMac} dikirim lewat port mana?`,
      table: { caption: 'Tabel MAC Switch Lantai 1', head: ['MAC', 'Port'], rows: macRows.map(([m, v]) => [m, v.port]) },
      ...place(pcPort, [
        ...others.slice(0, 2).map((p) => [p, `Jebakannya: port ${p} tercatat untuk MAC lain.`] as [string, string]),
        ['Semua port (flooding)', 'Jebakannya: MAC ini sudah tercatat, jadi switch tidak perlu flooding lagi.'],
      ]),
      why: `Baris ${pcMac} tercatat di port ${pcPort}, jadi switch mengirim frame hanya lewat port itu.`,
      hints: ['Cari baris dengan MAC yang sama persis.', 'Switch tidak perlu flooding kalau MAC sudah ada di tabelnya.'],
      proof: { device: 'pc1', link: 'L-sw1-pc1', text: `PC Resepsionis tersambung ke Switch Lantai 1 lewat port ${pcPort}.` },
    })
  }
  const arpRows = Object.entries(rt.arp['pc1'] ?? {})
  const gw = arpRows.find(([ip]) => ip === '192.168.10.1')
  if (gw) {
    out.push({
      id: 'dr-tbl-arp',
      concept: 'arp',
      q: `Ini cache ARP PC Resepsionis. PC akan ping Server Kantor (${ipOf(net, 'srv')}) lagi. MAC tujuan apa yang ditulis di frame-nya?`,
      table: { caption: 'Cache ARP PC Resepsionis', head: ['IP', 'MAC'], rows: arpRows.map(([ip, v]) => [ip, v.mac]) },
      ...place(gw[1].mac, [
        [net.devices['srv'].mac, 'Jebakannya: itu MAC Server Kantor. Server ada di jaringan lain, jadi PC tidak bisa mengirim frame langsung kepadanya.'],
        ['ff:ff:ff:ff:ff:ff', 'Jebakannya: broadcast hanya dipakai untuk ARP request. MAC gateway sudah ada di cache.'],
      ]),
      why: `Server Kantor ada di jaringan lain, jadi frame diantar ke gateway 192.168.10.1. MAC gateway ${gw[1].mac} sudah ada di cache, jadi tidak perlu ARP lagi.`,
      hints: ['Apakah Server Kantor satu jaringan dengan PC Resepsionis?', 'Untuk tujuan di jaringan lain, frame diantar ke gateway.'],
      proof: { device: 'r2', text: 'MAC itu milik port Gi0/0.10 Router Inti.' },
    })
  }
  // Tabel routing Router Inti.
  const routes = routingTable(net, 'r2')
  const def = routes.find((r) => r.prefix === 0)
  if (def) {
    out.push({
      id: 'dr-tbl-route',
      concept: 'gateway',
      q: 'Paket untuk 198.51.100.80 (alamat contoh di Internet) tiba di Router Inti. Baris tabel routing mana yang dipakai?',
      table: {
        caption: 'Tabel routing Router Inti',
        head: ['Jaringan', 'Lewat'],
        rows: routes.map((r) => [`${r.net}/${r.prefix}`, `${r.via ?? 'langsung'} (${r.iface.name})`]),
      },
      ...place(`0.0.0.0/0 lewat ${def.via}`, [
        ['192.168.30.0/24', 'Jebakannya: 198.51.100.80 tidak masuk jaringan 192.168.30.0/24.'],
        ['Tidak ada baris yang cocok, paket dibuang', 'Jebakannya: rute 0.0.0.0/0 cocok untuk semua tujuan yang tidak tercatat.'],
      ]),
      why: `Tidak ada baris yang lebih spesifik untuk 198.51.100.80, jadi Router Inti memakai rute default 0.0.0.0/0 lewat ${def.via} menuju Router Utama.`,
      hints: ['Cari baris yang jaringannya memuat 198.51.100.80.', 'Rute 0.0.0.0/0 adalah jalan "selain itu".'],
      proof: { device: 'r2', link: def.link, text: 'Rute default menuju Router Utama.' },
    })
  }
  // Tabel NAT pada momen setelah pemetaan DNS dibuat, sebelum HTTPS berangkat.
  const wtrip = planTrip(net, newRuntime(), 'pc1', 'internet', 'web')
  const tl = buildTimeline(wtrip)
  const firstNat = tl.evs.find((e) => e.ev.t === 'nat')
  if (firstNat && firstNat.ev.t === 'nat') {
    const at = tablesAt(newRuntime(), tl, firstNat.idx + 1, tl.flat[firstNat.idx].gsi)
    const e = firstNat.ev
    out.push({
      id: 'dr-tbl-nat',
      concept: 'nat',
      q: `Ini tabel NAT Router Utama saat itu. Jawaban DNS publik tiba untuk ${e.outside}:${e.outsidePort}. Ke mana Router Utama meneruskannya?`,
      table: {
        caption: 'Tabel NAT Router Utama (saat itu)',
        head: ['Dalam', 'Luar', 'Tujuan'],
        rows: at.rt.nat.map((x) => [`${x.inside}:${x.insidePort}`, `${x.outside}:${x.outsidePort}`, docTag(`${x.dest}:${x.destPort}`)]),
        note: 'Tabel ini hanya berisi pemetaan yang sudah terjadi. Pemetaan untuk HTTPS belum ada, karena paket HTTPS belum berangkat.',
      },
      ...place(`${e.inside}:${e.insidePort} (Server Kantor)`, [
        [`${ipOf(net, 'pc1')}:${e.insidePort}`, 'Jebakannya: baris di tabel menunjuk ke IP Server Kantor, bukan PC Resepsionis. Server Kantor yang bertanya ke DNS publik.'],
        ['Dibuang, karena tujuannya IP publik', 'Jebakannya: IP publik itu milik Router Utama, dan barisnya ada di tabel NAT.'],
      ]),
      why: `Baris yang cocok memetakan ${e.outside}:${e.outsidePort} ke ${e.inside}:${e.insidePort}. Router Utama mengganti tujuan kembali ke alamat privat itu, lalu meneruskannya ke Server Kantor.`,
      hints: ['Cari baris dengan kolom Luar yang sama persis dengan tujuan balasan.', 'Yang bertanya ke DNS publik adalah server DNS kantor.'],
      proof: { device: 'srv', text: 'Server Kantor meneruskan pertanyaan DNS ke Internet, jadi balasan kembali kepadanya.' },
    })
  }
  return out
}

export const DRILLS: Record<string, (net: Net) => AskQ[]> = {
  'dr-subnet': subnet,
  'dr-header': header,
  'dr-table': tables,
}
