import { useMemo } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { Device } from '../sim/types.ts'
import { DEVICE_COLOR } from '../lib/colors.ts'
import { reducedMotion } from '../lib/bus.ts'

/**
 * Deretan lampu indikator yang berkedip pelan dengan pola berbeda-beda,
 * seperti lampu aktivitas port. Mati saat perangkat mati, diam saat pengguna
 * memilih gerakan dikurangi.
 */
function Leds({ on, pts, color = '#4ADE80', size = [0.07, 0.05, 0.02] }: { on: boolean; pts: [number, number, number][]; color?: string; size?: [number, number, number] }) {
  const mats = useMemo(
    () =>
      pts.map(
        () =>
          new THREE.MeshStandardMaterial({
            color: on ? color : '#2A2826',
            emissive: on ? color : '#000000',
            emissiveIntensity: on ? 1.6 : 0,
            toneMapped: false,
          }),
      ),
    [pts.length, on, color],
  )
  useFrame((s) => {
    if (!on || reducedMotion()) return
    const t = s.clock.elapsedTime
    mats.forEach((m, i) => {
      // Pola semu-acak per lampu supaya tidak berkedip serempak.
      const v = Math.sin(t * (3.1 + i * 1.7) + i * 2.3) + Math.sin(t * (7.3 + i * 0.9))
      m.emissiveIntensity = v > 0.6 ? 2.2 : 0.5
    })
  })
  return (
    <>
      {pts.map((p, i) => (
        <mesh key={i} material={mats[i]} position={p}>
          <boxGeometry args={size} />
        </mesh>
      ))}
    </>
  )
}

const OFF = '#55504A'

function useMats(d: Device) {
  return useMemo(() => {
    const on = d.online
    const accent = on ? DEVICE_COLOR[d.type] : OFF
    const body = new THREE.MeshStandardMaterial({ color: on ? '#26232A' : '#2A2826', roughness: 0.55, metalness: 0.35 })
    const shell = new THREE.MeshStandardMaterial({ color: on ? '#3A3640' : '#33302D', roughness: 0.5, metalness: 0.25 })
    const glow = new THREE.MeshStandardMaterial({
      color: accent,
      emissive: on ? accent : '#000000',
      emissiveIntensity: on ? 1.4 : 0,
      roughness: 0.4,
      toneMapped: !on,
    })
    const matte = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.6, metalness: 0.1 })
    const screen = new THREE.MeshStandardMaterial({
      color: on ? '#1E2933' : '#1A1A1A',
      emissive: on ? '#5C7A8C' : '#000000',
      emissiveIntensity: on ? 0.55 : 0,
      roughness: 0.3,
    })
    const port = new THREE.MeshStandardMaterial({ color: '#0C0C0E', roughness: 0.8, metalness: 0.2 })
    return { body, shell, glow, matte, screen, port }
  }, [d.online, d.type])
}

