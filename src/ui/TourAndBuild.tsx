import { useEffect, useRef, useState } from 'react'
import { useApp } from '../state/store.ts'
import { Sheet } from './Sheet.tsx'
import { DeviceIcon, IconPause, IconPlay, IconStop, IconBuild, IconDownload, IconUpload, IconUndo, IconChevron } from './icons.tsx'
import { TOUR } from '../data/content.ts'
import { cmd, reducedMotion } from '../lib/bus.ts'
import { TYPE_LABEL } from '../lib/colors.ts'
import { setConnectHandler } from '../lib/pick.ts'
import { renewLease, linkBetween, isEndHost } from '../sim/engine.ts'
import { FLOOR_BOUNDS } from '../lib/layout.ts'
import type { Device, DeviceType, Floor, Link, Net } from '../sim/types.ts'

const STOP_MS = 9000

/* ---------------------------- Tur ---------------------------- */

export function TourCard() {
  const st = useApp.getState()
  const tour = useApp((s) => s.tour)
  const net = useApp((s) => s.net)
  const [progress, setProgress] = useState(0)
  const elapsed = useRef(0)
  const stop = TOUR[tour.index]

  useEffect(() => {
    if (!tour.active) return
    elapsed.current = 0
    setProgress(0)
    if (stop && useApp.getState().net.devices[stop.id]) {
      st.setFocus({ device: stop.id })
      cmd({ type: 'fly', id: stop.id, follow: false })
    }
  }, [tour.index, tour.active])

  useEffect(() => {
    if (!tour.active) return
    let raf = 0
    let last = performance.now()
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const t = useApp.getState().tour
      if (t.paused) return
      elapsed.current += dt * 1000
      const p = Math.min(1, elapsed.current / STOP_MS)
      setProgress(p)
      if (p >= 1) {
        if (t.index < TOUR.length - 1) useApp.getState().setTour({ index: t.index + 1 })
        else useApp.getState().setTour({ paused: true })
      }
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [tour.active])

  if (!tour.active || !stop) return null
  const end = () => {
    st.setTour({ active: false, paused: false })
    st.set({ panel: null })
    st.setFocus(null)
    if (net.devices[stop.id]) {
      st.select(stop.id)
      cmd({ type: 'fly', id: stop.id, follow: true, instant: reducedMotion() })
    }
  }
  const go = (i: number) => st.setTour({ index: Math.max(0, Math.min(TOUR.length - 1, i)) })
  const d = net.devices[stop.id]
  return (
    <section className="tour" aria-label="Tur jaringan" aria-live="polite">
      <div className="tour-head">
        {d && <DeviceIcon type={d.type} size={20} />}
        <h2>{stop.title}</h2>
        <span className="muted small">
          {tour.index + 1} dari {TOUR.length}
        </span>
      </div>
      <p>{stop.text}</p>
      <div className="tour-bar" aria-hidden>
        <i style={{ width: `${progress * 100}%` }} />
      </div>
      <div className="tour-ctl">
        <button className="icon-btn" onClick={() => go(tour.index - 1)} disabled={tour.index === 0} aria-label="Perhentian sebelumnya" title="Sebelumnya">
          <IconChevron size={20} className="rot90" />
        </button>
        <button
          className="icon-btn"
          onClick={() => st.setTour({ paused: !tour.paused })}
          aria-label={tour.paused ? 'Lanjutkan tur' : 'Jeda tur'}
          title={tour.paused ? 'Lanjutkan' : 'Jeda'}
        >
          {tour.paused ? <IconPlay size={18} /> : <IconPause size={18} />}
        </button>
        <button className="icon-btn" onClick={() => go(tour.index + 1)} disabled={tour.index === TOUR.length - 1} aria-label="Perhentian berikutnya" title="Berikutnya">
          <IconChevron size={20} className="rot-90" />
        </button>
        <div className="dots" role="tablist" aria-label="Lompat ke perhentian">
          {TOUR.map((t, i) => (
            <button key={t.id} role="tab" aria-selected={i === tour.index} className={i === tour.index ? 'on' : ''} onClick={() => go(i)} aria-label={`Lompat ke ${t.title}`} title={t.title} />
          ))}
        </div>
        <button className="btn small" onClick={end}>
          <IconStop size={15} /> Berhenti
        </button>
      </div>
    </section>
  )
}

export function startTour() {
  const st = useApp.getState()
  st.select(null)
  st.set({ panel: 'tour' })
  st.setTour({ active: true, index: 0, paused: false })
}

/* ---------------------------- Mode bangun ---------------------------- */

const PALETTE: DeviceType[] = ['pc', 'laptop', 'phone', 'printer', 'server', 'switch', 'ap']

function randomMac(net: Net) {
  const used = new Set(Object.values(net.devices).map((d) => d.mac.toLowerCase()))
  for (;;) {
    const b = Array.from({ length: 4 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0'))
    const mac = `02:5a:${b.join(':')}`.toUpperCase()
    if (!used.has(mac.toLowerCase())) return mac
  }
}

function freeSpot(net: Net, floor: Floor) {
  const others = Object.values(net.devices).filter((d) => d.floor === floor)
  for (let z = 6; z >= FLOOR_BOUNDS.minZ + 2; z -= 1.5) {
    for (let x = FLOOR_BOUNDS.minX + 2.5; x <= FLOOR_BOUNDS.maxX - 2.5; x += 1.5) {
      if (others.every((o) => Math.hypot(o.x - x, o.z - z) > 2.6)) return { x, z }
    }
  }
  return { x: 0, z: 0 }
}

function freeServerIp(net: Net) {
  const used = new Set(Object.values(net.devices).map((d) => d.ip))
  for (let i = 11; i < 250; i++) if (!used.has(`192.168.30.${i}`)) return `192.168.30.${i}`
  return '192.168.30.250'
}

function makeDevice(net: Net, type: DeviceType, floor: Floor): Device {
  const names = new Set(Object.values(net.devices).map((d) => d.name))
  let n = Object.values(net.devices).filter((d) => d.type === type && d.custom).length + 1
  while (names.has(`${TYPE_LABEL[type]} Baru ${n}`)) n++
  const id = `${type}-${Date.now().toString(36)}`
  const p = freeSpot(net, floor)
  const base: Device = { id, name: `${TYPE_LABEL[type]} Baru ${n}`, type, floor, x: p.x, z: p.z, mac: randomMac(net), online: true, prefix: 24, custom: true }
  if (type === 'pc' || type === 'laptop' || type === 'printer') return { ...base, ipMode: 'dhcp', vlan: 10, services: type === 'printer' ? ['print'] : undefined }
  if (type === 'server') return { ...base, ipMode: 'static', ip: freeServerIp(net), gateway: '192.168.30.1', dns: '192.168.30.10', vlan: 30, services: ['web', 'file'] }
  if (type === 'phone') return { ...base, ipMode: 'dhcp', ssid: 'Kantor' }
  if (type === 'ap') return { ...base, ssids: { Kantor: 10, Tamu: 20 } }
  return base
}

function nextPort(net: Net, dev: string) {
  const used = new Set(Object.values(net.links).flatMap((l) => [l.a === dev ? l.aPort : null, l.b === dev ? l.bPort : null]).filter(Boolean))
  for (let i = 1; i < 48; i++) if (!used.has(`Gi0/${i}`)) return `Gi0/${i}`
  return 'Gi0/48'
}

const isHost = (d: Device) => ['pc', 'laptop', 'printer', 'server'].includes(d.type)

function canConnect(net: Net, a: Device, b: Device): string | null {
  if (a.id === b.id) return 'Pilih perangkat yang berbeda.'
  if (linkBetween(net, a.id, b.id).length) return `${a.name} dan ${b.name} sudah tersambung.`
  const types = [a.type, b.type]
  if (types.includes('router') || types.includes('internet')) return 'Di mode bangun, sambungan baru ke router atau Internet belum didukung. Sambungkan ke switch.'
  const linkCount = (d: Device) => Object.values(net.links).filter((l) => l.a === d.id || l.b === d.id).length
  for (const d of [a, b]) {
    if (isEndHost(d) && linkCount(d) > 0) return `${d.name} sudah punya sambungan. Hapus kabelnya dulu di panel detail.`
  }
  const pair = (x: DeviceType, y: DeviceType) => (a.type === x && b.type === y) || (a.type === y && b.type === x)
  if (types.includes('phone')) return pair('phone', 'ap') ? null : 'HP hanya bisa tersambung lewat Wi-Fi ke Access Point.'
  if (isHost(a) && isHost(b)) return 'Dua perangkat akhir tidak disambung langsung di simulasi ini. Sambungkan keduanya ke switch.'
  if (isHost(a) || isHost(b)) {
    const other = isHost(a) ? b : a
    return other.type === 'switch' ? null : 'Perangkat akhir disambungkan ke switch.'
  }
  if (pair('ap', 'ap')) return 'Dua access point tidak disambung langsung. Sambungkan ke switch.'
  return null
}

function makeLink(net: Net, a: Device, b: Device): Link {
  const id = `L-${a.id}-${b.id}-${Date.now().toString(36)}`
  if (a.type === 'phone' || b.type === 'phone') {
    const ap = a.type === 'ap' ? a : b
    const ph = ap === a ? b : a
    return { id, a: ap.id, b: ph.id, aPort: 'Wi-Fi', bPort: 'wlan0', medium: 'wifi', speed: 300, up: true, trunk: false, custom: true }
  }
  const bridge = (d: Device) => d.type === 'switch' || d.type === 'ap'
  if (bridge(a) && bridge(b)) {
    const sw = a.type === 'switch' ? a : b
    const o = sw === a ? b : a
    return { id, a: sw.id, b: o.id, aPort: nextPort(net, sw.id), bPort: o.type === 'ap' ? 'eth0' : nextPort(net, o.id), medium: o.type === 'switch' ? 'fiber' : 'copper', speed: 1000, up: true, trunk: true, custom: true }
  }
  const sw = a.type === 'switch' ? a : b
  const h = sw === a ? b : a
  return { id, a: sw.id, b: h.id, aPort: nextPort(net, sw.id), bPort: 'eth0', medium: 'copper', speed: 1000, up: true, trunk: false, custom: true }
}

export function BuildPanel() {
  const st = useApp.getState()
  const build = useApp((s) => s.build)
  const net = useApp((s) => s.net)
  const [floor, setFloor] = useState<Floor>('l1')
  const [confirmReset, setConfirmReset] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setConnectHandler((id) => {
      const s = useApp.getState()
      const from = s.build.connectFrom
      if (!from) {
        s.setBuild({ connectFrom: id })
        s.setFocus({ device: id })
        return
      }
      const a = s.net.devices[from]
      const b = s.net.devices[id]
      if (!a || !b) return
      const err = canConnect(s.net, a, b)
      if (err) {
        s.toast(err, 'warn')
        if (from === id) s.setBuild({ connectFrom: null })
        return
      }
      const link = makeLink(s.net, a, b)
      s.mutate((n) => {
        n.links[link.id] = { ...link }
        for (const x of [a, b]) if (n.devices[x.id]?.ipMode === 'dhcp') renewLease(n, x.id)
        for (const x of Object.values(n.devices)) if (x.ssid && x.ipMode === 'dhcp' && (x.id === a.id || x.id === b.id)) renewLease(n, x.id)
      }, { base: true })
      s.setBuild({ connectFrom: null })
      s.setFocus(null)
      s.toast(`${a.name} tersambung ke ${b.name}.`, 'ok')
    })
    return () => setConnectHandler(null)
  }, [])

  useEffect(() => () => useApp.getState().setBuild({ connectFrom: null, mode: 'move' }), [])

  const add = (type: DeviceType) => {
    const d = makeDevice(st.base, type, floor)
    st.mutate((n) => {
      n.devices[d.id] = { ...d, ssids: d.ssids ? { ...d.ssids } : undefined }
    }, { base: true })
    st.setBuild({ mode: 'connect', connectFrom: d.id })
    st.setFocus({ device: d.id })
    cmd({ type: 'fly', id: d.id })
    st.toast(`${d.name} ditambahkan. Sekarang klik switch${type === 'phone' ? ' atau access point' : ''} untuk menyambungkannya.`, 'info')
  }

  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ app: 'PaketJalan', versi: 1, topologi: st.base }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'paketjalan-topologi.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 2000)
  }

  const importJson = async (f: File) => {
    try {
      const raw = JSON.parse(await f.text())
      const n: Net = raw.topologi ?? raw
      if (!n || typeof n !== 'object' || !n.devices || !n.links || !n.services) throw new Error('bentuk')
      for (const l of Object.values(n.links)) if (!n.devices[l.a] || !n.devices[l.b]) throw new Error('link')
      for (const d of Object.values(n.devices)) if (typeof d.x !== 'number' || typeof d.z !== 'number' || !d.type || !d.name) throw new Error('perangkat')
      if (!n.leases) n.leases = {}
      st.replaceBase(n)
      st.toast('Topologi berhasil dimuat.', 'ok')
    } catch {
      st.toast('File itu bukan topologi PaketJalan yang valid.', 'warn')
    }
  }

  const fromDev = build.connectFrom ? net.devices[build.connectFrom] : null

  return (
    <Sheet side="left" label="Mode bangun" title="Mode bangun" icon={<IconBuild size={20} />} onClose={() => st.set({ panel: null })}>
      <p className="muted">Tambah perangkat, geser posisinya, dan sambungkan dengan kabel. Perubahan disimpan otomatis di browser ini.</p>
      <div className="alert info build-limits">
        <strong>Batas mode bangun</strong>
        <ul className="plain">
          <li>PC, laptop, printer, dan server disambung ke switch. HP disambung ke access point lewat Wi-Fi.</li>
          <li>Router baru belum bisa ditambahkan, dan sambungan baru ke router atau Internet belum didukung.</li>
          <li>Perangkat baru memakai VLAN yang sudah ada. Router Inti memberi IP lewat DHCP di VLAN 10 dan 20.</li>
          <li>Kabel antar-switch baru selalu trunk, dan loop yang terbentuk diatur oleh STP seperti biasa.</li>
        </ul>
      </div>
      <div className="seg" role="radiogroup" aria-label="Alat">
        <button role="radio" aria-checked={build.mode === 'move'} className={build.mode === 'move' ? 'on' : ''} onClick={() => st.setBuild({ mode: 'move', connectFrom: null })}>
          Pilih dan geser
        </button>
        <button role="radio" aria-checked={build.mode === 'connect'} className={build.mode === 'connect' ? 'on' : ''} onClick={() => st.setBuild({ mode: 'connect', connectFrom: null })}>
          Sambung kabel
        </button>
      </div>
      <p className="hint-line" role="status">
        {build.mode === 'move'
          ? 'Seret perangkat untuk memindahkannya. Klik perangkat untuk mengubah nama, IP, atau VLAN, atau menghapusnya.'
          : fromDev
            ? `Sekarang klik perangkat yang akan disambungkan ke ${fromDev.name}.`
            : 'Klik perangkat pertama, lalu perangkat kedua untuk memasang kabel.'}
      </p>
      {build.mode === 'connect' && (
        <button
          className="btn small ghost"
          onClick={() => {
            // Melepas alat Sambung kabel sepenuhnya, bukan hanya membatalkan perangkat pertama.
            st.setBuild({ connectFrom: null, mode: 'move' })
            st.setFocus(null)
          }}
        >
          {fromDev ? 'Batal menyambung' : 'Selesai menyambung'}
        </button>
      )}
      <section>
        <h3>Tambah perangkat</h3>
        <label className="field inline">
          <span>Taruh di</span>
          <select value={floor} onChange={(e) => setFloor(e.target.value as Floor)}>
            <option value="l1">Lantai 1</option>
            <option value="l2">Lantai 2</option>
          </select>
        </label>
        <div className="palette">
          {PALETTE.map((t) => (
            <button key={t} className="pal" onClick={() => add(t)} aria-label={`Tambah ${TYPE_LABEL[t]}`}>
              <DeviceIcon type={t} size={22} />
              <span>{TYPE_LABEL[t]}</span>
            </button>
          ))}
        </div>
      </section>
      <section>
        <h3>Simpan dan bagikan</h3>
        <div className="actions">
          <button className="btn" onClick={exportJson}>
            <IconDownload size={16} /> Ekspor JSON
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()}>
            <IconUpload size={16} /> Impor JSON
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) importJson(f)
              e.target.value = ''
            }}
          />
        </div>
        {!confirmReset ? (
          <button className="btn ghost" onClick={() => setConfirmReset(true)}>
            <IconUndo size={16} /> Kembalikan topologi awal
          </button>
        ) : (
          <div className="alert warn" ref={(el) => el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })}>
            <p>Semua perangkat dan kabel buatanmu akan dihapus. Lanjutkan?</p>
            <div className="actions">
              <button
                className="btn danger"
                onClick={() => {
                  st.resetTopology()
                  setConfirmReset(false)
                  cmd({ type: 'reset' })
                  st.toast('Topologi kembali seperti awal.', 'ok')
                }}
              >
                Ya, kembalikan
              </button>
              <button className="btn" onClick={() => setConfirmReset(false)}>
                Batal
              </button>
            </div>
          </div>
        )}
      </section>
    </Sheet>
  )
}
