import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls, Line, PerformanceMonitor, Html, ContactShadows } from '@react-three/drei'
import { EffectComposer, Bloom } from '@react-three/postprocessing'
import * as THREE from 'three'
import type { OrbitControls as OrbitImpl } from 'three-stdlib'
import { useApp } from '../state/store.ts'
import { FLOOR_Y, FLOOR_BOUNDS, BACKUP_OFFSET, sideOf } from '../lib/layout.ts'
import { DeviceModel, MODEL_R } from './Models.tsx'
import { center3 } from '../lib/dims.ts'
import { visibleCenterOffset } from '../lib/occlusion.ts'
import { homeCamera, HOME_TARGET } from '../lib/home3d.ts'
import { projector, pickAt, setProjector, clearProjector } from '../lib/projector.ts'
import { onCmd, reducedMotion } from '../lib/bus.ts'
import { pickDevice } from '../lib/pick.ts'
import { visuals, MAX_VISUALS, player, linkLoadLevel } from '../anim/player.ts'
import { linkStates } from '../lib/status.ts'
import { linkVlan } from '../sim/engine.ts'
import { VLANS } from '../sim/topology.ts'
import { C, LOAD_COLOR } from '../lib/colors.ts'
import type { Device, Net } from '../sim/types.ts'

export function baseOf(d: Device) {
  return new THREE.Vector3(d.x, FLOOR_Y[d.floor] + 0.06, d.z)
}
export function centerOf(d: Device) {
  const c = center3(d)
  return new THREE.Vector3(c.x, c.y, c.z)
}

/* ---------------------------- Lantai ---------------------------- */

function Floors() {
  const b = FLOOR_BOUNDS
  const w = b.maxX - b.minX
  const h = b.maxZ - b.minZ
  const grid = useMemo(() => {
    const pts: number[] = []
    for (let x = Math.ceil(b.minX); x <= b.maxX; x += 2) pts.push(x, 0, b.minZ, x, 0, b.maxZ)
    for (let z = Math.ceil(b.minZ); z <= b.maxZ; z += 2) pts.push(b.minX, 0, z, b.maxX, 0, z)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    return g
  }, [b.minX, b.maxX, b.minZ, b.maxZ])
  return (
    <>
      {(['l1', 'l2'] as const).map((f) => (
        <group key={f} position={[0, FLOOR_Y[f], 0]}>
          <mesh position={[(b.minX + b.maxX) / 2, -0.06, (b.minZ + b.maxZ) / 2]}>
            <boxGeometry args={[w, 0.1, h]} />
            {/* Lantai 2 dibuat seperti kaca gelap agar perangkat lantai 1 tetap terlihat dari atas. */}
            <meshStandardMaterial
              color={f === 'l1' ? '#141317' : '#1A1920'}
              roughness={0.9}
              metalness={0.05}
              transparent={f === 'l2'}
              opacity={f === 'l2' ? 0.38 : 1}
              depthWrite={f === 'l1'}
            />
          </mesh>
          <lineSegments geometry={grid} position={[0, 0.005, 0]}>
            <lineBasicMaterial color="#2A2830" transparent opacity={0.55} />
          </lineSegments>
          <lineSegments position={[(b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2]}>
            <edgesGeometry args={[new THREE.BoxGeometry(w, 0.02, h)]} />
            <lineBasicMaterial color={f === 'l1' ? '#3A2A1E' : '#2E2A33'} />
          </lineSegments>
        </group>
      ))}
    </>
  )
}

/* ---------------------------- Perangkat ---------------------------- */

function DeviceNode({ d, sel, em, vlanColor }: { d: Device; sel: boolean; em: boolean; vlanColor?: string }) {
  const ring = useRef<THREE.Mesh>(null)
  const grp = useRef<THREE.Group>(null)
  useFrame((s) => {
    if (ring.current) {
      const k = 1 + Math.sin(s.clock.elapsedTime * 3) * 0.04
      ring.current.scale.setScalar(k)
    }
    if (grp.current && d.type === 'internet') grp.current.rotation.y = s.clock.elapsedTime * 0.08
  })
  const b = baseOf(d)
  const r = MODEL_R[d.type]
  return (
    <group position={b}>
      <group ref={grp}>
        <DeviceModel d={d} />
      </group>
      {vlanColor && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
          <ringGeometry args={[r * 0.95, r * 1.08, 40]} />
          <meshBasicMaterial color={vlanColor} transparent opacity={0.55} />
        </mesh>
      )}
      {(sel || em) && (
        <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <ringGeometry args={[r * 1.2, r * 1.32, 48]} />
          <meshBasicMaterial color={sel ? C.orange : C.amber} transparent opacity={sel ? 0.95 : 0.6} toneMapped={false} />
        </mesh>
      )}
    </group>
  )
}

