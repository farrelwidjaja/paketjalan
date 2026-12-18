import type { Device, Link, Net } from './types.ts'

/**
 * Topologi awal: jaringan kantor kecil dua lantai.
 * Semua alamat adalah data simulasi untuk belajar.
 * - VLAN 10 Staf   192.168.10.0/24, gateway 192.168.10.1, DHCP .100–.199
 * - VLAN 20 Tamu   192.168.20.0/24, gateway 192.168.20.1, DHCP .100–.199
 * - VLAN 30 Server 192.168.30.0/24, gateway 192.168.30.1 (IP statis)
 * - Router Inti <-> Router Utama: 10.0.0.0/30 (link utama) dan 10.0.0.4/30 (cadangan)
 * - WAN Router Utama: 203.0.113.2/30 (blok alamat contoh untuk dokumentasi)
 * Tiap sub-antarmuka Router Inti punya MAC sendiri supaya mudah dibedakan di header.
 * MAC memakai awalan 02 (alamat yang diatur lokal), bukan milik pabrikan sungguhan.
 */

export const VLANS: Record<number, { name: string; net: string; prefix: number; gw: string; color: string; pool?: [number, number]; dns?: string }> = {
  10: { name: 'Staf', net: '192.168.10.0', prefix: 24, gw: '192.168.10.1', color: '#FF9E45', pool: [100, 199], dns: '192.168.30.10' },
  20: { name: 'Tamu', net: '192.168.20.0', prefix: 24, gw: '192.168.20.1', color: '#4FD1A5', pool: [100, 199], dns: '198.51.100.53' },
  30: { name: 'Server', net: '192.168.30.0', prefix: 24, gw: '192.168.30.1', color: '#B794F6' },
}

export const INTERNET = {
  ispGw: '203.0.113.1',
  web: '198.51.100.80',
  dns: '198.51.100.53',
  webName: 'www.example.com',
}

export const INTRANET_NAME = 'intranet.kantor.internal'
export const DNS_SERVER = '192.168.30.10'

function host(
  id: string,
  name: string,
  type: Device['type'],
  floor: Device['floor'],
  x: number,
  z: number,
  mac: string,
  extra: Partial<Device>,
): Device {
  return { id, name, type, floor, x, z, mac, online: true, prefix: 24, ...extra }
}

const devices: Device[] = [
  {
    id: 'internet',
    name: 'Internet',
    type: 'internet',
    floor: 'net',
    x: -16,
    z: -6,
    mac: '—',
    online: true,
    ip: INTERNET.web,
    services: ['web', 'dns', 'file', 'chat'],
  },
  {
    id: 'r1',
    name: 'Router Utama',
    type: 'router',
    floor: 'l1',
    x: -10,
    z: -5,
    mac: '02:52:01:00:00:01',
    online: true,
    ifaces: [
      { id: 'r1-wan', name: 'Gi0/0 (WAN)', link: 'L-wan', ip: '203.0.113.2', prefix: 30, mac: '02:52:01:00:00:01' },
      { id: 'r1-a', name: 'Gi0/1', link: 'L-r12a', ip: '10.0.0.1', prefix: 30, mac: '02:52:01:00:00:02' },
      { id: 'r1-b', name: 'Gi0/2', link: 'L-r12b', ip: '10.0.0.5', prefix: 30, mac: '02:52:01:00:00:03' },
    ],
  },
  {
    id: 'r2',
    name: 'Router Inti',
    type: 'router',
    floor: 'l1',
    x: -5,
    z: -5,
    mac: '02:52:02:00:00:03',
    online: true,
    services: ['dhcp'],
    ifaces: [
      { id: 'r2-10', name: 'Gi0/0.10', link: 'L-r2sw1', vlan: 10, ip: '192.168.10.1', prefix: 24, mac: '02:52:02:00:10:01' },
      { id: 'r2-20', name: 'Gi0/0.20', link: 'L-r2sw1', vlan: 20, ip: '192.168.20.1', prefix: 24, mac: '02:52:02:00:20:01' },
      { id: 'r2-30', name: 'Gi0/0.30', link: 'L-r2sw1', vlan: 30, ip: '192.168.30.1', prefix: 24, mac: '02:52:02:00:30:01' },
      { id: 'r2-a', name: 'Gi0/1', link: 'L-r12a', ip: '10.0.0.2', prefix: 30, mac: '02:52:02:00:00:01' },
      { id: 'r2-b', name: 'Gi0/2', link: 'L-r12b', ip: '10.0.0.6', prefix: 30, mac: '02:52:02:00:00:02' },
    ],
  },
  host('sw1', 'Switch Lantai 1', 'switch', 'l1', 1, -4, '02:53:01:00:00:01', { ipMode: 'static', ip: '192.168.10.2', gateway: '192.168.10.1', vlan: 10 }),
  host('srv', 'Server Kantor', 'server', 'l1', 7, -5, '02:55:00:00:00:10', {
    ipMode: 'static',
    ip: '192.168.30.10',
    gateway: '192.168.30.1',
    dns: '192.168.30.10',
    vlan: 30,
    services: ['web', 'file', 'dns', 'chat'],
  }),
  host('prn', 'Printer Lantai 1', 'printer', 'l1', 8, 2, '02:56:00:00:00:20', {
    ipMode: 'static',
    ip: '192.168.10.20',
    gateway: '192.168.10.1',
    dns: '192.168.30.10',
    vlan: 10,
    services: ['print'],
  }),
  host('pc1', 'PC Resepsionis', 'pc', 'l1', -5, 3.5, '02:57:00:00:01:01', { ipMode: 'dhcp', vlan: 10 }),
  host('pc2', 'PC Keuangan', 'pc', 'l1', -0.5, 4.5, '02:57:00:00:01:02', { ipMode: 'dhcp', vlan: 10 }),
  host('pc3', 'Laptop Admin', 'laptop', 'l1', 4, 4, '02:57:00:00:01:03', { ipMode: 'dhcp', vlan: 10 }),
  host('sw2', 'Switch Lantai 2', 'switch', 'l2', 1, -4, '02:53:02:00:00:01', { ipMode: 'static', ip: '192.168.10.3', gateway: '192.168.10.1', vlan: 10 }),
  host('ap', 'Access Point Wi-Fi', 'ap', 'l2', 7.5, -3.5, '02:54:01:00:00:01', {
    ipMode: 'static',
    ip: '192.168.10.4',
    gateway: '192.168.10.1',
    vlan: 10,
    ssids: { Kantor: 10, Tamu: 20 },
  }),
  host('pc4', 'PC Desain', 'pc', 'l2', -6, 3, '02:57:00:00:02:01', { ipMode: 'dhcp', vlan: 10 }),
  host('pc5', 'PC Pemasaran', 'pc', 'l2', -1.5, 4.5, '02:57:00:00:02:02', { ipMode: 'dhcp', vlan: 10 }),
  host('pc6', 'Laptop Magang', 'laptop', 'l2', 3, 4, '02:57:00:00:02:03', { ipMode: 'dhcp', vlan: 10 }),
  host('hp2', 'HP Staf', 'phone', 'l2', 6.5, 2.5, '02:58:00:00:00:01', { ipMode: 'dhcp', ssid: 'Kantor' }),
  host('hp1', 'HP Tamu', 'phone', 'l2', 10, 1, '02:58:00:00:00:02', { ipMode: 'dhcp', ssid: 'Tamu' }),
]

