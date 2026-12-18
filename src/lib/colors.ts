import type { DeviceType, PacketKind } from '../sim/types.ts'

export const C = {
  bg: '#0A0A0B',
  bg2: '#111113',
  card: '#16161A',
  card2: '#1C1C21',
  orange: '#FF6B1A',
  amber: '#FF9E45',
  text: '#F7F3EC',
  muted: '#A8A29E',
  ice: '#8FD3F4',
  up: '#4ADE80',
  down: '#FF4D4D',
  warn: '#FFD166',
  /** Link cadangan: putus-putus dan merah muda, beda dari warna VLAN. */
  backup: '#F59AC0',
}

export const PACKET_COLOR: Record<PacketKind | 'dns' | 'arp', string> = {
  ping: '#FFE08A',
  web: '#FF6B1A',
  file: '#8FD3F4',
  chat: '#4FD1A5',
  dns: '#B794F6',
  arp: '#F7F3EC',
}

/** Nama singkat jenis paket, dipakai bersama warna supaya tidak bergantung pada warna saja. */
export const PACKET_NAME: Record<PacketKind | 'dns' | 'arp', string> = {
  ping: 'Ping',
  web: 'Website',
  file: 'File',
  chat: 'Chat',
  dns: 'DNS',
  arp: 'ARP',
}

export const DEVICE_COLOR: Record<DeviceType, string> = {
  internet: '#C9D6E3',
  router: '#FF6B1A',
  switch: '#8FD3F4',
  server: '#E8D5B5',
  pc: '#EDE7DD',
  laptop: '#EDE7DD',
  printer: '#CBBFAF',
  ap: '#7FDBD0',
  phone: '#EDE7DD',
}

export const TYPE_LABEL: Record<DeviceType, string> = {
  internet: 'Internet',
  router: 'Router',
  switch: 'Switch',
  server: 'Server',
  pc: 'PC',
  laptop: 'Laptop',
  printer: 'Printer',
  ap: 'Access Point',
  phone: 'HP',
}

export const TYPE_PLURAL: Record<DeviceType, string> = {
  internet: 'Internet',
  router: 'Router',
  switch: 'Switch',
  server: 'Server',
  pc: 'PC',
  laptop: 'Laptop',
  printer: 'Printer',
  ap: 'Access Point',
  phone: 'HP',
}

export const TYPE_ORDER: DeviceType[] = ['internet', 'router', 'switch', 'server', 'ap', 'pc', 'laptop', 'phone', 'printer']

export const LOAD_COLOR = { low: '#4ADE80', mid: '#FFD166', high: '#FF8A3D' }