function Devices() {
  const net = useApp((s) => s.net)
  useApp((s) => s.rev)
  const selected = useApp((s) => s.selected)
  const hovered = useApp((s) => s.hovered)
  const tapped = useApp((s) => s.tapped)
  const focus = useApp((s) => s.focus)
  const vlanColors = useApp((s) => s.prefs.vlanColors)
  return (
    <>
      {Object.values(net.devices).map((d) => {
        const v = d.type === 'phone' || d.type === 'router' || d.type === 'switch' || d.type === 'internet' ? undefined : d.vlan
        return (
          <DeviceNode
            key={`${d.id}-${d.online}`}
            d={d}
            sel={d.id === selected}
            em={d.id === hovered || d.id === tapped || focus?.device === d.id}
            vlanColor={vlanColors && v && VLANS[v] ? VLANS[v].color : undefined}
          />
        )
      })}
    </>
  )
}

/* ---------------------------- Link ---------------------------- */

function linkPoints(net: Net, a: Device, b: Device, linkId?: string): THREE.Vector3[] {
  const pa = centerOf(a)
  const pb = centerOf(b)
  const l = linkId ? net.links[linkId] : undefined
  // Pakai urutan ujung link yang tetap agar garis cadangan selalu di sisi yang sama.
  if (l && l.a !== a.id && l.a === b.id) return linkPoints(net, b, a, linkId).reverse()
  let pts: THREE.Vector3[]
  if (a.floor !== b.floor && a.floor !== 'net' && b.floor !== 'net') {
    // Kabel antar-lantai: turun naik lewat jalur tegak.
    const mid1 = new THREE.Vector3(pa.x, (pa.y + pb.y) / 2, pa.z)
    const mid2 = new THREE.Vector3(pb.x, (pa.y + pb.y) / 2, pb.z)
    pts = [pa, mid1, mid2, pb]
  } else pts = [pa, pb]
  if (l?.role === 'cadangan') {
    // Link cadangan digambar sejajar di samping link utama, dengan tekukan.
    const s = sideOf(pa.x, pa.z, pb.x, pb.z)
    const o = new THREE.Vector3(s.x * BACKUP_OFFSET, -0.12, s.z * BACKUP_OFFSET)
    if (pts.length === 2) {
      const m1 = new THREE.Vector3().lerpVectors(pa, pb, 0.2).add(o)
      const m2 = new THREE.Vector3().lerpVectors(pa, pb, 0.8).add(o)
      pts = [pa, m1, m2, pb]
    } else pts = [pa, pts[1].clone().add(o), pts[2].clone().add(o), pb]
  }
  return pts
}

/** Titik tengah link cadangan, tempat tanda "Cadangan". */
function midOf(pts: THREE.Vector3[]) {
  return pointOnPolyline(pts, 0.5)
}

