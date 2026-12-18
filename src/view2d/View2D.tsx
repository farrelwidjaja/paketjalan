import { useEffect, useRef } from 'react'
import { useApp } from '../state/store.ts'
import { pos2, FLOOR2D_OFFSET, FLOOR_BOUNDS } from '../lib/layout.ts'
import { projector, pickAt } from '../lib/projector.ts'
import { onCmd, reducedMotion } from '../lib/bus.ts'
import { pickDevice } from '../lib/pick.ts'
import { visibleCenterOffset } from '../lib/occlusion.ts'
import { visuals, MAX_VISUALS, player, linkLoadLevel } from '../anim/player.ts'
import { DEVICE_COLOR, LOAD_COLOR, C } from '../lib/colors.ts'
import { DEVICE_PATHS } from '../ui/icons.tsx'
import { linkStates, deviceIssue } from '../lib/status.ts'
import { linkVlan } from '../sim/engine.ts'
import { VLANS } from '../sim/topology.ts'
import type { Device, Net } from '../sim/types.ts'

const R_MAJOR = 1.05
const R_MINOR = 0.82
const MAJOR = new Set(['internet', 'router', 'switch', 'server', 'ap'])
const TRAIL = 4

export function devR(d: Device) {
  return MAJOR.has(d.type) ? R_MAJOR : R_MINOR
}

interface VB {
  cx: number
  cy: number
  w: number
}

function fitAll(net: Net, W: number, H: number, mobile: boolean): VB {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const d of Object.values(net.devices)) {
    const p = pos2(d)
    minX = Math.min(minX, p.x)
    maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y)
    maxY = Math.max(maxY, p.y)
  }
  minX -= 2.5
  maxX += 2.5
  minY -= 2.5
  maxY += 3
  // Sisakan ruang untuk bilah atas dan bawah.
  const usableH = H - (mobile ? 150 : 140)
  const w = Math.max(maxX - minX, ((maxY - minY) * W) / Math.max(200, usableH))
  const cy = (minY + maxY) / 2 + ((mobile ? 20 : 10) / H) * ((w * H) / W)
  return { cx: (minX + maxX) / 2, cy, w }
}

/** Pusat viewBox supaya titik p tampil di tengah area yang tidak tertutup panel. */
function centerOn(p: { x: number; y: number }, w: number, W: number, H: number) {
  const { dx, dy } = visibleCenterOffset(W, H)
  const k = w / W
  return { cx: p.x - dx * k, cy: p.y - dy * k }
}

