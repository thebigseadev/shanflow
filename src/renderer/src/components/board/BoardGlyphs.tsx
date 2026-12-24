// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export function BoardEyeGlyph(): React.JSX.Element {
  return (
    <svg className="bd-eye" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z" />
      <circle cx="8" cy="8" r="1.9" />
    </svg>
  )
}

export function BoardBugGlyph(): React.JSX.Element {
  return (
    <svg className="bd-bug" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="5" y="5" width="6" height="8" rx="3" />
      <path d="M6.2 5V4a1.8 1.8 0 0 1 3.6 0v1M2.5 9H5M11 9h2.5M3 5.5l2 1.2M13 5.5l-2 1.2M3 13l2-1.5M13 13l-2-1.5" />
    </svg>
  )
}

export function BoardHeadGlyph({ kind }: { kind: 'find' | 'filter' | 'more' | 'chevron' | 'back' | 'x' }): React.JSX.Element {
  const path = {
    find: (
      <g strokeWidth={1.4} strokeLinecap="round">
        <circle cx="7" cy="7" r="4.5" />
        <path d="M10.5 10.5L14 14" />
      </g>
    ),
    filter: <path d="M2.5 3h11L9.2 8.3V13l-2.4-1.2V8.3z" strokeWidth={1.4} strokeLinejoin="round" />,
    more: (
      <g fill="currentColor" stroke="none">
        <circle cx="3.5" cy="8" r="1.1" />
        <circle cx="8" cy="8" r="1.1" />
        <circle cx="12.5" cy="8" r="1.1" />
      </g>
    ),
    chevron: <path d="M4.5 6.5L8 10l3.5-3.5" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />,
    back: <path d="M10 3.5L5.5 8l4.5 4.5" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />,
    x: <path d="M4 4l8 8M12 4l-8 8" strokeWidth={1.8} strokeLinecap="round" />
  }[kind]
  return (
    <svg className={`bd-g ${kind}`} viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
      {path}
    </svg>
  )
}
