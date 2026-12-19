// Uji Bagian 1 (waktu tampil tabel NAT, MAC, ARP) dan Bagian 2 (latihan).
import { initialNet, cloneNet } from '../src/sim/topology.ts'
import { planTrip, newRuntime, hostCfg } from '../src/sim/engine.ts'
import { buildTimeline, tablesAt } from '../src/sim/timeline.ts'
import { restoreNormal } from '../src/sim/scenarios.ts'
import { buildPredictions } from '../src/practice/predict.ts'
import { DIAGNOSES } from '../src/practice/diagnose.ts'
import { DRILLS } from '../src/practice/drills.ts'
import { ITEMS, CARD_PRACTICE } from '../src/practice/catalog.ts'
import { CONCEPTS, QUIZ } from '../src/data/content.ts'
import { withAnswer, emptyProgress, weakConcepts } from '../src/practice/progress.ts'

let pass = 0
let failN = 0
function ok(c: boolean, msg: string) {
  if (c) pass++
  else {
    failN++
    console.log('  GAGAL:', msg)
  }
}
const base = initialNet()
const natAt = (tl: ReturnType<typeof buildTimeline>, shown: number) => tablesAt(newRuntime(), tl, shown, shown > 0 ? tl.flat[shown - 1].gsi : 0).rt.nat
const pt = (ip: string, p?: number) => `${ip}:${p}`

// A. Buka website PC Resepsionis ke Internet: NAT muncul tepat di Router Utama.
{
  const n = cloneNet(base)
  const t = planTrip(n, newRuntime(), 'pc1', 'internet', 'web')
  const tl = buildTimeline(t)
  ok(t.ok && t.natUsed, 'A: website PC Resepsionis berhasil lewat NAT')
  const arpIdx = tl.flat.findIndex((s) => s.kind === 'arp')
  ok(arpIdx >= 0 && natAt(tl, arpIdx + 1).length === 0, 'A: tabel NAT kosong di langkah ARP')
  const creates = tl.flat.filter((s) => s.kind === 'nat' && s.title.includes('membuat pemetaan'))
  ok(creates.length === 2, 'A: dua pemetaan baru (DNS dan HTTPS): ' + creates.length)
  ok(creates.every((s) => s.device === 'r1'), 'A: pemetaan dibuat di Router Utama')
  const [dns, https] = creates
  ok(natAt(tl, dns.idx).length === 0, 'A: satu langkah sebelum NAT DNS masih kosong')
  const n1 = natAt(tl, dns.idx + 1)
  ok(n1.length === 1 && pt(n1[0].inside, n1[0].insidePort) === '192.168.30.10:51001' && pt(n1[0].outside, n1[0].outsidePort) === '203.0.113.2:62002' && pt(n1[0].dest, n1[0].destPort) === '198.51.100.53:53', 'A: entri DNS tepat di langkah NAT DNS: ' + JSON.stringify(n1))
  ok(n1[0].state === 'aktif', 'A: entri DNS berstatus Aktif saat dibuat')
  ok(natAt(tl, https.idx).length === 1, 'A: entri HTTPS belum ada sebelum langkahnya')
  const n2 = natAt(tl, https.idx + 1)
  const h = n2.find((e) => e.dest === '198.51.100.80')
  ok(n2.length === 2 && !!h && pt(h.inside, h.insidePort) === '192.168.10.101:51003' && pt(h.outside, h.outsidePort) === '203.0.113.2:62004' && h.destPort === 443, 'A: entri HTTPS tepat di langkah NAT HTTPS: ' + JSON.stringify(n2))
  // Langkah NAT dan headernya sinkron: header pada langkah itu sudah memakai IP dan port publik.
  ok(https.hdr?.srcIp === '203.0.113.2' && https.hdr?.sport === 62004 && https.hdr?.dstIp === '198.51.100.80' && https.hdr?.dport === 443, 'A: header langkah NAT HTTPS berubah di langkah yang sama, tujuan tetap')
  ok(dns.hdr?.srcIp === '203.0.113.2' && dns.hdr?.sport === 62002, 'A: header langkah NAT DNS berubah di langkah yang sama')
  // Balasan tidak membuat entri baru.
  const all = natAt(tl, tl.flat.length)
  ok(all.length === 2, 'A: balasan tidak membuat entri baru: ' + all.length)
  ok(all.every((e) => e.state === 'selesai'), 'A: pemetaan Selesai setelah alur tuntas')
  const back = tl.flat.filter((s) => s.title === 'NAT menerjemahkan balik')
  ok(back.length >= 2 && back.every((s) => s.device === 'r1'), 'A: balasan diterjemahkan balik di Router Utama')
  const lastBack = back[back.length - 1]
  ok(lastBack.hdr?.dstIp === '192.168.10.101' && lastBack.hdr?.dport === 51003, 'A: balasan HTTPS kembali ke 192.168.10.101:51003')
  const v = tablesAt(newRuntime(), tl, lastBack.idx + 1, lastBack.gsi)
  ok(v.hitNat.size === 1 && [...v.hitNat][0].startsWith('192.168.10.101:51003') && v.freshNat.size === 0, 'A: baris yang sama disorot lagi saat balasan masuk')
  const vNew = tablesAt(newRuntime(), tl, https.idx + 1, https.gsi)
  ok(vNew.freshNat.size === 1, 'A: baris baru disorot di langkah pembuatannya')
  // DNS selesai sebelum HTTPS dimulai.
  const mid = natAt(tl, https.idx + 1)
  ok(mid.find((e) => e.dest === '198.51.100.53')?.state === 'selesai' && mid.find((e) => e.dest === '198.51.100.80')?.state === 'aktif', 'A: DNS Selesai, HTTPS Aktif saat HTTPS keluar')

  // B. Mundur sebelum NAT: entri hilang. Maju lagi: entri sama persis.
  const fwd = JSON.stringify(natAt(tl, https.idx + 1))
  ok(natAt(tl, https.idx).length === 1 && natAt(tl, dns.idx).length === 0, 'B: mundur melewati NAT, entri yang belum terjadi hilang')
  ok(JSON.stringify(natAt(tl, https.idx + 1)) === fwd, 'B: maju lagi, entri muncul lagi dengan nilai sama')

  // C. Putar ulang dari awal: perjalanan baru dari keadaan bersih memberi port dan urutan yang sama.
  const t2 = planTrip(cloneNet(base), newRuntime(), 'pc1', 'internet', 'web')
  const tl2 = buildTimeline(t2)
  ok(JSON.stringify(tl2.flat.map((s) => s.title)) === JSON.stringify(tl.flat.map((s) => s.title)), 'C: urutan langkah sama persis')
  ok(JSON.stringify(natAt(tl2, tl2.flat.length)) === JSON.stringify(natAt(tl, tl.flat.length)), 'C: port dan isi tabel NAT sama persis')
}

