import { hostCfg, isEndHost, stormBridges, stpBlocked } from '../sim/engine.ts'
import { VLANS } from '../sim/topology.ts'
import { inNet } from '../sim/ip.ts'
import type { Device, Net } from '../sim/types.ts'

/** Masalah yang terlihat pada perangkat, untuk ikon peringatan di kanvas. */
export function deviceIssue(net: Net, d: Device): string | null {
  if (!d.online) return 'Mati'
  if (d.type === 'router' && d.services?.includes('dhcp') && !net.services.dhcp) return 'DHCP mati'
  if (d.type === 'server' && d.services?.includes('dns') && !net.services.dns) return 'DNS mati'
  if (isEndHost(d) && d.type !== 'internet') {
    const c = hostCfg(net, d)
    if (c.apipa) return 'Tidak dapat IP'
    if (!c.ip) return 'Belum ada IP'
    const v = c.vlan !== undefined ? VLANS[c.vlan] : undefined
    if (v && c.ip && !inNet(c.ip, v.net, v.prefix)) return 'IP salah subnet'
    const links = Object.values(net.links).filter((l) => l.a === d.id || l.b === d.id)
    if (!links.length) return 'Belum tersambung'
    if (links.every((l) => !l.up)) return 'Kabel putus'
  }
  if ((d.type === 'switch' || d.type === 'ap') && !net.services.stp && stormBridges(net).has(d.id)) return 'Badai broadcast'
  return null
}

export type LinkState = 'up' | 'down' | 'blocked' | 'storm' | 'dead'

export function linkStates(net: Net): Record<string, LinkState> {
  const out: Record<string, LinkState> = {}
  const blocked = net.services.stp ? stpBlocked(net) : new Set<string>()
  const storm = net.services.stp ? new Set<string>() : stormBridges(net)
  for (const l of Object.values(net.links)) {
    const a = net.devices[l.a]
    const b = net.devices[l.b]
    if (!l.up) out[l.id] = 'down'
    else if (!a?.online || !b?.online) out[l.id] = 'dead'
    else if (blocked.has(l.id)) out[l.id] = 'blocked'
    else if (storm.has(l.a) && storm.has(l.b)) out[l.id] = 'storm'
    else out[l.id] = 'up'
  }
  return out
}