function link(id: string, a: string, aPort: string, b: string, bPort: string, medium: Link['medium'], speed: number, extra: Partial<Link> = {}): Link {
  return { id, a, b, aPort, bPort, medium, speed, up: true, trunk: false, ...extra }
}

const links: Link[] = [
  link('L-wan', 'internet', 'ISP', 'r1', 'Gi0/0', 'wan', 300),
  link('L-r12a', 'r1', 'Gi0/1', 'r2', 'Gi0/1', 'fiber', 1000, { ospfCost: 10, role: 'utama' }),
  link('L-r12b', 'r1', 'Gi0/2', 'r2', 'Gi0/2', 'copper', 100, { ospfCost: 100, role: 'cadangan' }),
  link('L-r2sw1', 'r2', 'Gi0/0', 'sw1', 'Gi0/1', 'copper', 1000, { trunk: true }),
  link('L-sw12a', 'sw1', 'Gi0/2', 'sw2', 'Gi0/1', 'fiber', 1000, { trunk: true, role: 'utama' }),
  link('L-sw12b', 'sw1', 'Gi0/3', 'sw2', 'Gi0/2', 'fiber', 1000, { trunk: true, role: 'cadangan' }),
  link('L-sw1-srv', 'sw1', 'Gi0/10', 'srv', 'eth0', 'copper', 1000),
  link('L-sw1-prn', 'sw1', 'Fa0/11', 'prn', 'eth0', 'copper', 100),
  link('L-sw1-pc1', 'sw1', 'Gi0/4', 'pc1', 'eth0', 'copper', 1000),
  link('L-sw1-pc2', 'sw1', 'Gi0/5', 'pc2', 'eth0', 'copper', 1000),
  link('L-sw1-pc3', 'sw1', 'Gi0/6', 'pc3', 'eth0', 'copper', 1000),
  link('L-sw2-pc4', 'sw2', 'Gi0/4', 'pc4', 'eth0', 'copper', 1000),
  link('L-sw2-pc5', 'sw2', 'Gi0/5', 'pc5', 'eth0', 'copper', 1000),
  link('L-sw2-pc6', 'sw2', 'Gi0/6', 'pc6', 'eth0', 'copper', 1000),
  link('L-sw2-ap', 'sw2', 'Gi0/3', 'ap', 'eth0', 'copper', 1000, { trunk: true }),
  link('L-ap-hp2', 'ap', 'Wi-Fi', 'hp2', 'wlan0', 'wifi', 300),
  link('L-ap-hp1', 'ap', 'Wi-Fi', 'hp1', 'wlan0', 'wifi', 300),
]

export function initialNet(): Net {
  return {
    devices: Object.fromEntries(devices.map((d) => [d.id, structuredClone(d)])),
    links: Object.fromEntries(links.map((l) => [l.id, structuredClone(l)])),
    services: { dhcp: true, dns: true, nat: true, stp: true, guestIsolation: true },
    leases: {
      pc1: '192.168.10.101',
      pc2: '192.168.10.102',
      pc3: '192.168.10.103',
      pc4: '192.168.10.104',
      pc5: '192.168.10.105',
      pc6: '192.168.10.106',
      hp2: '192.168.10.107',
      hp1: '192.168.20.101',
    },
    lastLeases: {},
  }
}

export function cloneNet(n: Net): Net {
  return structuredClone(n)
}
