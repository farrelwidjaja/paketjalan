import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useApp, type Quality } from '../state/store.ts'
import { IconClose, DeviceIcon } from './icons.tsx'
import { HELP } from '../data/content.ts'
import { TYPE_ORDER, TYPE_PLURAL, TYPE_LABEL } from '../lib/colors.ts'
import { VLANS } from '../sim/topology.ts'
import { hostCfg, isEndHost, hostVlan } from '../sim/engine.ts'
import { openDevice } from '../lib/pick.ts'
import { deviceIssue } from '../lib/status.ts'
import { NetworkTables } from './Tables.tsx'

function Modal({ title, onClose, children, wide, label }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; label: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>('button, [href], input, select')?.focus()
    return () => prev?.focus?.()
  }, [])
  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={label} ref={ref}>
        <header>
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Tutup" title="Tutup">
            <IconClose size={20} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}

function Toggle({ label, desc, on, set }: { label: string; desc?: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <label className="toggle">
      <span>
        <strong>{label}</strong>
        {desc && <small>{desc}</small>}
      </span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => set(e.target.checked)} aria-checked={on} />
      <i aria-hidden />
    </label>
  )
}

export function SettingsModal({ webgl }: { webgl: boolean }) {
  const st = useApp.getState()
  const prefs = useApp((s) => s.prefs)
  const eff = useApp((s) => s.effQuality)
  const close = () => st.set({ settingsOpen: false })
  const effText = { low: 'rendah', mid: 'sedang', high: 'tinggi' }[eff]
  return (
    <Modal title="Pengaturan tampilan" label="Pengaturan tampilan" onClose={close}>
      <Toggle label="Label perangkat" desc="Nama perangkat di kanvas" on={prefs.labels} set={(v) => st.setPref('labels', v)} />
      <Toggle label="Garis sambungan" desc="Kabel dan Wi-Fi antar-perangkat" on={prefs.links} set={(v) => st.setPref('links', v)} />
      <Toggle label="Lalu lintas latar" desc="Paket kecil yang lalu-lalang seperti di kantor sungguhan" on={prefs.ambient} set={(v) => st.setPref('ambient', v)} />
      <Toggle label="Warna VLAN" desc="Oranye VLAN 10 Staf, hijau VLAN 20 Tamu, ungu VLAN 30 Server, biru es trunk" on={prefs.vlanColors} set={(v) => st.setPref('vlanColors', v)} />
      {webgl && <Toggle label="Tampilan 2D" desc="Peta datar dilihat dari atas, tetap bisa diklik" on={prefs.mode2d} set={(v) => st.setPref('mode2d', v)} />}
      <Toggle
        label="Mode prediksi"
        desc="Saat paket dikirim, paket berhenti di titik penting dan bertanya dulu sebelum jawabannya dibuka. Pilihan ini diingat di browser."
        on={prefs.predict}
        set={(v) => st.setPref('predict', v)}
      />
      <Toggle label="Suara" desc="Bunyi pelan saat paket lewat dan sampai. Mati sejak awal." on={prefs.sound} set={(v) => st.setPref('sound', v)} />
      <Toggle
        label="Kurangi gerakan"
        desc="Kamera langsung pindah tanpa terbang dan animasi hiasan berhenti. Otomatis aktif bila perangkatmu diatur mengurangi gerakan."
        on={prefs.calm}
        set={(v) => st.setPref('calm', v)}
      />
      {webgl && !prefs.mode2d && (
        <fieldset className="quality">
          <legend>Kualitas grafis 3D</legend>
          <div className="seg" role="radiogroup" aria-label="Kualitas grafis">
            {(
              [
                ['auto', 'Otomatis'],
                ['low', 'Rendah'],
                ['mid', 'Sedang'],
                ['high', 'Tinggi'],
              ] as [Quality, string][]
            ).map(([k, l]) => (
              <button key={k} role="radio" aria-checked={prefs.quality === k} className={prefs.quality === k ? 'on' : ''} onClick={() => st.setPref('quality', k)}>
                {l}
              </button>
            ))}
          </div>
          {prefs.quality === 'auto' && <small className="muted">Sekarang: {effText}. Kualitas turun sendiri bila perangkatmu mulai berat.</small>}
        </fieldset>
      )}
      <div className="modal-foot">
        <button
          className="link-btn"
          onClick={() => {
            st.set({ settingsOpen: false, aboutOpen: true })
          }}
        >
          Tentang PaketJalan
        </button>
      </div>
    </Modal>
  )
}

