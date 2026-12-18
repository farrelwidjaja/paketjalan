import { useMemo } from 'react'
import * as THREE from 'three'
import type { Device } from '../sim/types.ts'
import { DEVICE_COLOR } from '../lib/colors.ts'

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
    return { body, shell, glow, matte, screen }
  }, [d.online, d.type])
}

/** Model 3D sederhana untuk tiap jenis perangkat. Titik asal di dasar perangkat. */
export function DeviceModel({ d }: { d: Device }) {
  const m = useMats(d)
  switch (d.type) {
    case 'router':
      return (
        <group>
          <mesh material={m.body} position={[0, 0.2, 0]}>
            <cylinderGeometry args={[0.85, 0.95, 0.4, 32]} />
          </mesh>
          <mesh material={m.glow} position={[0, 0.42, 0]}>
            <torusGeometry args={[0.72, 0.05, 8, 40]} />
          </mesh>
          <mesh material={m.glow} position={[0, 0.42, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.72, 0.05, 8, 40]} />
          </mesh>
          {[-0.45, 0.45].map((x) => (
            <mesh key={x} material={m.shell} position={[x, 0.85, -0.35]} rotation={[0, 0, x > 0 ? -0.15 : 0.15]}>
              <cylinderGeometry args={[0.04, 0.05, 0.9, 8]} />
            </mesh>
          ))}
        </group>
      )
    case 'switch':
      return (
        <group>
          <mesh material={m.body} position={[0, 0.18, 0]}>
            <boxGeometry args={[2.2, 0.36, 0.9]} />
          </mesh>
          <mesh material={m.glow} position={[0, 0.18, 0.455]}>
            <boxGeometry args={[1.9, 0.08, 0.02]} />
          </mesh>
          {[-0.75, -0.45, -0.15, 0.15, 0.45, 0.75].map((x) => (
            <mesh key={x} material={m.shell} position={[x, 0.3, 0.455]}>
              <boxGeometry args={[0.18, 0.08, 0.02]} />
            </mesh>
          ))}
        </group>
      )
    case 'server':
      return (
        <group>
          <mesh material={m.body} position={[0, 1, 0]}>
            <boxGeometry args={[1, 2, 1]} />
          </mesh>
          {[0.5, 1, 1.5].map((y) => (
            <mesh key={y} material={m.glow} position={[0, y, 0.505]}>
              <boxGeometry args={[0.7, 0.05, 0.02]} />
            </mesh>
          ))}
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
      return (
        <group>
          <mesh material={m.shell} position={[0, 0.35, 0]}>
            <cylinderGeometry args={[0.06, 0.06, 0.7, 8]} />
          </mesh>
          <mesh material={m.matte} position={[0, 0.78, 0]}>
            <cylinderGeometry args={[0.65, 0.7, 0.16, 32]} />
          </mesh>
          <mesh material={m.glow} position={[0, 0.87, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.3, 0.04, 8, 32]} />
          </mesh>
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
      return (
        <group>
          {[
            [0, 0.6, 0, 1.0],
            [-0.95, 0.35, 0.1, 0.7],
            [0.95, 0.35, -0.1, 0.75],
            [0.35, 1.15, 0, 0.7],
            [-0.45, 1.0, -0.1, 0.6],
          ].map(([x, y, z, r], i) => (
            <mesh key={i} position={[x, y, z]}>
              <sphereGeometry args={[r, 24, 16]} />
              <meshStandardMaterial color={d.online ? '#AFC0D2' : OFF} roughness={0.85} metalness={0} transparent opacity={0.9} />
            </mesh>
          ))}
        </group>
      )
  }
}

/** Tinggi titik tengah model, dipakai untuk label dan link. */
export const MODEL_H: Record<Device['type'], number> = {
  router: 0.3,
  switch: 0.2,
  server: 1,
  pc: 0.6,
  laptop: 0.35,
  printer: 0.35,
  ap: 0.75,
  phone: 0.45,
  internet: 0.7,
}

export const MODEL_R: Record<Device['type'], number> = {
  router: 1.0,
  switch: 1.15,
  server: 1.0,
  pc: 0.9,
  laptop: 0.75,
  printer: 0.75,
  ap: 0.8,
  phone: 0.5,
  internet: 1.6,
}
