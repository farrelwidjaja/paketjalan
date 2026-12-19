import { useEffect, useRef, useState } from 'react'
import { useApp } from '../state/store.ts'
import { cmd } from '../lib/bus.ts'
import { isDocIp } from '../sim/ip.ts'
import type { AskQ, AskResult } from '../practice/types.ts'
import type { Header } from '../sim/types.ts'
import { IconCheck, IconClose, IconInfo } from './icons.tsx'

function MiniHeader({ hdr }: { hdr: Header }) {
  const icmp = hdr.proto.startsWith('ICMP')
  const rows: [string, string][] = [
    ['IP asal', hdr.srcIp],
    ['IP tujuan', hdr.dstIp + (isDocIp(hdr.dstIp) ? ' (alamat contoh)' : '')],
  ]
  if (icmp && hdr.sport !== undefined) rows.push(['ID ICMP', String(hdr.sport)])
  if (!icmp && hdr.sport !== undefined) rows.push(['Port asal', String(hdr.sport)])
  if (!icmp && hdr.dport !== undefined) rows.push(['Port tujuan', String(hdr.dport)])
  rows.push(['MAC asal', hdr.srcMac || '-'], ['MAC tujuan', hdr.dstMac || '-'], ['TTL', String(hdr.ttl)], ['Tag VLAN', hdr.vlan !== undefined ? String(hdr.vlan) : 'tanpa tag'])
  return (
    <div className="hdr ask-hdr" aria-label="Header paket pada hop ini">
      {rows.map(([k, v]) => (
        <div className="hrow" key={k}>
          <span>{k}</span>
          <b className="mono">{v}</b>
        </div>
      ))}
    </div>
  )
}

