import { VLANS, INTERNET, INTRANET_NAME, DNS_SERVER } from './topology.ts'
import { cidr, inNet, intToIp, ipToInt, isApipa, isPrivate, sameSubnet, prefixToMask } from './ip.ts'
import type { Device, Failure, Header, Leg, Link, Net, PacketKind, RouterIf, Seg, TableEvent, Trip } from './types.ts'

/* ------------------------------------------------------------------ */
/* Runtime: tabel MAC, cache ARP, tabel NAT. Tidak disimpan permanen.  */
/* ------------------------------------------------------------------ */

export interface NatEntry {
  /** Kunci pemetaan: dalam lalu luar. */
  key: string
  /** Aktif selama alurnya berjalan, Selesai setelah alurnya tuntas. */
  state: 'aktif' | 'selesai'
  inside: string
  insidePort?: number
  outside: string
  outsidePort?: number
  proto: string
  dest: string
  destPort?: number
  t: number
}

export interface Runtime {
  /** Tabel MAC tiap switch/AP: MAC -> port. */
  mac: Record<string, Record<string, { port: string; t: number }>>
  /** Cache ARP tiap perangkat: IP -> MAC. */
  arp: Record<string, Record<string, { mac: string; t: number }>>
  /** Tabel NAT/PAT di router yang punya link WAN. */
  nat: NatEntry[]
  /** Cache DNS di server DNS kantor: nama -> IP. */
  dns: Record<string, { ip: string; t: number }>
  /** Penghitung untuk port sementara dan port hasil PAT. */
  port: number
}

export function newRuntime(): Runtime {
  return { mac: {}, arp: {}, nat: [], dns: {}, port: 0 }
}

/** Kosongkan semua tabel yang dipelajari (tabel MAC, cache ARP, NAT, cache DNS). */
export function clearRuntime(rt: Runtime) {
  rt.mac = {}
  rt.arp = {}
  rt.nat = []
  rt.dns = {}
  // Penghitung port ikut kembali ke awal, jadi skenario yang sama memberi port yang sama.
  rt.port = 0
}

export function cloneRuntime(rt: Runtime): Runtime {
  const mac: Runtime['mac'] = {}
  for (const [k, v] of Object.entries(rt.mac)) mac[k] = { ...v }
  const arp: Runtime['arp'] = {}
  for (const [k, v] of Object.entries(rt.arp)) arp[k] = { ...v }
  return { mac, arp, nat: rt.nat.map((e) => ({ ...e })), dns: { ...rt.dns }, port: rt.port }
}

export const natKey = (inside: string, insidePort: number | undefined, outside: string, outsidePort: number | undefined) =>
  `${inside}:${insidePort ?? '-'}>${outside}:${outsidePort ?? '-'}`

/** Terapkan satu perubahan tabel ke runtime. */
export function applyEvent(rt: Runtime, ev: TableEvent, now = 0) {
  if (ev.t === 'arp') (rt.arp[ev.dev] ||= {})[ev.ip] = { mac: ev.mac, t: now }
  else if (ev.t === 'dns') rt.dns[ev.name] = { ip: ev.ip, t: now }
  else if (ev.t === 'nat') {
    rt.nat = rt.nat.filter((e) => e.key !== ev.key)
    rt.nat.unshift({ key: ev.key, state: 'aktif', inside: ev.inside, insidePort: ev.insidePort, outside: ev.outside, outsidePort: ev.outsidePort, proto: ev.proto, dest: ev.dest, destPort: ev.destPort, t: now })
    rt.nat.length = Math.min(rt.nat.length, 10)
  } else if (ev.t === 'nat-hit') {
    const e = rt.nat.find((x) => x.key === ev.key)
    if (e) e.t = now
  } else if (ev.t === 'nat-end') {
    const e = rt.nat.find((x) => x.key === ev.key)
    if (e) e.state = 'selesai'
  }
}

/** Terapkan seluruh perjalanan sekaligus (dipakai uji dan kiriman banyak paket). */
export function applyTrip(rt: Runtime, trip: Trip, now = 0) {
  for (const l of trip.legs) {
    for (const s of l.segs) applyLearn(rt, s, now)
    for (const e of l.events ?? []) applyEvent(rt, e.ev, now)
  }
}

/** Catat perubahan tabel yang terjadi saat langkah ke-`step` leg ini tampil, lalu terapkan ke runtime kerja. */
function rec(ctx: Ctx, leg: Leg, step: number, ev: TableEvent) {
  if (ctx.dry) return
  ;(leg.events ||= []).push({ step, ev })
  applyEvent(ctx.rt, ev, ctx.now)
}

export function applyLearn(rt: Runtime, seg: Seg, now: number) {
  if (!seg.learn) return
  for (const l of seg.learn) {
    const t = (rt.mac[l.sw] ||= {})
    t[l.mac] = { port: l.port, t: now }
  }
}

/* ------------------------------------------------------------------ */
/* Bantuan umum                                                        */
/* ------------------------------------------------------------------ */

export const isBridge = (d: Device) => d.type === 'switch' || d.type === 'ap'
export const isRouter = (d: Device) => d.type === 'router'
export const isEndHost = (d: Device) => !isBridge(d) && !isRouter(d) && d.type !== 'internet'

export function other(l: Link, id: string) {
  return l.a === id ? l.b : l.a
}
export function portOf(l: Link, id: string) {
  return l.a === id ? l.aPort : l.bPort
}

export function linksOf(net: Net, id: string): Link[] {
  return Object.values(net.links).filter((l) => l.a === id || l.b === id)
}

export function linkBetween(net: Net, a: string, b: string): Link[] {
  return Object.values(net.links).filter((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a))
}

export function nm(net: Net, id: string) {
  return net.devices[id]?.name ?? id
}

export function linkName(net: Net, l: Link) {
  const base = `${nm(net, l.a)} ↔ ${nm(net, l.b)}`
  return l.role ? `${base} (${l.role})` : base
}

/** AP yang melayani HP lewat Wi-Fi. */
function apOf(net: Net, d: Device): Device | undefined {
  for (const l of linksOf(net, d.id)) {
    const o = net.devices[other(l, d.id)]
    if (l.medium === 'wifi' && o?.type === 'ap') return o
  }
  return undefined
}

export function hostVlan(net: Net, d: Device): number | undefined {
  if (d.ssid) {
    const ap = apOf(net, d)
    return ap?.ssids?.[d.ssid]
  }
  return d.vlan
}

export interface HostCfg {
  ip: string | null
  prefix: number
  gateway?: string
  dns?: string
  mode: 'dhcp' | 'static'
  apipa: boolean
  vlan?: number
}

/**
 * Alamat APIPA. Aslinya dipilih acak di 169.254.0.0/16. Simulasi memakai dua angka terakhir
 * sewa DHCP sebelumnya (mis. .106 menjadi 169.254.10.106) supaya mudah dikenali.
 */
function apipaFor(net: Net, d: Device) {
  const last = net.lastLeases?.[d.id]
  if (last) {
    const q = last.split('.')
    return `169.254.${q[2]}.${q[3]}`
  }
  const p = d.mac.split(':').map((x) => parseInt(x, 16) || 0)
  const a = 1 + ((p[4] * 7 + p[5] * 13) % 254)
  const b = 1 + ((p[5] * 11 + p[3] * 3) % 254)
  return `169.254.${a}.${b}`
}

export function hostCfg(net: Net, d: Device): HostCfg {
  const vlan = hostVlan(net, d)
  if (d.ipMode === 'dhcp') {
    const lease = net.leases[d.id]
    const v = vlan !== undefined ? VLANS[vlan] : undefined
    if (lease && v && inNet(lease, v.net, v.prefix)) {
      return { ip: lease, prefix: v.prefix, gateway: v.gw, dns: v.dns, mode: 'dhcp', apipa: false, vlan }
    }
    return { ip: apipaFor(net, d), prefix: 16, mode: 'dhcp', apipa: true, vlan }
  }
  return {
    ip: d.ip ?? null,
    prefix: d.prefix ?? 24,
    gateway: d.gateway,
    dns: d.dns,
    mode: 'static',
    apipa: d.ip ? isApipa(d.ip) : false,
    vlan,
  }
}

/** Antarmuka router hidup bila link-nya tersambung dan perangkat di ujung lain menyala. */
export function ifaceUp(net: Net, r: Device, f: RouterIf) {
  const l = net.links[f.link]
  if (!l || !l.up || !r.online) return false
  const o = net.devices[other(l, r.id)]
  return !!o && o.online
}

/* ------------------------------------------------------------------ */
/* STP dan deteksi loop                                                */
/* ------------------------------------------------------------------ */

function bridgeLinks(net: Net) {
  return Object.values(net.links).filter((l) => {
    const a = net.devices[l.a]
    const b = net.devices[l.b]
    return a && b && isBridge(a) && isBridge(b)
  })
}

/** Link antar-switch yang diblokir STP supaya tidak ada putaran. */
export function stpBlocked(net: Net): Set<string> {
  const blocked = new Set<string>()
  if (!net.services.stp) return blocked
  const bl = bridgeLinks(net).filter((l) => l.up && net.devices[l.a].online && net.devices[l.b].online)
  const bridges = Object.values(net.devices)
    .filter((d) => isBridge(d) && d.online)
    .sort((a, b) => a.mac.localeCompare(b.mac))
  const seen = new Set<string>()
  const tree = new Set<string>()
  for (const root of bridges) {
    if (seen.has(root.id)) continue
    seen.add(root.id)
    const q = [root.id]
    while (q.length) {
      const u = q.shift()!
      const cand = bl
        .filter((l) => l.a === u || l.b === u)
        .sort((x, y) => y.speed - x.speed || x.id.localeCompare(y.id))
      for (const l of cand) {
        const v = other(l, u)
        if (seen.has(v)) continue
        seen.add(v)
        tree.add(l.id)
        q.push(v)
      }
    }
  }
  for (const l of bl) if (!tree.has(l.id)) blocked.add(l.id)
  return blocked
}

/** Switch yang terjebak badai broadcast (ada putaran dan STP mati). */
export function stormBridges(net: Net): Set<string> {
  const out = new Set<string>()
  if (net.services.stp) return out
  const bl = bridgeLinks(net).filter((l) => l.up && net.devices[l.a].online && net.devices[l.b].online)
  const ids = [...new Set(bl.flatMap((l) => [l.a, l.b]))]
  const seen = new Set<string>()
  for (const s of ids) {
    if (seen.has(s)) continue
    const comp = new Set<string>([s])
    const q = [s]
    seen.add(s)
    while (q.length) {
      const u = q.shift()!
      for (const l of bl) {
        if (l.a !== u && l.b !== u) continue
        const v = other(l, u)
        if (!seen.has(v)) {
          seen.add(v)
          comp.add(v)
          q.push(v)
        }
      }
    }
    // Pangkas simpul berderajat 1 berulang kali: yang tersisa adalah putaran.
    const deg = new Map<string, number>()
    const inComp = bl.filter((l) => comp.has(l.a) && comp.has(l.b))
    for (const c of comp) deg.set(c, inComp.filter((l) => l.a === c || l.b === c).length)
    let changed = true
    while (changed) {
      changed = false
      for (const [c, k] of deg) {
        if (k <= 1) {
          deg.delete(c)
          for (const l of inComp) {
            if (l.a !== c && l.b !== c) continue
            const o = other(l, c)
            if (deg.has(o)) deg.set(o, deg.get(o)! - 1)
          }
          changed = true
        }
      }
    }
    deg.forEach((_, c) => out.add(c))
  }
  return out
}

