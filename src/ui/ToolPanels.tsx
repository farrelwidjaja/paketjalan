import { useEffect, useRef, useState } from 'react'
import { useApp } from '../state/store.ts'
import { editTables } from '../state/tables.ts'
import { Ask } from './Ask.tsx'
import { ITEMS, CARD_PRACTICE } from '../practice/catalog.ts'
import { startPractice } from './PracticePanel.tsx'
import { Sheet } from './Sheet.tsx'
import { IconAlert, IconFlag, IconQuiz, IconBook, IconCheck, IconUndo, IconSend } from './icons.tsx'
import { SCENARIOS } from '../sim/scenarios.ts'
import { MISSIONS } from '../sim/missions.ts'
import { CONCEPTS, QUIZ } from '../data/content.ts'
import { sendMain } from '../anim/player.ts'
import { cmd } from '../lib/bus.ts'
import { save, load } from '../lib/persist.ts'
import { PACKET_COLOR } from '../lib/colors.ts'
import type { PacketKind } from '../sim/types.ts'
import { KIND_LABEL, clearRuntime } from '../sim/engine.ts'

function trySend(src: string, dst: string, kind: PacketKind, predict?: boolean) {
  const st = useApp.getState()
  st.setForm({ src, dst, kind })
  const t = sendMain(src, dst, kind, predict === undefined ? undefined : { predict })
  st.set({ panel: 'send' })
  if (!t.ok && t.fail?.device) st.setFocus({ device: t.fail.device, link: t.fail.link })
  else st.setFocus(null)
}

/* ---------------------------- Mode Gangguan ---------------------------- */

