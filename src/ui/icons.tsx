import type { DeviceType } from '../sim/types.ts'

type P = { size?: number; className?: string }

const base = (size = 20) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
})

/** Isi path ikon (dipakai juga di SVG 2D). */
export const DEVICE_PATHS: Record<DeviceType, string> = {
  internet: 'M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.2 9.1 4.5 4.5 0 0 0 7 18z',
  router: 'M3 14h18v5H3zM7 16.5h.01M11 16.5h.01M8 14l-2-6M16 14l2-6M9 9a4 4 0 0 1 6 0',
  switch: 'M2 9h20v6H2zM5.5 12h1M9 12h1M12.5 12h1M16 12h1M19 12h.5',
  server: 'M5 3h14v6H5zM5 9h14v6H5zM5 15h14v6H5zM8 6h.01M8 12h.01M8 18h.01',
  pc: 'M3 4h18v12H3zM9 20h6M12 16v4',
  laptop: 'M5 5h14v10H5zM2 19h20l-2-4H4z',
  printer: 'M7 9V3h10v6M6 18H4v-7h16v7h-2M7 14h10v7H7z',
  ap: 'M12 17.5h.01M8.5 14a5 5 0 0 1 7 0M5.5 11a9 9 0 0 1 13 0M2.5 8a13 13 0 0 1 19 0',
  phone: 'M7 2h10v20H7zM11 18h2',
}

export function DeviceIcon({ type, size = 20, className }: { type: DeviceType } & P) {
  return (
    <svg {...base(size)} className={className}>
      <path d={DEVICE_PATHS[type]} />
    </svg>
  )
}

const mk = (d: string) =>
  function Icon({ size = 20, className }: P) {
    return (
      <svg {...base(size)} className={className}>
        <path d={d} />
      </svg>
    )
  }

export const IconPlus = mk('M12 5v14M5 12h14')
export const IconMinus = mk('M5 12h14')
export const IconHome = mk('M4 10l8-6 8 6v10H4zM10 20v-6h4v6')
export const IconSearch = mk('M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zM20 20l-4-4')
export const IconList = mk('M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01')
export const IconSettings = mk(
  'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
)
export const IconHelp = mk('M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zM9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01')
export const IconExpand = mk('M8 3H3v5M16 3h5v5M21 16v5h-5M3 16v5h5')
export const IconShrink = mk('M3 8h5V3M21 8h-5V3M16 21v-5h5M8 21v-5H3')
export const IconClose = mk('M6 6l12 12M18 6L6 18')
export const IconSend = mk('M22 2L11 13M22 2l-7 20-4-9-9-4z')
export const IconAlert = mk('M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01')
export const IconFlag = mk('M4 22V4M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1')
export const IconPlay = mk('M6 4l14 8-14 8z')
export const IconPause = mk('M7 4h3v16H7zM14 4h3v16h-3z')
export const IconStop = mk('M6 6h12v12H6z')
export const IconQuiz = mk('M9 11l3 3 8-8M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9')
export const IconBook = mk('M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5')
export const IconBuild = mk('M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18v3h3l6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z')
export const IconRoute = mk('M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM6 15V9a4 4 0 0 1 4-4h6M18 9v6a4 4 0 0 1-4 4H8')
export const IconSwap = mk('M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4')
export const IconCheck = mk('M5 12l5 5 9-10')
export const IconInfo = mk('M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zM12 11v6M12 7.5h.01')
export const IconPower = mk('M12 2v10M6.4 6.4a8 8 0 1 0 11.2 0')
export const IconLink = mk('M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7')
export const IconUnlink = mk('M18.8 13.2l1.7-1.7a5 5 0 0 0-7-7l-1.7 1.7M5.2 10.8l-1.7 1.7a5 5 0 0 0 7 7l1.7-1.7M8 2v3M2 8h3M16 22v-3M22 16h-3')
export const IconCompass = mk('M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zM16 8l-2 6-6 2 2-6z')
export const IconUndo = mk('M3 7v6h6M21 17a9 9 0 0 0-15-6.7L3 13')
export const IconChevron = mk('M6 9l6 6 6-6')
export const IconLayers = mk('M12 2l10 5-10 5L2 7zM2 17l10 5 10-5M2 12l10 5 10-5')
export const IconTrash = mk('M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15')
export const IconDownload = mk('M12 3v12M7 10l5 5 5-5M4 21h16')
export const IconUpload = mk('M12 21V9M7 14l5-5 5 5M4 3h16')
export const IconFollow = mk('M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2v3M12 19v3M2 12h3M19 12h3')
export const IconSound = mk('M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14')
