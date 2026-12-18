import { useEffect, useRef } from 'react'
import { useApp } from '../state/store.ts'
import { projector } from '../lib/projector.ts'
import { deviceIssue } from '../lib/status.ts'
import { hostCfg, isEndHost } from '../sim/engine.ts'
import { openDevice, pickDevice } from '../lib/pick.ts'
import { IconAlert } from './icons.tsx'
import type { Device } from '../sim/types.ts'

const MAJOR = new Set(['internet', 'router', 'switch', 'server', 'ap'])
const HOLD = 8

interface LState {
  visible: boolean
  cand: number
  conflictFrames: number
  freeFrames: number
  w: number
  h: number
}

function subline(d: Device, net: ReturnType<typeof useApp.getState>['net']) {
  if (d.type === 'internet') return 'Jaringan luar'
  if (d.type === 'router') return d.ifaces?.[0]?.ip ?? ''
  if (isEndHost(d)) return hostCfg(net, d).ip ?? 'Tanpa IP'
  return d.ip ?? ''
}

/** Label perangkat di atas kanvas, dengan aturan agar tidak bertumpuk. */
export function Labels() {
  const net = useApp((s) => s.net)
  useApp((s) => s.rev)
  const refs = useRef<Record<string, HTMLButtonElement | null>>({})
  const state = useRef<Record<string, LState>>({})
  const devices = Object.values(net.devices)

  useEffect(() => {
    let raf = 0
    const loop = () => {
      raf = requestAnimationFrame(loop)
      const proj = projector.project
      if (!proj) return
      const st = useApp.getState()
      const W = window.innerWidth
      const H = window.innerHeight
      const ids = Object.keys(st.net.devices)
      const P: Record<string, ReturnType<NonNullable<typeof proj>>> = {}
      for (const id of ids) P[id] = proj(id)
      const focusId = st.focus?.device
      const prio = (id: string) => {
        if (id === st.selected) return 0
        if (id === st.hovered || id === st.tapped) return 1
        if (id === focusId) return 2
        return MAJOR.has(st.net.devices[id].type) ? 3 : 4
      }
      const order = ids.filter((id) => P[id]).sort((a, b) => prio(a) - prio(b) || (P[a]!.depth - P[b]!.depth))
      const placed: { x: number; y: number; w: number; h: number }[] = []
      const discs = ids.map((id) => ({ id, p: P[id] })).filter((d) => d.p && d.p.visible)
      for (const id of ids) if (!order.includes(id)) hide(id)

      for (const id of order) {
        const el = refs.current[id]
        const p = P[id]!
        if (!el) continue
        const s = (state.current[id] ||= { visible: false, cand: 0, conflictFrames: 0, freeFrames: HOLD, w: 0, h: 0 })
        if (!s.w || el.dataset.m !== el.textContent) {
          s.w = el.offsetWidth
          s.h = el.offsetHeight
          el.dataset.m = el.textContent ?? ''
        }
        const pr = prio(id)
        const mustShow = pr <= 3
        const off = p.x < -p.r || p.x > W + p.r || p.y < 56 - p.r || p.y > H + p.r
        if (!p.visible || (off && pr > 1) || (!st.prefs.labels && pr > 2)) {
          setHidden(id, el, s)
          continue
        }
        // Tertutup perangkat lain yang lebih dekat ke kamera?
        let occluded = false
        for (const d of discs) {
          if (d.id === id || !d.p) continue
          if (d.p.depth < p.depth - 0.5 && Math.hypot(d.p.x - p.x, d.p.y - p.y) < d.p.r * 0.75) {
            occluded = true
            break
          }
        }
        const w = s.w
        const h = s.h
        const r = Math.max(10, p.r)
        const cands = [
          { x: p.x - w / 2, y: p.y + r + 4 },
          { x: p.x - w / 2, y: p.y - r - 4 - h },
          { x: p.x + r + 6, y: p.y - h / 2 },
          { x: p.x - r - 6 - w, y: p.y - h / 2 },
        ]
        const fits = (c: { x: number; y: number }) => {
          if (c.x < 4 || c.y < 60 || c.x + w > W - 4 || c.y + h > H - 4) return false
          for (const q of placed) if (c.x < q.x + q.w + 3 && c.x + w + 3 > q.x && c.y < q.y + q.h + 2 && c.y + h + 2 > q.y) return false
          for (const d of discs) {
            if (d.id === id || !d.p) continue
            const cx = Math.max(c.x, Math.min(d.p.x, c.x + w))
            const cy = Math.max(c.y, Math.min(d.p.y, c.y + h))
            if (Math.hypot(cx - d.p.x, cy - d.p.y) < d.p.r * 0.8) return false
          }
          return true
        }
        let chosen = -1
        if (fits(cands[s.cand])) chosen = s.cand
        else for (let i = 0; i < cands.length; i++) if (fits(cands[i])) { chosen = i; break }
        const conflict = chosen < 0 || (occluded && !mustShow)
        if (conflict) {
          s.conflictFrames++
          s.freeFrames = 0
        } else {
          s.freeFrames++
          s.conflictFrames = 0
        }
        let show: boolean
        if (mustShow) show = true
        else if (s.visible) show = s.conflictFrames < HOLD
        else show = s.freeFrames >= HOLD
        if (!show) {
          setHidden(id, el, s)
          continue
        }
        if (chosen < 0) chosen = s.cand
        s.cand = chosen
        const c = cands[chosen]
        const x = Math.round(Math.min(Math.max(c.x, 4), W - w - 4))
        const y = Math.round(Math.min(Math.max(c.y, 60), H - h - 4))
        placed.push({ x, y, w, h })
        s.visible = true
        el.style.transform = `translate3d(${x}px, ${y}px, 0)`
        el.style.visibility = 'visible'
        el.style.opacity = '1'
        el.classList.toggle('emph', pr <= 2)
      }
    }
    const hide = (id: string) => {
      const el = refs.current[id]
      const s = state.current[id]
      if (el) setHidden(id, el, s)
    }
    const setHidden = (_id: string, el: HTMLButtonElement, s?: LState) => {
      if (s) s.visible = false
      el.style.opacity = '0'
      el.style.visibility = 'hidden'
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  const selected = useApp((s) => s.selected)
  const hovered = useApp((s) => s.hovered)
  const tapped = useApp((s) => s.tapped)

  return (
    <div className="labels" aria-label="Label perangkat">
      {devices.map((d) => {
        const issue = deviceIssue(net, d)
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