/** Link antar-switch yang ikut berputar saat badai broadcast. */
export function stormLinks(net: Net): string[] {
  const s = stormBridges(net)
  if (!s.size) return []
  return bridgeLinks(net)
    .filter((l) => l.up && s.has(l.a) && s.has(l.b))
    .map((l) => l.id)
}

/* ------------------------------------------------------------------ */
/* Layer 2: VLAN, jalur antar-switch                                   */
/* ------------------------------------------------------------------ */

/** VLAN yang dibawa link akses; 'trunk' untuk link 802.1Q; undefined untuk link L3 tanpa tag. */
export function linkVlan(net: Net, l: Link): number | 'trunk' | undefined {
  if (l.trunk) return 'trunk'
  for (const id of [l.a, l.b]) {
    const d = net.devices[id]
    if (d && isEndHost(d)) return hostVlan(net, d)
  }
  return undefined
}

function carries(net: Net, l: Link, vlan: number | undefined) {
  const lv = linkVlan(net, l)
  if (lv === 'trunk') return vlan !== undefined
  return lv === vlan
}

interface Target {
  dev: string
  link?: string
}

interface L2Result {
  links: string[]
  devs: string[]
}

/**
 * Jalur frame dari `start` ke `target` di dalam satu VLAN, lewat switch dan access point.
 * Mode ideal mengabaikan link putus, perangkat mati, dan blokir STP (untuk diagnosis).
 */
export function l2Path(
  net: Net,
  start: string,
  firstLink: string | null,
  vlan: number | undefined,
  target: Target,
  ideal = false,
): L2Result | null {
  const blocked = ideal ? new Set<string>() : stpBlocked(net)
  const prev = new Map<string, { from: string; link: string }>()
  const q = [start]
  const seen = new Set([start])
  while (q.length) {
    const u = q.shift()!
    const ud = net.devices[u]
    const cand = linksOf(net, u).sort((x, y) => x.id.localeCompare(y.id))
    for (const l of cand) {
      if (u === start && firstLink && l.id !== firstLink) continue
      if (!ideal && (!l.up || blocked.has(l.id))) continue
      if (!carries(net, l, vlan)) continue
      const v = other(l, u)
      const vd = net.devices[v]
      if (!vd) continue
      if (!ideal && !vd.online) continue
      if (v === target.dev && (!target.link || target.link === l.id)) {
        const links = [l.id]
        let cur = u
        while (cur !== start) {
          const p = prev.get(cur)!
          links.unshift(p.link)
          cur = p.from
        }
        const devs = [start]
        let at = start
        for (const lid of links) {
          at = other(net.links[lid], at)
          devs.push(at)
        }
        return { links, devs }
      }
      if (seen.has(v) || !isBridge(vd) || (ud && !isBridge(ud) && u !== start)) continue
      seen.add(v)
      prev.set(v, { from: u, link: l.id })
      q.push(v)
    }
  }
  return null
}

/** Pemilik IP yang dicari lewat ARP, di VLAN tertentu atau di link L3 tertentu. */
interface Owner {
  dev: string
  mac: string
  iface?: RouterIf
}

function ownersOf(net: Net, ip: string): Owner[] {
  const out: Owner[] = []
  for (const d of Object.values(net.devices)) {
    if (d.type === 'internet') {
      if (ip === INTERNET.ispGw || (!isPrivate(ip) && !isApipa(ip) && !routerOwns(net, ip))) out.push({ dev: d.id, mac: '02:49:53:50:00:01' })
      continue
    }
    if (isRouter(d)) {
      for (const f of d.ifaces ?? []) if (f.ip === ip) out.push({ dev: d.id, mac: f.mac, iface: f })
      continue
    }
    const c = hostCfg(net, d)
    if (c.ip === ip) out.push({ dev: d.id, mac: d.mac })
  }
  return out
}

function routerOwns(net: Net, ip: string) {
  return Object.values(net.devices).some((d) => isRouter(d) && d.ifaces?.some((f) => f.ip === ip))
}

/* ------------------------------------------------------------------ */
/* Layer 3: tabel routing (terhubung, OSPF, default)                   */
/* ------------------------------------------------------------------ */

export interface Route {
  net: string
  prefix: number
  type: 'C' | 'O' | 'S' | 'O*E2'
  via?: string
  iface: RouterIf
  cost: number
  link: string
  /** Router tujuan terakhir untuk rute OSPF. */
  origin?: string
  /** Rincian cost OSPF: jalan antar-router + port menuju jaringan tujuan. */
  pathCost?: number
  destCost?: number
  destIf?: string
}

function edgeCost(l: Link) {
  return l.ospfCost ?? Math.max(1, Math.round(10000 / l.speed))
}

function ospfAdj(net: Net) {
  const adj: Record<string, { to: string; link: Link; cost: number; myIf: RouterIf; theirIf: RouterIf }[]> = {}
  for (const l of Object.values(net.links)) {
    const a = net.devices[l.a]
    const b = net.devices[l.b]
    if (!a || !b || !isRouter(a) || !isRouter(b)) continue
    if (!l.up || !a.online || !b.online) continue
    const fa = a.ifaces?.find((f) => f.link === l.id)
    const fb = b.ifaces?.find((f) => f.link === l.id)
    if (!fa || !fb) continue
    ;(adj[a.id] ||= []).push({ to: b.id, link: l, cost: edgeCost(l), myIf: fa, theirIf: fb })
    ;(adj[b.id] ||= []).push({ to: a.id, link: l, cost: edgeCost(l), myIf: fb, theirIf: fa })
  }
  return adj
}

function ifCost(net: Net, f: RouterIf) {
  const l = net.links[f.link]
  return l ? edgeCost(l) : 10
}

export function routingTable(net: Net, rid: string): Route[] {
  const r = net.devices[rid]
  if (!r || !isRouter(r) || !r.online) return []
  const routes: Route[] = []
  for (const f of r.ifaces ?? []) {
    if (!ifaceUp(net, r, f)) continue
    routes.push({ net: cidr(f.ip, f.prefix).split('/')[0], prefix: f.prefix, type: 'C', iface: f, cost: 0, link: f.link })
  }
  // Default statis di router yang punya link WAN.
  const wan = r.ifaces?.find((f) => net.links[f.link]?.medium === 'wan')
  if (wan && ifaceUp(net, r, wan)) {
    routes.push({ net: '0.0.0.0', prefix: 0, type: 'S', via: INTERNET.ispGw, iface: wan, cost: 1, link: wan.link })
  }
  // OSPF: Dijkstra antar-router.
  const adj = ospfAdj(net)
  const dist: Record<string, number> = { [rid]: 0 }
  const first: Record<string, { link: Link; myIf: RouterIf; via: string }> = {}
  const done = new Set<string>()
  for (;;) {
    let u: string | null = null
    for (const k of Object.keys(dist)) if (!done.has(k) && (u === null || dist[k] < dist[u])) u = k
    if (u === null) break
    done.add(u)
    for (const e of adj[u] ?? []) {
      const nd = dist[u] + e.cost
      if (dist[e.to] === undefined || nd < dist[e.to]) {
        dist[e.to] = nd
        first[e.to] = u === rid ? { link: e.link, myIf: e.myIf, via: e.theirIf.ip } : first[u]
      }
    }
  }
  for (const [other_, d] of Object.entries(dist)) {
    if (other_ === rid) continue
    const o = net.devices[other_]
    const hop = first[other_]
    if (!hop) continue
    for (const f of o.ifaces ?? []) {
      if (!ifaceUp(net, o, f)) continue
      if (net.links[f.link]?.medium === 'wan') continue
      const n = cidr(f.ip, f.prefix).split('/')[0]
      const cost = d + ifCost(net, f)
      const ex = routes.find((x) => x.net === n && x.prefix === f.prefix)
      if (ex && (ex.type === 'C' || ex.cost <= cost)) continue
      if (ex) routes.splice(routes.indexOf(ex), 1)
      routes.push({ net: n, prefix: f.prefix, type: 'O', via: hop.via, iface: hop.myIf, cost, link: hop.link.id, origin: other_, pathCost: d, destCost: ifCost(net, f), destIf: f.name })
    }
    const owan = o.ifaces?.find((f) => net.links[f.link]?.medium === 'wan')
    if (owan && ifaceUp(net, o, owan) && !routes.some((x) => x.prefix === 0)) {
      routes.push({ net: '0.0.0.0', prefix: 0, type: 'O*E2', via: hop.via, iface: hop.myIf, cost: d, link: hop.link.id, origin: other_ })
    }
  }
  return routes.sort((a, b) => b.prefix - a.prefix || ipToInt(a.net) - ipToInt(b.net))
}

export function lookup(net: Net, rid: string, dst: string): Route | null {
  let best: Route | null = null
  for (const r of routingTable(net, rid)) {
    if (!inNet(dst, r.net, r.prefix)) continue
    if (!best || r.prefix > best.prefix || (r.prefix === best.prefix && r.cost < best.cost)) best = r
  }
  return best
}

/* ------------------------------------------------------------------ */
/* DHCP                                                                */
/* ------------------------------------------------------------------ */

export function dhcpServer(net: Net): Device | undefined {
  return Object.values(net.devices).find((d) => d.services?.includes('dhcp'))
}

/** Bisakah perangkat menjangkau server DHCP di VLAN-nya (broadcast hanya dalam satu VLAN)? */
export function dhcpReachable(net: Net, d: Device): { ok: boolean; why?: Failure } {
  const vlan = hostVlan(net, d)
  const srv = dhcpServer(net)
  if (!net.services.dhcp || !srv) {
    return { ok: false, why: fail('dhcp-off', 'DHCP mati', 'Layanan DHCP di Router Inti sedang dimatikan, jadi permintaan alamat tidak dijawab siapa pun.', 'Nyalakan lagi DHCP, lalu minta alamat ulang.', srv?.id) }
  }
  if (vlan === undefined || !VLANS[vlan]?.pool) {
    return { ok: false, why: fail('dhcp-novlan', 'Tidak ada DHCP di VLAN ini', `VLAN ${vlan ?? '?'} tidak punya kolam alamat DHCP.`, 'Pakai IP statis atau pindahkan ke VLAN 10/20.', d.id) }
  }
  const f = srv.ifaces?.find((x) => x.vlan === vlan)
  if (!f) return { ok: false, why: fail('dhcp-novlan', 'Tidak ada DHCP di VLAN ini', 'Router tidak punya antarmuka di VLAN ini.', 'Periksa VLAN perangkat.', d.id) }
  if (!d.online) return { ok: false, why: fail('src-offline', `${d.name} mati`, 'Perangkat yang mati tidak bisa meminta alamat.', 'Nyalakan perangkatnya.', d.id) }
  const p = l2Path(net, d.id, null, vlan, { dev: srv.id, link: f.link })
  if (!p) {
    const diag = diagnoseL2(net, d.id, null, vlan, { dev: srv.id, link: f.link })
    return { ok: false, why: diag ?? fail('dhcp-unreach', 'Server DHCP tak terjangkau', 'Permintaan DHCP tidak sampai ke router.', 'Periksa kabel dan switch.', d.id) }
  }
  if (stormHit(net, p)) return { ok: false, why: stormFail(net) }
  return { ok: true }
}