// D. Ping internal: tidak ada entri NAT sama sekali.
{
  const t = planTrip(cloneNet(base), newRuntime(), 'pc1', 'srv', 'ping')
  const tl = buildTimeline(t)
  ok(t.ok && !t.natUsed && tl.evs.every((e) => !e.ev.t.startsWith('nat')), 'D: ping internal tanpa peristiwa NAT')
  let any = false
  for (let i = 0; i <= tl.flat.length; i++) if (natAt(tl, i).length) any = true
  ok(!any, 'D: tabel NAT kosong dari awal sampai akhir')
  // ARP: cache penanya baru terisi setelah balasan ARP kembali.
  const req = tl.flat.find((s) => s.title.startsWith('ARP request'))!
  const rep = tl.flat.find((s) => s.title.startsWith('ARP reply'))!
  const saved = tl.flat.find((s) => s.title === 'MAC tersimpan di cache ARP')!
  const arp = (shown: number) => tablesAt(newRuntime(), tl, shown, tl.flat[shown - 1].gsi).rt.arp
  ok(!arp(req.idx + 1).pc1, 'ARP: cache PC kosong saat ARP request dikirim')
  ok(!arp(rep.idx + 1).pc1, 'ARP: cache PC masih kosong saat balasan baru berangkat')
  ok(arp(saved.idx + 1).pc1?.['192.168.10.1']?.mac === '02:52:02:00:10:01', 'ARP: cache PC terisi setelah balasan tiba')
  // MAC: switch belajar setelah frame benar-benar melewatinya.
  const m0 = tablesAt(newRuntime(), tl, 1, 0).rt.mac
  const m1 = tablesAt(newRuntime(), tl, 1, 1).rt.mac
  ok(!m0.sw1, 'MAC: tabel switch kosong sebelum frame tiba')
  ok(m1.sw1?.['02:57:00:00:01:01']?.port === 'Gi0/4', 'MAC: switch mencatat PC setelah frame pertama tiba')
}

