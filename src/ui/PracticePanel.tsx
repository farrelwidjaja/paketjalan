import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../state/store.ts'
import { Sheet } from './Sheet.tsx'
import { Ask } from './Ask.tsx'
import { IconFlag, IconCheck, IconUndo, IconSend, IconAlert, IconInfo } from './icons.tsx'
import { MISSIONS } from '../sim/missions.ts'
import { CONCEPTS, QUIZ } from '../data/content.ts'
import { ITEMS, LEVELS, KIND_NAME, type PracticeItem } from '../practice/catalog.ts'
import { CONCEPT_NAME, type AskQ } from '../practice/types.ts'
import { DIAGNOSES } from '../practice/diagnose.ts'
import { DRILLS } from '../practice/drills.ts'
import { weakConcepts, wrongIds } from '../practice/progress.ts'
import { sendMain } from '../anim/player.ts'
import { cmd } from '../lib/bus.ts'
import type { PacketKind, Trip } from '../sim/types.ts'

/** Soal statis yang bisa diulang: kuis dan latihan hitung. */
function questionBank(): AskQ[] {
  const base = useApp.getState().base
  const quiz: AskQ[] = QUIZ.map((q, i) => ({ id: `kuis-${i + 1}`, concept: q.concept, q: q.q, options: q.options, answer: q.answer, why: q.why, hints: q.hints, traps: q.traps }))
  const drills = Object.values(DRILLS).flatMap((f) => f(base))
  const diag = Object.values(DIAGNOSES).flatMap((d) => (d.pre ? [d.pre, d.cause] : [d.cause]))
  return [...quiz, ...drills, ...diag]
}

function isDone(item: PracticeItem, done: Record<string, unknown>, missions: Record<string, boolean>) {
  return !!done[item.id] || (item.kind === 'mission' && !!missions[item.id])
}

function CardLink({ id }: { id: string }) {
  const st = useApp.getState()
  const c = CONCEPTS.find((x) => x.id === id)
  if (!c) return null
  return (
    <button className="btn" onClick={() => st.set({ panel: 'concepts', conceptOpen: c.id })}>
      Bacaan lanjutan: {c.title}
    </button>
  )
}

/** Kirim paket uji dan tampilkan ringkas hasilnya tanpa menutup panel latihan. */
function useTest() {
  const [res, setRes] = useState<Record<string, Trip>>({})
  const run = (key: string, src: string, dst: string, kind: PacketKind) => {
    const st = useApp.getState()
    const t = sendMain(src, dst, kind, { predict: false })
    setRes((r) => ({ ...r, [key]: t }))
    if (!st.prefs.followPacket) cmd({ type: 'look', ids: [src, dst] })
    else cmd({ type: 'stopFollow' })
  }
  return { res, run, reset: () => setRes({}) }
}

function TestResult({ t }: { t?: Trip }) {
  if (!t) return null
  const net = useApp.getState().net
  // Tempat paket benar-benar berhenti (bukan perangkat penyebab), supaya tidak membocorkan jawaban.
  const legs = t.legs.filter((l) => l.segs.length > 0)
  const last = legs.length ? legs[legs.length - 1].segs[legs[legs.length - 1].segs.length - 1].to : t.src
  const stop = net.devices[last]?.name
  return (
    <span className={`test-res ${t.ok ? 'ok-t' : 'bad-t'}`}>
      {t.ok ? <IconCheck size={14} /> : <IconAlert size={14} />} {t.ok ? 'Berhasil' : t.fail?.code === 'acl-guest' ? 'Terblokir' : 'Gagal'}
      {!t.ok && stop ? (legs.length ? `, berhenti di ${stop}` : `, tidak keluar dari ${stop}`) : ''}
    </span>
  )
}

/* ---------------------------- Diagnosis ---------------------------- */

