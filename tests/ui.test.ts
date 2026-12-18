// Uji tata letak label: setiap perangkat yang tampak selalu mendapat label,
// di 2D maupun 3D, di layar lebar maupun HP.
import * as THREE from 'three'
import { initialNet } from '../src/sim/topology.ts'
import { pos2 } from '../src/lib/layout.ts'
import { fitAll, fitRect, toScreen2d, devR } from '../src/lib/fit2d.ts'
import { center3, MODEL_R } from '../src/lib/dims.ts'
import { homeCamera } from '../src/lib/home3d.ts'
import { searchDevices } from '../src/lib/search.ts'
import { layoutLabels, typePrio, countOverlaps, type LabelIn } from '../src/lib/labelLayout.ts'

let pass = 0
let failN = 0
function ok(c: boolean, msg: string) {
  if (c) pass++
  else {
    failN++
    console.log('  GAGAL:', msg)
  }
}

const net = initialNet()
const devs = Object.values(net.devices)
// Perkiraan ukuran label: huruf 12,5 px tebal, padding 9 px kiri-kanan.
const sizeOf = (name: string) => ({ w: Math.ceil(name.length * 7.4 + 20), h: 25 })
const sizes = Object.fromEntries(devs.map((d) => [d.id, sizeOf(d.name)]))

function items2d(W: number, H: number, mobile: boolean): LabelIn[] {
  const vb = fitAll(net, W, H, mobile)
  return devs.map((d) => {
    const p = pos2(d)
    const s = toScreen2d(vb, W, H, p.x, p.y)
    return { id: d.id, x: s.x, y: s.y, r: devR(d) * s.k, ...sizes[d.id], prio: typePrio(d.type), depth: 0 }
  })
}

function items3d(W: number, H: number, mobile: boolean): LabelIn[] {
  const home = homeCamera(net, W, H, mobile)
  const cam = new THREE.PerspectiveCamera(42, W / H, 0.5, 400)
  cam.position.copy(home.pos)
  cam.lookAt(home.target)
  cam.updateMatrixWorld()
  if (process.argv.includes('-v')) console.log(`  jarak kamera ${W}x${H}: ${home.pos.distanceTo(home.target).toFixed(1)}`)
  const out: LabelIn[] = []
  for (const d of devs) {
    const c = center3(d)
    const v = new THREE.Vector3(c.x, c.y, c.z)
    const dist = cam.position.distanceTo(v)
    v.project(cam)
    const r = (MODEL_R[d.type] * H) / (2 * dist * Math.tan((42 * Math.PI) / 360))
    out.push({ id: d.id, x: ((v.x + 1) / 2) * W, y: ((1 - v.y) / 2) * H, r, ...sizes[d.id], prio: typePrio(d.type), depth: dist })
  }
  return out
}

const SCREENS: [string, number, number, boolean][] = [
  ['desktop 1440x813', 1440, 813, false],
  ['HP 390x844', 390, 844, true],
  ['HP 320x640', 320, 640, true],
]

for (const [name, W, H, mobile] of SCREENS) {
  for (const [mode, make] of [
    ['2D', items2d],
    ['3D', items3d],
  ] as const) {
    const items = make(W, H, mobile)
    const top = mobile ? 58 : 62
    const bounds = { x: 4, y: top, w: W - 8, h: H - top - 4 }
    const inView = items.filter((it) => it.x >= 0 && it.x <= W && it.y >= top && it.y <= H)
    ok(inView.length === devs.length, `${mode} ${name}: semua ${devs.length} perangkat tampak di layar awal (tampak ${inView.length})`)
    const out = layoutLabels(items, bounds)
    ok(out.length === devs.length, `${mode} ${name}: jumlah label ${out.length} sama dengan jumlah perangkat ${devs.length}`)
    ok(
      out.some((o) => o.id === 'pc6'),
      `${mode} ${name}: Laptop Magang punya label`,
    )
    const inside = out.every((o) => o.x >= bounds.x && o.y >= bounds.y && o.x + sizes[o.id].w <= bounds.x + bounds.w + 0.5 && o.y + sizes[o.id].h <= bounds.y + bounds.h + 0.5)
    ok(inside, `${mode} ${name}: semua label di dalam layar`)
    const ov = countOverlaps(out, sizes)
    if (!mobile) ok(ov === 0, `${mode} ${name}: tidak ada label bertumpuk (ada ${ov})`)
    else console.log(`  info: ${mode} ${name}: ${ov} pasangan label bertumpuk sedikit`)
    // Router Utama dan Router Inti tidak boleh tertutup label lain.
    for (const id of ['r1', 'r2']) {
      const a = out.find((o) => o.id === id)!
      const hit = out.filter((o) => o.id !== id && countOverlaps([a, o], sizes) > 0)
      ok(hit.length === 0, `${mode} ${name}: label ${net.devices[id].name} tidak tertutup (${hit.map((h) => h.id).join(',')})`)
    }
    // Histeresis: dengan posisi lama yang sama, hasilnya tidak berubah.
    const again = layoutLabels(
      items.map((it) => ({ ...it, prev: out.find((o) => o.id === it.id)?.cand })),
      bounds,
    )
    ok(again.every((o) => out.find((p) => p.id === o.id)?.cand === o.cand), `${mode} ${name}: label tidak melompat antar-frame`)
    // Geser kamera sedikit: label tetap semua ada.
    const moved = layoutLabels(
      items.map((it) => ({ ...it, x: it.x + 3, y: it.y - 2, prev: out.find((o) => o.id === it.id)?.cand })),
      bounds,
    )
    ok(moved.length === devs.length, `${mode} ${name}: label tetap lengkap setelah kamera bergeser`)
  }
}