function MiniTable({ t }: { t: NonNullable<AskQ['table']> }) {
  return (
    <div className="ask-table">
      <div className="table-wrap">
        <table>
          <caption>{t.caption}</caption>
          <thead>
            <tr>
              {t.head.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {t.rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, k) => (
                  <td key={k} className="mono">
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {t.note && <p className="muted small">{t.note}</p>}
    </div>
  )
}

/** Sorot perangkat atau link yang membuktikan jawaban. */
function showProof(q: AskQ) {
  const p = q.proof
  if (!p) return
  const st = useApp.getState()
  st.setFocus({ device: p.device, link: p.link })
  const ids = [...(p.devices ?? []), ...(p.device ? [p.device] : [])]
  if (p.link) {
    const l = st.net.links[p.link]
    if (l) ids.push(l.a, l.b)
  }
  if (ids.length) cmd({ type: 'look', ids: [...new Set(ids)] })
}

/**
 * Satu soal yang mengajar. Jawaban salah dijelaskan jebakannya dan buktinya disorot,
 * lalu boleh mencoba lagi. Petunjuk bertahap; jawaban penuh dibuka setelah diminta atau dua kali salah.
 */
export function Ask({
  q,
  onDone,
  onSettle,
  onSkip,
  skipLabel = 'Lewati pertanyaan',
  doneLabel = 'Lanjutkan',
  label,
}: {
  q: AskQ
  onDone: (r: AskResult) => void
  /** Dipanggil sekali begitu jawaban final (benar atau dibuka), sebelum tombol lanjut ditekan. */
  onSettle?: (r: AskResult) => void
  onSkip?: () => void
  skipLabel?: string
  doneLabel?: string
  label?: string
}) {
  const [wrong, setWrong] = useState<number[]>([])
  const [right, setRight] = useState(false)
  const [hints, setHints] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [last, setLast] = useState<number | null>(null)
  const head = useRef<HTMLHeadingElement>(null)
  const fb = useRef<HTMLDivElement>(null)
  const done = right || revealed

  useEffect(() => {
    setWrong([])
    setRight(false)
    setHints(0)
    setRevealed(false)
    setLast(null)
    head.current?.focus({ preventScroll: false })
  }, [q.id, q.q])

  useEffect(() => {
    if (last !== null || revealed) fb.current?.focus({ preventScroll: true })
  }, [last, revealed, right])

  const result = (): AskResult => {
    const tries = wrong.length + (right ? 1 : 0)
    const points = revealed ? 0 : right && wrong.length === 0 && hints === 0 ? 1 : right ? 0.5 : 0
    return { correct: right, tries, hints, revealed, points }
  }

  // Jawaban dicatat saat sudah final, supaya tetap tersimpan walau panel ditutup sebelum menekan tombol lanjut.
  const settled = useRef<string | null>(null)
  useEffect(() => {
    if (!done || !onSettle) return
    const key = `${q.id}|${q.q}`
    if (settled.current === key) return
    settled.current = key
    onSettle(result())
  }, [done, q.id, q.q])

  const pick = (k: number) => {
    if (done || wrong.includes(k)) return
    setLast(k)
    if (k === q.answer) {
      setRight(true)
      return
    }
    const w = [...wrong, k]
    setWrong(w)
    showProof(q)
    if (w.length >= 2) setRevealed(true)
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return
    const n = Number(e.key)
    if (n >= 1 && n <= q.options.length) {
      e.preventDefault()
      pick(n - 1)
    }
  }

  const trap = last !== null && last !== q.answer ? q.traps?.[last] : undefined
  const nextHint = () => {
    if (hints < 2) setHints(hints + 1)
    else {
      setRevealed(true)
      showProof(q)
    }
  }

  return (
    <div className="ask" onKeyDown={onKey}>
      {label && <p className="ask-label">{label}</p>}
      <h3 ref={head} tabIndex={-1}>
        {q.q}
      </h3>
      {q.header && <MiniHeader hdr={q.header} />}
      {q.table && <MiniTable t={q.table} />}
      <div className="opts" role="group" aria-label="Pilihan jawaban. Tekan angka 1 sampai 4 untuk memilih.">
        {q.options.map((o, k) => {
          const isRight = done && k === q.answer
          const isWrong = wrong.includes(k)
          return (
            <button
              key={k}
              className={`opt${isRight ? ' right' : isWrong ? ' wrong' : ''}`}
              disabled={done || isWrong}
              aria-pressed={isRight || isWrong}
              onClick={() => pick(k)}
            >
              <span className="opt-key" aria-hidden>
                {isRight ? <IconCheck size={15} /> : isWrong ? <IconClose size={15} /> : k + 1}
              </span>
              <span>
                {o}
                {isRight && <span className="opt-tag ok-t"> Jawaban benar</span>}
                {isWrong && <span className="opt-tag bad-t"> Belum tepat</span>}
              </span>
            </button>
          )
        })}
      </div>

      {hints > 0 && !done && (
        <ol className="hints" aria-label="Petunjuk">
          {q.hints.slice(0, hints).map((h, i) => (
            <li key={i}>{h}</li>
          ))}
        </ol>
      )}

      <div ref={fb} tabIndex={-1} aria-live="polite" className="ask-fb">
        {right && (
          <div className="alert ok">
            <IconCheck size={18} /> <strong>Benar.</strong> {q.why}
            {(hints > 0 || wrong.length > 0) && <p className="muted small">Dijawab {wrong.length > 0 ? 'pada percobaan kedua' : 'dengan petunjuk'}, jadi dihitung setengah poin.</p>}
          </div>
        )}
        {!right && last !== null && last !== q.answer && !revealed && (
          <div className="alert bad">
            <IconClose size={18} /> <strong>Belum tepat.</strong> {trap ?? 'Pilihan ini tidak cocok dengan yang terjadi di simulasi.'}
            {q.proof?.text && (
              <p className="proof">
                <IconInfo size={15} /> Bukti di peta: {q.proof.text}
              </p>
            )}
            <p className="muted small">Coba sekali lagi. Jawaban dibuka penuh setelah dua kali belum tepat.</p>
          </div>
        )}
        {revealed && !right && (
          <div className="alert warn">
            <IconInfo size={18} /> <strong>Jawabannya: {q.options[q.answer]}.</strong> {q.why}
            {trap && <p className="muted small">Pilihanmu tadi: {trap}</p>}
            {q.proof?.text && <p className="proof">Bukti di peta: {q.proof.text}</p>}
          </div>
        )}
      </div>

      <div className="actions">
        {!done && (
          <button className="btn" onClick={nextHint}>
            {hints === 0 ? 'Minta petunjuk' : hints === 1 ? 'Petunjuk lebih jelas' : 'Tunjukkan jawaban'}
          </button>
        )}
        {done && (
          <button className="btn primary" onClick={() => onDone(result())}>
            {doneLabel}
          </button>
        )}
        {!done && onSkip && (
          <button className="btn ghost" onClick={onSkip}>
            {skipLabel}
          </button>
        )}
      </div>
    </div>
  )
}