/** Minta alamat ulang (DHCP DORA). Mengubah net.leases. */
export function renewLease(net: Net, id: string): { ok: boolean; ip?: string; why?: Failure } {
  const d = net.devices[id]
  if (!d || d.ipMode !== 'dhcp') return { ok: false }
  const r = dhcpReachable(net, d)
  if (!r.ok) {
    if (net.leases[id]) (net.lastLeases ||= {})[id] = net.leases[id]
    delete net.leases[id]
    return { ok: false, why: r.why }
  }
  const vlan = hostVlan(net, d)!
  const v = VLANS[vlan]
  const cur = net.leases[id]
  if (cur && inNet(cur, v.net, v.prefix)) return { ok: true, ip: cur }
  const used = new Set<string>()
  for (const x of Object.values(net.devices)) {
    const c = x.ipMode === 'dhcp' ? net.leases[x.id] : x.ip
    if (c && x.id !== id) used.add(c)
  }
  const base = ipToInt(v.net)
  // Pertahankan oktet terakhir lama bila bisa, supaya mudah dikenali.
  const prevLast = cur ? Number(cur.split('.')[3]) : -1
  const [lo, hi] = v.pool!
  const order: number[] = []
  if (prevLast >= lo && prevLast <= hi) order.push(prevLast)
  for (let i = lo; i <= hi; i++) if (i !== prevLast) order.push(i)
  for (const i of order) {
    const ip = intToIp(base + i)
    if (!used.has(ip)) {
      net.leases[id] = ip
      return { ok: true, ip }
    }
  }
  return { ok: false, why: fail('dhcp-full', 'Kolam DHCP habis', 'Semua alamat di kolam DHCP sudah dipakai.', 'Hapus perangkat yang tidak dipakai.', id) }
}

/* ------------------------------------------------------------------ */
/* Diagnosis                                                           */
/* ------------------------------------------------------------------ */

function fail(code: string, title: string, why: string, fix: string, device?: string, link?: string, fixable = true): Failure {
  return { code, title, why, fix, device, link, fixable }
}

export function joinId(xs: string[]) {
  if (xs.length <= 1) return xs.join('')
  return xs.slice(0, -1).join(', ') + ' dan ' + xs[xs.length - 1]
}

function stormHit(net: Net, p: L2Result) {
  const s = stormBridges(net)
  return p.devs.some((d) => s.has(d))
}

function stormFail(net: Net): Failure {
  const s = joinId([...stormBridges(net)].map((x) => nm(net, x)))
  return fail(
    'storm',
    'Badai broadcast',
    `${s} kebanjiran frame broadcast yang berputar tanpa henti di antara dua kabel penghubung. Switch sibuk meneruskan banjir itu, jadi frame lain tidak sempat lewat.`,
    'Nyalakan lagi STP agar salah satu kabel diblokir dan putaran berhenti.',
    [...stormBridges(net)][0],
  )
}

/** Cari elemen pertama yang rusak di jalur ideal (untuk menjelaskan kegagalan). */
function diagnoseL2(net: Net, start: string, firstLink: string | null, vlan: number | undefined, target: Target): Failure | null {
  const ideal = l2Path(net, start, firstLink, vlan, target, true)
  if (!ideal) return null
  let at = start
  for (const lid of ideal.links) {
    const l = net.links[lid]
    const nxt = other(l, at)
    if (!l.up) {
      return fail(
        'link-down',
        'Kabel putus',
        `Link ${linkName(net, l)} sedang putus, dan tidak ada jalur lain di VLAN ini yang bisa dipakai.`,
        `Sambungkan lagi link ${linkName(net, l)}.`,
        undefined,
        l.id,
      )
    }
    if (!net.devices[nxt].online) {
      return fail('device-offline', `${nm(net, nxt)} mati`, `${nm(net, nxt)} sedang mati, jadi frame berhenti di sana.`, `Nyalakan lagi ${nm(net, nxt)}.`, nxt)
    }
    at = nxt
  }
  return null
}

/* ------------------------------------------------------------------ */
/* Perencanaan perjalanan paket                                        */
/* ------------------------------------------------------------------ */

const PROTO: Record<string, { name: string; port?: number }> = {
  ping: { name: 'ICMP Echo Request' },
  pingr: { name: 'ICMP Echo Reply' },
  web: { name: 'TCP 443 (HTTPS)', port: 443 },
  webr: { name: 'TCP 443 (balasan HTTPS)', port: 443 },
  file: { name: 'TCP 445 (berbagi file SMB)', port: 445 },
  filer: { name: 'TCP 445 (tanda terima)', port: 445 },
  print: { name: 'TCP 631 (cetak IPP)', port: 631 },
  printr: { name: 'TCP 631 (tanda terima cetak)', port: 631 },
  upload: { name: 'TCP 443 (unggah HTTPS)', port: 443 },
  chat: { name: 'TCP 5222 (pesan chat)', port: 5222 },
  chatr: { name: 'TCP 5222 (tanda terkirim)', port: 5222 },
  dns: { name: 'UDP 53 (pertanyaan DNS)', port: 53 },
  dnsr: { name: 'UDP 53 (jawaban DNS)', port: 53 },
  syn: { name: 'TCP 443 SYN', port: 443 },
  synack: { name: 'TCP 443 SYN-ACK', port: 443 },
  ack: { name: 'TCP 443 ACK', port: 443 },
  tlsch: { name: 'TLS ClientHello (TCP 443)', port: 443 },
  tlssh: { name: 'TLS ServerHello + sertifikat (TCP 443)', port: 443 },
}

/** Jenis paket yang merupakan balasan (arah dari server ke klien). */
const REPLY_KEYS = new Set(['pingr', 'webr', 'filer', 'printr', 'chatr', 'dnsr', 'synack', 'tlssh'])

/** Satu percakapan (aliran): port klien, port layanan, dan pemetaan NAT/PAT bila ada. */
interface Flow {
  cport?: number
  sport?: number
  nat?: { inside: string; insidePort?: number; outside: string; outsidePort?: number }
}


interface Ctx {
  net: Net
  rt: Runtime
  /** Kalau true: jangan mengubah cache ARP/NAT (uji coba diam-diam). */
  dry: boolean
  flow?: Flow
  now: number
  /** MAC yang dipelajari switch selama perjalanan ini direncanakan. */
  learned?: Record<string, Record<string, string>>
}

function nextCounter(ctx: Ctx) {
  const k = ctx.rt.port
  if (!ctx.dry) ctx.rt.port = (ctx.rt.port + 1) % 4000
  return k
}

/** Mulai percakapan baru: klien memilih port sementara (atau ID untuk ICMP). */
function newFlow(ctx: Ctx, servicePort: number | undefined, icmp = false): Flow {
  const k = nextCounter(ctx)
  return { cport: icmp ? 1 + k : 51000 + k, sport: servicePort }
}

function flowPorts(ctx: Ctx, protoKey: string, dstIp: string): { sport?: number; dport?: number } {
  const f = ctx.flow
  if (!f) return {}
  if (REPLY_KEYS.has(protoKey)) {
    const toNat = f.nat && dstIp === f.nat.outside
    return { sport: f.sport, dport: toNat ? f.nat!.outsidePort : f.cport }
  }
  return { sport: f.cport, dport: f.sport }
}

const portTxt = (ip: string, p?: number) => (p === undefined ? ip : `${ip}:${p}`)

interface Pos {
  dev: string
  hdr: Header
  /** Link masuk dan VLAN masuk (untuk router). */
  inLink?: string
  inVlan?: number
}

function mediumMs(l: Link) {
  return l.medium === 'wan' ? 9 : l.medium === 'wifi' ? 2.4 : l.medium === 'fiber' ? 0.08 : 0.15
}

function macOfHost(d: Device) {
  return d.mac
}

/** IP sumber yang dipakai perangkat ini saat mengirim. */
export function srcIpOf(net: Net, d: Device, toward?: string): string | null {
  if (d.type === 'internet') return INTERNET.web
  if (isRouter(d)) {
    if (toward) {
      const r = lookup(net, d.id, toward)
      if (r) return r.iface.ip
    }
    return d.ifaces?.find((f) => f.vlan)?.ip ?? d.ifaces?.[0]?.ip ?? null
  }
  return hostCfg(net, d).ip
}

/** IP yang dituju bila pengguna memilih perangkat `dst` sebagai tujuan dari `src`. */
export function targetIp(net: Net, src: string, dst: string): string | null {
  const d = net.devices[dst]
  const s = net.devices[src]
  if (!d) return null
  if (d.type === 'internet') return INTERNET.web
  if (isRouter(d)) {
    if (s?.type === 'internet') return d.ifaces?.find((f) => net.links[f.link]?.medium === 'wan')?.ip ?? null
    if (s && isEndHost(s)) {
      const c = hostCfg(net, s)
      const f = d.ifaces?.find((x) => c.ip && sameSubnet(c.ip, x.ip, x.prefix))
      if (f) return f.ip
    }
    if (s && (isBridge(s))) {
      const c = hostCfg(net, s)
      const f = d.ifaces?.find((x) => c.ip && sameSubnet(c.ip, x.ip, x.prefix))
      if (f) return f.ip
    }
    return d.ifaces?.find((f) => f.vlan === 10)?.ip ?? d.ifaces?.find((f) => net.links[f.link]?.medium !== 'wan')?.ip ?? null
  }
  return hostCfg(net, d).ip
}

/** Pemilik IP tujuan (untuk tahu apakah paket sudah sampai). */
function ownsIp(net: Net, devId: string, ip: string) {
  const d = net.devices[devId]
  if (!d) return false
  if (d.type === 'internet') return !isPrivate(ip) && !isApipa(ip) && !routerOwns(net, ip)
  if (isRouter(d)) return !!d.ifaces?.some((f) => f.ip === ip)
  return hostCfg(net, d).ip === ip
}

interface LegResult {
  leg: Leg
  end?: string
}