function LinkLine({ id, pts, color, dashed, width, faded }: { id: string; pts: THREE.Vector3[]; color: string; dashed: boolean; width: number; faded: boolean }) {
  const ref = useRef<{ material: THREE.Material & { color: THREE.Color } } | null>(null)
  const base = useMemo(() => new THREE.Color(color), [color])
  useFrame(() => {
    const m = ref.current?.material
    if (!m || player.frame % 4 !== 0) return
    const lv = linkLoadLevel(id)
    if (lv === 'none') m.color.copy(base)
    else m.color.set(LOAD_COLOR[lv])
  })
  return (
    <Line
      ref={ref as never}
      points={pts}
      color={color}
      lineWidth={width}
      dashed={dashed}
      dashSize={0.35}
      gapSize={0.28}
      transparent
      opacity={faded ? 0.35 : 0.95}
      toneMapped={false}
    />
  )
}

function Links() {
  const net = useApp((s) => s.net)
  const rev = useApp((s) => s.rev)
  const prefs = useApp((s) => s.prefs)
  const focus = useApp((s) => s.focus)
  const states = useMemo(() => linkStates(net), [net, rev])
  if (!prefs.links) return null
  return (
    <>
      {Object.values(net.links).map((l) => {
        const a = net.devices[l.a]
        const b = net.devices[l.b]
        if (!a || !b) return null
        const s = states[l.id]
        const vl = linkVlan(net, l)
        let color: string = '#3FCB74'
        if (prefs.vlanColors && typeof vl === 'number' && VLANS[vl]) color = VLANS[vl].color
        else if (prefs.vlanColors && vl === 'trunk') color = C.ice
        if (s === 'down' || s === 'storm') color = C.down
        if (s === 'blocked') color = C.warn
        if (s === 'dead') color = '#5A5650'
        const focused = focus?.link === l.id
        const backup = l.role === 'cadangan'
        if (backup && s !== 'down' && s !== 'blocked' && s !== 'storm' && s !== 'dead') color = C.backup
        const pts = linkPoints(net, a, b, l.id)
        return (
          <group key={l.id}>
            <LinkLine
              id={l.id}
              pts={pts}
              color={focused ? C.orange : color}
              dashed={backup || l.medium === 'wifi' || s === 'down' || s === 'blocked'}
              width={focused ? 4 : l.trunk || l.medium === 'wan' ? 2.6 : 1.8}
              faded={s === 'dead'}
            />
            {backup && (
              <Html position={midOf(pts)} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
                <span className="link-tag">Cadangan</span>
              </Html>
            )}
          </group>
        )
      })}
    </>
  )
}

/* ---------------------------- Paket ---------------------------- */

const TRAIL = 5

