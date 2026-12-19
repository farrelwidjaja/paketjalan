import { useEffect, useRef } from 'react'
import { useApp } from '../state/store.ts'
import { projector, type Proj } from '../lib/projector.ts'
import { layoutLabels, typePrio, type LabelIn, type Box } from '../lib/labelLayout.ts'
import { deviceIssue } from '../lib/status.ts'
import { hostCfg, isEndHost } from '../sim/engine.ts'
import { openDevice, pickDevice } from '../lib/pick.ts'
import { IconAlert } from './icons.tsx'
import type { Device } from '../sim/types.ts'

interface LState {
  cand: number
  w: number
  h: number
}

function subline(d: Device, net: ReturnType<typeof useApp.getState>['net']) {
  if (d.type === 'internet') return 'Jaringan luar'
  if (d.type === 'router') return d.ifaces?.[0]?.ip ?? ''
  if (isEndHost(d)) return hostCfg(net, d).ip ?? 'Tanpa IP'
  return d.ip ?? ''
}

/**
 * Label perangkat di atas kanvas. Setiap perangkat yang tampak di layar selalu
 * berlabel; tata letaknya dihitung oleh layoutLabels() agar tidak bertumpuk.
 */
export function Labels() {
  const net = useApp((s) => s.net)
  const hideIssues = useApp((s) => !!s.practice.hideIssues)
  useApp((s) => s.rev)
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})
  const lines = useRef<Record<string, SVGLineElement | null>>({})
  const state = useRef<Record<string, LState>>({})
  const devices = Object.values(net.devices)

  useEffect(() => {
    let raf = 0
    let frame = 0
    let covers: Box[] = []
    let chrome: Box[] = []
    // Panel, dok, dan kontrol tampilan menutupi peta; label tidak boleh di bawahnya.
    // Nama lantai juga dihindari agar hurufnya tidak mengintip di balik label.
    const measure = () => {
      const box = (el: Element) => {
        const r = el.getBoundingClientRect()
        return { x: r.left, y: r.top, w: r.width, h: r.height }
      }
      covers = Array.from(document.querySelectorAll('.sheet, .modal-back')).map(box).filter((b) => b.w > 0 && b.h > 0)
      chrome = Array.from(document.querySelectorAll('.viewctl, .dock, .tapchip, .tip, .follow-chip, .link-tag2d, .link-tag, .floor-name')).map(box).filter((b) => b.w > 0 && b.h > 0)
    }
    const inside = (b: Box, x: number, y: number) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h
    const hideAll = () => {
      for (const id of Object.keys(refs.current)) hide(id)
    }
    const loop = () => {
      raf = requestAnimationFrame(loop)
      const proj = projector.project
      // Tanpa proyeksi (misalnya saat berganti 2D/3D), label disembunyikan
      // agar tidak tertinggal di posisi lama.
      if (!proj) {
        hideAll()
        return
      }
      if (frame++ % 10 === 0) measure()
      const st = useApp.getState()
      const W = window.innerWidth
      const H = window.innerHeight
      const ids = Object.keys(st.net.devices)
      const P: Record<string, Proj | null> = {}
      for (const id of ids) P[id] = proj(id)
      const focusId = st.focus?.device
      const emphOf = (id: string) => id === st.selected || id === st.hovered || id === st.tapped || id === focusId
      const items: LabelIn[] = []
      for (const id of ids) {
        const p = P[id]
        const el = refs.current[id]
        // Perangkat yang tertutup panel tidak terlihat, jadi labelnya juga tidak.
        if (!p || !p.visible || !el || covers.some((b) => inside(b, p.x, p.y))) {
          hide(id)
          continue
        }
        const emph = emphOf(id)
        if (!st.prefs.labels && !emph) {
          hide(id)
          continue
        }
        const s = (state.current[id] ||= { cand: -1, w: 0, h: 0 })
        const text = el.textContent ?? ''
        if (!s.w || el.dataset.m !== text) {
          s.w = el.offsetWidth
          s.h = el.offsetHeight
          el.dataset.m = text
        }
        // Yang dipilih atau disorot dipasang paling dulu, lalu menurut tipe.
        const prio = (id === st.selected ? -3 : emph ? -2 : 0) + typePrio(st.net.devices[id].type)
        items.push({ id, x: p.x, y: p.y, r: p.r, w: s.w, h: s.h, prio, depth: p.depth, prev: s.cand })
      }
      const top = st.isMobile ? 58 : 62
      const out = layoutLabels(items, { x: 4, y: top, w: W - 8, h: H - top - 4 }, [...covers, ...chrome], { x: 0, y: 0, w: W, h: H })
      const shown = new Set<string>()
      for (const o of out) {
        const el = refs.current[o.id]
        const s = state.current[o.id]
        if (!el || !s) continue
        shown.add(o.id)
        s.cand = o.cand
        el.style.transform = `translate3d(${o.x}px, ${o.y}px, 0)`
        el.style.visibility = 'visible'
        el.style.opacity = '1'
        el.classList.toggle('emph', emphOf(o.id))
        // Di 3D: perangkat di belakang perangkat lain tetap berlabel, tapi lebih redup.
        const p = P[o.id]!
        let behind = false
        if (p.depth > 0)
          for (const q of items) {
            if (q.id === o.id) continue
            if (q.depth < p.depth - 0.5 && Math.hypot(q.x - p.x, q.y - p.y) < q.r * 0.75) {
              behind = true
              break
            }
          }
        el.classList.toggle('behind', behind && !emphOf(o.id))
        const ln = lines.current[o.id]
        if (ln) {
          if (o.leader) {
            ln.setAttribute('x1', String(p.x))
            ln.setAttribute('y1', String(p.y))
            ln.setAttribute('x2', String(o.lx))
            ln.setAttribute('y2', String(o.ly))
            ln.style.visibility = 'visible'
          } else ln.style.visibility = 'hidden'
        }
      }
      for (const id of ids) if (!shown.has(id)) hide(id)
    }
    const hide = (id: string) => {
      const el = refs.current[id]
      if (el && el.style.visibility !== 'hidden') {
        el.style.opacity = '0'
        el.style.visibility = 'hidden'
      }
      const ln = lines.current[id]
      if (ln) ln.style.visibility = 'hidden'
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  const selected = useApp((s) => s.selected)
  const hovered = useApp((s) => s.hovered)
  const tapped = useApp((s) => s.tapped)

  return (
    <div className="labels" aria-label="Label perangkat">
      <svg className="leaders" aria-hidden="true">
        {devices.map((d) => (
          <line
            key={d.id}
            ref={(el) => {
              lines.current[d.id] = el
            }}
            style={{ visibility: 'hidden' }}
          />
        ))}
      </svg>
      {devices.map((d) => {
        const issue = hideIssues ? null : deviceIssue(net, d)
        const emph = d.id === selected || d.id === hovered || d.id === tapped
        return (
          <button
            key={d.id}
            ref={(el) => {
              refs.current[d.id] = el
            }}
            className={`label t-${d.type}${issue ? ' bad' : ''}`}
            style={{ visibility: 'hidden', opacity: 0 }}
            aria-label={`Lihat ${d.name}${issue ? `, ${issue}` : ''}`}
            onClick={(e) => {
              e.stopPropagation()
              const st = useApp.getState()
              if (st.panel === 'build' && st.build.mode === 'connect') pickDevice(d.id, 'mouse')
              else openDevice(d.id)
            }}
            onPointerEnter={() => useApp.getState().setHovered(d.id)}
            onPointerLeave={() => useApp.getState().hovered === d.id && useApp.getState().setHovered(null)}
          >
            {issue && <IconAlert size={13} className="warn-ico" />}
            <span className="ln">{d.name}</span>
            {emph && <span className="ls">{issue ?? subline(d, net)}</span>}
          </button>
        )
      })}
    </div>
  )
}