function pushL2(
  ctx: Ctx,
  leg: Leg,
  path: L2Result,
  hdr: Header,
  vlan: number | undefined,
  ctl?: Seg['ctl'],
) {
  const { net, rt } = ctx
  for (let i = 0; i < path.links.length; i++) {
    const l = net.links[path.links[i]]
    const from = path.devs[i]
    const to = path.devs[i + 1]
    const td = net.devices[to]
    // Tag 802.1Q hanya ada di kabel trunk; di port akses dan Wi-Fi frame tidak bertag.
    const seg: Seg = { link: l.id, from, to, hdr: { ...hdr, vlan: l.trunk ? vlan : undefined } }
    if (ctl) seg.ctl = ctl
    if (isBridge(td)) {
      seg.learn = [{ sw: to, mac: hdr.srcMac, port: portOf(l, to) }]
    }
    const learned = (ctx.learned ||= {})
    const plannedPort = learned[to]?.[hdr.dstMac]
    leg.segs.push(seg)
    leg.ms += mediumMs(l) + 0.02
    if (!ctl && isBridge(td) && i < path.links.length - 1) {
      const outL = net.links[path.links[i + 1]]
      const next = nm(net, other(outL, to))
      const known = rt.mac[to]?.[hdr.dstMac] ?? (plannedPort ? { port: plannedPort } : undefined)
      const outPort = portOf(outL, to)
      const tagTxt = outL.trunk
        ? l.trunk
          ? ` Frame tetap membawa tag VLAN ${vlan} karena keluar lewat trunk.`
          : ` Karena port ${outPort} adalah trunk, frame keluar dengan tag 802.1Q VLAN ${vlan}.`
        : l.trunk
          ? ` Port ${outPort} adalah port akses, jadi tag VLAN ${vlan} dilepas sebelum frame dikirim.`
          : ''
      if (td.type === 'ap') {
        const fromD = net.devices[from]
        const wifiIn = l.medium === 'wifi'
        const ssid = wifiIn ? fromD.ssid : net.devices[other(outL, to)]?.ssid
        leg.steps.push({
          kind: 'ap',
          device: to,
          link: outL.id,
          at: leg.segs.length,
          hdr: seg.hdr,
          title: `${td.name} menjembatani Wi-Fi dan kabel`,
          text: wifiIn
            ? `${td.name} menerima sinyal radio dari ${fromD.name} lewat SSID ${ssid}, lalu memetakan SSID itu ke VLAN ${vlan} dan meneruskannya ke ${next}.${outL.trunk ? ` Kabel ke ${next} adalah trunk, jadi frame di kabel itu membawa tag VLAN ${vlan}.` : ''}`
            : `${td.name} menerima frame VLAN ${vlan} dari kabel, melepas tag VLAN-nya, lalu memancarkannya lewat SSID ${ssid ?? '-'} ke ${next}. Di udara frame tidak membawa tag VLAN.`,
        })
      } else {
        leg.steps.push({
          kind: 'switch',
          device: to,
          link: outL.id,
          at: leg.segs.length,
          hdr: seg.hdr,
          title: `${td.name} membaca MAC tujuan`,
          text: known
            ? `${td.name} menemukan MAC tujuan ${hdr.dstMac} di tabel MAC-nya (port ${known.port}), jadi frame hanya dikirim lewat port ${outPort}.${tagTxt} Switch tidak membuka alamat IP.`
            : `${td.name} belum mengenal MAC ${hdr.dstMac}, jadi frame dikirim ke semua port di VLAN ${vlan} (flooding). Di sini kita ikuti salinan yang menuju port ${outPort}.${tagTxt} Switch juga mencatat MAC pengirim ${hdr.srcMac} di port ${portOf(l, to)}.`,
        })
      }
    }
    if (isBridge(td)) (learned[to] ||= {})[hdr.srcMac] = portOf(l, to)
  }
}

function reversePath(p: L2Result): L2Result {
  return { links: [...p.links].reverse(), devs: [...p.devs].reverse() }
}

/**
 * ARP: bila MAC pemilik `ip` belum ada di cache, dianimasikan permintaan broadcast
 * lalu jawaban unicast. Sesudahnya tersimpan di cache ARP kedua pihak.
 */
function arpStep(
  ctx: Ctx,
  leg: Leg,
  who: string,
  ip: string,
  owner: Owner,
  vlan: number | undefined,
  askerIp: string,
  askerMac: string,
  path: L2Result,
) {
  const { net, rt } = ctx
  const hit = rt.arp[who]?.[ip]
  if (hit && hit.mac === owner.mac) {
    // Router memakai cache-nya diam-diam; cukup tampilkan untuk perangkat pengirim.
    if (isRouter(net.devices[who])) return
    leg.steps.push({
      kind: 'arp',
      device: who,
      at: leg.segs.length,
      title: 'Cache ARP dipakai',
      text: `${nm(net, who)} sudah menyimpan pasangan ${ip} = ${owner.mac} di cache ARP-nya, jadi tidak perlu bertanya lagi dan frame langsung dikirim.`,
    })
    return
  }
  const where = vlan !== undefined ? `seluruh VLAN ${vlan}` : 'semua perangkat di link itu'
  leg.steps.push({
    kind: 'arp',
    device: who,
    at: leg.segs.length,
    title: `ARP request: siapa pemilik ${ip}?`,
    hdr: { srcIp: askerIp, dstIp: ip, srcMac: askerMac, dstMac: 'ff:ff:ff:ff:ff:ff', ttl: 0, proto: 'ARP request' },
    text: `${nm(net, who)} belum tahu MAC milik ${ip}. Ia mengirim ARP request sebagai broadcast (MAC tujuan ff:ff:ff:ff:ff:ff) ke ${where}. Semua perangkat di sana menerimanya; di sini kita ikuti salinan yang menuju ${nm(net, owner.dev)}.`,
  })
  if (ctx.dry) return
  const reqHdr: Header = { srcIp: askerIp, dstIp: ip, srcMac: askerMac, dstMac: 'ff:ff:ff:ff:ff:ff', ttl: 0, proto: 'ARP request' }
  pushL2(ctx, leg, path, reqHdr, vlan, 'arp-req')
  const repHdr: Header = { srcIp: ip, dstIp: askerIp, srcMac: owner.mac, dstMac: askerMac, ttl: 0, proto: 'ARP reply' }
  leg.steps.push({
    kind: 'arp',
    device: owner.dev,
    at: leg.segs.length,
    title: `ARP reply: ${nm(net, owner.dev)} menjawab`,
    hdr: repHdr,
    text: `${nm(net, owner.dev)} menjawab langsung (unicast) ke ${nm(net, who)}: "Saya pemilik ${ip}, MAC saya ${owner.mac}." ${nm(net, owner.dev)} juga mencatat ${askerIp} = ${askerMac} di cache ARP-nya.`,
  })
  const repStep = leg.steps.length - 1
  pushL2(ctx, leg, reversePath(path), repHdr, vlan, 'arp-rep')
  // Pemilik mencatat penanya saat menjawab; penanya baru mencatat setelah jawaban benar-benar tiba.
  rec(ctx, leg, repStep, { t: 'arp', dev: owner.dev, ip: askerIp, mac: askerMac })
  rec(ctx, leg, leg.steps.length, { t: 'arp', dev: who, ip, mac: owner.mac })
  leg.steps.push({
    kind: 'arp',
    device: who,
    at: leg.segs.length,
    title: 'MAC tersimpan di cache ARP',
    text: `${nm(net, who)} menyimpan ${ip} = ${owner.mac} di cache ARP. Pengiriman berikutnya tidak perlu broadcast lagi, dan switch di jalan sudah mencatat MAC kedua pihak di tabel MAC-nya.`,
  })
}

function findOwnerOnSegment(ctx: Ctx, from: string, firstLink: string | null, vlan: number | undefined, ip: string) {
  const { net } = ctx
  const owners = ownersOf(net, ip)
  const hits: { owner: Owner; path: L2Result }[] = []
  for (const o of owners) {
    const p = l2Path(net, from, firstLink, vlan, { dev: o.dev, link: o.iface?.link })
    if (p) {
      if (o.iface && o.iface.vlan !== undefined && o.iface.vlan !== vlan) continue
      if (o.iface && o.iface.vlan === undefined && vlan !== undefined) continue
      const od = net.devices[o.dev]
      if (isEndHost(od) || isBridge(od)) {
        if (hostVlan(net, od) !== vlan) continue
      }
      hits.push({ owner: o, path: p })
    }
  }
  // Dua perangkat di satu jaringan memakai IP yang sama: ARP mendapat dua jawaban.
  const devs = [...new Set(hits.map((h) => h.owner.dev))]
  if (devs.length > 1) return { ...hits[0], conflict: devs }
  if (hits.length) return hits[0]
  return { owners }
}

function conflictFail(net: Net, ip: string, devs: string[]): Failure {
  const names = devs.map((d) => nm(net, d))
  return fail(
    'ip-conflict',
    'IP dipakai dua perangkat',
    `${names[0]} dan ${names[1]} sama-sama memakai ${ip}. Saat ditanya lewat ARP "siapa pemilik ${ip}?", keduanya menjawab, jadi paket bisa diantar ke perangkat yang salah dan balasannya tidak sampai.`,
    `Beri salah satu perangkat IP lain yang belum dipakai, atau kembalikan ke DHCP supaya alamatnya dibagikan otomatis.`,
    devs[1],
  )
}

function explainUnreachable(ctx: Ctx, from: string, firstLink: string | null, vlan: number | undefined, ip: string, role: 'gateway' | 'tujuan' | 'next'): Failure {
  const { net } = ctx
  const owners = ownersOf(net, ip)
  for (const o of owners) {
    const od = net.devices[o.dev]
    const sameVlan = o.iface ? o.iface.vlan === vlan : hostVlan(net, od) === vlan
    if (!sameVlan) continue
    if (!od.online) {
      return fail('device-offline', `${od.name} mati`, `${od.name} (${ip}) sedang mati, jadi tidak ada yang menjawab pertanyaan ARP "siapa pemilik ${ip}?".`, `Nyalakan lagi ${od.name}.`, od.id)
    }
    const d = diagnoseL2(net, from, firstLink, vlan, { dev: o.dev, link: o.iface?.link })
    if (d) return d
    if (stormBridges(net).size) return stormFail(net)
  }
  if (stormBridges(net).size) {
    const any = owners[0]
    if (any) {
      const p = l2Path(net, from, firstLink, vlan, { dev: any.dev, link: any.iface?.link })
      if (p && stormHit(net, p)) return stormFail(net)
    }
  }
  const other_ = owners.find((o) => (o.iface ? o.iface.vlan !== vlan : hostVlan(net, net.devices[o.dev]) !== vlan))
  if (other_) {
    return fail(
      'vlan-mismatch',
      'Beda VLAN',
      `${ip} milik ${nm(net, other_.dev)} yang berada di VLAN lain. VLAN memisahkan jaringan, jadi frame tidak bisa menyeberang tanpa router.`,
      'Samakan VLAN-nya, atau kirim lewat router dengan IP dari jaringan yang benar.',
      other_.dev,
    )
  }
  if (role === 'gateway') {
    return fail(
      'no-gateway-owner',
      'Gateway tidak ditemukan',
      `Tidak ada perangkat di VLAN ${vlan ?? '-'} yang memakai IP ${ip}. Biasanya ini tanda konfigurasi IP atau gateway salah ketik.`,
      'Periksa IP dan gateway perangkat, atau pakai DHCP.',
      from,
    )
  }
  return fail('no-host', 'Tujuan tidak ditemukan', `Tidak ada perangkat yang menjawab untuk IP ${ip} di jaringan lokal ini.`, 'Periksa IP tujuan.', from)
}

