import { hostCfg, isEndHost } from '../sim/engine.ts'
import type { Device, DeviceType, Net } from '../sim/types.ts'

/**
 * Pencarian perangkat. Urutannya:
 * 1. Alamat IP lengkap: hanya perangkat dengan IP persis itu.
 * 2. Awalan IP (misalnya 192.168.10.): semua perangkat di awalan itu.
 * 3. Nama persis, lalu nama berawalan kata yang diketik, lalu nama yang memuatnya,
 *    lalu jenis perangkat (router, switch, dan seterusnya).
 * 4. Kalau tidak ada yang cocok: saran ejaan dari nama perangkat ("Maksudmu Router Utama?").
 */

export const KEYWORDS: Record<DeviceType, string[]> = {
  internet: ['internet', 'isp', 'awan', 'cloud', 'luar'],
  router: ['router', 'gateway', 'perute'],
  switch: ['switch', 'sakelar'],
  server: ['server', 'peladen'],
  pc: ['pc', 'komputer', 'desktop'],
  laptop: ['laptop', 'notebook', 'komputer'],
  printer: ['printer', 'pencetak', 'cetak'],
  ap: ['access', 'point', 'wifi', 'ap', 'nirkabel'],
  phone: ['hp', 'ponsel', 'handphone', 'telepon', 'phone'],
}

const TYPE_WORD: Record<DeviceType, string> = {
  internet: 'internet',
  router: 'router',
  switch: 'switch',
  server: 'server',
  pc: 'pc komputer',
  laptop: 'laptop',
  printer: 'printer',
  ap: 'access point',
  phone: 'hp ponsel',
}

export const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9.\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

function dl(a: string, b: string) {
  const m = a.length
  const n = b.length
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)])
  for (let j = 1; j <= n; j++) d[0][j] = j
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  return d[m][n]
}

export interface Hit {
  d: Device
  score: number
  /** Hasil saran ejaan, bukan kecocokan langsung. */
  fuzzy: boolean
  /** IP yang cocok (untuk pencarian IP). */
  ip?: string
}

/** Semua alamat IP milik perangkat, termasuk tiap antarmuka router. */
export function deviceIps(net: Net, d: Device): string[] {
  const out: string[] = []
  if (isEndHost(d) && d.type !== 'internet') {
    const ip = hostCfg(net, d).ip
    if (ip) out.push(ip)
  } else if (d.ip) out.push(d.ip)
  for (const f of d.ifaces ?? []) if (f.ip && !out.includes(f.ip)) out.push(f.ip)
  return out
}

const IP_FULL = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/
const IP_PART = /^\d{1,3}(\.\d{0,3}){0,3}$/

function ipNum(ip: string) {
  return ip.split('.').reduce((a, o) => a * 256 + Number(o), 0)
}

export function searchDevices(devices: Device[], q: string, net: Net): Hit[] {
  const raw = q.trim()
  const nq = norm(raw)
  if (!nq) return []

  // Pencarian alamat IP.
  if (IP_PART.test(raw) && raw.includes('.')) {
    const full = IP_FULL.test(raw)
    const out: Hit[] = []
    for (const d of devices) {
      for (const ip of deviceIps(net, d)) {
        // IP lengkap hanya cocok persis; awalan cocok per oktet supaya 192.168.1 tidak memuat 192.168.10.x.
        const match = full ? ip === raw : raw.endsWith('.') ? ip.startsWith(raw) : ip === raw || ip.startsWith(raw + '.')
        if (match) {
          out.push({ d, score: ipNum(ip) / 1e10, fuzzy: false, ip })
          break
        }
      }
    }
    return out.sort((a, b) => a.score - b.score)
  }

  const toks = nq.split(' ')
  const out: Hit[] = []
  devices.forEach((d, order) => {
    const name = norm(d.name)
    const nameWords = name.split(' ')
    const typeHay = norm(`${TYPE_WORD[d.type]} ${KEYWORDS[d.type].join(' ')}`)
    let score = -1
    if (name === nq) score = 0
    else if (toks.every((t) => nameWords.some((w) => w.startsWith(t)))) score = 1 + (name.startsWith(nq) ? 0 : 0.2)
    else if (name.includes(nq)) score = 1.5
    else if (toks.every((t) => typeHay.split(' ').some((w) => w.startsWith(t)) || nameWords.some((w) => w.startsWith(t)))) score = 2
    if (score >= 0) out.push({ d, score: score + order * 0.001, fuzzy: false })
  })
  if (out.length) return out.sort((a, b) => a.score - b.score)

  // Saran ejaan: hanya dari nama perangkat.
  const fuzzy: Hit[] = []
  devices.forEach((d, order) => {
    const words = norm(d.name).split(' ')
    let total = 0
    for (const t of toks) {
      let best = Infinity
      for (const w of words) {
        const cut = w.slice(0, Math.max(t.length, 1) + 1)
        const dist = Math.min(dl(t, w), dl(t, cut))
        best = Math.min(best, dist / Math.max(3, t.length))
      }
      total += best
    }
    const avg = total / toks.length
    if (avg <= 0.34) fuzzy.push({ d, score: 3 + avg + order * 0.001, fuzzy: true })
  })
  return fuzzy.sort((a, b) => a.score - b.score)
}
