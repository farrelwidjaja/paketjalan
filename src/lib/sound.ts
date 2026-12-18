import { useApp } from '../state/store.ts'

let ctx: AudioContext | null = null

function ac() {
  if (!ctx) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!C) return null
    ctx = new C()
  }
  return ctx
}

function tone(freq: number, dur = 0.08, type: OscillatorType = 'sine', gain = 0.05, delay = 0) {
  if (!useApp.getState().prefs.sound) return
  const a = ac()
  if (!a) return
  const t0 = a.currentTime + delay
  const o = a.createOscillator()
  const g = a.createGain()
  o.type = type
  o.frequency.value = freq
  g.gain.setValueAtTime(0, t0)
  g.gain.linearRampToValueAtTime(gain, t0 + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  o.connect(g).connect(a.destination)
  o.start(t0)
  o.stop(t0 + dur + 0.02)
}

export const sfx = {
  hop: () => tone(880, 0.05, 'sine', 0.025),
  ok: () => {
    tone(660, 0.1, 'triangle', 0.05)
    tone(990, 0.14, 'triangle', 0.05, 0.09)
  },
  fail: () => {
    tone(300, 0.16, 'sawtooth', 0.03)
    tone(200, 0.22, 'sawtooth', 0.03, 0.12)
  },
  click: () => tone(1200, 0.03, 'square', 0.015),
}
