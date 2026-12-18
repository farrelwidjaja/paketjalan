import { useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../state/store.ts'
import { cmd } from '../lib/bus.ts'
import { openDevice } from '../lib/pick.ts'
import { TYPE_LABEL } from '../lib/colors.ts'
import { hostCfg, isEndHost } from '../sim/engine.ts'
import {
  DeviceIcon,
  IconPlus,
  IconMinus,
  IconHome,
  IconSearch,
  IconList,
  IconSettings,
  IconHelp,
  IconExpand,
  IconShrink,
  IconSend,
  IconAlert,
  IconFlag,
  IconCompass,
  IconQuiz,
  IconBook,
  IconBuild,
  IconClose,
  IconLayers,
} from './icons.tsx'
import { startTour } from './TourAndBuild.tsx'
import type { Device, DeviceType } from '../sim/types.ts'

/* ---------------------------- Pencarian ---------------------------- */

const KEYWORDS: Record<DeviceType, string[]> = {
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

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9.\s]/g, ' ')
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
  fuzzy: boolean
}

export function searchDevices(devices: Device[], q: string, net: Parameters<typeof hostCfg>[0]): Hit[] {
  const nq = norm(q)
  if (!nq) return []
  const toks = nq.split(/\s+/).filter(Boolean)
  const out: Hit[] = []
  devices.forEach((d, order) => {
    const ip = isEndHost(d) && d.type !== 'internet' ? hostCfg(net, d).ip ?? '' : d.ip ?? d.ifaces?.[0]?.ip ?? ''
    const hay = norm(`${d.name} ${TYPE_LABEL[d.type]} ${KEYWORDS[d.type].join(' ')} ${ip}`)
    const words = hay.split(/\s+/)
    if (hay.includes(nq)) {
      const inName = norm(d.name).includes(nq)
      out.push({ d, score: (inName ? 0 : 0.3) + order * 0.001, fuzzy: false })
      return
    }
    let total = 0
    for (const t of toks) {
      let best = Infinity
      for (const w of words) {
        if (w.startsWith(t) || (t.length >= 3 && w.includes(t))) {
          best = 0
          break
        }
        const cut = w.slice(0, Math.max(t.length, 1) + 1)
        const dist = Math.min(dl(t, w), dl(t, cut))
        best = Math.min(best, dist / Math.max(3, t.length))
      }
      total += best
    }
    const avg = total / toks.length
    if (avg <= 0.34) out.push({ d, score: 1 + avg + order * 0.001, fuzzy: true })
  })
  return out.sort((a, b) => a.score - b.score)
}