// E. HP Tamu ke Server Kantor: diblokir, tanpa NAT.
{
  const t = planTrip(cloneNet(base), newRuntime(), 'hp1', 'srv', 'ping')
  const tl = buildTimeline(t)
  ok(!t.ok && t.fail?.code === 'acl-guest', 'E: HP Tamu diblokir ACL')
  ok(tl.evs.every((e) => !e.ev.t.startsWith('nat')), 'E: tidak ada entri NAT')
  const preds = buildPredictions(t, cloneNet(base))
  ok([...preds.values()].some((q) => q.id === 'pr-acl'), 'E: pertanyaan prediksi ACL tersedia')
}

// Prediksi untuk website ke Internet.
{
  const n = cloneNet(base)
  const t = planTrip(n, newRuntime(), 'pc1', 'internet', 'web')
  const flat = buildTimeline(t).flat
  const preds = buildPredictions(t, n)
  ok(preds.size > 0 && preds.size <= 4, 'prediksi: 1 sampai 4 pertanyaan: ' + preds.size)
  const natQ = [...preds.entries()].find(([, q]) => q.id === 'pr-nat')
  ok(!!natQ && flat[natQ[0]].kind === 'nat' && flat[natQ[0]].device === 'r1', 'prediksi NAT diajukan tepat sebelum langkah NAT di Router Utama')
  for (const q of preds.values()) {
    ok(q.answer >= 0 && q.answer < q.options.length && new Set(q.options).size === q.options.length, 'prediksi punya pilihan unik dan jawaban: ' + q.id)
    ok(q.traps?.length === q.options.length, 'prediksi punya penjelasan jebakan per pilihan: ' + q.id)
  }
  const p2 = buildPredictions(planTrip(cloneNet(base), newRuntime(), 'pc1', 'srv', 'ping'), cloneNet(base))
  ok([...p2.values()].some((q) => q.id === 'pr-mac') && [...p2.values()].some((q) => q.id === 'pr-ttl'), 'prediksi ping: MAC dan TTL')
}

// Diagnosis: gangguan terlihat, perbaikan memulihkan topologi.
for (const d of Object.values(DIAGNOSES)) {
  const n = cloneNet(base)
  d.apply(n)
  const failed = d.tests.some((x) => !planTrip(n, newRuntime(), x.src, x.dst, x.kind).ok)
  ok(failed, `${d.id}: ada paket uji yang gagal saat gangguan aktif`)
  ok(!planTrip(n, newRuntime(), d.after.src, d.after.dst, d.after.kind).ok, `${d.id}: paket setelah perbaikan gagal sebelum diperbaiki`)
  restoreNormal(n, base)
  ok(planTrip(n, newRuntime(), d.after.src, d.after.dst, d.after.kind).ok, `${d.id}: berhasil setelah diperbaiki`)
  ok(JSON.stringify(n.services) === JSON.stringify(base.services) && Object.values(n.links).every((l) => l.up === base.links[l.id].up), `${d.id}: topologi kembali bersih`)
  ok(Object.keys(base.devices).every((id) => hostCfg(n, n.devices[id]).ip === hostCfg(base, base.devices[id]).ip), `${d.id}: semua alamat kembali seperti semula`)
}
{
  const n = cloneNet(base)
  DIAGNOSES['dx-dup'].apply(n)
  ok(planTrip(n, newRuntime(), 'pc2', 'srv', 'ping').fail?.code === 'ip-conflict', 'IP kembar terdeteksi sebagai konflik ARP')
  const g = cloneNet(base)
  DIAGNOSES['dx-gw'].apply(g)
  ok(planTrip(g, newRuntime(), 'pc5', 'pc4', 'ping').ok && planTrip(g, newRuntime(), 'pc5', 'srv', 'ping').fail?.code === 'no-gateway-owner', 'gateway salah: satu jaringan jalan, beda jaringan gagal')
}

