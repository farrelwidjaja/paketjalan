import { initialNet, cloneNet } from '../src/sim/topology.ts'
import { planTrip, newRuntime, routingTable, stpBlocked, renewLease, hostCfg, pathName, applyLearn, applyTrip } from '../src/sim/engine.ts'
import type { Runtime } from '../src/sim/engine.ts'
import { SCENARIOS, restoreNormal } from '../src/sim/scenarios.ts'
import { MISSIONS } from '../src/sim/missions.ts'
import type { Net, PacketKind, Trip } from '../src/sim/types.ts'

let pass = 0, failN = 0
const VERBOSE = process.argv.includes('-v')
function ok(c: boolean, msg: string) { if (c) pass++; else { failN++; console.log('  GAGAL:', msg) } }
function trip(net: Net, s: string, d: string, k: PacketKind, rt = newRuntime()): Trip {
  const t = planTrip(net, rt, s, d, k)
  // Tiru pemutar: semua langkah sudah tampil, jadi peristiwa tabel diterapkan.
  applyTrip(rt, t)
  if (VERBOSE) {
    console.log(`\n== ${s} -> ${d} (${k}) ok=${t.ok} hops=${t.hops} ms=${t.ms} nat=${t.natUsed} backup=${t.usedBackup}`)
    console.log('   jalur:', pathName(net, t))
    for (const l of t.legs) { console.log('  #', l.label, l.ok ? 'OK' : 'GAGAL'); for (const st of l.steps) console.log('    -', st.kind, '|', st.title, '|', st.text.slice(0, 160)) }
    if (t.fail) console.log('  FAIL', t.fail.code, t.fail.why)
  }
  return t
}
const data = (t: Trip, leg = 0) => t.legs[leg].segs.filter((s) => !s.ctl)
const ttls = (t: Trip, leg = 0) => data(t, leg).map((s) => s.hdr.ttl)
const macs = (t: Trip, leg = 0) => data(t, leg).map((s) => s.hdr.srcMac + '>' + s.hdr.dstMac)
/** Tiru pemutar animasi: switch mempelajari MAC saat frame lewat. */
const learnAll = (t: Trip, rt: Runtime) => t.legs.forEach((l) => l.segs.forEach((s) => applyLearn(rt, s, 0)))

const base = initialNet()

// Routing & STP dasar
{
  const n = cloneNet(base)
  const rt2 = routingTable(n, 'r2')
  ok(rt2.some((r) => r.prefix === 0 && r.type === 'O*E2' && r.link === 'L-r12a'), 'R2 punya default OSPF lewat link utama')
  const rt1 = routingTable(n, 'r1')
  ok(rt1.some((r) => r.net === '192.168.10.0' && r.type === 'O'), 'R1 belajar 192.168.10.0 lewat OSPF')
  ok(stpBlocked(n).has('L-sw12b') && !stpBlocked(n).has('L-sw12a'), 'STP blokir link cadangan antar-switch')
}

