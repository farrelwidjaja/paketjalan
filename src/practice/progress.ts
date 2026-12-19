import { load, save } from '../lib/persist.ts'
import { CONCEPT_ORDER, type AskQ, type AskResult, type ConceptId } from './types.ts'

/** Progres latihan, disimpan hanya di browser ini. */
export interface Progress {
  v: 1
  /** Latihan yang selesai, dengan skor bila ada. */
  done: Record<string, { at: number; pts?: number; of?: number }>
  /** Jawaban terakhir per soal. */
  ans: Record<string, { ok: boolean; pts: number; hints: number; at: number; concept: ConceptId }>
  /** Jumlah benar dan salah per konsep, serta hasil terakhir. */
  con: Partial<Record<ConceptId, { right: number; wrong: number; last: boolean }>>
  /** Tingkat yang sudah pernah dicoba. */
  tried: Record<string, boolean>
}

const KEY = 'latihan'

export function emptyProgress(): Progress {
  return { v: 1, done: {}, ans: {}, con: {}, tried: {} }
}

export function loadProgress(): Progress {
  const p = load<Progress | null>(KEY, null)
  if (!p || p.v !== 1) return emptyProgress()
  return { ...emptyProgress(), ...p }
}

export function saveProgress(p: Progress) {
  save(KEY, p)
}

/** Catat satu jawaban. Jawaban yang dilewati tidak dihitung salah maupun benar. */
export function withAnswer(p: Progress, q: AskQ, r: AskResult): Progress {
  if (r.skipped) return p
  const ok = r.correct && !r.revealed
  const c = p.con[q.concept] ?? { right: 0, wrong: 0, last: true }
  // Benar dengan petunjuk tetap dihitung benar, hanya poinnya setengah.
  const nc = ok ? { right: c.right + 1, wrong: c.wrong, last: true } : { right: c.right, wrong: c.wrong + 1, last: false }
  return {
    ...p,
    ans: { ...p.ans, [q.id]: { ok, pts: r.points, hints: r.hints, at: Date.now(), concept: q.concept } },
    con: { ...p.con, [q.concept]: nc },
  }
}

export function withDone(p: Progress, id: string, pts?: number, of?: number): Progress {
  const prev = p.done[id]
  // Skor terbaik yang disimpan.
  const keep = prev && prev.pts !== undefined && pts !== undefined && prev.pts > pts ? prev : { at: Date.now(), pts, of }
  return { ...p, done: { ...p.done, [id]: keep } }
}

/** Konsep yang masih sering salah: jawaban terakhirnya salah, atau salahnya lebih banyak dari benarnya. */
export function weakConcepts(p: Progress): ConceptId[] {
  return CONCEPT_ORDER.filter((k) => {
    const c = p.con[k]
    return !!c && c.wrong > 0 && (!c.last || c.wrong > c.right)
  })
}

/** Soal yang jawaban terakhirnya salah. */
export function wrongIds(p: Progress): string[] {
  return Object.entries(p.ans)
    .filter(([, a]) => !a.ok)
    .map(([id]) => id)
}
