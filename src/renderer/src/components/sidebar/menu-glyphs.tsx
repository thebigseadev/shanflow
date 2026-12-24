// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
function G({ round, sw = 1.4, className, children }: { round?: boolean; sw?: number; className?: string | undefined; children: React.ReactNode }) {
  return (
    <svg className={className} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap={round ? 'round' : undefined} aria-hidden="true">
      {children}
    </svg>
  )
}

const TAG = 'M2.5 7l4.2-4.2a1 1 0 01.7-.3H12a1.5 1.5 0 011.5 1.5v4.6a1 1 0 01-.3.7L9 13.5a1 1 0 01-1.4 0L2.5 8.4a1 1 0 010-1.4z'

const PIN = 'M5.4 2.5h5.2M6.2 2.5v4L4 9.1V10h8v-.9L9.8 6.5v-4M8 10v3.8'

export const PinGlyph = ({ off }: { off: boolean }) => (
  <G round>
    <path d={PIN} strokeLinejoin="round" />
    {off && <path d="M2.5 2.5l11 11" />}
  </G>
)
export const RenameGlyph = () => (
  <G>
    <path d="M11.5 2.5l2 2L5 13H3v-2l8.5-8.5z" />
  </G>
)
export const ScheduleGlyph = () => (
  <G round>
    <circle cx="8" cy="8" r="5.5" />
    <path d="M8 5v3.2l2 1.3" />
  </G>
)
export const TagGlyph = ({ className }: { className?: string }) => (
  <G className={className}>
    <path d={TAG} />
    <circle cx="10.5" cy="5.5" r=".9" fill="currentColor" stroke="none" />
  </G>
)
export const RemoveGroupGlyph = () => (
  <G round>
    <path d={TAG} />
    <path d="M2 2l12 12" />
  </G>
)
export const NewSessionGlyph = () => (
  <G round sw={1.5}>
    <path d="M8 3v10M3 8h10" />
  </G>
)
export const FolderGlyph = () => (
  <G>
    <path d="M2 4.5A1 1 0 013 3.5h3l1.5 1.5H13a1 1 0 011 1V12a1 1 0 01-1 1H3a1 1 0 01-1-1z" />
  </G>
)
export const TerminalGlyph = () => (
  <G round>
    <rect x="2" y="3" width="12" height="10" rx="1.5" />
    <path d="M5 6.5l2 1.5-2 1.5M8.5 10H11" strokeLinejoin="round" />
  </G>
)
export const CopyGlyph = () => (
  <G>
    <rect x="5" y="5" width="8.5" height="8.5" rx="1.5" />
    <path d="M11 5V3.5A1 1 0 0010 2.5H3.5a1 1 0 00-1 1V10a1 1 0 001 1H5" />
  </G>
)
export const MoveToWorkspaceGlyph = () => (
  <G>
    <rect x="2.5" y="2.5" width="11" height="11" rx="2.5" />
    <path d="M6 8h4M8 6l2 2-2 2" strokeLinecap="round" strokeLinejoin="round" />
  </G>
)
export const RemoveProjectGlyph = () => (
  <G round>
    <path d="M3 8h10" />
    <circle cx="8" cy="8" r="5.5" />
  </G>
)
export const UngroupedGlyph = () => (
  <G>
    <path d="M3 8h10" />
  </G>
)
export const PlusGlyph = () => (
  <G>
    <path d="M8 3.5v9M3.5 8h9" />
  </G>
)
export const MoveUpGlyph = () => (
  <G>
    <path d="M8 12.5V3.8" />
    <path d="M4.5 7.3L8 3.8l3.5 3.5" />
  </G>
)
export const MoveDownGlyph = () => (
  <G>
    <path d="M8 3.5v8.7" />
    <path d="M4.5 8.7L8 12.2l3.5-3.5" />
  </G>
)
export const CompactGlyph = () => (
  <G round>
    <path d="M3 8h10" />
    <path d="M6 4.7L8 6.7l2-2" />
    <path d="M6 11.3L8 9.3l2 2" />
  </G>
)
export const ArchiveGlyph = () => (
  <G>
    <path d="M2.5 4h11v2.5h-11z" />
    <path d="M3.7 6.5v7h8.6v-7" />
    <path d="M6.5 9.5h3" />
  </G>
)
export const DeleteGlyph = () => (
  <G>
    <path d="M3 4.5h10M6.4 4.5V3h3.2v1.5M4.8 4.5l.5 9h5.4l.5-9" />
  </G>
)

export const Tick = ({ on, held }: { on: boolean; held?: boolean }) =>
  on || held ? (
    <svg className={on ? 'rm-tick on' : 'rm-tick'} viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
      <path d="M2 6.5L4.8 9 10 3.5" />
    </svg>
  ) : null

export const OpenFileGlyph = () => (
  <G round>
    <path d="M9.5 2H4.5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1V5z" strokeLinejoin="round" />
    <path d="M9.5 2v3h3" strokeLinejoin="round" />
  </G>
)
export const EditorGlyph = () => (
  <G round>
    <path d="M9 3.5H4a1 1 0 0 0-1 1V12a1 1 0 0 0 1 1h7.5a1 1 0 0 0 1-1V7.5" strokeLinejoin="round" />
    <path d="M11.8 3 6.6 8.2v1.9h1.9l5.2-5.2z" strokeLinejoin="round" />
  </G>
)
export const CompareGlyph = ({ className }: { className?: string }) => (
  <G round className={className}>
    <path d="M3 2.5h3.5v11H3zM9.5 2.5H13v11H9.5z" strokeLinejoin="round" />
    <path d="M4.4 6h.7M4.4 8.5h.7M10.9 6h.7M10.9 10h.7" />
  </G>
)
export const HistoryGlyph = () => (
  <G round>
    <circle cx="8" cy="8" r="2.6" />
    <path d="M8 1.5v3.9M8 10.6v3.9" />
  </G>
)
export const IgnoreGlyph = () => (
  <G round>
    <circle cx="8" cy="8" r="5.6" />
    <path d="m4.1 4.1 7.8 7.8" />
  </G>
)