export function FaultPanel() {
  const st = useApp.getState()
  const net = useApp((s) => s.net)
  useApp((s) => s.rev)
  const [open, setOpen] = useState<string | null>(null)
  const anyActive = SCENARIOS.some((s) => s.active(net))
  return (
    <Sheet side="left" label="Mode gangguan" title="Mode gangguan" icon={<IconAlert size={20} />} onClose={() => st.set({ panel: null })}>
      <p className="muted">Rusak jaringan dengan satu klik, lihat akibatnya, lalu pulihkan. Semua hanya terjadi di simulasi.</p>
      {anyActive && (
        <button
          className="btn ok"
          onClick={() => {
            st.restoreAll()
            st.setFocus(null)
            st.toast('Semua gangguan dipulihkan.', 'ok')
          }}
        >
          <IconUndo size={16} /> Pulihkan semua
        </button>
      )}
      <ul className="cards">
        {SCENARIOS.map((s) => {
          const active = s.active(net)
          const expanded = open === s.id || active
          return (
            <li key={s.id} className={`card${active ? ' active' : ''}`}>
              <div className="card-head">
                <div>
                  <h3>{s.title}</h3>
                  <p className="muted small">{s.short}</p>
                </div>
                {active ? (
                  <button
                    className="btn ok small"
                    onClick={() => {
                      s.restore(useApp.getState().net, useApp.getState().base)
                      st.bump()
                      st.setFocus(null)
                      st.toast(`${s.title}: dipulihkan.`, 'ok')
                    }}
                  >
                    Pulihkan
                  </button>
                ) : (
                  <button
                    className="btn danger small"
                    onClick={() => {
                      st.mutate((n) => s.apply(n))
                      setOpen(s.id)
                      st.setFocus(s.focus)
                      const ids = [s.focus.device, ...(s.focus.link ? [net.links[s.focus.link]?.a, net.links[s.focus.link]?.b] : [])].filter(Boolean) as string[]
                      if (ids.length) cmd({ type: 'look', ids })
                      st.toast(`Gangguan aktif: ${s.title}.`, 'warn')
                    }}
                  >
                    Aktifkan
                  </button>
                )}
              </div>
              {expanded ? (
                <div className="card-body">
                  <p>
                    <strong>Apa yang terjadi:</strong> {s.what}
                  </p>
                  <p>
                    <strong>Kenapa:</strong> {s.why}
                  </p>
                  <p>
                    <strong>Cara memperbaiki:</strong> {s.fixHint}
                  </p>
                  {active && (
                    <div className="tries">
                      <span className="muted small">Coba buktikan:</span>
                      {s.tries.map((t, i) => (
                        <div key={i} className="try-row">
                          <button className="btn small" onClick={() => trySend(t.src, t.dst, t.kind)}>
                            <IconSend size={14} /> {KIND_LABEL[t.kind]} dari {net.devices[t.src]?.name ?? t.src} ke {net.devices[t.dst]?.name ?? t.dst}
                          </button>
                          <span className="muted small">Perkiraan hasil: {t.note.charAt(0).toLowerCase() + t.note.slice(1)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <button className="link-btn" onClick={() => setOpen(s.id)}>
                  Baca penjelasan
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </Sheet>
  )
}

/* ---------------------------- Misi ---------------------------- */

export function MissionPanel() {
  const st = useApp.getState()
  const m = useApp((s) => s.missions)
  const active = MISSIONS.find((x) => x.id === m.active)
  const doneCount = Object.values(m.done).filter(Boolean).length
  return (
    <Sheet side="left" label="Misi" title="Misi" sub={`${doneCount} dari ${MISSIONS.length} selesai`} icon={<IconFlag size={20} />} onClose={() => st.set({ panel: null })}>
      {active ? (
        <div className={`mission-active${m.justDone === active.id ? ' done' : ''}`}>
          <h3>{active.title}</h3>
          <p>{active.goal}</p>
          {m.justDone === active.id ? (
            <div className="alert ok" role="status">
              <IconCheck size={18} /> <strong>Misi selesai!</strong> {active.done}
            </div>
          ) : (
            <>
              {m.hint > 0 && (
                <ol className="hints">
                  {active.hints.slice(0, m.hint).map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ol>
              )}
              <div className="actions">
                {m.hint < active.hints.length && (
                  <button className="btn" onClick={() => st.setMission({ hint: m.hint + 1 })}>
                    {m.hint === 0 ? 'Minta petunjuk' : 'Petunjuk berikutnya'}
                  </button>
                )}
                {active.suggest && (
                  <button
                    className="btn"
                    onClick={() => {
                      st.setForm(active.suggest!)
                      st.set({ panel: 'send' })
                    }}
                  >
                    Buka panel Kirim paket
                  </button>
                )}
              </div>
              <p className="muted small">Panel misi akan mendeteksi otomatis saat tujuanmu tercapai. Kamu boleh membuka panel lain; misi tetap berjalan.</p>
            </>
          )}
          <div className="actions">
            <button className="btn ghost" onClick={() => st.startMission(active.id)}>
              <IconUndo size={15} /> Ulangi misi
            </button>
            <button
              className="btn ghost"
              onClick={() => {
                st.stopMission()
                st.restoreAll()
              }}
            >
              Keluar dari misi
            </button>
          </div>
        </div>
      ) : (
        <p className="muted">Pilih misi. Saat misi dimulai, jaringan dikembalikan ke keadaan normal dulu, lalu disiapkan sesuai misinya.</p>
      )}
      <ul className="missions">
        {MISSIONS.map((x, i) => (
          <li key={x.id} className={x.id === m.active ? 'on' : ''}>
            <button onClick={() => st.startMission(x.id)} aria-label={`Mulai misi ${i + 1}: ${x.title}${m.done[x.id] ? ', sudah selesai' : ''}`}>
              <span className={`mcheck${m.done[x.id] ? ' done' : ''}`} aria-hidden>
                {m.done[x.id] ? <IconCheck size={16} /> : i + 1}
              </span>
              <span>
                <strong>{x.title}</strong>
                <span className="muted small">{x.goal}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {doneCount > 0 && (
        <button
          className="link-btn"
          onClick={() => {
            save('misi', {})
            st.setMission({ done: {} })
          }}
        >
          Hapus progres misi
        </button>
      )}
    </Sheet>
  )
}

/* ---------------------------- Kuis ---------------------------- */

export function QuizPanel() {
  const st = useApp.getState()
  const [i, setI] = useState(0)
  const [score, setScore] = useState(0)
  const [finished, setFinished] = useState(false)
  const best = load<number>('kuis-terbaik', 0)
  const q = QUIZ[i]
  const finish = (s: number) => {
    setFinished(true)
    if (s > best) save('kuis-terbaik', s)
  }
  return (
    <Sheet side="left" label="Kuis" title="Kuis jaringan" sub={finished ? 'Selesai' : `Soal ${i + 1} dari ${QUIZ.length} · skor ${String(score).replace('.', ',')}`} icon={<IconQuiz size={20} />} onClose={() => st.set({ panel: null })}>
      {finished ? (
        <div className="quiz-end">
          <p className="score">
            {String(score).replace('.', ',')} / {QUIZ.length}
          </p>
          <p>
            {score === QUIZ.length
              ? 'Sempurna! Kamu sudah paham dasar-dasar jaringan.'
              : score >= QUIZ.length * 0.7
                ? 'Bagus sekali. Coba ulangi untuk mendapatkan nilai sempurna.'
                : 'Tidak apa-apa. Coba latihan dan kartu konsep, lalu ulangi kuisnya.'}
          </p>
          <p className="muted small">Benar tanpa bantuan bernilai 1, dengan petunjuk atau di percobaan kedua bernilai setengah. Jawaban yang salah masuk ke Ulangi yang masih salah di panel Latihan.</p>
          {best > 0 && <p className="muted small">Skor terbaik sebelumnya: {String(best).replace('.', ',')}</p>}
          <button
            className="btn primary"
            onClick={() => {
              setI(0)
              setScore(0)
              setFinished(false)
            }}
          >
            Ulangi kuis
          </button>
        </div>
      ) : (
        <div className="quiz">
          <Ask
            key={i}
            q={{ id: `kuis-${i + 1}`, concept: q.concept, q: q.q, options: q.options, answer: q.answer, why: q.why, hints: q.hints, traps: q.traps }}
            doneLabel={i + 1 >= QUIZ.length ? 'Lihat nilai' : 'Soal berikutnya'}
            onSettle={(r) => st.recordAnswer({ id: `kuis-${i + 1}`, concept: q.concept, q: q.q, options: q.options, answer: q.answer, why: q.why, hints: q.hints }, r)}
            onDone={(r) => {
              const s = score + r.points
              setScore(s)
              if (i + 1 >= QUIZ.length) finish(s)
              else setI(i + 1)
            }}
          />
        </div>
      )}
    </Sheet>
  )
}

/* ---------------------------- Kartu konsep ---------------------------- */

function Exercise({ q, a }: { q: string; a: string }) {
  const [show, setShow] = useState(false)
  return (
    <div className="exercise">
      <p>
        <strong>Latihan:</strong> {q}
      </p>
      <button className="btn small" aria-expanded={show} onClick={() => setShow(!show)}>
        {show ? 'Sembunyikan jawaban' : 'Tampilkan jawaban'}
      </button>
      {show && <p className="answer">{a}</p>}
    </div>
  )
}

export function ConceptPanel() {
  const st = useApp.getState()
  const want = useApp((s) => s.conceptOpen)
  const [open, setOpen] = useState<string | null>(want ?? CONCEPTS[0].id)
  const listRef = useRef<HTMLUListElement>(null)
  useEffect(() => {
    if (!want) return
    setOpen(want)
    st.set({ conceptOpen: null })
    window.setTimeout(() => listRef.current?.querySelector(`[data-card="${want}"]`)?.scrollIntoView({ block: 'start' }), 60)
  }, [want])
  return (
    <Sheet side="left" label="Kartu konsep" title="Kartu konsep" icon={<IconBook size={20} />} onClose={() => st.set({ panel: null })}>
      <ul className="cards" ref={listRef}>
        {CONCEPTS.map((c) => (
          <li key={c.id} data-card={c.id} className={`card${open === c.id ? ' active' : ''}`}>
            <button className="card-toggle" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>
              <h3>{c.title}</h3>
            </button>
            {open === c.id && (
              <div className="card-body">
                <p>{c.text}</p>
                <p className="analogy">{c.analogy}</p>
                {c.exercise && <Exercise q={c.exercise.q} a={c.exercise.a} />}
                <div className="actions">
                  <button
                    className="btn primary"
                    onClick={() => {
                      cmd({ type: 'look', ids: c.look })
                      st.setFocus({ device: c.look[0], link: c.link })
                      if (c.trip) {
                        st.restoreAll()
                        if (c.fresh) editTables(clearRuntime)
                        trySend(c.trip.src, c.trip.dst, c.trip.kind, false)
                        if (c.link) st.setFocus({ device: c.look[0], link: c.link })
                      } else {
                        st.select(c.select ?? c.look[c.look.length - 1])
                      }
                      if (c.tables) st.set({ tablesOpen: true })
                      st.toast(c.note, 'info')
                    }}
                  >
                    Lihat di simulasi
                  </button>
                  {CARD_PRACTICE[c.id] && (
                    <button
                      className="btn"
                      onClick={() => {
                        const it = ITEMS.find((x) => x.id === CARD_PRACTICE[c.id])
                        if (!it) return
                        st.set({ panel: it.kind === 'predict' ? 'send' : 'missions' })
                        startPractice(it)
                      }}
                    >
                      Latihan konsep ini
                    </button>
                  )}
                </div>
                <p className="muted small">{c.note}</p>
              </div>
            )}
          </li>
        ))}
      </ul>
      <div className="legend">
        <h3>Warna paket</h3>
        <ul>
          {(
            [
              ['ping', 'Ping'],
              ['web', 'Buka website'],
              ['file', 'Kirim file'],
              ['chat', 'Chat'],
              ['dns', 'Pertanyaan DNS'],
            ] as const
          ).map(([k, l]) => (
            <li key={k}>
              <i style={{ background: PACKET_COLOR[k] }} aria-hidden /> {l}
            </li>
          ))}
        </ul>
      </div>
    </Sheet>
  )
}