// Kirim tiap jenis paket
{
  const n = cloneNet(base)
  const t = trip(n, 'pc1', 'srv', 'ping')
  ok(t.ok, 'ping pc1->srv')
  ok(JSON.stringify(ttls(t)) === JSON.stringify([64, 64, 63, 63]), 'TTL berkurang di router: ' + ttls(t))
  const m = macs(t)
  ok(m[0].endsWith('02:52:02:00:10:01') && m[2].startsWith('02:52:02:00:30:01') && m[2].endsWith('02:55:00:00:00:10'), 'MAC berubah setelah router: ' + m.join(' | '))
  ok(data(t).every((s) => s.hdr.srcIp === '192.168.10.101' && s.hdr.dstIp === '192.168.30.10'), 'IP tetap tanpa NAT')
  const d0 = data(t)
  ok(d0[0].hdr.vlan === undefined && d0[1].hdr.vlan === 10 && d0[2].hdr.vlan === 30 && d0[3].hdr.vlan === undefined, 'tag VLAN hanya di trunk: ' + d0.map((s) => s.hdr.vlan))
  ok(!t.natUsed, 'tanpa NAT ke server lokal')

  const w = trip(n, 'pc4', 'internet', 'web')
  ok(w.ok && w.natUsed, 'web pc4->internet dengan NAT')
  ok(w.legs[0].kind === 'dns', 'web didahului DNS')
  const req = w.legs.find((l) => l.kind === 'web')!
  const last = req.segs[req.segs.length - 1].hdr
  ok(last.srcIp === '203.0.113.2', 'IP asal jadi IP publik setelah NAT')
  ok(req.segs.some((s) => s.link === 'L-r12a'), 'lewat link utama')

  const f = trip(n, 'pc2', 'prn', 'file')
  ok(f.ok && data(f).length === 2 && !f.legs[0].steps.some((s) => s.kind === 'route'), 'cetak satu VLAN tanpa router')
  const c = trip(n, 'pc5', 'hp2', 'chat')
  ok(c.ok && c.legs.length >= 2, 'chat lewat server chat')
  const g = trip(n, 'hp1', 'internet', 'web')
  ok(g.ok && g.natUsed, 'HP Tamu buka web Internet (DNS publik)')
  const gb = trip(n, 'hp1', 'srv', 'ping')
  ok(!gb.ok && gb.fail?.code === 'acl-guest', 'HP Tamu ke server diblokir ACL')
  const inb = trip(n, 'internet', 'pc1', 'ping')
  ok(!inb.ok && inb.fail?.code === 'inbound-private', 'Internet tidak bisa ping IP privat')
  const pr = trip(n, 'pc6', 'r2', 'ping')
  ok(pr.ok, 'ping ke gateway')
  const wsw = trip(n, 'pc3', 'sw2', 'ping')
  ok(wsw.ok, 'ping ke switch manajemen')
  const bad = trip(n, 'pc1', 'pc2', 'web')
  ok(!bad.ok && bad.fail?.code === 'no-service', 'web ke PC ditolak')
}

// Skenario
for (const sc of SCENARIOS) {
  const n = cloneNet(base)
  sc.apply(n)
  ok(sc.active(n), `skenario ${sc.id} aktif`)
  for (const tr of sc.tries) {
    const t = trip(n, tr.src, tr.dst, tr.kind)
    const expectOk = tr.note.startsWith('Berhasil')
    ok(t.ok === expectOk, `${sc.id}: ${tr.src}->${tr.dst} ${tr.kind} harus ${expectOk ? 'berhasil' : 'gagal'} (dapat ${t.ok}, ${t.fail?.code}: ${t.fail?.why?.slice(0, 120)})`)
    if (sc.id === 'cable-backup' && t.ok) ok(t.usedBackup, 'pakai link cadangan')
  }
  sc.restore(n, base)
  ok(!sc.active(n), `skenario ${sc.id} pulih`)
  const t2 = trip(n, 'pc1', 'internet', 'web')
  ok(t2.ok, `setelah pulih ${sc.id} web ke internet berhasil`)
}
// Penyebab spesifik
{
  const n = cloneNet(base); SCENARIOS.find((s) => s.id === 'dhcp-down')!.apply(n)
  const t = trip(n, 'pc6', 'srv', 'ping')
  ok(t.fail?.code === 'apipa' && hostCfg(n, n.devices.pc6).ip === '169.254.10.106' && hostCfg(n, n.devices.pc6).prefix === 16 && !hostCfg(n, n.devices.pc6).gateway, 'APIPA 169.254.10.106/16 saat DHCP mati: ' + hostCfg(n, n.devices.pc6).ip)
  ok(trip(n, 'pc1', 'srv', 'ping').ok, 'perangkat lain masih punya sewa')
}
{
  const n = cloneNet(base); n.links['L-r12a'].up = false; n.links['L-r12b'].up = false
  const t = trip(n, 'pc1', 'internet', 'ping')
  ok(!t.ok && t.fail?.code === 'no-route', 'semua link antar-router putus -> tidak ada rute')
}
{
  const n = cloneNet(base); n.links['L-sw12a'].up = false
  const t = trip(n, 'pc5', 'srv', 'ping')
  ok(t.ok && t.usedBackup && data(t).some((s) => s.link === 'L-sw12b'), 'STP buka kabel cadangan')
  n.links['L-sw12b'].up = false
  const t2 = trip(n, 'pc5', 'srv', 'ping')
  ok(!t2.ok && t2.fail?.code === 'link-down', 'dua kabel antar-switch putus -> link-down: ' + t2.fail?.code)
}
{
  const n = cloneNet(base); n.devices.sw1.online = false
  const t = trip(n, 'pc1', 'prn', 'ping')
  ok(!t.ok, 'switch mati -> gagal: ' + t.fail?.code + ' ' + t.fail?.why)
}
{
  const n = cloneNet(base); n.services.nat = false
  const t = trip(n, 'pc1', 'internet', 'ping')
  ok(!t.ok && t.fail?.code === 'nat-off', 'NAT mati -> balasan tidak pulang')
}
// restoreNormal
{
  const n = cloneNet(base); for (const s of SCENARIOS) s.apply(n)
  restoreNormal(n, base)
  ok(JSON.stringify(n.services) === JSON.stringify(base.services) && Object.values(n.links).every((l) => l.up), 'pulihkan semua')
  ok(trip(n, 'pc6', 'internet', 'web').ok && trip(n, 'pc2', 'srv', 'ping').ok, 'setelah pulihkan semua, jalan')
}