function Packets() {
  const heads = useRef<THREE.InstancedMesh>(null)
  const trails = useRef<THREE.InstancedMesh>(null)
  const tmp = useMemo(() => new THREE.Object3D(), [])
  const col = useMemo(() => new THREE.Color(), [])
  const dim = useMemo(() => new THREE.Color(), [])
  useFrame(() => {
    const h = heads.current
    const t = trails.current
    if (!h || !t) return
    const net = useApp.getState().net
    let n = 0
    let m = 0
    for (const v of visuals) {
      const a = net.devices[v.from]
      const b = net.devices[v.to]
      if (!a || !b) continue
      const pts = linkPoints(net, a, b, v.link)
      const at = (tt: number) => pointOnPolyline(pts, tt)
      const p = at(v.t)
      col.set(v.color).multiplyScalar(v.main ? 2.2 : 1.4 * v.alpha)
      tmp.position.copy(p)
      tmp.scale.setScalar(0.24 * v.size)
      tmp.updateMatrix()
      h.setMatrixAt(n, tmp.matrix)
      h.setColorAt(n, col)
      n++
      for (let j = 1; j <= TRAIL; j++) {
        const tt = v.t - j * 0.045
        if (tt < 0) break
        tmp.position.copy(at(tt))
        tmp.scale.setScalar(0.17 * v.size * (1 - j / (TRAIL + 1)))
        tmp.updateMatrix()
        t.setMatrixAt(m, tmp.matrix)
        dim.set(v.color).multiplyScalar((v.main ? 1.4 : 0.9) * v.alpha * (1 - j / (TRAIL + 1)))
        t.setColorAt(m, dim)
        m++
      }
    }
    h.count = n
    t.count = m
    h.instanceMatrix.needsUpdate = true
    t.instanceMatrix.needsUpdate = true
    if (h.instanceColor) h.instanceColor.needsUpdate = true
    if (t.instanceColor) t.instanceColor.needsUpdate = true
  })
  return (
    <>
      <instancedMesh ref={heads} args={[undefined, undefined, MAX_VISUALS]} frustumCulled={false}>
        <sphereGeometry args={[1, 16, 12]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={trails} args={[undefined, undefined, MAX_VISUALS * TRAIL]} frustumCulled={false}>
        <sphereGeometry args={[1, 8, 6]} />
        <meshBasicMaterial toneMapped={false} transparent opacity={0.8} />
      </instancedMesh>
    </>
  )
}

function pointOnPolyline(pts: THREE.Vector3[], t: number) {
  if (pts.length === 2) return new THREE.Vector3().lerpVectors(pts[0], pts[1], t)
  const lens: number[] = []
  let total = 0
  for (let i = 1; i < pts.length; i++) {
    const l = pts[i].distanceTo(pts[i - 1])
    lens.push(l)
    total += l
  }
  let d = t * total
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i] || i === lens.length - 1) return new THREE.Vector3().lerpVectors(pts[i], pts[i + 1], lens[i] ? Math.min(1, d / lens[i]) : 0)
    d -= lens[i]
  }
  return pts[pts.length - 1].clone()
}

/* ---------------------------- Kamera ---------------------------- */


function ease(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
}

