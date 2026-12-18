/** Alat bantu alamat IPv4. Semua fungsi murni, bisa diuji di Node. */

export function ipToInt(ip: string): number {
  const p = ip.split('.').map(Number)
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3]
}

export function intToIp(n: number): string {
  return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
}

export function maskInt(prefix: number): number {
  return prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0
}

export function prefixToMask(prefix: number): string {
  return intToIp(maskInt(prefix))
}

export function networkOf(ip: string, prefix: number): string {
  return intToIp((ipToInt(ip) & maskInt(prefix)) >>> 0)
}

export function sameSubnet(a: string, b: string, prefix: number): boolean {
  const m = maskInt(prefix)
  return ((ipToInt(a) & m) >>> 0) === ((ipToInt(b) & m) >>> 0)
}

export function inNet(ip: string, net: string, prefix: number): boolean {
  return sameSubnet(ip, net, prefix)
}

export function isValidIp(ip: string): boolean {
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return false
  return ip.split('.').every((x) => {
    const n = Number(x)
    return n >= 0 && n <= 255 && String(n) === x
  })
}

export function isPrivate(ip: string): boolean {
  return (
    inNet(ip, '10.0.0.0', 8) ||
    inNet(ip, '172.16.0.0', 12) ||
    inNet(ip, '192.168.0.0', 16)
  )
}

export function isApipa(ip: string): boolean {
  return inNet(ip, '169.254.0.0', 16)
}

/** Alamat jaringan (semua bit host 0) atau broadcast (semua bit host 1)? */
export function isNetOrBroadcast(ip: string, prefix: number): boolean {
  if (prefix >= 31) return false
  const n = ipToInt(ip)
  const m = maskInt(prefix)
  const host = (n & ~m) >>> 0
  const all = (~m) >>> 0
  return host === 0 || host === all
}

export function cidr(ip: string, prefix: number): string {
  return `${networkOf(ip, prefix)}/${prefix}`
}

/** Blok alamat contoh untuk dokumentasi (RFC 5737), bukan alamat sungguhan. */
export function isDocIp(ip: string) {
  return inNet(ip, '192.0.2.0', 24) || inNet(ip, '198.51.100.0', 24) || inNet(ip, '203.0.113.0', 24)
}
