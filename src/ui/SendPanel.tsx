import { useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../state/store.ts'
import { Sheet } from './Sheet.tsx'
import { IconSend, IconSwap, IconPause, IconPlay, IconStop, IconFollow, IconCheck, IconAlert } from './icons.tsx'
import { sendMain, sendBurst, cancelMain, setPaused, flatSteps, player, loadLevel } from '../anim/player.ts'
import { PACKET_COLOR, TYPE_ORDER, TYPE_PLURAL, LOAD_COLOR } from '../lib/colors.ts'
import { pathName, KIND_LABEL } from '../sim/engine.ts'
import { isDocIp } from '../sim/ip.ts'
import { cmd } from '../lib/bus.ts'
import type { Header, PacketKind, StepKind } from '../sim/types.ts'

export const KINDS: { k: PacketKind; label: string; sub: string; ico: string }[] = [
  { k: 'ping', label: 'Ping', sub: 'ICMP', ico: 'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zM12 7v5l3 2' },
  { k: 'web', label: 'Buka website', sub: 'HTTP/HTTPS', ico: 'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18' },
  { k: 'file', label: 'Kirim file', sub: 'SMB/IPP', ico: 'M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h6' },
  { k: 'chat', label: 'Chat', sub: 'Pesan', ico: 'M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z' },
]

const STEP_LABEL: Record<StepKind, string> = {
  start: 'Mulai',
  arp: 'ARP',
  switch: 'Switch',
  ap: 'Wi-Fi',
  route: 'Router',
  nat: 'NAT',
  dns: 'DNS',
  tcp: 'TCP',
  tls: 'TLS',
  arrive: 'Sampai',
  fail: 'Gagal',
  info: 'Info',
}

const SPEEDS = [0.5, 1, 2]

export function DeviceSelect({ value, onChange, label, exclude }: { value: string; onChange: (v: string) => void; label: string; exclude?: string }) {
  const net = useApp((s) => s.net)
  const groups = TYPE_ORDER.map((t) => ({ t, list: Object.values(net.devices).filter((d) => d.type === t) })).filter((g) => g.list.length)
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {groups.map((g) => (
          <optgroup key={g.t} label={TYPE_PLURAL[g.t]}>
            {g.list.map((d) => (
              <option key={d.id} value={d.id} disabled={d.id === exclude}>
                {d.name}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  )
}

function IpVal({ ip }: { ip: string }) {
  return (
    <b className="mono">
      {ip}
      {isDocIp(ip) && <em className="docip"> alamat contoh</em>}
    </b>
  )
}

function HeaderView({ hdr, prev }: { hdr: Header; prev?: Header | null }) {
  const ch = (k: keyof Header) => (prev && prev[k] !== hdr[k] ? ' changed' : '')
  const arp = hdr.proto.startsWith('ARP')
  const icmp = hdr.proto.startsWith('ICMP')
  const docShown = isDocIp(hdr.srcIp) || isDocIp(hdr.dstIp)
  return (
    <div className="hdr" aria-label="Isi header paket">
      <div className={`hrow${ch('srcIp')}`}>
        <span>{arp ? 'IP penanya' : 'IP asal'}</span>
        <IpVal ip={hdr.srcIp} />
      </div>
      <div className={`hrow${ch('dstIp')}`}>
        <span>{arp ? 'IP yang dicari' : 'IP tujuan'}</span>
        <IpVal ip={hdr.dstIp} />
      </div>
      {!arp && icmp && (hdr.sport !== undefined || hdr.dport !== undefined) && (
        <div className={`hrow${ch('sport')}${ch('dport')}`}>
          <span>ID ICMP</span>
          <b className="mono">{hdr.sport ?? hdr.dport}</b>
        </div>
      )}
      {!arp && !icmp && hdr.sport !== undefined && (
        <div className={`hrow${ch('sport')}`}>
          <span>Port asal</span>
          <b className="mono">{hdr.sport}</b>
        </div>
      )}
      {!arp && !icmp && hdr.dport !== undefined && (
        <div className={`hrow${ch('dport')}`}>
          <span>Port tujuan</span>
          <b className="mono">{hdr.dport}</b>
        </div>
      )}
      <div className={`hrow${ch('srcMac')}`}>
        <span>MAC asal</span>
        <b className="mono">{hdr.srcMac || '-'}</b>
      </div>
      <div className={`hrow${ch('dstMac')}`}>
        <span>MAC tujuan</span>
        <b className="mono">
          {hdr.dstMac || '-'}
          {hdr.dstMac === 'ff:ff:ff:ff:ff:ff' && <em className="docip"> broadcast</em>}
        </b>
      </div>
      <div className={`hrow${ch('ttl')}`}>
        <span>TTL</span>
        <b className="mono">{arp ? 'tidak ada (ARP tidak melewati router)' : hdr.ttl}</b>
      </div>
      <div className="hrow">
        <span>Protokol</span>
        <b className="mono">{hdr.proto}</b>
      </div>
      <div className={`hrow${ch('vlan')}`}>
        <span>Tag VLAN</span>
        <b className="mono">{hdr.vlan !== undefined ? `${hdr.vlan} (802.1Q, di kabel trunk)` : 'tanpa tag'}</b>
      </div>
      {hdr.nat && <div className="hnote">NAT: {hdr.nat}</div>}
      {docShown && <div className="hnote muted">Alamat contoh berasal dari blok khusus dokumentasi (RFC 5737), bukan alamat sungguhan.</div>}
    </div>
  )
}

/** Header paket yang sedang berjalan, diperbarui beberapa kali per detik. */
function LiveHeader() {
  const [h, setH] = useState<Header | null>(player.mainHdr)
  const prev = useRef<Header | null>(null)
  const [p, setP] = useState<Header | null>(null)
  useEffect(() => {
    const t = setInterval(() => {
      if (player.mainHdr && player.mainHdr !== h) {
        setP(h)
        prev.current = h
        setH(player.mainHdr)
      }
    }, 150)
    return () => clearInterval(t)
  }, [h])
  if (!h) return null
  return <HeaderView hdr={h} prev={p} />
}

function LoadMeter() {
  const [lv, setLv] = useState(loadLevel())
  useEffect(() => {
    const t = setInterval(() => setLv(loadLevel()), 300)
    return () => clearInterval(t)
  }, [])
  const text = { low: 'Rendah', mid: 'Sedang', high: 'Tinggi' }[lv]
  return (
    <div className="load" role="status">
      <span>Beban link tersibuk:</span>
      <span className="load-bar" aria-hidden>
        {(['low', 'mid', 'high'] as const).map((k, i) => (
          <i key={k} style={{ background: i <= ['low', 'mid', 'high'].indexOf(lv) ? LOAD_COLOR[lv] : undefined }} />
        ))}
      </span>
      <b style={{ color: LOAD_COLOR[lv] }}>{text}</b>
    </div>
  )
}

export function SendPanel() {
  const st = useApp.getState()
  const form = useApp((s) => s.form)
  const log = useApp((s) => s.log)
  const prefs = useApp((s) => s.prefs)
  const net = useApp((s) => s.net)
  const steps = useMemo(() => flatSteps(log.trip), [log.trip])
  const shown = steps.slice(0, log.shown)
  const listRef = useRef<HTMLOListElement>(null)
  const [sel, setSel] = useState<number | null>(null)

  useEffect(() => {
    setSel(null)
  }, [log.trip])
  useEffect(() => {
    const el = listRef.current?.lastElementChild as HTMLElement | null
    if (el && log.running) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [log.shown, log.running])

  const send = () => {
    st.setFocus(null)
    const t = sendMain(form.src, form.dst, form.kind)
    if (!t.ok && t.fail?.device) st.setFocus({ device: t.fail.device, link: t.fail.link })
    // Tanpa mode ikuti, kamera membingkai asal dan tujuan sekaligus.
    if (!useApp.getState().prefs.followPacket) cmd({ type: 'look', ids: [form.src, form.dst] })
    else cmd({ type: 'stopFollow' })
  }
  const trip = log.trip
  const done = trip && !log.running
  const selStep = sel !== null ? shown[sel] : null
  const prevHdr = sel !== null ? shown.slice(0, sel).reverse().find((s) => s.hdr)?.hdr : null

  return (
    <Sheet side="left" label="Kirim paket" title="Kirim paket" icon={<IconSend size={20} />} onClose={() => st.set({ panel: null })}>
      <div className="form two">
        <DeviceSelect label="Dari" value={form.src} onChange={(v) => st.setForm({ src: v })} exclude={form.dst} />
        <button className="icon-btn swap" aria-label="Tukar asal dan tujuan" title="Tukar asal dan tujuan" onClick={() => st.setForm({ src: form.dst, dst: form.src })}>
          <IconSwap size={18} />
        </button>
        <DeviceSelect label="Ke" value={form.dst} onChange={(v) => st.setForm({ dst: v })} exclude={form.src} />
      </div>
      <div className="kinds" role="radiogroup" aria-label="Jenis paket">
        {KINDS.map((k) => (
          <button
            key={k.k}
            role="radio"
            aria-checked={form.kind === k.k}
            className={`kind${form.kind === k.k ? ' on' : ''}`}
            style={{ '--kc': PACKET_COLOR[k.k] } as React.CSSProperties}
            onClick={() => st.setForm({ kind: k.k })}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={k.ico} />
            </svg>
            <span>{k.label}</span>
            <small>{k.sub}</small>
          </button>
        ))}
      </div>
      <div className="actions">
        <button className="btn primary big" onClick={send}>
          <IconSend size={18} /> Kirim paket
        </button>
        <button className="btn" onClick={() => sendBurst(form.src, form.dst, form.kind, 10)}>
          Kirim 10 paket
        </button>
      </div>
      <div className="controls">
        <div className="seg small" role="radiogroup" aria-label="Kecepatan animasi">
          {SPEEDS.map((s) => (
            <button key={s} role="radio" aria-checked={prefs.speed === s} className={prefs.speed === s ? 'on' : ''} onClick={() => st.setPref('speed', s)}>
              {String(s).replace('.', ',')}×
            </button>
          ))}
        </div>
        <button
          className={`btn small${prefs.followPacket ? ' on' : ''}`}
          aria-pressed={prefs.followPacket}
          onClick={() => st.setPref('followPacket', !prefs.followPacket)}
        >
          <IconFollow size={15} /> Ikuti paket
        </button>
        {log.running && (
          <>
            <button className="btn small" onClick={() => setPaused(!log.paused)} aria-label={log.paused ? 'Lanjutkan animasi' : 'Jeda animasi'}>
              {log.paused ? <IconPlay size={15} /> : <IconPause size={15} />} {log.paused ? 'Lanjut' : 'Jeda'}
            </button>
            <button className="btn small danger" onClick={cancelMain}>
              <IconStop size={15} /> Batal
            </button>
          </>
        )}
      </div>

      {log.burst && (
        <section className="result">
          <h3>Hasil 10 paket</h3>
          <p>
            <b className="ok-t">{log.burst.ok} berhasil</b>, <b className={log.burst.fail ? 'bad-t' : 'muted'}>{log.burst.fail} gagal</b>. Warna link menunjukkan bebannya: hijau rendah, kuning sedang, oranye tinggi.
          </p>
          <LoadMeter />
        </section>
      )}

      {trip && !log.burst && (
        <>
          {done && (
            <section className={`result ${trip.ok ? 'ok' : 'bad'}`} role="status">
              <h3>
                {trip.ok ? <IconCheck size={18} /> : <IconAlert size={18} />} {trip.ok ? 'Berhasil' : 'Gagal'}: {KIND_LABEL[trip.kind]} dari {net.devices[trip.src]?.name} ke {net.devices[trip.dst]?.name}
              </h3>
              {trip.ok ? (
                <>
                  <p>
                    Jalur data melewati {trip.path.length} perangkat, yaitu {trip.hops} lompatan (satu lompatan = satu kabel atau Wi-Fi), termasuk {trip.routers.length} router.
                    {' '}Seluruh percakapan ({trip.legs.length} tahap{trip.legs.length > 2 ? ', termasuk DNS dan jabat tangan bila ada' : ', pergi dan pulang'}) memakan {trip.ms < 1 ? 'kurang dari 1 ms' : `sekitar ${Math.round(trip.ms)} ms`} waktu simulasi, bukan hasil pengukuran.
                    {trip.natUsed && ' Paket melewati NAT di Router Utama.'}
                    {trip.usedBackup && ' Paket memakai link cadangan.'}
                  </p>
                  {trip.path.length > 0 && <p className="path">{pathName(net, trip)}</p>}
                </>
              ) : (
                trip.fail && (
                  <>
                    <p>
                      <strong>{trip.fail.title}.</strong> {trip.fail.why}
                    </p>
                    <p className="fix">Cara memperbaiki: {trip.fail.fix}</p>
                    {trip.fail.fixable && (
                      <button
                        className="btn primary"
                        onClick={() => {
                          st.restoreAll()
                          st.setFocus(null)
                          st.toast('Jaringan dikembalikan ke keadaan normal. Coba kirim lagi.', 'ok')
                        }}
                      >
                        Perbaiki otomatis
                      </button>
                    )}
                    {trip.fail.code === 'acl-guest' && (
                      <div className="actions">
                        <button
                          className="btn primary"
                          onClick={() => {
                            st.setForm({ dst: 'internet' })
                            st.setFocus(null)
                            sendMain(trip.src, 'internet', trip.kind)
                            if (!useApp.getState().prefs.followPacket) cmd({ type: 'look', ids: [trip.src, 'internet'] })
                            else cmd({ type: 'stopFollow' })
                          }}
                        >
                          Kirim ke Internet saja
                        </button>
                        <button
                          className="btn"
                          onClick={() => {
                            st.select('r2')
                            window.setTimeout(() => {
                              const el = document.getElementById('aturan-acl')
                              el?.scrollIntoView({ block: 'start' })
                              el?.focus({ preventScroll: true })
                            }, 350)
                          }}
                        >
                          Lihat aturan di Router Inti
                        </button>
                      </div>
                    )}
                  </>
                )
              )}
            </section>
          )}
          {log.running && (
            <section>
              <h3>Header paket sekarang</h3>
              <LiveHeader />
            </section>
          )}
          <section>
            <h3>Langkah demi langkah</h3>
            <p className="muted small">Klik langkah untuk menyorot perangkatnya dan melihat isi header paket di titik itu.</p>
            <ol className="steps" ref={listRef}>
              {shown.map((s, i) => [
                (i === 0 || shown[i - 1].leg !== s.leg) && (
                  <li key={`leg-${s.leg}`} className="leg-sep" aria-hidden={false}>
                    Tahap {s.leg + 1}: {trip.legs[s.leg]?.label}
                  </li>
                ),
                <li key={i} className={`step k-${s.kind}${sel === i ? ' on' : ''}`}>
                  <button
                    onClick={() => {
                      setSel(sel === i ? null : i)
                      st.setFocus(sel === i ? null : { device: s.device, link: s.link })
                    }}
                    aria-expanded={sel === i}
                  >
                    <span className="badge">{STEP_LABEL[s.kind]}</span>
                    <span className="st-title">{s.title}</span>
                    <span className="st-text">{s.text}</span>
                  </button>
                  {sel === i && selStep?.hdr && <HeaderView hdr={selStep.hdr} prev={prevHdr} />}
                </li>,
              ])}
            </ol>
            {log.running && <p className="muted small typing">Paket sedang berjalan…</p>}
          </section>
          <p className="muted small">
            MAC berganti setiap kali paket melewati router, karena router membuat frame baru untuk lompatan berikutnya. Di dalam jaringan lokal IP asal dan tujuan tetap sama. NAT di Router Utama mengganti IP dan port asal privat menjadi IP publik saat keluar ke Internet, lalu mengembalikannya saat balasan masuk.
          </p>
          <button className="btn small" onClick={() => st.set({ tablesOpen: true })}>
            Lihat tabel MAC, ARP, routing, dan NAT
          </button>
        </>
      )}
      {!trip && <p className="muted">Pilih asal, tujuan, dan jenis paket, lalu tekan Kirim paket. Kamu akan melihat paket berjalan dan penjelasan tiap langkahnya.</p>}
    </Sheet>
  )
}
