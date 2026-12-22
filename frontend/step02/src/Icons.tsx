import type { Disaster } from './model'

const paths = {
  info: 'M12 11v6m0-10v.2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z',
  pin: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  warning: 'M10.4 4a1.8 1.8 0 0 1 3.2 0l8.3 14.4A1.8 1.8 0 0 1 20.3 21H3.7a1.8 1.8 0 0 1-1.6-2.6ZM12 9v5m0 3v.1',
  building: 'M2 21h20M5 21V4h10v17m0-12h5v12M9 21v-4h2v4M8 8h.4m3.2 0h.4m-4 4h.4m3.2 0h.4',
  next: 'M4 12h16m-7-7 7 7-7 7',
  back: 'M20 12H4m7-7-7 7 7 7',
  check: 'm5 12 5 5L20 7',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
}

export function Icon({ name, size = 20 }: { name: keyof typeof paths, size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}

export function DisasterIcon({ kind }: { kind: Disaster }) {
  return (
    <svg width="42" height="42" viewBox="0 0 48 48" fill="none" aria-hidden="true"
      strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
      {kind === 'flood' ? (
        <g stroke="#146fa7">
          <path d="M13 29V17l11-9 11 9v12" fill="#e1f3ff" />
          <path d="M8 21 24 7l16 14M21 25v-5h6v5" />
          <path d="M4 29q5-5 10 0t10 0 10 0 10 0M4 37q5-5 10 0t10 0 10 0 10 0" />
        </g>
      ) : (
        <g stroke="#9b531b">
          <path fill="#ffdfb2" d="M5 8h12l6 16 11 9 9 7H5Z" />
          <path d="m27 9 6-2 4 6-4 5-6-3ZM37 23l4-2 3 5-4 3-4-3Z" fill="#ffcf8a" />
          <path d="M11 18l4 10 9 7" />
        </g>
      )}
    </svg>
  )
}