function DiagnoseView({ item }: { item: PracticeItem }) {
  const st = useApp.getState()
  const d = DIAGNOSES[item.id]
  const [stage, setStage] = useState<'pre' | 'look' | 'cause' | 'fixed' | 'proof'>(d.pre ? 'pre' : 'look')
  const { res, run } = useTest()
  const [pts, setPts] = useState({ p: 0, n: 0 })
  const net = useApp((s) => s.net)
  const afterT = res['after']

  useEffect(() => {
    const hide = stage === 'pre' || stage === 'look' || stage === 'cause'
    useApp.getState().setPractice({ hideIssues: hide })
    return () => useApp.getState().setPractice({ hideIssues: false })
  }, [stage])

  const exit = () => {
    st.restoreAll()
    st.setFocus(null)
    st.setPractice({ active: null, justDone: null })
  }
  const restart = () => {
    st.restoreAll()
    st.mutate((n) => d.apply(n))
    st.setPractice({ active: item.id, pts: 0, qs: 0, justDone: null })
    setPts({ p: 0, n: 0 })
    setStage(d.pre ? 'pre' : 'look')
  }

  return (
    <div className="practice-active">
      <p className="ask-label">
        {KIND_NAME[item.kind]} · {CONCEPT_NAME[item.concept]}
      </p>
      <h3>{item.title}</h3>
      <div className="symptom">
        <strong>Gejala:</strong> {d.symptom}
      </div>
      {stage === 'pre' && d.pre && (
        <Ask
          q={d.pre}
          label="Tebak dulu"
          onSettle={(r) => st.recordAnswer(d.pre!, r)}
          onDone={(r) => {
            setPts((x) => ({ p: x.p + r.points, n: x.n + 1 }))
            st.setFocus(null)
            setStage('look')
          }}
          onSkip={() => setStage('look')}
        />
      )}
      {stage !== 'pre' && (
        <>
          <section>
            <h4>1. Kirim paket uji</h4>
            <ul className="plain tests">
              {d.tests.map((t, i) => (
                <li key={i}>
                  <button className="btn small" onClick={() => run(`t${i}`, t.src, t.dst, t.kind)}>
                    <IconSend size={14} /> {t.label}
                  </button>
                  <TestResult t={res[`t${i}`]} />
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h4>2. Periksa tabel dan log</h4>
            <div className="actions">
              {d.look.map((l) => (
                <button
                  key={l.label}
                  className="btn small"
                  onClick={() => {
                    if (l.tables) st.set({ tablesOpen: true })
                    if (l.device) {
                      st.select(l.device)
                      cmd({ type: 'fly', id: l.device })
                    }
                  }}
                >
                  {l.label}
                </button>
              ))}
              <button className="btn small" onClick={() => st.set({ panel: 'send' })}>
                Buka log langkah
              </button>
            </div>
            <p className="muted small">Panel latihan menunggu di sini. Buka lagi lewat tombol Latihan di bawah layar.</p>
          </section>
          <section>
            <h4>3. Pilih penyebabnya</h4>
            {stage === 'look' && (
              <button className="btn primary" onClick={() => setStage('cause')}>
                Saya siap memilih penyebab
              </button>
            )}
            {stage === 'cause' && (
              <Ask
                q={d.cause}
                doneLabel="Lihat bukti dan perbaikan"
                onSettle={(r) => st.recordAnswer(d.cause, r)}
                onDone={(r) => {
                  setPts((x) => ({ p: x.p + r.points, n: x.n + 1 }))
                  setStage('proof')
                  st.setFocus({ device: d.evidence.device, link: d.evidence.link })
                  const ids = [d.evidence.device, ...(d.evidence.link ? [net.links[d.evidence.link]?.a, net.links[d.evidence.link]?.b] : [])].filter(Boolean) as string[]
                  if (ids.length) cmd({ type: 'look', ids })
                }}
              />
            )}
          </section>
          {(stage === 'proof' || stage === 'fixed') && (
            <section className="proof-box">
              <h4>Bukti di simulasi</h4>
              <p>
                <IconInfo size={15} /> {d.evidence.text}
              </p>
              <h4>Cara memperbaiki</h4>
              <ol>
                {d.fix.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ol>
              {stage === 'proof' && (
                <button
                  className="btn primary"
                  onClick={() => {
                    st.restoreAll()
                    st.setFocus(null)
                    window.setTimeout(() => {
                      run('after', d.after.src, d.after.dst, d.after.kind)
                      setStage('fixed')
                      st.completeItem(item.id, pts.p, pts.n)
                    }, 60)
                  }}
                >
                  Perbaiki dan coba lagi
                </button>
              )}
              {stage === 'fixed' && (
                <div className="alert ok" role="status">
                  <IconCheck size={18} /> Topologi sudah dipulihkan. {d.after.label}: <TestResult t={afterT} />
                </div>
              )}
            </section>
          )}
        </>
      )}
      <div className="actions">
        {stage === 'fixed' && <CardLink id={item.card} />}
        <button className="btn ghost" onClick={restart}>
          <IconUndo size={15} /> Ulangi skenario
        </button>
        <button className="btn ghost" onClick={exit}>
          {stage === 'fixed' ? 'Selesai' : 'Batalkan dan pulihkan'}
        </button>
      </div>
    </div>
  )
}

/* ---------------------------- Soal berurutan ---------------------------- */

function QuestionRun({ title, qs, onFinish, onExit, card }: { title: string; qs: AskQ[]; onFinish: (p: number, n: number) => void; onExit: () => void; card?: string }) {
  const st = useApp.getState()
  const [i, setI] = useState(0)
  const [pts, setPts] = useState(0)
  const [answered, setAnswered] = useState(0)
  const finished = i >= qs.length
  return (
    <div className="practice-active">
      <p className="ask-label">{finished ? 'Selesai' : `Soal ${i + 1} dari ${qs.length}`}</p>
      <h3>{title}</h3>
      {finished ? (
        <>
          <div className="alert ok" role="status">
            <IconCheck size={18} /> Skor {String(pts).replace('.', ',')} dari {answered} poin. Progres tersimpan di browser ini.
          </div>
          <div className="actions">
            {card && <CardLink id={card} />}
            <button className="btn primary" onClick={onExit}>
              Kembali ke daftar latihan
            </button>
          </div>
        </>
      ) : (
        <Ask
          key={qs[i].id}
          q={qs[i]}
          doneLabel={i + 1 >= qs.length ? 'Lihat hasil' : 'Soal berikutnya'}
          skipLabel="Lewati soal ini"
          onSettle={(r) => st.recordAnswer(qs[i], r)}
          onDone={(r) => {
            st.setFocus(null)
            const np = pts + r.points
            setPts(np)
            setAnswered(answered + 1)
            if (i + 1 >= qs.length) onFinish(np, answered + 1)
            setI(i + 1)
          }}
          onSkip={() => {
            st.setFocus(null)
            if (i + 1 >= qs.length) onFinish(pts, answered)
            setI(i + 1)
          }}
        />
      )}
      {!finished && (
        <div className="actions">
          <button className="btn ghost" onClick={onExit}>
            Keluar
          </button>
        </div>
      )}
    </div>
  )
}

/* ---------------------------- Misi ---------------------------- */

function MissionView({ item }: { item: PracticeItem }) {
  const st = useApp.getState()
  const m = useApp((s) => s.missions)
  const active = MISSIONS.find((x) => x.id === item.id)!
  const justDone = m.justDone === active.id
  return (
    <div className={`practice-active mission-active${justDone ? ' done' : ''}`}>
      <p className="ask-label">
        {KIND_NAME[item.kind]} · {CONCEPT_NAME[item.concept]} · sekitar {item.steps} langkah
      </p>
      <h3>{active.title}</h3>
      <p>{active.goal}</p>
      {justDone ? (
        <>
          <div className="alert ok" role="status">
            <IconCheck size={18} /> <strong>Misi selesai!</strong> {active.done}
          </div>
          <div className="actions">
            <CardLink id={item.card} />
          </div>
        </>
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
          <p className="muted small">Misi mendeteksi otomatis saat tujuanmu tercapai. Kamu boleh membuka panel lain; misi tetap berjalan.</p>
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
            st.setPractice({ active: null, justDone: null })
          }}
        >
          Keluar dari misi
        </button>
      </div>
    </div>
  )
}

/* ---------------------------- Panel utama ---------------------------- */

export function startPractice(item: PracticeItem) {
  const st = useApp.getState()
  st.restoreAll()
  st.setFocus(null)
  if (st.missions.active) st.stopMission()
  st.setPractice({ active: item.id, pts: 0, qs: 0, justDone: null })
  if (item.kind === 'mission') {
    st.startMission(item.id)
    return
  }
  if (item.kind === 'diagnose') {
    st.mutate((n) => DIAGNOSES[item.id].apply(n))
    return
  }
  if (item.kind === 'predict' && item.trip) {
    const t = item.trip
    st.setForm({ src: t.src, dst: t.dst, kind: t.kind })
    st.set({ panel: 'send' })
    window.setTimeout(() => {
      sendMain(t.src, t.dst, t.kind, { predict: true, fresh: t.fresh })
      if (!useApp.getState().prefs.followPacket) cmd({ type: 'look', ids: [t.src, t.dst] })
      else cmd({ type: 'stopFollow' })
    }, 30)
  }
}

export function PracticePanel() {
  const st = useApp.getState()
  const pr = useApp((s) => s.practice)
  const progress = useApp((s) => s.progress)
  const missions = useApp((s) => s.missions)
  const predictOn = useApp((s) => s.prefs.predict)
  const [review, setReview] = useState<AskQ[] | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const item = ITEMS.find((x) => x.id === pr.active)
  const doneCount = ITEMS.filter((x) => isDone(x, progress.done, missions.done)).length
  const weak = weakConcepts(progress)
  const quizAnswered = Object.keys(progress.ans).filter((k) => k.startsWith('kuis-')).length
  const next = ITEMS.find((x) => !isDone(x, progress.done, missions.done))
  const drillQs = useMemo(() => (item?.kind === 'drill' ? DRILLS[item.id](st.base) : []), [item?.id])

  const close = () => {
    // Menutup panel di tengah diagnosis memulihkan topologi supaya tidak ada gangguan tersembunyi yang tertinggal.
    if (item?.kind === 'diagnose') {
      st.restoreAll()
      st.setPractice({ active: null, justDone: null })
    }
    st.set({ panel: null })
  }

  const startReview = () => {
    const bank = questionBank()
    const wrong = new Set(wrongIds(progress))
    const picked = [...bank.filter((q) => wrong.has(q.id)), ...bank.filter((q) => !wrong.has(q.id) && weak.includes(q.concept) && !progress.ans[q.id]?.ok)]
    setReview(picked.slice(0, 6))
  }

  let body: React.ReactNode
  if (review) {
    body = <QuestionRun title="Ulangi yang masih salah" qs={review} onFinish={() => undefined} onExit={() => setReview(null)} />
  } else if (item?.kind === 'diagnose') {
    body = <DiagnoseView key={item.id} item={item} />
  } else if (item?.kind === 'drill') {
    body = (
      <QuestionRun
        key={item.id}
        title={item.title}
        qs={drillQs}
        card={item.card}
        onFinish={(p, n) => st.completeItem(item.id, p, n)}
        onExit={() => st.setPractice({ active: null, justDone: null })}
      />
    )
  } else if (item?.kind === 'mission' && missions.active === item.id) {
    body = <MissionView item={item} />
  } else if (item?.kind === 'predict') {
    body = (
      <div className="practice-active">
        <p className="ask-label">
          {KIND_NAME[item.kind]} · {CONCEPT_NAME[item.concept]} · sekitar {item.steps} langkah
        </p>
        <h3>{item.title}</h3>
        <p>{item.goal}</p>
        {pr.justDone === item.id ? (
          <div className="alert ok" role="status">
            <IconCheck size={18} /> Selesai. Skor {String(pr.pts).replace('.', ',')} dari {pr.qs} poin.
          </div>
        ) : (
          <p className="muted small">Pertanyaannya muncul di panel Kirim paket saat paket berhenti di titik penting.</p>
        )}
        <div className="actions">
          <button className="btn primary" onClick={() => st.set({ panel: 'send' })}>
            Buka panel Kirim paket
          </button>
          {pr.justDone === item.id && <CardLink id={item.card} />}
          <button className="btn ghost" onClick={() => startPractice(item)}>
            <IconUndo size={15} /> Ulangi
          </button>
          <button className="btn ghost" onClick={() => st.setPractice({ active: null, justDone: null })}>
            Kembali ke daftar
          </button>
        </div>
      </div>
    )
  } else {
    body = (
      <>
        <section className="progress-sum" aria-label="Ringkasan progres">
          <div className="prog-bar" aria-hidden>
            <i style={{ width: `${(doneCount / ITEMS.length) * 100}%` }} />
          </div>
          <p>
            <strong>
              {doneCount} dari {ITEMS.length} latihan selesai
            </strong>
            {quizAnswered > 0 && <span className="muted"> · {quizAnswered} soal kuis terjawab</span>}
          </p>
          {weak.length > 0 ? (
            <p>
              Konsep yang perlu diulang: <strong>{weak.map((c) => CONCEPT_NAME[c]).join(', ')}</strong>
            </p>
          ) : (
            <p className="muted small">Belum ada konsep yang perlu diulang. Progres hanya disimpan di browser ini, tanpa login.</p>
          )}
          <div className="actions">
            {(weak.length > 0 || wrongIds(progress).length > 0) && (
              <button className="btn primary" onClick={startReview}>
                Ulangi yang masih salah
              </button>
            )}
            {next && (
              <button className="btn" onClick={() => startPractice(next)}>
                Lanjut: {next.title}
              </button>
            )}
            <button className={`btn small${predictOn ? ' on' : ''}`} aria-pressed={predictOn} onClick={() => st.setPref('predict', !predictOn)}>
              Mode prediksi {predictOn ? 'nyala' : 'mati'}
            </button>
          </div>
        </section>
        {LEVELS.map((lv) => {
          const list = ITEMS.filter((x) => x.level === lv.id)
          const d = list.filter((x) => isDone(x, progress.done, missions.done)).length
          return (
            <section key={lv.id} className="level">
              <h3>
                {lv.title} <span className="muted small">{d} dari {list.length} selesai</span>
              </h3>
              <p className="muted small">
                <strong>Prasyarat:</strong> {lv.prereq} Konsep: {lv.concepts.map((c) => CONCEPT_NAME[c]).join(', ')}.
              </p>
              <ol className="missions practice-list">
                {list.map((x) => {
                  const ok = isDone(x, progress.done, missions.done)
                  const rec = progress.done[x.id]
                  const suggested = next?.id === x.id
                  return (
                    <li key={x.id} className={suggested ? 'on' : ''}>
                      <button onClick={() => startPractice(x)} aria-label={`${x.title}. ${KIND_NAME[x.kind]}, konsep ${CONCEPT_NAME[x.concept]}, sekitar ${x.steps} langkah${ok ? ', sudah selesai' : ''}${suggested ? ', disarankan berikutnya' : ''}`}>
                        <span className={`mcheck${ok ? ' done' : ''}`} aria-hidden>
                          {ok ? <IconCheck size={16} /> : ITEMS.indexOf(x) + 1}
                        </span>
                        <span>
                          <strong>{x.title}</strong>
                          <span className="muted small">{x.goal}</span>
                          <span className="chips">
                            <span className="chip">{KIND_NAME[x.kind]}</span>
                            <span className="chip">{CONCEPT_NAME[x.concept]}</span>
                            <span className="chip">sekitar {x.steps} langkah</span>
                            {ok && <span className="chip ok-t">Selesai{rec?.of ? ` · skor ${String(rec.pts ?? 0).replace('.', ',')}/${rec.of}` : ''}</span>}
                            {suggested && <span className="chip on">Disarankan</span>}
                          </span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            </section>
          )
        })}
        <section className="reset-box">
          {confirmReset ? (
            <div className="alert warn" role="alertdialog" aria-label="Konfirmasi atur ulang progres">
              <p>
                <strong>Hapus semua progres latihan?</strong> Latihan yang selesai, jawaban, skor kuis terbaik, dan daftar konsep yang perlu diulang akan dihapus dari browser ini. Ini tidak bisa dibatalkan.
              </p>
              <div className="actions">
                <button
                  className="btn danger"
                  onClick={() => {
                    st.resetProgress()
                    setConfirmReset(false)
                    st.toast('Progres latihan dihapus.', 'info')
                  }}
                >
                  Ya, hapus progres
                </button>
                <button className="btn" onClick={() => setConfirmReset(false)} autoFocus>
                  Batal
                </button>
              </div>
            </div>
          ) : (
            <button className="link-btn" onClick={() => setConfirmReset(true)}>
              Atur ulang progres
            </button>
          )}
          <p className="muted small">Simulasi bebas, tur, dan kartu konsep tidak memengaruhi skor. Skor hanya dari latihan, kuis, dan soal yang kamu jawab di sini.</p>
        </section>
      </>
    )
  }

  return (
    <Sheet side="left" label="Latihan" title="Latihan" sub={`${doneCount} dari ${ITEMS.length} selesai`} icon={<IconFlag size={20} />} onClose={close}>
      {body}
    </Sheet>
  )
}