/**
 * Rencanakan satu arah perjalanan: dari perangkat `from` ke IP `dstIp`.
 */
function planLeg(ctx: Ctx, from: string, dstIp: string, protoKey: string, label: string, kind: Leg['kind'], srcOverride?: string): LegResult {
  const { net } = ctx
  const leg: Leg = { label, kind, segs: [], steps: [], ok: false, ms: 0, natUsed: false }
  const fd = net.devices[from]
  const proto = PROTO[protoKey]?.name ?? protoKey
  const ports = flowPorts(ctx, protoKey, dstIp)
  const done = (f: Failure, device?: string): LegResult => {
    leg.ok = false
    leg.fail = f
    leg.steps.push({ kind: 'fail', at: leg.segs.length, device: device ?? f.device, link: f.link, title: f.title, text: f.why })
    return { leg }
  }

  if (!fd) return done(fail('bad', 'Perangkat tidak ada', 'Perangkat asal tidak ditemukan.', '-', undefined, undefined, false))
  if (!fd.online) return done(fail('src-offline', `${fd.name} mati`, `${fd.name} sedang mati, jadi tidak bisa mengirim apa pun.`, `Nyalakan lagi ${fd.name}.`, fd.id))

  let pos: Pos
  // ---------- Titik awal ----------
  if (fd.type === 'internet') {
    if (isPrivate(dstIp)) {
      return done(
        fail(
          'inbound-private',
          'IP privat tidak bisa dijangkau dari Internet',
          `${dstIp} adalah IP privat. Router di Internet tidak tahu jalan ke alamat privat, dan NAT di Router Utama hanya meneruskan balasan untuk koneksi yang dimulai dari dalam.`,
          'Mulai koneksi dari dalam jaringan, atau tuju IP publik 203.0.113.2.',
          'internet',
          undefined,
          false,
        ),
        'internet',
      )
    }
    const wanL = Object.values(net.links).find((l) => l.medium === 'wan' && (l.a === 'internet' || l.b === 'internet'))
    const r = wanL ? net.devices[other(wanL, 'internet')] : undefined
    if (!wanL || !r) return done(fail('no-wan', 'Tidak ada link WAN', 'Internet tidak terhubung ke router mana pun.', '-', 'internet', undefined, false))
    const src = srcOverride ?? INTERNET.web
    const hdr: Header = { srcIp: src, dstIp, srcMac: '02:49:53:50:00:01', dstMac: r.ifaces?.find((f) => f.link === wanL.id)?.mac ?? '', ttl: 56, proto, ...ports }
    leg.steps.push({
      kind: 'start',
      device: 'internet',
      at: 0,
      hdr,
      title: 'Berangkat dari Internet',
      text: `Paket ${proto} dari ${src} menuju ${dstIp} menyeberangi beberapa router milik penyedia internet. Server mengirim dengan TTL 64, lalu setiap router mengurangi TTL satu. Simulasi menganggap paket sudah melewati 8 router di Internet, jadi tiba di Router Utama dengan TTL 56. Bagian Internet ini diringkas jadi satu awan.`,
    })
    if (!wanL.up) return done(fail('link-down', 'Link WAN putus', 'Kabel dari penyedia internet ke Router Utama sedang putus.', 'Sambungkan lagi link WAN.', undefined, wanL.id))
    if (!r.online) return done(fail('device-offline', `${r.name} mati`, `${r.name} sedang mati, jadi paket dari Internet tidak bisa masuk.`, `Nyalakan lagi ${r.name}.`, r.id))
    leg.segs.push({ link: wanL.id, from: 'internet', to: r.id, hdr })
    leg.ms += mediumMs(wanL) + 6
    pos = { dev: r.id, hdr, inLink: wanL.id }
  } else if (isRouter(fd)) {
    const src = srcOverride ?? srcIpOf(net, fd, dstIp) ?? '0.0.0.0'
    const hdr: Header = { srcIp: src, dstIp, srcMac: '', dstMac: '', ttl: 65, proto, ...ports }
    leg.steps.push({ kind: 'start', device: fd.id, at: 0, hdr, title: `${fd.name} membuat paket`, text: `${fd.name} membuat paket ${proto} dari ${src} ke ${dstIp}, lalu langsung memeriksa tabel routing-nya.` })
    pos = { dev: fd.id, hdr }
  } else {
    const c = hostCfg(net, fd)
    if (!c.ip) return done(fail('no-ip', 'Belum punya IP', `${fd.name} belum punya alamat IP.`, 'Atur IP atau pakai DHCP.', fd.id))
    if (c.apipa && !isApipa(dstIp)) {
      const r = fd.ipMode === 'dhcp' ? dhcpReachable(net, fd) : { ok: true as const, why: undefined }
      const base = `${fd.name} hanya punya alamat APIPA ${c.ip} (169.254.x.x). Alamat ini dibuat sendiri oleh perangkat karena tidak mendapat jawaban dari server DHCP, dan tidak punya gateway, jadi hanya bisa bicara dengan sesama pemilik 169.254.x.x.`
      return done(
        fail('apipa', 'Tidak dapat IP dari DHCP', r.why ? `${base} Penyebabnya: ${r.why.why}` : base, r.why?.fix ?? 'Nyalakan DHCP lalu minta alamat ulang.', r.why?.device ?? fd.id, r.why?.link),
        fd.id,
      )
    }
    const vlan = c.vlan
    const vinfo = vlan !== undefined ? VLANS[vlan] : undefined
    if (vinfo && !c.apipa && !inNet(c.ip, vinfo.net, vinfo.prefix)) {
      return done(
        fail(
          'wrong-subnet',
          'IP salah subnet',
          `${fd.name} memakai ${c.ip}/${c.prefix}, padahal port-nya ada di VLAN ${vlan} ${vinfo.name} yang jaringannya ${vinfo.net}/${vinfo.prefix}. Subnet mask ${prefixToMask(c.prefix)} itu seperti pagar kampung: tiga angka pertama adalah nama kampungnya. ${fd.name} merasa tinggal di kampung lain, jadi tidak ada tetangga atau gateway yang bisa ia jangkau.`,
          `Beri IP di ${vinfo.net.replace(/\.0$/, '.x')} yang belum dipakai dengan gateway ${vinfo.gw}, atau pakai DHCP.`,
          fd.id,
        ),
        fd.id,
      )
    }
    const same = sameSubnet(c.ip, dstIp, c.prefix)
    let nextHop = dstIp
    if (!same) {
      if (!c.gateway) return done(fail('no-gw', 'Tidak ada gateway', `${fd.name} tidak punya gateway, jadi tidak tahu ke mana mengirim paket untuk jaringan lain.`, 'Isi gateway atau pakai DHCP.', fd.id))
      if (!sameSubnet(c.ip, c.gateway, c.prefix)) {
        return done(
          fail(
            'wrong-subnet',
            'IP di luar jaringan gateway',
            `${fd.name} memakai ${c.ip}/${c.prefix}, sedangkan gatewaynya ${c.gateway}. Dengan subnet mask ${prefixToMask(c.prefix)}, gateway itu berada di "kampung" lain, jadi ${fd.name} tidak bisa menjangkaunya langsung.`,
            'Beri IP yang satu jaringan dengan gateway, atau pakai DHCP.',
            fd.id,
          ),
          fd.id,
        )
      }
      nextHop = c.gateway
    }
    const hdr0: Header = { srcIp: c.ip, dstIp, srcMac: macOfHost(fd), dstMac: '?', ttl: 64, proto, ...ports }
    leg.steps.push({
      kind: 'start',
      device: fd.id,
      at: 0,
      hdr: hdr0,
      title: `${fd.name} membungkus data`,
      text: same
        ? `${fd.name} membungkus data ${proto} dengan header IP (dari ${c.ip} ke ${dstIp}). Dengan subnet mask ${prefixToMask(c.prefix)}, tujuannya masih satu jaringan, jadi bisa dikirim langsung tanpa router.`
        : `${fd.name} membungkus data ${proto} dengan header IP (dari ${c.ip} ke ${dstIp}). Tujuannya beda jaringan, jadi paket diserahkan ke gateway ${nextHop}, seperti surat ke luar kota yang dititipkan ke kantor pos.`,
    })
    const found = findOwnerOnSegment(ctx, fd.id, null, vlan, nextHop)
    if (!('path' in found) || !found.path) {
      return done(explainUnreachable(ctx, fd.id, null, vlan, nextHop, same ? 'tujuan' : 'gateway'), fd.id)
    }
    if ('conflict' in found && found.conflict) return done(conflictFail(net, nextHop, found.conflict), found.conflict[1])
    if (stormHit(net, found.path)) return done(stormFail(net))
    arpStep(ctx, leg, fd.id, nextHop, found.owner!, vlan, c.ip, macOfHost(fd), found.path)
    const hdr: Header = { ...hdr0, dstMac: found.owner!.mac }
    pushL2(ctx, leg, found.path, hdr, vlan)
    pos = { dev: found.owner!.dev, hdr, inLink: found.path.links[found.path.links.length - 1], inVlan: vlan }
  }

  // ---------- Lompatan antar-router ----------
  for (let guard = 0; guard < 16; guard++) {
    const here = net.devices[pos.dev]
    if (here.type === 'internet') {
      if (isPrivate(pos.hdr.dstIp)) {
        return done(
          fail(
            'private-on-internet',
            'IP privat tersesat di Internet',
            `Paket membawa IP privat ${pos.hdr.dstIp} sebagai tujuan. Router di Internet membuang paket seperti ini karena alamat privat tidak unik di seluruh dunia.`,
            'Nyalakan NAT di Router Utama.',
            'internet',
          ),
          'internet',
        )
      }
      if (isPrivate(pos.hdr.srcIp)) {
        return done(
          fail(
            'nat-off',
            'Balasan tidak bisa pulang',
            `Paket sampai ke Internet masih membawa IP asal privat ${pos.hdr.srcIp}. Server di Internet tidak bisa membalas ke alamat privat, jadi balasannya tidak akan pernah sampai.`,
            'Nyalakan NAT di Router Utama.',
            'r1',
          ),
          'internet',
        )
      }
      leg.ok = true
      return { leg, end: 'internet' }
    }
    if (ownsIp(net, pos.dev, pos.hdr.dstIp)) {
      // NAT masuk: paket balasan untuk IP publik router diterjemahkan ke IP privat.
      const m = ctx.flow?.nat
      if (isRouter(here) && m && pos.hdr.dstIp === m.outside && (m.outsidePort === undefined || pos.hdr.dport === m.outsidePort) && net.services.nat) {
        leg.natUsed = true
        const before = portTxt(pos.hdr.dstIp, pos.hdr.dport)
        const after = portTxt(m.inside, m.insidePort)
        pos = { ...pos, hdr: { ...pos.hdr, dstIp: m.inside, dport: m.insidePort, nat: `${before} → ${after}` } }
        rec(ctx, leg, leg.steps.length, { t: 'nat-hit', key: natKey(m.inside, m.insidePort, m.outside, m.outsidePort) })
        leg.steps.push({
          kind: 'nat',
          device: here.id,
          at: leg.segs.length,
          hdr: pos.hdr,
          title: 'NAT menerjemahkan balik',
          text: `Balasan tiba untuk ${before}. ${here.name} mencocokkannya dengan baris yang sama di tabel NAT (tidak membuat baris baru) dan menemukan pemiliknya ${after}. IP dan port tujuan diganti kembali ke alamat privat, lalu paket diteruskan ke dalam.`,
        })
        // lanjut ke routing ke dalam
      } else {
        leg.ok = true
        return { leg, end: pos.dev }
      }
    }
    if (!isRouter(here)) {
      return done(fail('not-owner', 'Paket nyasar', `${here.name} menerima paket untuk ${pos.hdr.dstIp} tetapi bukan pemiliknya dan bukan router.`, 'Periksa konfigurasi IP.', here.id, undefined, false))
    }
    // --- Router ---
    const r = here
    // ACL isolasi tamu.
    if (net.services.guestIsolation && pos.inVlan === 20 && (inNet(pos.hdr.dstIp, '192.168.10.0', 24) || inNet(pos.hdr.dstIp, '192.168.30.0', 24))) {
      return done(
        fail(
          'acl-guest',
          'Diblokir aturan isolasi tamu',
          `${r.name} punya aturan (ACL) yang menolak paket dari VLAN 20 Tamu ke jaringan Staf dan Server. Seperti satpam yang mengizinkan tamu ke lobi dan keluar gedung, tapi tidak ke ruang kerja.`,
          'Aturan ini disengaja demi keamanan, jadi jangan dibuka. Tamu tetap boleh ke Internet: tekan Kirim ke Internet saja untuk mencobanya. Kalau tamu butuh file kantor, staf yang mengirimkannya.',
          r.id,
          undefined,
          false,
        ),
        r.id,
      )
    }
    const ttlIn = pos.hdr.ttl
    const ttl = ttlIn - 1
    if (ttl <= 0) return done(fail('ttl', 'TTL habis', 'Paket sudah melewati terlalu banyak router dan dibuang supaya tidak berputar selamanya.', 'Periksa rute yang berputar.', r.id))
    const route = lookup(net, r.id, pos.hdr.dstIp)
    if (!route) {
      const deadR = Object.values(net.devices).find((d) => isRouter(d) && !d.online)
      const wanDown = Object.values(net.links).find((l) => l.medium === 'wan' && !l.up)
      const interDown = Object.values(net.links).filter((l) => isRouter(net.devices[l.a]) && isRouter(net.devices[l.b]))
      const allInterDown = interDown.length > 0 && interDown.every((l) => !l.up)
      let why = `${r.name} tidak menemukan rute ke ${pos.hdr.dstIp} di tabel routing-nya, jadi paket dibuang.`
      let fix = 'Periksa link dan router yang mati.'
      let dev: string | undefined = r.id
      let lk: string | undefined
      if (deadR) {
        why += ` Penyebabnya: ${deadR.name} mati, sehingga rute yang biasa ia bagikan lewat OSPF (termasuk rute default ke Internet) hilang dari tabel.`
        fix = `Nyalakan lagi ${deadR.name}.`
        dev = deadR.id
      } else if (allInterDown) {
        why += ' Penyebabnya: semua link antar-router putus, jadi OSPF tidak punya tetangga untuk bertukar peta jalan.'
        fix = 'Sambungkan lagi link antar-router.'
        lk = interDown[0].id
      } else if (wanDown) {
        why += ' Penyebabnya: link WAN ke penyedia internet putus, jadi rute default ke Internet hilang.'
        fix = 'Sambungkan lagi link WAN.'
        lk = wanDown.id
      }
      return done(fail('no-route', 'Tidak ada rute', why, fix, dev, lk), r.id)
    }
    const nextHop = route.type === 'C' ? pos.hdr.dstIp : route.via!
    const egress = route.iface
    const egressLink = net.links[egress.link]
    // Ke WAN, MAC tujuan sudah diketahui (router ISP), jadi amplop baru langsung dipakai di langkah rute dan NAT.
    let hdr: Header = egressLink.medium === 'wan' ? { ...pos.hdr, ttl, nat: undefined, srcMac: egress.mac, dstMac: '02:49:53:50:00:01' } : { ...pos.hdr, ttl, nat: undefined }
    const routeTxt =
      route.type === 'C'
        ? `jaringan ${route.net}/${route.prefix} terhubung langsung di port ${egress.name}`
        : route.type === 'S'
          ? `rute default 0.0.0.0/0 ke penyedia internet ${route.via}`
          : route.type === 'O*E2'
            ? `rute default 0.0.0.0/0 yang dipelajari lewat OSPF dari ${nm(net, route.origin!)}, lewat ${route.via}`
            : `rute OSPF ${route.net}/${route.prefix} lewat ${route.via} dengan total cost ${route.cost} (${route.pathCost} untuk jalan ke ${nm(net, route.origin!)} + ${route.destCost} untuk port ${route.destIf} menuju jaringan tujuan)`
    const linkInfo = egressLink.role ? ` lewat link ${egressLink.role} (cost OSPF ${edgeCost(egressLink)})` : ''
    leg.steps.push({
      kind: 'route',
      device: r.id,
      link: egressLink.id,
      at: leg.segs.length,
      hdr,
      title: `${r.name} membaca IP dan memilih rute`,
      text: `${r.name} membuka amplop Ethernet, membaca IP tujuan ${pos.hdr.dstIp}, dan mengurangi TTL dari ${ttlIn} jadi ${ttl}. Di tabel routing ditemukan ${routeTxt}, jadi paket keluar dari ${egress.name}${linkInfo}. Amplop Ethernet baru dibuat: MAC asal menjadi MAC port keluar ${egress.mac}.`,
    })
    // NAT keluar (PAT: IP privat + port sementara menjadi IP publik + port hasil pemetaan).
    if (egressLink.medium === 'wan' && isPrivate(hdr.srcIp)) {
      if (net.services.nat) {
        const flow = (ctx.flow ||= {})
        const old = flow.nat && flow.nat.inside === hdr.srcIp && flow.nat.insidePort === hdr.sport ? flow.nat : undefined
        const m = old ?? {
          inside: hdr.srcIp,
          insidePort: hdr.sport,
          outside: egress.ip,
          outsidePort: hdr.sport === undefined ? undefined : 62000 + (nextCounter(ctx) % 3000),
        }
        const before = portTxt(hdr.srcIp, hdr.sport)
        const after = portTxt(m.outside, m.outsidePort)
        hdr = { ...hdr, srcIp: m.outside, sport: m.outsidePort, nat: `${before} → ${after}` }
        leg.natUsed = true
        const key = natKey(m.inside, m.insidePort, m.outside, m.outsidePort)
        if (!old) {
          flow.nat = m
          rec(ctx, leg, leg.steps.length, { t: 'nat', key, inside: m.inside, insidePort: m.insidePort, outside: m.outside, outsidePort: m.outsidePort, proto, dest: pos.hdr.dstIp, destPort: pos.hdr.dport })
        } else {
          rec(ctx, leg, leg.steps.length, { t: 'nat-hit', key })
        }
        leg.steps.push({
          kind: 'nat',
          device: r.id,
          at: leg.segs.length,
          hdr,
          title: old ? `${r.name} memakai pemetaan NAT yang sama` : `${r.name} membuat pemetaan NAT sekarang`,
          text: old
            ? `Paket ini bagian dari percakapan yang sama, jadi ${r.name} memakai lagi baris yang sudah ada di tabel NAT: ${before} keluar sebagai ${after}. Tidak ada baris baru.`
            : `Paket baru saja tiba di ${r.name}, router perbatasan ke Internet. Tepat di langkah ini ${r.name} mengganti alamat asal ${before} (IP privat + ${proto.startsWith('ICMP') ? 'nomor ID ICMP' : 'port sementara'}) menjadi ${after} (IP publik + ${proto.startsWith('ICMP') ? 'ID' : 'port'} hasil pemetaan), lalu menulis pasangan ini sebagai baris baru di tabel NAT. Karena port ikut diterjemahkan (PAT), banyak perangkat bisa berbagi satu IP publik. Tujuan ${portTxt(pos.hdr.dstIp, pos.hdr.dport)} tidak berubah.`,
        })
      }
    }
    if (egressLink.medium === 'wan') {
      if (!egressLink.up) return done(fail('link-down', 'Link WAN putus', 'Kabel ke penyedia internet putus.', 'Sambungkan lagi link WAN.', undefined, egressLink.id))
      const inet = net.devices[other(egressLink, r.id)]
      if (!inet.online) return done(fail('device-offline', 'Internet tidak tersedia', 'Penyedia internet sedang tidak bisa dihubungi.', 'Nyalakan lagi Internet.', inet.id))
      hdr = { ...hdr, srcMac: egress.mac, dstMac: '02:49:53:50:00:01' }
      leg.segs.push({ link: egressLink.id, from: r.id, to: inet.id, hdr })
      leg.ms += mediumMs(egressLink) + 6
      leg.steps.push({
        kind: 'info',
        device: inet.id,
        at: leg.segs.length,
        hdr,
        title: 'Menyeberangi Internet',
        text: `Paket berpindah dari satu router ISP ke router lain sampai tiba di ${pos.hdr.dstIp === INTERNET.dns ? 'server DNS publik' : 'server tujuan'}. Bagian ini diringkas menjadi satu awan di simulasi.`,
      })
      pos = { dev: inet.id, hdr, inLink: egressLink.id }
      continue
    }
    const vlan = egress.vlan
    const found = findOwnerOnSegment(ctx, r.id, egress.link, vlan, nextHop)
    if (!('path' in found) || !found.path) {
      return done(explainUnreachable(ctx, r.id, egress.link, vlan, nextHop, route.type === 'C' ? 'tujuan' : 'next'), r.id)
    }
    if ('conflict' in found && found.conflict) return done(conflictFail(net, nextHop, found.conflict), found.conflict[1])
    if (stormHit(net, found.path)) return done(stormFail(net))
    arpStep(ctx, leg, r.id, nextHop, found.owner!, vlan, egress.ip, egress.mac, found.path)
    hdr = { ...hdr, srcMac: egress.mac, dstMac: found.owner!.mac }
    pushL2(ctx, leg, found.path, hdr, vlan)
    pos = { dev: found.owner!.dev, hdr, inLink: found.path.links[found.path.links.length - 1], inVlan: vlan }
  }
  return done(fail('loop', 'Rute berputar', 'Paket berputar di antara router.', 'Periksa tabel routing.', undefined, undefined, false))
}

