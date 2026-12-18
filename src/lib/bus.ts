/** Perintah kamera antar-komponen tanpa render ulang. */
export type Cmd =
  | { type: 'fly'; id: string; follow?: boolean; instant?: boolean }
  | { type: 'reset'; instant?: boolean }
  | { type: 'zoom'; dir: 1 | -1 }
  | { type: 'zoomHold'; dir: 1 | -1 | 0 }
  | { type: 'look'; ids: string[] }
  | { type: 'stopFollow' }

type Fn = (c: Cmd) => void
const subs = new Set<Fn>()
export function onCmd(fn: Fn) {
  subs.add(fn)
  return () => {
    subs.delete(fn)
  }
}
export function cmd(c: Cmd) {
  subs.forEach((f) => f(c))
}

export function reducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