export function HelpModal() {
  const st = useApp.getState()
  // Bantuan otomatis hanya muncul sekali. Setelah ditutup, pilihan ini diingat tanpa perlu dicentang.
  const close = () => {
    if (!st.prefs.hideHelp) st.setPref('hideHelp', true)
    st.set({ helpOpen: false })
  }
  return (
    <Modal title="Cara memakai PaketJalan" label="Bantuan" onClose={close} wide>
      <p>
        PaketJalan adalah simulasi jaringan kantor dua lantai. Kirim paket, lihat jalannya langkah demi langkah, rusak jaringannya, lalu perbaiki lagi.
      </p>
      <dl className="help">
        {HELP.map((h) => (
          <div key={h.k}>
            <dt>{h.k}</dt>
            <dd>{h.v}</dd>
          </div>
        ))}
      </dl>
      <h3>Alat di bagian bawah</h3>
      <ul className="plain">
        <li>
          <strong>Kirim:</strong> pilih asal, tujuan, dan jenis paket, lalu ikuti perjalanannya.
        </li>
        <li>
          <strong>Gangguan:</strong> putus kabel, matikan router, DHCP, atau DNS, lalu pulihkan.
        </li>
        <li>
          <strong>Latihan:</strong> jalur bertingkat berisi misi, tebak langkah, diagnosis gangguan, dan latihan hitung, dengan progres yang tersimpan di browser ini.
        </li>
        <li>
          <strong>Tur:</strong> perkenalan singkat dari Internet sampai Wi-Fi.
        </li>
        <li>
          <strong>Kuis</strong> dan <strong>Konsep:</strong> uji dan pelajari istilah penting.
        </li>
        <li>
          <strong>Bangun:</strong> tambah perangkat dan kabel sendiri.
        </li>
      </ul>
      <p className="muted small">Panduan ini hanya muncul otomatis sekali. Buka lagi kapan saja lewat tombol Bantuan (?) di kanan atas.</p>
      <div className="modal-foot">
        <button className="btn primary" onClick={close}>
          Mulai
        </button>
      </div>
    </Modal>
  )
}

export function AboutModal() {
  const st = useApp.getState()
  return (
    <Modal title="Tentang PaketJalan" label="Tentang PaketJalan" onClose={() => st.set({ aboutOpen: false })}>
      <p>
        PaketJalan adalah <strong>simulasi edukasi</strong> untuk belajar dasar jaringan komputer: IP address, MAC address, VLAN, routing, OSPF, NAT, DHCP, dan DNS.
      </p>
      <p>
        Jaringan, perangkat, dan alamat di sini adalah data contoh. Alamat publik memakai blok khusus dokumentasi (203.0.113.0/24 dan 198.51.100.0/24), dan MAC address memakai awalan alamat lokal sehingga bukan milik pabrikan mana pun.
      </p>
      <p>
        Perilaku jaringan disederhanakan agar mudah diikuti. Misalnya, satu paket mewakili satu percakapan, dan waktu tempuh adalah perkiraan simulasi, bukan hasil pengukuran.
      </p>
      <p>Tidak perlu akun. Progres misi, kuis, dan topologi buatanmu hanya disimpan di browser ini.</p>
    </Modal>
  )
}

export function DeviceListModal() {
  const st = useApp.getState()
  const net = useApp((s) => s.net)
  useApp((s) => s.rev)
  const [by, setBy] = useState<'type' | 'vlan'>('type')
  const devices = Object.values(net.devices)
  const groups =
    by === 'type'
      ? TYPE_ORDER.map((t) => ({ key: t, title: TYPE_PLURAL[t], list: devices.filter((d) => d.type === t) }))
      : [
          ...Object.entries(VLANS).map(([v, x]) => ({
            key: v,
            title: `VLAN ${v} · ${x.name}`,
            color: x.color,
            list: devices.filter((d) => isEndHost(d) && d.type !== 'internet' && hostVlan(net, d) === Number(v)),
          })),
          { key: 'infra', title: 'Infrastruktur (banyak VLAN)', list: devices.filter((d) => !isEndHost(d) || d.type === 'internet') },
        ]
  return (
    <Modal title="Daftar perangkat" label="Daftar perangkat" onClose={() => st.set({ listOpen: false })} wide>
      <div className="seg" role="radiogroup" aria-label="Kelompokkan menurut">
        <button role="radio" aria-checked={by === 'type'} className={by === 'type' ? 'on' : ''} onClick={() => setBy('type')}>
          Per jenis
        </button>
        <button role="radio" aria-checked={by === 'vlan'} className={by === 'vlan' ? 'on' : ''} onClick={() => setBy('vlan')}>
          Per VLAN
        </button>
      </div>
      {groups
        .filter((g) => g.list.length)
        .map((g) => (
          <section key={g.key} className="dlist">
            <h3 style={'color' in g && g.color ? { color: g.color as string } : undefined}>{g.title}</h3>
            <ul>
              {g.list.map((d) => {
                const issue = deviceIssue(net, d)
                const ip = isEndHost(d) && d.type !== 'internet' ? hostCfg(net, d).ip : d.ip ?? d.ifaces?.[0]?.ip
                return (
                  <li key={d.id}>
                    <button
                      aria-label={`Lihat ${d.name}`}
                      onClick={() => {
                        st.set({ listOpen: false })
                        openDevice(d.id)
                      }}
                    >
                      <DeviceIcon type={d.type} size={20} />
                      <span className="nm">
                        {d.name}
                        <small>{TYPE_LABEL[d.type]}</small>
                      </span>
                      <span className="mono small">{ip ?? ''}</span>
                      {issue ? <span className="bad-t small">{issue}</span> : <span className="ok-t small">Normal</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
    </Modal>
  )
}

export function TablesModal() {
  const st = useApp.getState()
  return (
    <Modal title="Tabel jaringan" label="Tabel MAC, ARP, routing, NAT, dan DNS" onClose={() => st.set({ tablesOpen: false })} wide>
      <NetworkTables />
    </Modal>
  )
}