function Search() {
  const net = useApp((s) => s.net)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const mobile = useApp((s) => s.isMobile)
  const [expanded, setExpanded] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const hits = useMemo(() => searchDevices(Object.values(net.devices), q, net).slice(0, 7), [q, net])
  const go = (d: Device) => {
    openDevice(d.id)
    setOpen(false)
    setQ('')
    inputRef.current?.blur()
    if (mobile) setExpanded(false)
  }
  if (mobile && !expanded)
    return (
      <button
        className="icon-btn"
        aria-label="Cari perangkat"
        title="Cari perangkat"
        onClick={() => {
          setExpanded(true)
          setTimeout(() => inputRef.current?.focus(), 30)
        }}
      >
        <IconSearch size={20} />
      </button>
    )
  const fuzzyTop = hits[0]?.fuzzy
  return (
    <div className={`search${mobile ? ' m' : ''}`}>
      <IconSearch size={18} className="search-ico" />
      <input
        ref={inputRef}
        type="search"
        value={q}
        placeholder="Cari perangkat, misalnya router"
        aria-label="Cari perangkat"
        aria-expanded={open && q.length > 0}
        aria-controls="search-results"
        aria-autocomplete="list"
        role="combobox"
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
          setActive(0)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setActive((a) => Math.min(hits.length - 1, a + 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((a) => Math.max(0, a - 1))
          } else if (e.key === 'Enter' && hits[active]) {
            go(hits[active].d)
          } else if (e.key === 'Escape') {
            setQ('')
            setOpen(false)
            if (mobile) setExpanded(false)
          }
        }}
      />
      {mobile && (
        <button className="icon-btn" aria-label="Tutup pencarian" onClick={() => { setExpanded(false); setQ('') }}>
          <IconClose size={18} />
        </button>
      )}
      {open && q.trim() && (
        <div className="search-pop" id="search-results" role="listbox" aria-label="Hasil pencarian">
          {hits.length === 0 ? (
            <p className="none">
              Tidak ada hasil untuk “{q.trim()}”. Coba nama perangkat, misalnya router, switch, atau server.
            </p>
          ) : (
            <>
              {fuzzyTop && (
                <p className="dym">
                  Maksudmu <button onMouseDown={(e) => e.preventDefault()} onClick={() => go(hits[0].d)}>{hits[0].d.name}</button>?
                </p>
              )}
              {hits.map((h, i) => (
                <button
                  key={h.d.id}
                  role="option"
                  aria-selected={i === active}
                  className={`hit${i === active ? ' on' : ''}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => go(h.d)}
                  onMouseEnter={() => setActive(i)}
                >
                  <DeviceIcon type={h.d.type} size={18} />
                  <span>{h.d.name}</span>
                  <small>{TYPE_LABEL[h.d.type]}</small>
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  )
}

/* ---------------------------- Bilah atas ---------------------------- */

export function TopBar() {
  const st = useApp.getState()
  const mobile = useApp((s) => s.isMobile)
  const [fs, setFs] = useState(false)
  const canFs = typeof document !== 'undefined' && !!document.documentElement.requestFullscreen
  useEffect(() => {
    const f = () => setFs(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', f)
    return () => document.removeEventListener('fullscreenchange', f)
  }, [])
  return (
    <header className="topbar">
      <button
        className="logo"
        onClick={() => {
          st.select(null)
          st.setFocus(null)
          cmd({ type: 'reset' })
        }}
        title="Kembali ke tampilan seluruh jaringan"
        aria-label="PaketJalan, kembali ke tampilan seluruh jaringan"
      >
        <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden>
          <rect width="32" height="32" rx="9" fill="#16161A" />
          <path d="M8 22 L16 10 L24 22" fill="none" stroke="#FF6B1A" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="8" cy="22" r="2.6" fill="#F7F3EC" />
          <circle cx="24" cy="22" r="2.6" fill="#F7F3EC" />
          <circle cx="16" cy="10" r="3" fill="#FF9E45" />
        </svg>
        {!mobile && <span>PaketJalan</span>}
      </button>
      <Search />
      <nav className="top-actions" aria-label="Menu utama">
        <button className="icon-btn" onClick={() => st.set({ listOpen: true })} aria-label="Daftar perangkat" title="Daftar perangkat">
          <IconList size={20} />
        </button>
        <button className="icon-btn" onClick={() => st.set({ settingsOpen: true })} aria-label="Pengaturan tampilan" title="Pengaturan tampilan">
          <IconSettings size={20} />
        </button>
        <button className="icon-btn" onClick={() => st.set({ helpOpen: true })} aria-label="Bantuan" title="Bantuan">
          <IconHelp size={20} />
        </button>
        {canFs && !mobile && (
          <button
            className="icon-btn"
            onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}
            aria-label={fs ? 'Keluar dari layar penuh' : 'Layar penuh'}
            title={fs ? 'Keluar dari layar penuh' : 'Layar penuh'}
          >
            {fs ? <IconShrink size={20} /> : <IconExpand size={20} />}
          </button>
        )}
      </nav>
    </header>
  )
}

/* ---------------------------- Kontrol tampilan ---------------------------- */

function HoldButton({ dir, label, children }: { dir: 1 | -1; label: string; children: React.ReactNode }) {
  const timer = useRef<number | null>(null)
  const held = useRef(false)
  const stop = () => {
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = null
    if (held.current) cmd({ type: 'zoomHold', dir: 0 })
  }
  return (
    <button
      className="ctl"
      aria-label={label}
      title={label}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        held.current = false
        timer.current = window.setTimeout(() => {
          held.current = true
          cmd({ type: 'zoomHold', dir })
        }, 260)
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onClick={() => {
        if (!held.current) cmd({ type: 'zoom', dir })
        held.current = false
      }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  )
}

export function ViewControls({ webgl }: { webgl: boolean }) {
  const st = useApp.getState()
  const mode2d = useApp((s) => s.prefs.mode2d)
  const sel = useApp((s) => s.selected)
  return (
    <div className={`viewctl${sel ? ' shifted' : ''}`} role="toolbar" aria-label="Kontrol tampilan">
      <HoldButton dir={1} label="Perbesar">
        <IconPlus size={22} />
      </HoldButton>
      <HoldButton dir={-1} label="Perkecil">
        <IconMinus size={22} />
      </HoldButton>
      <button
        className="ctl"
        aria-label="Seluruh jaringan"
        title="Seluruh jaringan"
        onClick={() => {
          st.setFocus(null)
          cmd({ type: 'reset' })
        }}
      >
        <IconHome size={21} />
      </button>
      {webgl && (
        <button
          className="ctl txt"
          aria-label={mode2d ? 'Ganti ke tampilan 3D' : 'Ganti ke tampilan 2D'}
          title={mode2d ? 'Ganti ke tampilan 3D' : 'Ganti ke tampilan 2D'}
          onClick={() => st.setPref('mode2d', !mode2d)}
        >
          {mode2d ? '3D' : '2D'}
        </button>
      )}
    </div>
  )
}

/* ---------------------------- Dok alat ---------------------------- */

const TOOLS = [
  { id: 'send', label: 'Kirim paket', short: 'Kirim', Icon: IconSend },
  { id: 'faults', label: 'Mode gangguan', short: 'Gangguan', Icon: IconAlert },
  { id: 'missions', label: 'Misi', short: 'Misi', Icon: IconFlag },
  { id: 'tour', label: 'Tur', short: 'Tur', Icon: IconCompass },
  { id: 'quiz', label: 'Kuis', short: 'Kuis', Icon: IconQuiz },
  { id: 'concepts', label: 'Kartu konsep', short: 'Konsep', Icon: IconBook },
  { id: 'build', label: 'Mode bangun', short: 'Bangun', Icon: IconBuild },
] as const

export function Dock() {
  const panel = useApp((s) => s.panel)
  const st = useApp.getState()
  const missions = useApp((s) => s.missions)
  return (
    <nav className="dock" aria-label="Alat simulasi">
      {TOOLS.map(({ id, label, short, Icon }) => {
        const on = panel === id
        return (
          <button
            key={id}
            className={`dock-btn${on ? ' on' : ''}`}
            aria-pressed={on}
            aria-label={label}
            title={label}
            onClick={() => {
              if (id === 'tour') {
                if (on) {
                  st.setTour({ active: false })
                  st.set({ panel: null })
                  st.setFocus(null)
                } else startTour()
                return
              }
              if (st.tour.active) st.setTour({ active: false })
              if (st.isMobile) st.select(null)
              st.openPanel(id)
            }}
          >
            <Icon size={20} />
            <span>{short}</span>
            {id === 'missions' && missions.active && <i className="pip" aria-hidden />}
          </button>
        )
      })}
    </nav>
  )
}

/* ---------------------------- Lain-lain ---------------------------- */

export function TapChip() {
  const tapped = useApp((s) => s.tapped)
  const net = useApp((s) => s.net)
  const d = tapped ? net.devices[tapped] : null
  if (!d) return null
  return (
    <div className="tapchip" role="status">
      <DeviceIcon type={d.type} size={18} />
      <span>{d.name}</span>
      <button className="btn primary small" onClick={() => openDevice(d.id)}>
        Lihat detail
      </button>
      <button className="icon-btn" aria-label="Batal menyorot" onClick={() => useApp.getState().setTapped(null)}>
        <IconClose size={18} />
      </button>
    </div>
  )
}

export function Toasts() {
  const toasts = useApp((s) => s.toasts)
  return (
    <div className="toasts" aria-live="polite" role="status">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`}>
          <span>{t.text}</span>
          <button className="icon-btn" aria-label="Tutup pemberitahuan" onClick={() => useApp.getState().dropToast(t.id)}>
            <IconClose size={16} />
          </button>
        </div>
      ))}
    </div>
  )
}

export function Tip() {
  const dismissed = useApp((s) => s.prefs.tipDismissed)
  const help = useApp((s) => s.helpOpen)
  const panel = useApp((s) => s.panel)
  const sel = useApp((s) => s.selected)
  if (dismissed || help || panel || sel) return null
  return (
    <div className="tip" role="note">
      <IconLayers size={18} />
      <p>
        Mulai dari <strong>Tur</strong> untuk berkenalan dengan jaringannya, atau klik perangkat mana saja untuk melihat isinya.
      </p>
      <button className="icon-btn" aria-label="Tutup tips" onClick={() => useApp.getState().setPref('tipDismissed', true)}>
        <IconClose size={16} />
      </button>
    </div>
  )
}