/** Model 3D sederhana untuk tiap jenis perangkat. Titik asal di dasar perangkat. */
export function DeviceModel({ d }: { d: Device }) {
  const m = useMats(d)
  switch (d.type) {
    case 'router':
      // Router: kotak dengan antena tegak, port di belakang, dan lampu status di depan.
      return (
        <group>
          <mesh material={m.body} position={[0, 0.2, 0]}>
            <boxGeometry args={[1.7, 0.4, 1.05]} />
          </mesh>
          <mesh material={m.shell} position={[0, 0.41, 0]}>
            <boxGeometry args={[1.6, 0.03, 0.95]} />
          </mesh>
          <mesh material={m.glow} position={[0, 0.2, 0.528]}>
            <boxGeometry args={[1.5, 0.035, 0.01]} />
          </mesh>
          <Leds on={d.online} pts={[-0.6, -0.42, -0.24, -0.06].map((x) => [x, 0.3, 0.535] as [number, number, number])} />
          <Leds on={d.online} color="#FF9E45" pts={[[0.6, 0.3, 0.535]]} />
          {[-0.62, 0, 0.62].map((x, i) => (
            <group key={x} position={[x, 0.42, -0.4]} rotation={[i === 1 ? -0.12 : 0, 0, i === 0 ? 0.18 : i === 2 ? -0.18 : 0]}>
              <mesh material={m.shell} position={[0, 0.45, 0]}>
                <cylinderGeometry args={[0.035, 0.05, 0.9, 10]} />
              </mesh>
              <mesh material={m.glow} position={[0, 0.92, 0]}>
                <sphereGeometry args={[0.055, 10, 8]} />
              </mesh>
            </group>
          ))}
          {[-0.5, -0.2, 0.1, 0.4].map((x) => (
            <mesh key={x} material={m.port} position={[x, 0.2, -0.528]}>
              <boxGeometry args={[0.18, 0.12, 0.01]} />
            </mesh>
          ))}
        </group>
      )
    case 'switch':
      // Switch: pipih dan panjang (1U) dengan deretan port dan lampu di atas tiap port.
      return (
        <group>
          <mesh material={m.body} position={[0, 0.18, 0]}>
            <boxGeometry args={[2.3, 0.34, 0.95]} />
          </mesh>
          <mesh material={m.glow} position={[-1.08, 0.18, 0.478]}>
            <boxGeometry args={[0.05, 0.22, 0.01]} />
          </mesh>
          {Array.from({ length: 12 }, (_, i) => -0.9 + i * 0.165).map((x) => (
            <mesh key={x} material={m.port} position={[x, 0.14, 0.478]}>
              <boxGeometry args={[0.12, 0.1, 0.01]} />
            </mesh>
          ))}
          <Leds on={d.online} size={[0.05, 0.03, 0.01]} pts={Array.from({ length: 12 }, (_, i) => [-0.9 + i * 0.165, 0.255, 0.48] as [number, number, number])} />
        </group>
      )
    case 'server':
      // Rak server: rangka tinggi berisi beberapa unit, tiap unit punya lampu dan kisi udara.
      return (
        <group>
          <mesh material={m.shell} position={[0, 1.05, 0]}>
            <boxGeometry args={[1.15, 2.1, 1.05]} />
          </mesh>
          {[0.3, 0.75, 1.2, 1.65].map((y) => (
            <group key={y} position={[0, y, 0.5]}>
              <mesh material={m.body}>
                <boxGeometry args={[0.98, 0.36, 0.08]} />
              </mesh>
              {[-0.3, -0.18, -0.06, 0.06].map((x) => (
                <mesh key={x} material={m.port} position={[x, 0, 0.045]}>
                  <boxGeometry args={[0.07, 0.24, 0.01]} />
                </mesh>
              ))}
              <mesh material={m.glow} position={[0.3, 0.1, 0.045]}>
                <boxGeometry args={[0.22, 0.03, 0.01]} />
              </mesh>
            </group>
          ))}
          <Leds on={d.online} pts={[0.3, 0.75, 1.2, 1.65].map((y) => [0.36, y - 0.08, 0.555] as [number, number, number])} />
        </group>
      )
    case 'pc':
      return (
        <group>
          <mesh material={m.shell} position={[0, 0.25, 0]}>
            <boxGeometry args={[0.12, 0.5, 0.12]} />
          </mesh>
          <mesh material={m.body} position={[0, 0.82, 0]}>
            <boxGeometry args={[1.3, 0.8, 0.08]} />
          </mesh>
          <mesh material={m.screen} position={[0, 0.84, 0.045]}>
            <boxGeometry args={[1.18, 0.66, 0.01]} />
          </mesh>
          <mesh material={m.matte} position={[0, 0.02, 0]}>
            <boxGeometry args={[0.6, 0.04, 0.4]} />
          </mesh>
          <mesh material={m.body} position={[0.95, 0.4, -0.05]}>
            <boxGeometry args={[0.34, 0.8, 0.7]} />
          </mesh>
          <mesh material={m.glow} position={[0.95, 0.65, 0.305]}>
            <boxGeometry args={[0.06, 0.06, 0.02]} />
          </mesh>
        </group>
      )
    case 'laptop':
      return (
        <group>
          <mesh material={m.matte} position={[0, 0.04, 0.1]}>
            <boxGeometry args={[1.2, 0.08, 0.8]} />
          </mesh>
          <group position={[0, 0.08, -0.3]} rotation={[-0.25, 0, 0]}>
            <mesh material={m.body} position={[0, 0.4, 0]}>
              <boxGeometry args={[1.2, 0.8, 0.05]} />
            </mesh>
            <mesh material={m.screen} position={[0, 0.4, 0.03]}>
              <boxGeometry args={[1.08, 0.68, 0.01]} />
            </mesh>
          </group>
        </group>
      )
    case 'printer':
      return (
        <group>
          <mesh material={m.matte} position={[0, 0.3, 0]}>
            <boxGeometry args={[1.2, 0.6, 0.9]} />
          </mesh>
          <mesh material={m.body} position={[0, 0.64, -0.2]}>
            <boxGeometry args={[0.9, 0.08, 0.4]} />
          </mesh>
          <mesh material={m.shell} position={[0, 0.3, 0.5]}>
            <boxGeometry args={[0.8, 0.04, 0.2]} />
          </mesh>
          <mesh material={m.glow} position={[0.45, 0.5, 0.455]}>
            <boxGeometry args={[0.1, 0.06, 0.02]} />
          </mesh>
        </group>
      )
    case 'ap':
      // Access point: piringan di tiang dengan busur sinyal Wi-Fi di atasnya.
      return (
        <group>
          <mesh material={m.shell} position={[0, 0.3, 0]}>
            <cylinderGeometry args={[0.06, 0.08, 0.6, 10]} />
          </mesh>
          <mesh material={m.matte} position={[0, 0.66, 0]}>
            <cylinderGeometry args={[0.6, 0.66, 0.14, 40]} />
          </mesh>
          <Leds on={d.online} color="#8FD3F4" size={[0.12, 0.03, 0.12]} pts={[[0, 0.745, 0]]} />
          {[0.32, 0.5, 0.68].map((r, i) => (
            <mesh key={r} material={m.glow} position={[0, 0.85 + i * 0.05, 0]} rotation={[0, 0, 0]}>
              <torusGeometry args={[r, 0.025, 6, 32, Math.PI * 0.7]} />
            </mesh>
          ))}
        </group>
      )
    case 'phone':
      return (
        <group rotation={[-0.2, 0, 0]}>
          <mesh material={m.body} position={[0, 0.45, 0]}>
            <boxGeometry args={[0.46, 0.9, 0.07]} />
          </mesh>
          <mesh material={m.screen} position={[0, 0.46, 0.04]}>
            <boxGeometry args={[0.38, 0.76, 0.01]} />
          </mesh>
        </group>
      )
    case 'internet':
      // Awan terang di atas dan di luar gedung.
      return (
        <group>
          {(
            [
              [0, 0.75, 0, 1.15],
              [-1.15, 0.45, 0.15, 0.8],
              [1.15, 0.45, -0.1, 0.85],
              [0.4, 1.35, 0, 0.8],
              [-0.55, 1.2, -0.1, 0.7],
              [0.2, 0.35, 0.55, 0.7],
            ] as [number, number, number, number][]
          ).map(([x, y, z, r], i) => (
            <mesh key={i} position={[x, y, z]}>
              <sphereGeometry args={[r, 28, 18]} />
              <meshStandardMaterial
                color={d.online ? '#E6EEF7' : OFF}
                emissive={d.online ? '#9FC3E6' : '#000000'}
                emissiveIntensity={d.online ? 0.55 : 0}
                roughness={0.9}
                metalness={0}
              />
            </mesh>
          ))}
          {d.online && <pointLight position={[0, 0.8, 0]} intensity={6} distance={9} color="#BFD9F0" />}
        </group>
      )
  }
}

export { MODEL_H, MODEL_R } from '../lib/dims.ts'
