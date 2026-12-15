// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { SVGProps } from 'react'
import type { ActionKind } from '@shared/protocol'

type P = SVGProps<SVGSVGElement> & { sw?: number }

function S({ sw = 1.8, children, ...rest }: P & { children: React.ReactNode }) {
  return (
    <svg
      width="1em"
      height="1em"
      fill="none"
      stroke="currentColor"
      strokeWidth={sw}
      strokeLinecap="round"
      strokeLinejoin="round"
      viewBox="0 0 24 24"
      {...rest}
    >
      {children}
    </svg>
  )
}

export const Plus = (p: P) => (
  <S sw={2} {...p}>
    <path d="M12 5v14M5 12h14" />
  </S>
)
export const Sort = (p: P) => (
  <S sw={2} {...p}>
    <path d="M3 6h11M3 12h7M3 18h4" />
    <path d="M18 5v14M18 19l3-3M18 19l-3-3" />
  </S>
)
export const Grip = (p: P) => (
  <S sw={0} {...p}>
    <circle cx="9" cy="6" r="1.3" fill="currentColor" />
    <circle cx="9" cy="12" r="1.3" fill="currentColor" />
    <circle cx="9" cy="18" r="1.3" fill="currentColor" />
    <circle cx="15" cy="6" r="1.3" fill="currentColor" />
    <circle cx="15" cy="12" r="1.3" fill="currentColor" />
    <circle cx="15" cy="18" r="1.3" fill="currentColor" />
  </S>
)
export const ArrowUp = (p: P) => (
  <S sw={2.2} {...p}>
    <path d="M12 19V5M5 12l7-7 7 7" />
  </S>
)
export const ArrowDown = (p: P) => (
  <S sw={2.2} {...p}>
    <path d="M12 5v14M5 12l7 7 7-7" />
  </S>
)
export const ArrowRight = (p: P) => (
  <S sw={1.9} {...p}>
    <path d="M5 12h13M13 6l6 6-6 6" />
  </S>
)
export const Mic = (p: P) => (
  <S sw={1.9} {...p}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />
    <path d="M12 17.5V21M9 21h6" />
  </S>
)
export const Pause = (p: P) => (
  <S sw={2} {...p}>
    <path d="M8 5v14M16 5v14" />
  </S>
)
export const Play = (p: P) => (
  <S sw={0} {...p}>
    <path d="M8 5v14l11-7z" fill="currentColor" />
  </S>
)
export const Folder = (p: P) => (
  <S {...p}>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  </S>
)
export const FolderOpen = (p: P) => (
  <S {...p}>
    <path d="M6 14l1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.55 6a2 2 0 0 1-1.94 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.93a2 2 0 0 1 1.66.9l.82 1.2a2 2 0 0 0 1.66.9H18a2 2 0 0 1 2 2v2" />
  </S>
)
export const Terminal = (p: P) => (
  <S {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M7 9l3 3-3 3M13 15h4" />
  </S>
)
export const AgentDiamond = (p: P) => (
  <S {...p}>
    <path d="M12 3 21 12 12 21 3 12z" />
  </S>
)
export const FileText = (p: P) => (
  <S {...p}>
    <path d="M14 3v5h5M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
  </S>
)
export const ChevronRight = (p: P) => (
  <S sw={2.2} {...p}>
    <path d="m9 6 6 6-6 6" />
  </S>
)
export const ChevronDown = (p: P) => (
  <S sw={2} {...p}>
    <path d="m6 9 6 6 6-6" />
  </S>
)
export const ChevronUp = (p: P) => (
  <S sw={2} {...p}>
    <path d="m18 15-6-6-6 6" />
  </S>
)
export const ChevronsDownUp = (p: P) => (
  <S sw={2} {...p}>
    <path d="m7 20 5-5 5 5" />
    <path d="m7 4 5 5 5-5" />
  </S>
)
export const ChevronsUpDown = (p: P) => (
  <S sw={2} {...p}>
    <path d="m7 15 5 5 5-5" />
    <path d="m7 9 5-5 5 5" />
  </S>
)
export const Chat = (p: P) => (
  <S {...p}>
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </S>
)
export const Home = (p: P) => (
  <S {...p}>
    <path d="m3 11 9-7 9 7" />
    <path d="M5 10v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9" />
  </S>
)
export const Search = (p: P) => (
  <S {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3-3" />
  </S>
)
export const MagnifyPlus = (p: P) => (
  <S {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3-3" />
    <path d="M11 8.5v5M8.5 11h5" />
  </S>
)
export const PanelIcon = (p: P) => (
  <S {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M15 4v16" />
  </S>
)
export const SidebarIcon = (p: P) => (
  <S {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M9 4v16" />
  </S>
)
export const Copy = (p: P) => (
  <S {...p}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V5a2 2 0 0 1 2-2h8" />
  </S>
)
export const Quote = (p: P) => (
  <S {...p}>
    <path d="M6 5v14M11 8h7M11 12h7M11 16h4" />
  </S>
)
export const AskAside = (p: P) => (
  <S {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.7M12 17h.01" />
  </S>
)
export const Compass = (p: P) => (
  <S {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="m15.5 8.5-2 5-5 2 2-5z" />
  </S>
)
export const CopyPlus = (p: P) => (
  <S {...p}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V5a2 2 0 0 1 2-2h8M14 13h2m-1-1v2" />
  </S>
)
export const ListIcon = (p: P) => (
  <S sw={1.9} {...p}>
    <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
  </S>
)
export const PopOut = (p: P) => (
  <S {...p}>
    <path d="M14 4h6v6M20 4l-8 8" />
    <path d="M18 13v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h5" />
  </S>
)
export const Gear = (p: P) => (
  <S sw={1.8} {...p}>
    <path d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28Z" />
    <circle cx="12" cy="12" r="3" />
  </S>
)
export const Shield = (p: P) => (
  <S {...p}>
    <path d="M12 3 4 7v5c0 4 3.5 7 8 9 4.5-2 8-5 8-9V7z" />
  </S>
)
export const ShieldX = (p: P) => (
  <S {...p}>
    <path d="M12 3 4 7v5c0 4 3.5 7 8 9 4.5-2 8-5 8-9V7z" />
    <path d="m9.5 9.5 5 5m0-5-5 5" />
  </S>
)
export const Spark = (p: P) => (
  <S {...p}>
    <path d="M12 3l1.9 4.8 4.8 1.9-4.8 1.9L12 16.4l-1.9-4.8-4.8-1.9 4.8-1.9z" />
  </S>
)
export const Send = (p: P) => (
  <S sw={2} {...p}>
    <path d="M12 19V5M5 12l7-7 7 7" />
  </S>
)
export const SendPlane = (p: P) => (
  <S sw={1.9} {...p}>
    <path d="m22 2-7 20-4-9-9-4Z" />
    <path d="M22 2 11 13" />
  </S>
)
export const FileDoc = (p: P) => (
  <S {...p}>
    <path d="M14 3v4a1 1 0 0 0 1 1h4" />
    <path d="M5 3h9l5 5v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z" />
    <path d="M8 13h8M8 17h6" />
  </S>
)
export const Role = (p: P) => (
  <S {...p}>
    <circle cx="9" cy="8" r="3" />
    <path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 4.5a3 3 0 0 1 0 5.8M19 19a5.5 5.5 0 0 0-3.5-5.1" />
  </S>
)
export const Stop = (p: P) => (
  <S sw={2} {...p}>
    <rect x="7" y="7" width="10" height="10" rx="1.5" />
  </S>
)
export const Context = (p: P) => (
  <S {...p}>
    <path d="M21 15V5a2 2 0 0 0-2-2H9" />
    <path d="M3 9v10a2 2 0 0 0 2 2h10" />
    <path d="m7 13 3 3 7-7" />
  </S>
)
export const Logo = (p: P) => (
  <S sw={11} viewBox="0 0 128 128" {...p}>
    <path d="M24 64 L34 64 C43 64 45 48 52 48 C61 48 67 80 76 80 C83 80 85 64 94 64 L104 64" />
  </S>
)
export const GitBranch = (p: P) => (
  <S {...p}>
    <circle cx="6" cy="6" r="2.5" />
    <circle cx="6" cy="18" r="2.5" />
    <path d="M6 8.5v7" />
    <circle cx="18" cy="8" r="2.5" />
    <path d="M18 10.5c0 4-6 2-6 6" />
  </S>
)
export const IsoMark = (p: P) => (
  <S {...p}>
    <path d="M6 3v12" strokeLinecap="round" />
    <circle cx="18" cy="6" r="3" />
    <circle cx="6" cy="18" r="3" />
    <path d="M18 9a9 9 0 0 1-9 9" strokeLinecap="round" />
  </S>
)
export const WorktreeGlyph = (p: P) => (
  <S {...p}>
    <circle cx="6" cy="4.5" r="2" />
    <path d="M6 6.5V18M6 12h6.5" strokeLinecap="round" />
    <rect x="12.5" y="8" width="8" height="8" rx="1.8" />
  </S>
)
export const Check = (p: P) => (
  <S sw={2.2} {...p}>
    <path d="M20 6 9 17l-5-5" />
  </S>
)
export const Clock = (p: P) => (
  <S sw={2} {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </S>
)
export const SteerIn = (p: P) => (
  <S sw={2} {...p}>
    <path d="M7 17 17 7M17 7h-6.5M17 7v6.5" />
  </S>
)
export const SteerUp = (p: P) => (
  <S sw={2} {...p}>
    <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
  </S>
)
export const Minus = (p: P) => (
  <S {...p}>
    <path d="M5 12h14" />
  </S>
)
export const QueueLines = (p: P) => (
  <S {...p}>
    <path d="M4.5 7h15M4.5 12h10.5M4.5 17h6" />
  </S>
)
export const SortLines = (p: P) => (
  <S {...p}>
    <path d="M5 7h12M5 12h7.5M5 17h3" />
  </S>
)
export const Refresh = (p: P) => (
  <S {...p}>
    <path d="M21 12a9 9 0 1 1-6.2-8.5" />
    <path d="M21 4v5h-5" />
  </S>
)
export const BarChart = (p: P) => (
  <S sw={2} {...p}>
    <path d="M3 3v18h18" />
    <path d="M8 17v-5M13 17V8M18 17v-8" />
  </S>
)
export const Edit = (p: P) => (
  <S {...p}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
  </S>
)
export const Sun = (p: P) => (
  <S sw={1.8} {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4 12H2M22 12h-2M5 5 4 4M20 20l-1-1M19 5l1-1M4 20l1-1" />
  </S>
)
export const Moon = (p: P) => (
  <S sw={1.8} {...p}>
    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
  </S>
)
export const Close = (p: P) => (
  <S sw={2} {...p}>
    <path d="m6 6 12 12M18 6 6 18" />
  </S>
)
export const Mail = (p: P) => (
  <S {...p}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="m3 7 9 6 9-6" />
  </S>
)
export const Rewind = (p: P) => (
  <S {...p}>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </S>
)
export const Brain = (p: P) => (
  <S sw={1.7} {...p}>
    <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.6.6 1 1.4 1 2.5h6c0-1.1.4-1.9 1-2.5A6 6 0 0 0 12 3z" />
  </S>
)
export const Paperclip = (p: P) => (
  <S {...p}>
    <path d="M21.44 11.05 12.25 20.24a5.5 5.5 0 0 1-7.78-7.78l9.19-9.19a3.67 3.67 0 1 1 5.19 5.19l-9.2 9.19a1.83 1.83 0 0 1-2.59-2.59l8.49-8.49" />
  </S>
)
export const Code = (p: P) => (
  <S {...p}>
    <path d="m16 18 6-6-6-6M8 6l-6 6 6 6" />
  </S>
)
export const RenderedPage = (p: P) => (
  <S {...p}>
    <rect x="4.5" y="3.75" width="15" height="16.5" rx="2.25" />
    <path d="M8.25 8.4h7.5" strokeWidth={2.8} />
    <path d="M8.25 12.9h7.5M8.25 16.5h4.5" />
  </S>
)
export const Compress = (p: P) => (
  <S {...p}>
    <path d="M12 3v6M9 6l3 3 3-3M12 21v-6M9 18l3-3 3 3M5 12h14" />
  </S>
)
export const Trash = (p: P) => (
  <S {...p}>
    <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
  </S>
)
export const Trash2 = (p: P) => (
  <S {...p}>
    <path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6" />
  </S>
)
export const Warn = (p: P) => (
  <S {...p}>
    <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
    <path d="M12 9v4M12 17h.01" />
  </S>
)
export const Archive = (p: P) => (
  <S {...p}>
    <rect x="3" y="4" width="18" height="4" rx="1" />
    <path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8M10 12h4" />
  </S>
)
export const Network = (p: P) => (
  <S sw={1.8} {...p}>
    <circle cx="6" cy="6" r="2.1" />
    <circle cx="18" cy="6" r="2.1" />
    <circle cx="12" cy="18" r="2.1" />
    <path d="M8.1 6h7.8M7.6 7.7l3 8.6M16.4 7.7l-3 8.6" />
  </S>
)

export const Layers = (p: P) => (
  <S sw={1.9} {...p}>
    <path d="m12 2 9 5-9 5-9-5 9-5z" />
    <path d="m3 12 9 5 9-5" />
    <path d="m3 17 9 5 9-5" />
  </S>
)

export const Plug = (p: P) => (
  <S {...p}>
    <path d="M9 2v5M15 2v5M7 7h10v3a5 5 0 0 1-10 0z M12 15v7" />
  </S>
)
export const Sparkles = (p: P) => (
  <S {...p}>
    <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
    <path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z" />
  </S>
)
export const Lock = (p: P) => (
  <S {...p}>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </S>
)

export function ToolGlyph({ kind }: { kind: ActionKind }) {
  switch (kind) {
    case 'read':
      return (
        <S>
          <path d="M4 4h12l4 4v12H4z" />
          <path d="M16 4v4h4" />
        </S>
      )
    case 'edit':
    case 'write':
      return <Edit />
    case 'bash':
      return (
        <S>
          <path d="m5 8 4 4-4 4" />
          <path d="M13 16h6" />
        </S>
      )
    case 'search':
      return <Search />
    case 'web':
      return (
        <S>
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18" />
          <path d="M12 3a15 15 0 0 1 0 18a15 15 0 0 1 0-18z" />
        </S>
      )
    case 'task':
      return (
        <S>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
        </S>
      )
    default:
      return <Clock />
  }
}