/* ------------------------------------------------------------------ */
/* Perjalanan lengkap per jenis paket                                  */
/* ------------------------------------------------------------------ */

export const KIND_LABEL: Record<PacketKind, string> = {
  ping: 'Ping (ICMP)',
  web: 'Buka website',
  file: 'Kirim file',
  chat: 'Chat/Pesan',
}

/**
 * Pemetaan NAT dianggap selesai saat langkah terakhir dari tahap yang terakhir memakainya
 * (biasanya balasan yang sampai ke perangkat asal). Bila perjalanan gagal di tengah,
 * pemetaan selesai di langkah terakhir perjalanan.
 */
function markNatEnds(trip: Trip) {
  const lastUse: Record<string, number> = {}
  trip.legs.forEach((l, li) => {
    for (const e of l.events ?? []) if (e.ev.t === 'nat' || e.ev.t === 'nat-hit') lastUse[e.ev.key] = li
  })
  for (const [key, li] of Object.entries(lastUse)) {
    let leg = trip.legs[li]
    // Kalau tahap itu bukan tahap balasan yang tuntas, pemetaan tetap aktif sampai akhir perjalanan.
    const isReplyDone = leg.ok && (leg.kind === 'reply' || leg.kind === 'dns' || leg.kind === 'tcp' || leg.kind === 'tls') && (leg.events ?? []).some((e) => e.ev.t === 'nat-hit' && e.ev.key === key && leg.steps[e.step]?.kind === 'nat' && leg.steps[e.step]?.title === 'NAT menerjemahkan balik')
    if (!isReplyDone) leg = trip.legs[trip.legs.length - 1]
    if (!leg || leg.steps.length === 0) continue
    ;(leg.events ||= []).push({ step: leg.steps.length - 1, ev: { t: 'nat-end', key } })
  }
}