// Latihan hitung: konsisten dengan topologi.
for (const [id, make] of Object.entries(DRILLS)) {
  const qs = make(cloneNet(base))
  ok(qs.length >= 3, `${id}: minimal 3 soal: ${qs.length}`)
  for (const q of qs) {
    ok(q.answer >= 0 && q.answer < q.options.length && new Set(q.options).size === q.options.length, `${q.id}: pilihan unik dan jawaban ada`)
    ok(q.hints.length === 2 && q.hints.every((h) => h.length > 5), `${q.id}: dua petunjuk bertahap`)
    ok(!JSON.stringify(q).includes('undefined'), `${q.id}: tanpa nilai kosong`)
  }
}
{
  const nat = DRILLS['dr-table'](cloneNet(base)).find((q) => q.id === 'dr-tbl-nat')!
  ok(nat.table!.rows.length === 1 && nat.table!.rows[0][0] === '192.168.30.10:51001', 'baca tabel NAT: hanya pemetaan yang sudah terjadi')
  const sub = DRILLS['dr-subnet'](cloneNet(base))
  ok(sub[0].options[sub[0].answer] === '192.168.10.0' && sub[4].options[sub[4].answer] === '192.168.10.64/26', 'subnet: jawaban sesuai alamat PC Resepsionis')
}

// Katalog dan kartu konsep.
{
  const ids = new Set(ITEMS.map((x) => x.id))
  ok(ids.size === ITEMS.length, 'id latihan unik')
  ok(ITEMS.every((x) => CONCEPTS.some((c) => c.id === x.card)), 'setiap latihan punya kartu bacaan lanjutan')
  ok(Object.entries(CARD_PRACTICE).every(([c, it]) => CONCEPTS.some((k) => k.id === c) && ids.has(it)), 'tombol latihan di kartu konsep menunjuk latihan yang ada')
  ok(CONCEPTS.every((c) => CARD_PRACTICE[c.id]), 'setiap kartu konsep punya latihan terkait')
  const cids = CONCEPTS.map((c) => c.id)
  ok(new Set(cids).size === cids.length, 'kartu konsep tidak duplikat')
  for (const want of ['arp', 'icmp', 'ports', 'http', 'gateway', 'firewall', 'wifi', 'stp', 'ipv6']) ok(cids.includes(want), 'kartu ada: ' + want)
  ok(QUIZ.every((q) => q.hints?.length === 2 && q.concept), 'kuis punya konsep dan dua petunjuk')
  ok(ITEMS.filter((x) => x.kind === 'diagnose').every((x) => DIAGNOSES[x.id]), 'setiap diagnosis punya skenario')
  ok(ITEMS.filter((x) => x.kind === 'drill').every((x) => DRILLS[x.id]), 'setiap latihan hitung punya soal')
}

// Progres: jawaban salah menandai konsep, benar dengan petunjuk dihitung jujur.
{
  const q = DRILLS['dr-subnet'](cloneNet(base))[0]
  let p = withAnswer(emptyProgress(), q, { correct: false, tries: 2, hints: 0, revealed: true, points: 0 })
  ok(weakConcepts(p).includes('ip'), 'progres: konsep salah masuk daftar ulang')
  p = withAnswer(p, q, { correct: true, tries: 1, hints: 1, revealed: false, points: 0.5 })
  ok(p.ans[q.id].pts === 0.5 && p.ans[q.id].hints === 1, 'progres: petunjuk dicatat jujur')
  const sk = withAnswer(emptyProgress(), q, { correct: false, tries: 0, hints: 0, revealed: false, skipped: true, points: 0 })
  ok(Object.keys(sk.ans).length === 0, 'progres: soal yang dilewati tidak dihitung')
}

console.log(`\n${pass} lulus, ${failN} gagal`)
if (failN) process.exit(1)