// Posisi lama yang jauh (bercincin luar) dilepas bila tempat dekat sudah bebas.
{
  const it = { id: 'a', x: 500, y: 400, r: 20, w: 90, h: 22, prio: 5, depth: 0 }
  const b = { x: 4, y: 62, w: 1432, h: 747 }
  const far = layoutLabels([{ ...it, prev: 3 * 8 }], b)[0]
  ok(far.cand < 8 && !far.leader, `label kembali dekat perangkat setelah tempatnya bebas (cand ${far.cand})`)
  // Perangkat sebagian di bawah bilah atas tetap berlabel, labelnya di dalam area.
  const top = layoutLabels([{ ...it, y: 30 }], b, [], { x: 0, y: 0, w: 1440, h: 813 })
  ok(top.length === 1 && top[0].y >= b.y, 'perangkat di tepi atas layar tetap berlabel')
}

// Zoom jauh dan dekat di 2D: perangkat di layar tetap berlabel semua.
for (const zoom of [0.5, 1, 2.5, 4]) {
  const W = 1440
  const H = 813
  const vb0 = fitAll(net, W, H, false)
  const vb = { ...vb0, w: vb0.w / zoom }
  const items = devs.map((d) => {
    const p = pos2(d)
    const s = toScreen2d(vb, W, H, p.x, p.y)
    return { id: d.id, x: s.x, y: s.y, r: devR(d) * s.k, ...sizes[d.id], prio: typePrio(d.type), depth: 0 }
  })
  const bounds = { x: 4, y: 62, w: W - 8, h: H - 66 }
  const visible = items.filter((it) => it.x >= bounds.x - it.r && it.x <= bounds.x + bounds.w + it.r && it.y >= bounds.y - it.r && it.y <= bounds.y + bounds.h + it.r)
  const out = layoutLabels(items, bounds)
  ok(out.length === visible.length, `2D zoom ${zoom}x: ${out.length} label untuk ${visible.length} perangkat yang tampak`)
}

// Pencarian
const all = Object.values(net.devices)
const names = (q: string) => searchDevices(all, q, net).map((h) => h.d.name)
const exactIp = searchDevices(all, '192.168.10.102', net)
ok(exactIp.length === 1 && exactIp[0].d.id === 'pc2', `IP persis 192.168.10.102 hanya PC Keuangan (dapat ${names('192.168.10.102').join(', ')})`)
ok(names('192.168.30.10').join() === 'Server Kantor', 'IP persis 192.168.30.10 hanya Server Kantor')
ok(names('10.0.0.2').join() === 'Router Inti', 'IP antarmuka router 10.0.0.2 menemukan Router Inti')
const subnet = names('192.168.10.')
ok(subnet.length >= 8 && subnet.includes('PC Resepsionis') && !subnet.includes('HP Tamu'), `awalan 192.168.10. menampilkan satu subnet (${subnet.length} perangkat)`)
ok(!names('192.168.1').some((n) => n === 'PC Keuangan'), 'awalan 192.168.1 tidak ikut memuat 192.168.10.x')
ok(names('192.168.10.250').length === 0, 'IP lengkap yang tidak ada memberi hasil kosong')
const r = searchDevices(all, 'routr', net)
ok(r.length > 0 && r[0].fuzzy && r[0].d.name === 'Router Utama', `routr menyarankan Router Utama (dapat ${r[0]?.d.name})`)
ok(names('Router Inti')[0] === 'Router Inti', 'nama persis muncul pertama')
ok(names('laptop magang')[0] === 'Laptop Magang', 'laptop magang menemukan Laptop Magang')
ok(names('router').slice(0, 2).sort().join() === 'Router Inti,Router Utama', 'kata router menemukan kedua router')
ok(searchDevices(all, 'xyzzy', net).length === 0, 'xyzzy tidak memberi hasil')

// Peta dimuatkan ke area di atas panel bawah (HP) dan di samping panel kanan (desktop).
for (const [W, H, r, nm] of [
  [390, 844, { left: 0, right: 390, top: 60, bottom: 330 }, 'HP 390 dengan panel bawah'],
  [320, 640, { left: 0, right: 320, top: 60, bottom: 250 }, 'HP 320 dengan panel bawah'],
  [1440, 813, { left: 0, right: 1040, top: 60, bottom: 720 }, 'desktop dengan panel kanan'],
] as const) {
  const v = fitRect(net, W, H, r)
  const inside = devs.every((d) => {
    const p = pos2(d)
    const s2 = toScreen2d(v, W, H, p.x, p.y)
    return s2.x >= r.left && s2.x <= r.right && s2.y >= r.top && s2.y <= r.bottom
  })
  ok(inside, `semua perangkat berada di area terlihat (${nm})`)
}

console.log(`\nTampilan: ${pass} lulus, ${failN} gagal`)
if (failN) process.exit(1)