function arriveStep(leg: Leg, dev: string, title: string, text: string) {
  const last = leg.segs[leg.segs.length - 1]
  leg.steps.push({ kind: 'arrive', device: dev, at: leg.segs.length, hdr: last?.hdr, title, text })
}

function failTrip(trip: Trip, f: Failure, device?: string) {
  trip.ok = false
  trip.fail = f
  const leg: Leg = { label: 'Gagal', kind: trip.kind, segs: [], steps: [{ kind: 'fail', at: 0, device: device ?? f.device, link: f.link, title: f.title, text: f.why }], ok: false, fail: f, ms: 0, natUsed: false }
  trip.legs.push(leg)
  return trip
}

export function planTrip(net: Net, rtIn: Runtime, src: string, dst: string, kind: PacketKind, now = 0, dry = false): Trip {
  // Perencanaan memakai salinan tabel. Tabel asli tidak berubah di sini; perubahan dicatat
  // sebagai peristiwa per langkah dan baru tampil saat langkahnya benar-benar terjadi.
  const rt = dry ? rtIn : cloneRuntime(rtIn)
  const ctx: Ctx = { net, rt, dry, now }
  const trip: Trip = { kind, src, dst, legs: [], ok: false, hops: 0, path: [], ms: 0, natUsed: false, usedBackup: false, routers: [] }
  const sd = net.devices[src]
  const dd = net.devices[dst]
  if (!sd || !dd) return failTrip(trip, fail('bad', 'Pilih perangkat', 'Perangkat asal atau tujuan belum dipilih.', '-', undefined, undefined, false))
  if (src === dst) return failTrip(trip, fail('same', 'Asal dan tujuan sama', 'Pilih tujuan yang berbeda dari asal.', 'Ganti tujuan.', undefined, undefined, false))

  const dstIp = targetIp(net, src, dst)
  if (!dstIp) return failTrip(trip, fail('no-ip', 'Tujuan tidak punya IP', `${dd.name} tidak punya alamat IP.`, 'Atur IP tujuan.', dst))

  const run = (from: string, ip: string, pk: string, label: string, k: Leg['kind'], srcIp?: string) => {
    const r = planLeg(ctx, from, ip, pk, label, k, srcIp)
    if (k === 'tcp' || k === 'tls') r.leg.fast = true
    trip.legs.push(r.leg)
    return r
  }

  const finish = () => {
    trip.ok = trip.legs.every((l) => l.ok)
    trip.fail = trip.legs.find((l) => !l.ok)?.fail
    // Jalur utama = arah pertama paket data jenis ini (bukan DNS, jabat tangan, atau ARP).
    const req = trip.legs.find((l) => l.kind === kind) ?? trip.legs.find((l) => l.kind !== 'dns')
    const data = req ? req.segs.filter((x) => !x.ctl) : []
    trip.hops = data.length
    if (req) {
      const p = [data[0]?.from ?? src]
      for (const s of data) p.push(s.to)
      trip.path = p.filter((x, i) => i === 0 || x !== p[i - 1])
    }
    trip.ms = Math.round(trip.legs.reduce((a, l) => a + l.ms, 0) * 10) / 10
    trip.natUsed = trip.legs.some((l) => l.natUsed)
    markNatEnds(trip)
    // Port sementara terus bertambah antar pengiriman, seperti perangkat sungguhan.
    if (!dry) rtIn.port = rt.port
    trip.usedBackup = trip.legs.some((l) => l.segs.some((s) => net.links[s.link]?.role === 'cadangan'))
    trip.routers = [...new Set(trip.legs.flatMap((l) => l.segs.map((s) => s.to)).filter((x) => net.devices[x] && isRouter(net.devices[x])))]
    return trip
  }

  // Layanan yang tersedia di tujuan.
  const svc = (d: Device) => d.services ?? []
  const srvOk = (d: Device, s: 'web' | 'file' | 'chat' | 'dns') => {
    if (!svc(d).includes(s)) return false
    if (s === 'dns' && d.type === 'server' && !net.services.dns) return false
    return true
  }

  // ---------- DNS (untuk website) ----------
  const resolve = (from: string, name: string): string | null => {
    const fd = net.devices[from]
    const c = isEndHost(fd) || isBridge(fd) ? hostCfg(net, fd) : null
    const dnsIp = c?.dns ?? DNS_SERVER
    ctx.flow = newFlow(ctx, 53)
    if (c?.apipa) {
      run(from, dnsIp, 'dns', `Tanya DNS: ${name}`, 'dns')
      return null
    }
    const q = run(from, dnsIp, 'dns', `Tanya DNS: ${name}`, 'dns')
    if (!q.leg.ok) return null
    const clientFlow = ctx.flow
    const dnsDev = net.devices[q.end!]
    const failQ = (f: Failure, leg = q.leg, dev = dnsDev.id) => {
      leg.ok = false
      leg.fail = f
      leg.steps.push({ kind: 'fail', at: leg.segs.length, device: dev, title: f.title, text: f.why })
      return null
    }
    if (!srvOk(dnsDev, 'dns')) {
      return failQ(
        dnsDev.type === 'server' && dnsDev.services?.includes('dns')
          ? fail('dns-down', 'Server DNS mati', `Layanan DNS di ${dnsDev.name} sedang mati. Tanpa DNS, nama ${name} tidak bisa diterjemahkan menjadi IP, seperti mau menelepon teman tapi buku kontaknya hilang. Ping ke alamat IP tetap bisa.`, 'Nyalakan lagi layanan DNS.', dnsDev.id)
          : fail('dns-none', 'Bukan server DNS', `${dnsDev.name} tidak menjalankan layanan DNS.`, 'Periksa alamat DNS di konfigurasi IP.', from),
      )
    }
    let ip: string | null = null
    let note = ''
    if (name === INTRANET_NAME) {
      if (dnsDev.type === 'internet') {
        return failQ(fail('nxdomain', 'Nama tidak dikenal DNS publik', `${name} adalah nama internal kantor. DNS publik di Internet tidak mengenalnya, jadi jawabannya "nama tidak ditemukan".`, 'Nama internal hanya bisa diterjemahkan oleh server DNS kantor.', from, undefined, false))
      }
      ip = DNS_SERVER
      note = `${dnsDev.name} menemukan ${name} di catatan lokalnya: alamatnya ${ip}.`
      q.leg.steps.push({ kind: 'dns', device: dnsDev.id, at: q.leg.segs.length, title: `DNS: ${name} = ${ip}`, text: `${note} DNS bekerja seperti buku kontak: kita ingat nama, komputer butuh nomor.` })
    } else {
      ip = INTERNET.web
      if (dnsDev.type === 'server') {
        const cached = rt.dns[name]
        if (cached && now - cached.t < 300_000) {
          q.leg.steps.push({
            kind: 'dns',
            device: dnsDev.id,
            at: q.leg.segs.length,
            title: `DNS dari cache: ${name} = ${cached.ip}`,
            text: `${dnsDev.name} masih menyimpan jawaban untuk ${name} di cache DNS-nya, jadi tidak perlu bertanya lagi ke DNS publik. Cache ini berlaku sampai batas waktunya (TTL DNS) habis atau tabel dikosongkan.`,
          })
        } else {
          // Server DNS kantor meneruskan pertanyaan ke DNS publik di Internet.
          q.leg.steps.push({
            kind: 'dns',
            device: dnsDev.id,
            at: q.leg.segs.length,
            title: `${dnsDev.name} tidak tahu ${name}`,
            text: `${dnsDev.name} hanya tahu nama-nama kantor. Untuk ${name} ia mengirim pertanyaan baru ke DNS publik ${INTERNET.dns} di Internet. Pertanyaan itu berjalan lewat switch, Router Inti, lalu Router Utama sebelum keluar ke Internet.`,
          })
          ctx.flow = newFlow(ctx, 53)
          const fq = run(dnsDev.id, INTERNET.dns, 'dns', `DNS kantor bertanya ke DNS publik`, 'dns')
          if (!fq.leg.ok) {
            const inner = fq.leg.fail!
            fq.leg.fail = fail('dns-upstream', 'DNS kantor tidak bisa bertanya ke Internet', `${dnsDev.name} tidak tahu alamat ${name}, jadi ia harus bertanya ke DNS publik di Internet. Pertanyaan itu gagal: ${inner.why}`, inner.fix, inner.device, inner.link)
            ctx.flow = clientFlow
            return null
          }
          fq.leg.steps.push({ kind: 'dns', device: 'internet', at: fq.leg.segs.length, title: `DNS publik: ${name} = ${ip}`, text: `DNS publik ${INTERNET.dns} menjawab bahwa ${name} beralamat ${ip}.` })
          const fr = replyFrom(fq.end!, 'dnsr', 'Jawaban DNS publik', 'dns')
          if (!fr.leg.ok) {
            ctx.flow = clientFlow
            return null
          }
          arriveStep(fr.leg, dnsDev.id, 'DNS kantor mendapat jawaban', `${dnsDev.name} menerima jawaban ${name} = ${ip} dan menyimpannya di cache DNS supaya pertanyaan berikutnya bisa langsung dijawab.`)
          rec(ctx, fr.leg, fr.leg.steps.length - 1, { t: 'dns', name, ip })
          ctx.flow = clientFlow
        }
        note = `${dnsDev.name} menjawab ${from === dnsDev.id ? '' : `${fd.name} `}dengan ${name} = ${ip}.`
      } else {
        note = `Server DNS publik menjawab: ${name} beralamat ${ip}.`
        q.leg.steps.push({ kind: 'dns', device: dnsDev.id, at: q.leg.segs.length, title: `DNS: ${name} = ${ip}`, text: `${note} DNS bekerja seperti buku kontak: kita ingat nama, komputer butuh nomor.` })
      }
    }
    const back = run(q.end!, ctx.flow?.nat ? ctx.flow.nat.outside : (c?.ip ?? ''), 'dnsr', 'Jawaban DNS', 'dns', dnsDev.type === 'internet' ? INTERNET.dns : undefined)
    if (!back.leg.ok) return null
    if (dnsDev.type === 'server' && name !== INTRANET_NAME) for (const e of back.leg.events ?? []) e.step++
    if (dnsDev.type === 'server' && name !== INTRANET_NAME) back.leg.steps.unshift({ kind: 'dns', device: dnsDev.id, at: 0, title: `DNS: ${name} = ${ip}`, text: `${note} DNS bekerja seperti buku kontak: kita ingat nama, komputer butuh nomor.` })
    return ip
  }

  const replyFrom = (end: string, pk: string, label: string, k: Leg['kind'] = 'reply') => {
    const reqLeg = trip.legs[trip.legs.length - 1]
    const firstHdr = reqLeg.segs.find((x) => !x.ctl)?.hdr
    const back = ctx.flow?.nat ? ctx.flow.nat.outside : firstHdr?.srcIp ?? srcIpOf(net, sd, dstIp) ?? ''
    const dataSegs = reqLeg.segs.filter((x) => !x.ctl)
    const srcIp = end === 'internet' ? dataSegs[dataSegs.length - 1]?.hdr.dstIp : undefined
    return run(end, back, pk, label, k, srcIp)
  }

  if (kind === 'ping') {
    ctx.flow = newFlow(ctx, undefined, true)
    const r = run(src, dstIp, 'ping', `Ping ke ${dd.name}`, 'ping')
    if (!r.leg.ok) return finish()
    arriveStep(r.leg, r.end!, `${nm(net, r.end!)} menerima ping`, `${nm(net, r.end!)} menerima ICMP Echo Request dan langsung menyiapkan balasan Echo Reply.`)
    const b = replyFrom(r.end!, 'pingr', 'Balasan ping')
    if (b.leg.ok) arriveStep(b.leg, src, 'Balasan sampai', `${sd.name} menerima ICMP Echo Reply. Artinya jalan pulang-pergi ke ${dd.name} lancar.`)
    return finish()
  }

  if (kind === 'web') {
    if (!srvOk(dd, 'web')) {
      return failTrip(
        trip,
        fail('no-service', 'Tujuan bukan server web', `${dd.name} tidak menjalankan layanan web, jadi port 443 tertutup dan koneksi akan ditolak. Pilih Server Kantor atau Internet sebagai tujuan website.`, 'Pilih tujuan yang menjalankan web.', dst, undefined, false),
        dst,
      )
    }
    const name = dd.type === 'internet' ? INTERNET.webName : INTRANET_NAME
    const ip = resolve(src, name)
    if (!ip) return finish()
    // Jabat tangan TCP tiga langkah, lalu jabat tangan TLS singkat, baru permintaan HTTPS.
    ctx.flow = newFlow(ctx, 443)
    const syn = run(src, ip, 'syn', 'TCP SYN', 'tcp')
    if (!syn.leg.ok) return finish()
    const srvName = syn.end === 'internet' ? `Server ${name}` : nm(net, syn.end!)
    arriveStep(syn.leg, syn.end!, 'Server menerima SYN', `${srvName} menerima permintaan membuka koneksi TCP ke port 443 dan menyiapkan jawaban SYN-ACK.`)
    const sa = replyFrom(syn.end!, 'synack', 'TCP SYN-ACK', 'tcp')
    if (!sa.leg.ok) return finish()
    arriveStep(sa.leg, src, 'Klien menerima SYN-ACK', `${sd.name} menerima SYN-ACK: server setuju membuka koneksi.`)
    const ack = run(src, ip, 'ack', 'TCP ACK', 'tcp')
    if (!ack.leg.ok) return finish()
    arriveStep(ack.leg, ack.end!, 'Koneksi TCP terbuka', 'Jabat tangan tiga langkah (SYN, SYN-ACK, ACK) selesai. Kedua pihak siap bertukar data dengan urutan yang terjaga.')
    const ch = run(src, ip, 'tlsch', 'TLS ClientHello', 'tls')
    if (!ch.leg.ok) return finish()
    arriveStep(ch.leg, ch.end!, 'Server menerima ClientHello', `${sd.name} mengusulkan cara enkripsi yang ia dukung (TLS ClientHello).`)
    const sh = replyFrom(ch.end!, 'tlssh', 'TLS ServerHello + sertifikat', 'tls')
    if (!sh.leg.ok) return finish()
    arriveStep(sh.leg, src, 'Sertifikat diperiksa', `Server memilih cara enkripsi dan mengirim sertifikat. ${sd.name} memeriksa bahwa sertifikat itu sah untuk ${name}, lalu kedua pihak membuat kunci rahasia bersama. Mulai sekarang isi paket terenkripsi. (Langkah TLS diringkas.)`)
    const r = run(src, ip, 'web', `HTTPS GET ${name}`, 'web')
    if (!r.leg.ok) return finish()
    arriveStep(r.leg, r.end!, `${srvName} menerima permintaan`, `Server menerima permintaan HTTPS di port 443, lalu mengirim balik isi halaman ${name}. Isi paket terenkripsi, jadi router dan switch di tengah jalan hanya bisa membaca header-nya.`)
    const b = replyFrom(r.end!, 'webr', 'Halaman dikirim balik')
    if (b.leg.ok) arriveStep(b.leg, src, 'Halaman tampil', `${sd.name} menerima balasan dan menampilkan halaman ${name}.`)
    return finish()
  }

  if (kind === 'file') {
    let pk = 'file'
    if (dd.type === 'printer') pk = 'print'
    else if (dd.type === 'internet') pk = 'upload'
    else if (dd.type === 'server') {
      if (!srvOk(dd, 'file')) return failTrip(trip, fail('no-service', 'Layanan file mati', `${dd.name} tidak menjalankan layanan file.`, '-', dst, undefined, false), dst)
    } else if (!(dd.type === 'pc' || dd.type === 'laptop')) {
      return failTrip(trip, fail('no-service', 'Tujuan tidak menerima file', `${dd.name} tidak punya layanan berbagi file. Kirim file ke Server Kantor, PC/laptop, Printer (untuk dicetak), atau Internet (unggah).`, 'Pilih tujuan lain.', dst, undefined, false), dst)
    }
    ctx.flow = newFlow(ctx, PROTO[pk].port)
    const r = run(src, dstIp, pk, pk === 'print' ? `Cetak di ${dd.name}` : `Kirim file ke ${dd.name}`, 'file')
    if (!r.leg.ok) return finish()
    arriveStep(
      r.leg,
      r.end!,
      pk === 'print' ? 'Dokumen diterima printer' : 'File diterima',
      pk === 'print'
        ? `${dd.name} menerima dokumen lewat IPP (port 631) dan mulai mencetak.`
        : `${nm(net, r.end!)} menerima potongan file. Sebelumnya TCP sudah membuka koneksi lewat jabat tangan tiga langkah (diringkas di sini). File besar sebenarnya dipecah jadi ribuan paket; di sini kita ikuti satu paket saja.`,
    )
    const b = replyFrom(r.end!, pk === 'print' ? 'printr' : 'filer', 'Tanda terima')
    if (b.leg.ok) arriveStep(b.leg, src, 'Tanda terima sampai', `${sd.name} menerima tanda terima (ACK TCP), jadi tahu datanya sampai utuh.`)
    return finish()
  }

  // chat
  const relay = Object.values(net.devices).find((d) => d.type === 'server' && d.services?.includes('chat'))
  const direct = dd.type === 'internet' || dd.type === 'server' || sd.type === 'server' || !relay
  if (!(isEndHost(dd) || dd.type === 'internet') || dd.type === 'printer') {
    return failTrip(trip, fail('no-service', 'Tujuan tidak bisa chat', `${dd.name} tidak menjalankan aplikasi chat. Pilih PC, laptop, HP, server, atau Internet.`, 'Pilih tujuan lain.', dst, undefined, false), dst)
  }
  ctx.flow = newFlow(ctx, 5222)
  if (direct) {
    const r = run(src, dstIp, 'chat', `Pesan ke ${dd.name}`, 'chat')
    if (!r.leg.ok) return finish()
    arriveStep(r.leg, r.end!, 'Pesan diterima', `${nm(net, r.end!)} menerima pesan chat.`)
    const b = replyFrom(r.end!, 'chatr', 'Tanda terkirim')
    if (b.leg.ok) arriveStep(b.leg, src, 'Tanda terkirim', `${sd.name} mendapat tanda "terkirim".`)
    return finish()
  }
  const a = run(src, hostCfg(net, relay!).ip!, 'chat', `Pesan ke server chat`, 'chat')
  if (!a.leg.ok) return finish()
  arriveStep(a.leg, relay!.id, 'Server chat menerima pesan', `Aplikasi chat kantor tidak mengirim langsung ke HP/PC tujuan. Pesan dititipkan dulu ke server chat di ${relay!.name}, yang lalu meneruskannya ke ${dd.name}.`)
  ctx.flow = newFlow(ctx, 5222)
  const b = run(relay!.id, dstIp, 'chat', `Diteruskan ke ${dd.name}`, 'chat')
  if (!b.leg.ok) return finish()
  arriveStep(b.leg, b.end!, 'Pesan diterima', `${dd.name} menerima pesan chat.`)
  const c = run(b.end!, hostCfg(net, relay!).ip!, 'chatr', 'Tanda terkirim', 'reply')
  if (c.leg.ok) arriveStep(c.leg, relay!.id, 'Tanda terkirim', `Server chat mencatat pesan sudah sampai dan memberi tahu ${sd.name}.`)
  return finish()
}

export function pathName(net: Net, trip: Trip) {
  return trip.path.map((x) => nm(net, x)).join(' → ')
}