function CameraRig() {
  const { camera, gl, size } = useThree()
  const ctrl = useRef<OrbitImpl>(null)
  const anim = useRef<null | { p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; s: number; d: number }>(null)
  const follow = useRef<string | null>(null)
  const zoomDir = useRef<0 | 1 | -1>(0)
  const zoomTarget = useRef<number | null>(null)
  const lastFollowPos = useRef<THREE.Vector3 | null>(null)

  /**
   * Geser titik pandang supaya titik `dev` tampil di tengah bagian peta yang
   * tidak tertutup panel atau dok, bukan di tengah layar.
   */
  const panelShift = (dev: THREE.Vector3, dist?: number) => {
    const { dx, dy } = visibleCenterOffset(size.width, size.height)
    if (!dx && !dy) return dev.clone()
    const c = ctrl.current
    const d = dist ?? (c ? camera.position.distanceTo(c.target) : 20)
    const fov = ((camera as THREE.PerspectiveCamera).fov * Math.PI) / 180
    const k = (2 * d * Math.tan(fov / 2)) / size.height
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
    return dev.clone().addScaledVector(right, -dx * k).addScaledVector(up, dy * k)
  }

  // Kamera awal dihitung dari ukuran layar supaya seluruh jaringan selalu muat.
  const homePos = () => {
    const st = useApp.getState()
    return homeCamera(st.net, size.width, size.height, st.isMobile || size.width < 700).pos
  }

  useEffect(() => {
    camera.position.copy(homePos())
    ctrl.current?.target.copy(HOME_TARGET)
    ctrl.current?.update()
    const flyTo = (p1: THREE.Vector3, t1: THREE.Vector3, instant?: boolean) => {
      const c = ctrl.current
      if (!c) return
      if (instant || reducedMotion()) {
        camera.position.copy(p1)
        c.target.copy(t1)
        c.update()
        anim.current = null
        return
      }
      anim.current = { p0: camera.position.clone(), t0: c.target.clone(), p1, t1, s: performance.now(), d: 1000 }
    }
    return onCmd((cm) => {
      const st = useApp.getState()
      const c = ctrl.current
      if (!c) return
      if (cm.type === 'fly') {
        const d = st.net.devices[cm.id]
        if (!d) return
        const dev = centerOf(d)
        const dir = camera.position.clone().sub(c.target).normalize()
        if (dir.y < 0.35) dir.y = 0.35
        dir.normalize()
        const dist = st.isMobile ? 14 : d.type === 'internet' ? 13 : 10.5
        const t1 = panelShift(dev, dist)
        const p1 = t1.clone().addScaledVector(dir, dist)
        follow.current = cm.follow ? cm.id : null
        lastFollowPos.current = dev
        flyTo(p1, t1, cm.instant)
      } else if (cm.type === 'reset') {
        follow.current = null
        flyTo(homePos().clone(), HOME_TARGET.clone(), cm.instant)
      } else if (cm.type === 'zoom') {
        const cur = zoomTarget.current ?? camera.position.distanceTo(c.target)
        zoomTarget.current = THREE.MathUtils.clamp(cur * (cm.dir > 0 ? 0.8 : 1.25), c.minDistance, c.maxDistance)
      } else if (cm.type === 'zoomHold') {
        zoomDir.current = cm.dir
        if (!cm.dir) zoomTarget.current = null
      } else if (cm.type === 'stopFollow') {
        follow.current = null
      } else if (cm.type === 'look') {
        const ps = cm.ids.map((id) => st.net.devices[id]).filter(Boolean).map(centerOf)
        if (!ps.length) return
        const box = new THREE.Box3().setFromPoints(ps)
        const ctr = box.getCenter(new THREE.Vector3())
        const r = Math.max(6, box.getSize(new THREE.Vector3()).length() * 0.8)
        const dir = camera.position.clone().sub(c.target).normalize()
        follow.current = null
        flyTo(ctr.clone().addScaledVector(dir, r + 8), ctr, false)
      }
    })
  }, [])

  // Proyeksi untuk label dan pemilihan perangkat.
  useEffect(() => {
    const v = new THREE.Vector3()
    const projToken = setProjector((id) => {
      const d = useApp.getState().net.devices[id]
      if (!d) return null
      const c = centerOf(d)
      v.copy(c).project(camera)
      const visible = v.z < 1 && v.x > -1.2 && v.x < 1.2 && v.y > -1.2 && v.y < 1.2
      const dist = camera.position.distanceTo(c)
      const fov = ((camera as THREE.PerspectiveCamera).fov * Math.PI) / 180
      const r = (MODEL_R[d.type] * size.height) / (2 * dist * Math.tan(fov / 2))
      return { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height, r, depth: dist, visible }
    })
    return () => clearProjector(projToken)
  }, [camera, size.width, size.height])

  // Klik, ketuk, dan arahkan kursor.
  useEffect(() => {
    const el = gl.domElement
    let down: { x: number; y: number; t: number; type: string; id: string | null } | null = null
    let multi = 0
    let drag: string | null = null
    const plane = new THREE.Plane()
    const ray = new THREE.Raycaster()
    const ndc = new THREE.Vector2()
    const hitPoint = new THREE.Vector3()
    const onDown = (e: PointerEvent) => {
      multi++
      const st = useApp.getState()
      const hit = pickAt(Object.keys(st.net.devices), e.offsetX, e.offsetY, e.pointerType === 'touch' ? 30 : 20)
      down = multi === 1 ? { x: e.offsetX, y: e.offsetY, t: performance.now(), type: e.pointerType, id: hit } : null
      if (multi === 1 && st.panel === 'build' && st.build.mode === 'move' && hit && st.net.devices[hit].type !== 'internet') {
        drag = hit
        if (ctrl.current) ctrl.current.enabled = false
        el.setPointerCapture(e.pointerId)
        const d = st.net.devices[hit]
        plane.set(new THREE.Vector3(0, 1, 0), -(FLOOR_Y[d.floor] + 0.06))
      }
    }
    const onMove = (e: PointerEvent) => {
      if (drag) {
        ndc.set((e.offsetX / el.clientWidth) * 2 - 1, -(e.offsetY / el.clientHeight) * 2 + 1)
        ray.setFromCamera(ndc, camera)
        if (ray.ray.intersectPlane(plane, hitPoint)) {
          const st = useApp.getState()
          const d = st.net.devices[drag]
          d.x = THREE.MathUtils.clamp(Math.round(hitPoint.x * 4) / 4, FLOOR_BOUNDS.minX, FLOOR_BOUNDS.maxX)
          d.z = THREE.MathUtils.clamp(Math.round(hitPoint.z * 4) / 4, FLOOR_BOUNDS.minZ, FLOOR_BOUNDS.maxZ)
          st.bump()
        }
        return
      }
      if (e.pointerType === 'mouse' && !e.buttons) {
        const st = useApp.getState()
        const hit = pickAt(Object.keys(st.net.devices), e.offsetX, e.offsetY, 18)
        if (hit !== st.hovered) st.setHovered(hit)
        el.style.cursor = hit ? 'pointer' : 'grab'
      }
    }
    const onUp = (e: PointerEvent) => {
      multi = Math.max(0, multi - 1)
      if (drag) {
        const st = useApp.getState()
        const d = st.net.devices[drag]
        const b = st.base.devices[drag]
        if (b) {
          b.x = d.x
          b.z = d.z
          st.mutate(() => {}, { base: true })
        }
        drag = null
        if (ctrl.current) ctrl.current.enabled = true
        down = null
        return
      }
      if (!down) return
      const moved = Math.hypot(e.offsetX - down.x, e.offsetY - down.y) > 6
      if (!moved && performance.now() - down.t < 700) pickDevice(down.id, down.type)
      down = null
    }
    const onLeave = () => useApp.getState().hovered && useApp.getState().setHovered(null)
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
    el.addEventListener('pointerleave', onLeave)
    return () => {
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
      el.removeEventListener('pointerleave', onLeave)
    }
  }, [gl, camera])

  useFrame((_, dt) => {
    const c = ctrl.current
    if (!c) return
    const st = useApp.getState()
    if (anim.current) {
      const a = anim.current
      const k = Math.min(1, (performance.now() - a.s) / a.d)
      const e = ease(k)
      camera.position.lerpVectors(a.p0, a.p1, e)
      c.target.lerpVectors(a.t0, a.t1, e)
      if (k >= 1) anim.current = null
    } else {
      let goal: THREE.Vector3 | null = null
      if (st.prefs.followPacket && player.main) {
        const v = player.main
        const a = st.net.devices[v.from]
        const b = st.net.devices[v.to]
        if (a && b) goal = panelShift(pointOnPolyline(linkPoints(st.net, a, b, v.link), v.t))
      } else if (follow.current && st.net.devices[follow.current]) {
        goal = panelShift(centerOf(st.net.devices[follow.current]))
      }
      if (goal) {
        const k = 1 - Math.exp(-dt * 5)
        const delta = goal.clone().sub(c.target).multiplyScalar(k)
        c.target.add(delta)
        camera.position.add(delta)
      }
    }
    if (zoomDir.current) {
      const cur = camera.position.distanceTo(c.target)
      zoomTarget.current = THREE.MathUtils.clamp(cur * Math.exp(-zoomDir.current * dt * 1.6), c.minDistance, c.maxDistance)
    }
    if (zoomTarget.current !== null) {
      const cur = camera.position.distanceTo(c.target)
      const k = 1 - Math.exp(-dt * 8)
      const next = cur + (zoomTarget.current - cur) * k
      const dir = camera.position.clone().sub(c.target).normalize()
      camera.position.copy(c.target).addScaledVector(dir, next)
      if (Math.abs(next - zoomTarget.current) < 0.02 && !zoomDir.current) zoomTarget.current = null
    }
    c.update()
    projector.version++
  })

  return (
    <OrbitControls
      ref={ctrl as never}
      makeDefault
      enableDamping
      dampingFactor={0.09}
      minDistance={5}
      maxDistance={110}
      maxPolarAngle={Math.PI * 0.47}
      rotateSpeed={0.7}
      zoomSpeed={0.8}
      panSpeed={0.8}
      screenSpacePanning
      mouseButtons={{ LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
      touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
      onStart={() => {
        anim.current = null
      }}
    />
  )
}

/* ---------------------------- Kualitas ---------------------------- */

function Quality() {
  const q = useApp((s) => s.prefs.quality)
  const set = useApp((s) => s.set)
  if (q !== 'auto') return null
  return (
    <PerformanceMonitor
      bounds={() => [40, 58]}
      flipflops={3}
      onDecline={() => {
        const cur = useApp.getState().effQuality
        set({ effQuality: cur === 'high' ? 'mid' : 'low' })
      }}
      onIncline={() => {
        const cur = useApp.getState().effQuality
        set({ effQuality: cur === 'low' ? 'mid' : 'high' })
      }}
    />
  )
}

export default function Scene3D() {
  const q = useApp((s) => s.prefs.quality)
  const eff = useApp((s) => s.effQuality)
  // Bayangan kontak dihitung sekali dan dihitung ulang saat topologi berubah.
  const rev = useApp((s) => s.rev)
  const level = q === 'auto' ? eff : q
  const dpr: [number, number] = level === 'low' ? [1, 1] : level === 'mid' ? [1, 1.5] : [1, 2]
  return (
    <Canvas
      className="view3d"
      dpr={dpr}
      camera={{ fov: 42, near: 0.5, far: 400, position: [13, 24, 31] }}
      gl={{ antialias: level !== 'low', powerPreference: 'high-performance' }}
      onCreated={({ gl }) => {
        gl.setClearColor('#0A0A0B')
        gl.domElement.setAttribute('aria-label', 'Peta jaringan tiga dimensi')
        gl.domElement.setAttribute('role', 'img')
      }}
    >
      <Quality />
      <fog attach="fog" args={['#0A0A0B', 60, 150]} />
      <hemisphereLight args={['#F7F3EC', '#1A1310', 0.7]} />
      <ambientLight intensity={0.3} />
      {/* Cahaya utama, cahaya isi, dan cahaya tepi dari belakang agar siluet perangkat terbaca. */}
      <directionalLight position={[12, 30, 18]} intensity={1.7} color="#FFF4E6" />
      <directionalLight position={[-20, 12, -10]} intensity={0.45} color="#8FB8D9" />
      <directionalLight position={[-6, 10, -30]} intensity={1.1} color="#FF9E45" />
      <directionalLight position={[22, 8, -24]} intensity={0.6} color="#BFD9F0" />
      <Floors />
      {level !== 'low' &&
        (['l1', 'l2'] as const).map((f) => (
          <ContactShadows
            key={`${f}-${rev}`}
            position={[(FLOOR_BOUNDS.minX + FLOOR_BOUNDS.maxX) / 2, FLOOR_Y[f] + 0.02, (FLOOR_BOUNDS.minZ + FLOOR_BOUNDS.maxZ) / 2]}
            scale={[FLOOR_BOUNDS.maxX - FLOOR_BOUNDS.minX, FLOOR_BOUNDS.maxZ - FLOOR_BOUNDS.minZ]}
            resolution={level === 'high' ? 512 : 256}
            opacity={f === 'l1' ? 0.55 : 0.4}
            blur={2.2}
            far={2.5}
            frames={1}
          />
        ))}
      <Devices />
      <Links />
      <Packets />
      <CameraRig />
      {level !== 'low' && (
        <EffectComposer multisampling={level === 'high' ? 4 : 0}>
          <Bloom mipmapBlur intensity={level === 'high' ? 0.7 : 0.5} luminanceThreshold={1} luminanceSmoothing={0.15} />
        </EffectComposer>
      )}
    </Canvas>
  )
}
