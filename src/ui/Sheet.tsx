import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useApp } from '../state/store.ts'
import { IconClose, IconChevron } from './icons.tsx'

/** Panel samping di desktop, lembar bawah di HP. Judul tetap terlihat saat isi digulir. */
export function Sheet({
  side,
  title,
  icon,
  sub,
  onClose,
  children,
  label,
  accent,
}: {
  side: 'left' | 'right'
  title: ReactNode
  icon?: ReactNode
  sub?: ReactNode
  onClose: () => void
  children: ReactNode
  label: string
  accent?: string
}) {
  const mobile = useApp((s) => s.isMobile)
  const [collapsed, setCollapsed] = useState(false)
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    setCollapsed(false)
  }, [label])
  // Di HP, tinggi lembar bawah dipakai untuk menaruh kontrol kamera tepat di atasnya.
  useEffect(() => {
    const el = ref.current
    if (!mobile || !el) return
    const root = document.documentElement
    const put = () => root.style.setProperty('--sheet-h', `${Math.round(el.getBoundingClientRect().height)}px`)
    put()
    const ro = new ResizeObserver(put)
    ro.observe(el)
    return () => {
      ro.disconnect()
      root.style.removeProperty('--sheet-h')
    }
  }, [mobile])
  return (
    <aside
      ref={ref}
      className={`sheet ${side}${mobile ? ' mobile' : ''}${collapsed ? ' collapsed' : ''}`}
      aria-label={label}
      style={accent ? ({ '--accent': accent } as React.CSSProperties) : undefined}
    >
      <header className="sheet-head">
        {mobile && (
          <button
            className="grab"
            aria-label={collapsed ? 'Buka panel' : 'Kecilkan panel'}
            title={collapsed ? 'Buka panel' : 'Kecilkan panel'}
            onClick={() => setCollapsed((c) => !c)}
          >
            <IconChevron size={18} className={collapsed ? 'flip' : ''} />
          </button>
        )}
        {icon && <span className="sheet-ico">{icon}</span>}
        <div className="sheet-title">
          <h2>{title}</h2>
          {sub && <div className="sheet-sub">{sub}</div>}
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Tutup panel" title="Tutup panel">
          <IconClose size={20} />
        </button>
      </header>
      <div className="sheet-body">{children}</div>
    </aside>
  )
}
