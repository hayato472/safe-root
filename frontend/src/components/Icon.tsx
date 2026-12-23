const icons = {
  pin: 'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  building: 'M2 21h20M5 21V4h10v17m0-12h5v12M9 21v-4h2v4M8 8h.4m3.2 0h.4m-4 4h.4m3.2 0h.4',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
  warning: 'M10.4 4a1.8 1.8 0 0 1 3.2 0l8.3 14.4A1.8 1.8 0 0 1 20.3 21H3.7a1.8 1.8 0 0 1-1.6-2.6ZM12 9v5m0 3v.1',
  close: 'm6 6 12 12m0-12L6 18',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
}
export function Icon({ name, size = 18 }: { name: keyof typeof icons, size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]} /></svg>
}