// Misi 1-6
{
  const play = (id: string, setup: (n: Net) => void, s: string, d: string, k: PacketKind, extra?: (n: Net) => void) => {
    const m = MISSIONS.find((x) => x.id === id)!
    const n = cloneNet(base); const f = {}
    m.start?.(n)
    setup(n)
    let done = false
    const t1 = trip(n, s, d, k); done = m.checkTrip!(t1, n, f)
    if (extra) { extra(n); const t2 = trip(n, s, d, k); done = m.checkTrip!(t2, n, f) }
    ok(done, `misi ${id} selesai`)
  }
  play('m1', () => {}, 'pc2', 'srv', 'ping')
  play('m2', () => {}, 'hp2', 'internet', 'web')
  play('m3', () => {}, 'pc4', 'internet', 'ping', (n) => { n.devices.r1.online = true })
  play('m4', (n) => { const d = n.devices.pc5; d.ip = '192.168.10.55'; d.gateway = '192.168.10.1' }, 'pc5', 'srv', 'ping')
  play('m5', (n) => { n.devices.ap.ssids!.Tamu = 20; renewLease(n, 'hp1') }, 'hp1', 'srv', 'ping')
  play('m6', (n) => { n.links['L-r12a'].up = false }, 'pc4', 'internet', 'ping')
  // m5 sebelum diperbaiki: HP Tamu masuk VLAN 10 dan bisa ke server
  const n5 = cloneNet(base); MISSIONS[4].start!(n5)
  ok(hostCfg(n5, n5.devices.hp1).ip!.startsWith('192.168.10.') && trip(n5, 'hp1', 'srv', 'ping').ok, 'misi 5 awal: tamu bocor ke VLAN 10')
  const n4 = cloneNet(base); MISSIONS[3].start!(n4)
  ok(trip(n4, 'pc5', 'srv', 'ping').fail?.code === 'wrong-subnet', 'misi 4 awal: salah subnet')
}
// ARP, tabel MAC, dan cache yang bertahan antarpengiriman
{
  const n = cloneNet(base)
  const rtx = newRuntime()
  const t = trip(n, 'pc1', 'srv', 'ping', rtx)
  const ctl = t.legs[0].segs.filter((s) => s.ctl)
  ok(ctl.some((s) => s.ctl === 'arp-req' && s.hdr.dstMac === 'ff:ff:ff:ff:ff:ff') && ctl.some((s) => s.ctl === 'arp-rep'), 'ARP request broadcast lalu reply unicast')
  ok(t.hops === 4 && t.path.length === 5, 'lompatan tidak menghitung ARP: ' + t.hops)
  ok(rtx.arp.pc1?.['192.168.10.1']?.mac === '02:52:02:00:10:01', 'cache ARP PC tersimpan')
  learnAll(t, rtx)
  ok(rtx.mac.sw1?.['02:57:00:00:01:01']?.port === 'Gi0/4', 'tabel MAC switch tersimpan')
  const t2 = trip(n, 'pc1', 'srv', 'ping', rtx)
  ok(t2.legs.every((l) => l.segs.every((s) => !s.ctl)), 'pengiriman kedua tanpa ARP')
  const sw2 = t2.legs.flatMap((l) => l.steps).filter((s) => s.kind === 'switch')
  ok(sw2.length > 0 && sw2.every((s) => !s.text.includes('belum mengenal')), 'pengiriman kedua tanpa flooding')
  // Setelah tabel MAC dikosongkan (cache ARP tetap), switch flooding lagi.
  rtx.mac = {}
  const t3 = trip(n, 'pc1', 'srv', 'ping', rtx)
  ok(t3.legs.flatMap((l) => l.steps).some((s) => s.kind === 'switch' && s.text.includes('belum mengenal')), 'tabel MAC kosong -> flooding')
  const arps = trip(n, 'pc1', 'internet', 'web', newRuntime()).legs.flatMap((l) => l.steps).filter((s) => s.title.startsWith('ARP request')).map((s) => s.device + ':' + s.hdr!.dstIp)
  ok(new Set(arps).size === arps.length, 'tidak ada ARP yang diulang: ' + arps.join(' '))
  ok(!arps.some((a) => a.startsWith('r2:192.168.10.')), 'router tidak perlu ARP ke PC yang sudah bertanya')
}
// Urutan buka situs, PAT, DNS berantai dan cache
{
  const n = cloneNet(base)
  const rtx = newRuntime()
  const w = trip(n, 'pc4', 'internet', 'web', rtx)
  const kinds = w.legs.map((l) => l.kind).join(',')
  ok(kinds === 'dns,dns,dns,dns,tcp,tcp,tcp,tls,tls,web,reply', 'urutan DNS, TCP, TLS, HTTPS: ' + kinds)
  ok(w.legs[1].segs.some((s) => s.link === 'L-wan'), 'DNS kantor diteruskan ke DNS publik lewat WAN')
  const get = w.legs.find((l) => l.kind === 'web')!
  const out = data(w, w.legs.indexOf(get)).at(-1)!.hdr
  ok(out.srcIp === '203.0.113.2' && out.sport! >= 62000 && out.dport === 443, 'PAT: IP dan port asal diterjemahkan')
  const inside = data(w, w.legs.indexOf(get))[0].hdr.sport!
  const back = data(w, w.legs.length - 1).at(-1)!.hdr
  ok(back.dstIp === '192.168.10.104' && back.dport === inside, 'balasan diterjemahkan balik ke IP dan port privat')
  const tcpNat = rtx.nat.filter((e) => e.inside === '192.168.10.104' && e.insidePort === inside)
  ok(tcpNat.length === 1, 'satu catatan NAT untuk satu koneksi TCP: ' + tcpNat.length)
  const w2 = trip(n, 'pc4', 'internet', 'web', rtx)
  ok(w2.ok && w2.legs.filter((l) => l.kind === 'dns').length === 2, 'jawaban DNS diambil dari cache server')
  const r1 = routingTable(n, 'r1').find((r) => r.net === '192.168.10.0')!
  ok(r1.cost === 20 && r1.pathCost === 10 && r1.destCost === 10, 'rincian cost OSPF 10 + 10 = 20')
}
console.log(`\n${pass} lulus, ${failN} gagal`)
process.exit(failN ? 1 : 0)
