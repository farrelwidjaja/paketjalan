import { useApp } from '../state/store.ts'
import { cmd } from './bus.ts'
import { sfx } from './sound.ts'

/**
 * Klik perangkat. Di layar sentuh, ketukan pertama menyorot,
 * ketukan kedua (atau tombol Lihat detail) membuka panel.
 */
export function pickDevice(id: string | null, pointerType: string) {
  const st = useApp.getState()
  if (st.panel === 'build' && st.build.mode === 'connect' && id) {
    buildConnect(id)
    return
  }
  if (!id) {
    if (st.selected || st.tapped) st.select(null)
    st.setTapped(null)
    cmd({ type: 'stopFollow' })
    return
  }
  if (pointerType === 'touch' && st.tapped !== id && st.selected !== id) {
    st.setTapped(id)
    sfx.click()
    return
  }
  openDevice(id)
}

export function openDevice(id: string) {
  const st = useApp.getState()
  st.select(id)
  sfx.click()
  cmd({ type: 'fly', id, follow: true })
}

let connectHandler: ((id: string) => void) | null = null
export function setConnectHandler(fn: ((id: string) => void) | null) {
  connectHandler = fn
}
function buildConnect(id: string) {
  connectHandler?.(id)
}