export function View2D() {
  const net = useApp((s) => s.net)
  useApp((s) => s.rev)
  const prefs = useApp((s) => s.prefs)
  const selected = useApp((s) => s.selected)
  const hovered = useApp((s) => s.hovered)
  const tapped = useApp((s) => s.tapped)
  const focus = useApp((s) => s.focus)
  const svgRef = useRef<SVGSVGElement>(null)
  const pktRef = useRef<SVGGElement>(null)
  const linkRefs = useRef<Record<string, SVGLineElement | null>>({})
  const vb = useRef<VB>({ cx: 0, cy: 0, w: 40 })
  const target = useRef<VB | null>(null)
  const follow = useRef<string | null>(null)
  const zoomHold = useRef<0 | 1 | -1>(0)

  const states = linkStates(net)

  useEffect(() => {
    const svg = svgRef.current!
    const st0 = useApp.getState()
    vb.current = fitAll(st0.net, svg.clientWidth || window.innerWidth, svg.clientHeight || window.innerHeight, st0.isMobile)

    const size = () => ({ W: svg.clientWidth || window.innerWidth, H: svg.clientHeight || window.innerHeight })
    const toScreen = (x: number, y: number) => {
      const { W, H } = size()
      const v = vb.current
      const h = (v.w * H) / W
      return { x: ((x - (v.cx - v.w / 2)) / v.w) * W, y: ((y - (v.cy - h / 2)) / h) * H, k: W / v.w }
    }
    const toMap = (sx: number, sy: number) => {
      const { W, H } = size()
      const v = vb.current
      const h = (v.w * H) / W
      return { x: v.cx - v.w / 2 + (sx / W) * v.w, y: v.cy - h / 2 + (sy / H) * h }
    }
    projector.project = (id) => {
      const d = useApp.getState().net.devices[id]
      if (!d) return null
      const p = pos2(d)
      const s = toScreen(p.x, p.y)
      return { x: s.x, y: s.y, r: devR(d) * s.k, depth: 0, visible: true }
    }

    const clampW = (w: number) => Math.min(70, Math.max(6, w))
    const off = onCmd((c) => {
      const st = useApp.getState()
      const { W, H } = size()
      const instant = c.type !== 'zoom' && ('instant' in c ? c.instant : false)
      const rm = reducedMotion()
      if (c.type === 'fly') {
        const d = st.net.devices[c.id]
        if (!d) return
        const p = pos2(d)
        const w = st.isMobile ? 16 : 24
        const t = { ...centerOn(p, w, W, H), w }
        follow.current = c.follow ? c.id : null
        if (instant || rm) {
          vb.current = t
          target.current = null
        } else target.current = t
      } else if (c.type === 'reset') {
        follow.current = null
        const t = fitAll(st.net, W, H, st.isMobile)
        if (instant || rm) {
          vb.current = t
          target.current = null
        } else target.current = t
      } else if (c.type === 'zoom') {
        const base = target.current ?? vb.current
        target.current = { ...base, w: clampW(base.w * (c.dir > 0 ? 0.8 : 1.25)) }
      } else if (c.type === 'zoomHold') {
        zoomHold.current = c.dir
      } else if (c.type === 'stopFollow') {
        follow.current = null
      } else if (c.type === 'look') {
        const ps = c.ids.map((id) => st.net.devices[id]).filter(Boolean).map(pos2)
        if (!ps.length) return
        const xs = ps.map((p) => p.x)
        const ys = ps.map((p) => p.y)
        const w = clampW(Math.max(st.isMobile ? 16 : 24, Math.max(...xs) - Math.min(...xs) + 8, ((Math.max(...ys) - Math.min(...ys) + 8) * W) / H))
        follow.current = null
        const t = { ...centerOn({ x: (Math.max(...xs) + Math.min(...xs)) / 2, y: (Math.max(...ys) + Math.min(...ys)) / 2 }, w, W, H), w }
        if (rm) vb.current = t
        else target.current = t
      }
    })

    // Interaksi: geser, zoom roda, cubit.
    const pts = new Map<number, { x: number; y: number }>()
    let down: { x: number; y: number; t: number; id: string | null; type: string } | null = null
    let moved = false
    let pinch: { d: number; w: number } | null = null
    let drag: string | null = null

    const onDown = (e: PointerEvent) => {
      svg.setPointerCapture(e.pointerId)
      pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY })
      if (pts.size === 1) {
        const st = useApp.getState()
        const hit = pickAt(Object.keys(st.net.devices), e.offsetX, e.offsetY, e.pointerType === 'touch' ? 30 : 22)
        down = { x: e.offsetX, y: e.offsetY, t: performance.now(), id: hit, type: e.pointerType }
        moved = false
        if (st.panel === 'build' && st.build.mode === 'move' && hit && st.net.devices[hit].type !== 'internet') drag = hit
      } else if (pts.size === 2) {
        const [a, b] = [...pts.values()]
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), w: vb.current.w }
        down = null
      }
    }
    const onMove = (e: PointerEvent) => {
      const prev = pts.get(e.pointerId)
      if (!prev) {
        if (e.pointerType === 'mouse') {
          const st = useApp.getState()
          const hit = pickAt(Object.keys(st.net.devices), e.offsetX, e.offsetY, 20)
          if (hit !== st.hovered) st.setHovered(hit)
          svg.style.cursor = hit ? 'pointer' : 'grab'
        }
        return
      }
      const cur = { x: e.offsetX, y: e.offsetY }
      pts.set(e.pointerId, cur)
      if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()]
        const d = Math.hypot(a.x - b.x, a.y - b.y)
        const mid = toMap((a.x + b.x) / 2, (a.y + b.y) / 2)
        const nw = clampW((pinch.w * pinch.d) / Math.max(10, d))
        const k = nw / vb.current.w
        vb.current = { cx: mid.x + (vb.current.cx - mid.x) * k, cy: mid.y + (vb.current.cy - mid.y) * k, w: nw }
        target.current = null
        return
      }
      if (down && Math.hypot(cur.x - down.x, cur.y - down.y) > 6) moved = true
      if (!moved) return
      if (drag) {
        const m = toMap(cur.x, cur.y)
        const st = useApp.getState()
        const d = st.net.devices[drag]
        const o = FLOOR2D_OFFSET[d.floor]
        d.x = Math.max(FLOOR_BOUNDS.minX, Math.min(FLOOR_BOUNDS.maxX, Math.round((m.x - o.x) * 4) / 4))
        d.z = Math.max(FLOOR_BOUNDS.minZ, Math.min(FLOOR_BOUNDS.maxZ, Math.round((m.y - o.y) * 4) / 4))
        st.bump()
        return
      }
      const a = toMap(prev.x, prev.y)
      const b = toMap(cur.x, cur.y)
      vb.current = { ...vb.current, cx: vb.current.cx - (b.x - a.x), cy: vb.current.cy - (b.y - a.y) }
      target.current = null
      follow.current = null
    }
    const onUp = (e: PointerEvent) => {
      pts.delete(e.pointerId)
      if (pts.size < 2) pinch = null
      if (drag) {
        const id = drag
        drag = null
        const st = useApp.getState()
        const d = st.net.devices[id]
        st.mutate(() => {}, { base: false })
        const b = st.base.devices[id]
        if (b && moved) {
          b.x = d.x
          b.z = d.z
          st.mutate(() => {}, { base: true })
        }
        if (moved) {
          down = null
          return
        }
      }
      if (down && !moved && performance.now() - down.t < 700) {
        if (!down.id) follow.current = null
        pickDevice(down.id, down.type)
      }
      down = null
    }
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const m = toMap(e.offsetX, e.offsetY)
      const nw = clampW(vb.current.w * Math.exp(e.deltaY * 0.0012))
      const k = nw / vb.current.w
      vb.current = { cx: m.x + (vb.current.cx - m.x) * k, cy: m.y + (vb.current.cy - m.y) * k, w: nw }
      target.current = null
    }
    svg.addEventListener('pointerdown', onDown)
    svg.addEventListener('pointermove', onMove)
    svg.addEventListener('pointerup', onUp)
    svg.addEventListener('pointercancel', onUp)
    svg.addEventListener('wheel', onWheel, { passive: false })
    const onLeave = () => useApp.getState().hovered && useApp.getState().setHovered(null)
    svg.addEventListener('pointerleave', onLeave)

    // Lingkaran paket dan jejaknya.
    const g = pktRef.current!
    const ns = 'http://www.w3.org/2000/svg'
    const dots: SVGCircleElement[] = []
    for (let i = 0; i < MAX_VISUALS * (TRAIL + 1); i++) {
      const c = document.createElementNS(ns, 'circle')
      c.setAttribute('r', '0')
      g.appendChild(c)
      dots.push(c)
    }

    let raf = 0
    let last = performance.now()
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const st = useApp.getState()
      if (zoomHold.current) {
        const base = target.current ?? vb.current
        target.current = { ...base, w: clampW(base.w * Math.exp(-zoomHold.current * dt * 1.6)) }
      }
      if (st.prefs.followPacket && player.main) {
        const v = player.main
        const a = st.net.devices[v.from]
        const b = st.net.devices[v.to]
        if (a && b) {
          const pa = pos2(a)
          const pb = pos2(b)
          const base = target.current ?? vb.current
          const { W, H } = size()
          target.current = { ...base, ...centerOn({ x: pa.x + (pb.x - pa.x) * v.t, y: pa.y + (pb.y - pa.y) * v.t }, base.w, W, H) }
        }
      } else if (follow.current && st.net.devices[follow.current]) {
        const p = pos2(st.net.devices[follow.current])
        const base = target.current ?? vb.current
        const { W, H } = size()
        target.current = { ...base, ...centerOn(p, base.w, W, H) }
      }
      if (target.current) {
        const k = 1 - Math.exp(-dt * 6)
        const t = target.current
        const v = vb.current
        vb.current = { cx: v.cx + (t.cx - v.cx) * k, cy: v.cy + (t.cy - v.cy) * k, w: v.w + (t.w - v.w) * k }
        if (Math.abs(t.cx - v.cx) < 0.01 && Math.abs(t.cy - v.cy) < 0.01 && Math.abs(t.w - v.w) < 0.01) target.current = null
      }
      const { W, H } = size()
      const v = vb.current
      const h = (v.w * H) / W
      svg.setAttribute('viewBox', `${v.cx - v.w / 2} ${v.cy - h / 2} ${v.w} ${h}`)
      projector.version++

      // Paket
      let n = 0
      const net = st.net
      for (const vis of visuals) {
        const a = net.devices[vis.from]
        const b = net.devices[vis.to]
        if (!a || !b) continue
        const pa = pos2(a)
        const pb = pos2(b)
        for (let j = 0; j <= TRAIL; j++) {
          const tt = vis.t - j * 0.06
          if (tt < 0) break
          const c = dots[n++]
          if (!c) break
          c.setAttribute('cx', String(pa.x + (pb.x - pa.x) * tt))
          c.setAttribute('cy', String(pa.y + (pb.y - pa.y) * tt))
          c.setAttribute('r', String((j === 0 ? 0.32 : 0.24 - j * 0.04) * vis.size))
          c.setAttribute('fill', vis.color)
          c.setAttribute('opacity', String(vis.alpha * (j === 0 ? 1 : 0.55 - j * 0.1)))
        }
      }
      for (let i = n; i < dots.length; i++) if (dots[i].getAttribute('r') !== '0') dots[i].setAttribute('r', '0')

      // Warna beban link
      if (player.frame % 6 === 0) {
        for (const [id, el] of Object.entries(linkRefs.current)) {
          if (!el) continue
          const lv = linkLoadLevel(id)
          if (lv === 'none') el.removeAttribute('data-load')
          else {
            el.setAttribute('data-load', lv)
            el.style.stroke = LOAD_COLOR[lv]
          }
          if (lv === 'none' && el.style.stroke) el.style.stroke = ''
        }
      }
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      off()
      svg.removeEventListener('pointerdown', onDown)
      svg.removeEventListener('pointermove', onMove)
      svg.removeEventListener('pointerup', onUp)
      svg.removeEventListener('pointercancel', onUp)
      svg.removeEventListener('wheel', onWheel)
      svg.removeEventListener('pointerleave', onLeave)
      g.replaceChildren()
      if (projector.project) projector.project = null
    }
  }, [])

  const devices = Object.values(net.devices)
  const links = Object.values(net.links)
  const fx = FLOOR_BOUNDS

  return (
    <svg ref={svgRef} className="view2d" role="img" aria-label="Peta jaringan dua dimensi">
      <defs>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="0.18" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {(['l2', 'l1'] as const).map((f) => {
        const o = FLOOR2D_OFFSET[f]
        return (
          <g key={f} className="floor2d">
            <rect x={fx.minX + o.x} y={fx.minZ + o.y} width={fx.maxX - fx.minX} height={fx.maxZ - fx.minZ} rx={0.8} />
            <text x={fx.minX + o.x + 0.6} y={fx.minZ + o.y + 1.1} className="floor-name">
              {f === 'l1' ? 'LANTAI 1' : 'LANTAI 2'}
            </text>
          </g>
        )
      })}
      {prefs.links && (
        <g className="links2d">
          {links.map((l) => {
            const a = net.devices[l.a]
            const b = net.devices[l.b]
            if (!a || !b) return null
            const pa = pos2(a)
            const pb = pos2(b)
            const s = states[l.id]
            const vl = linkVlan(net, l)
            let color: string = C.up
            if (prefs.vlanColors && typeof vl === 'number' && VLANS[vl]) color = VLANS[vl].color
            else if (prefs.vlanColors && vl === 'trunk') color = C.ice
            if (s === 'down') color = C.down
            if (s === 'dead') color = '#5A5650'
            if (s === 'blocked') color = C.warn
            if (s === 'storm') color = C.down
            const focused = focus?.link === l.id
            return (
              <line
                key={l.id}
                ref={(el) => {
                  linkRefs.current[l.id] = el
                }}
                x1={pa.x}
                y1={pa.y}
                x2={pb.x}
                y2={pb.y}
                className={`lk m-${l.medium} s-${s}${focused ? ' focus' : ''}`}
                stroke={color}
                strokeDasharray={l.medium === 'wifi' ? '0.35 0.3' : s === 'down' ? '0.6 0.4' : s === 'blocked' ? '0.25 0.35' : undefined}
              />
            )
          })}
        </g>
      )}
      <g className="devs2d">
        {devices.map((d) => {
          const p = pos2(d)
          const r = devR(d)
          const issue = deviceIssue(net, d)
          const sel = d.id === selected
          const em = d.id === hovered || d.id === tapped || focus?.device === d.id
          const col = d.online ? DEVICE_COLOR[d.type] : '#6B6560'
          const vlan = d.type === 'phone' ? undefined : d.vlan
          return (
            <g key={d.id} transform={`translate(${p.x} ${p.y})`} className={`dev2d${sel ? ' sel' : ''}${em ? ' em' : ''}${d.online ? '' : ' off'}`}>
              {(sel || em) && <circle r={r + 0.38} className="ring" />}
              <circle r={r} className="disc" stroke={col} />
              {prefs.vlanColors && vlan && VLANS[vlan] && d.type !== 'router' && d.type !== 'switch' && (
                <circle r={r + 0.14} fill="none" stroke={VLANS[vlan].color} strokeWidth={0.07} opacity={0.75} />
              )}
              <g transform={`translate(${-r * 0.62} ${-r * 0.62}) scale(${(r * 1.24) / 24})`}>
                <path d={DEVICE_PATHS[d.type]} fill="none" stroke={col} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
              </g>
              {issue && (
                <g transform={`translate(${r * 0.72} ${-r * 0.72})`}>
                  <circle r={0.34} fill={d.online ? C.warn : C.down} />
                  <text y={0.15} textAnchor="middle" className="warn-mark">
                    !
                  </text>
                </g>
              )}
            </g>
          )
        })}
      </g>
      <g ref={pktRef} className="pkts2d" filter="url(#glow)" />
    </svg>
  )
}
