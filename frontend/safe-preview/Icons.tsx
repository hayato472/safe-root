const paths = {
  home:'M3 10 12 3l9 7v10h-6v-7H9v7H3Z',
  find:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM15 15l6 6',
  pin:'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0ZM14.4 10a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 1 1 4.8 0Z',
  store:'M3 3h18v5H3zM5 8v13h14V8M9 12h6',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l4 2',
  arrow:'M4 12h16m-6-6 6 6-6 6', back:'M20 12H4m6-6-6 6 6 6',
  right:'m9 6 6 6-6 6',down:'m6 9 6 6 6-6',up:'m6 15 6-6 6 6',
  cross:'M6 6l12 12M6 18 18 6',menu:'M3 5h18M3 12h18M3 19h18',
  location:'M12 2v4m0 12v4M2 12h4m12 0h4M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  flood:'M2 8q2.5-3 5 0t5 0 5 0 5 0M2 13q2.5-3 5 0t5 0 5 0 5 0M2 18q2.5-3 5 0t5 0 5 0 5 0',
  slide:'M2 20 10 5l5 10 3-6 4 11ZM7 11l3 2 2-2M13 3l4 1 1 2',
  info:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v5m0-9v.3',
  shelter:'M2 11 12 3l10 8m-17-1v11h14V10M12 11v6m-3-3h6',
  bus:'M5 17V6q0-3 3-3h8q3 0 3 3v11q0 2-2 2H7q-2 0-2-2ZM5 12h14M5 7h14M8 15v.2m8-.2v.2M7 19v2m10-2v2',
  edit:'M3 21l1-5L17 3l4 4L8 20Zm11-15 4 4M13 21h8',
  walk:'M16 4a1.7 1.7 0 1 1-3.4 0 1.7 1.7 0 1 1 3.4 0ZM5 13l2-4 5-1 4 5h4M12 8l-2 7 5 3 1 4M10 15l-2 4-4 2',
  flag:'M5 22V4q4-2 8 0t7 0v10q-4 2-7 0t-8 0',
  route:'M4 17h13a4 4 0 0 0 0-8H7M9 5 5 9l4 4M6 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  warning:'M12 3 1 21h22ZM12 10v4m0 3v.4', check:'m4 12 5 5L20 6',
  plus:'M12 4v16M4 12h16',minus:'M4 12h16',download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  phone:'M8 3H4C1 9 9 22 20 21l1-5-5-2-2 2-6-6 2-2Z',
  layers:'M2 8 12 3l10 5-10 5ZM2 12l10 5 10-5M2 16l10 5 10-5',
  train:'M5 16V5q0-3 7-3t7 3v11q0 2-2 2H7q-2 0-2-2ZM5 6h14M5 12h14M12 6v6M8 15h.2M16 15h.2M8 18l-3 4m11-4 3 4',
}
export type Glyph=keyof typeof paths
export function I({n,s=20}:{n:Glyph,s?:number}) {
  return <svg aria-hidden="true" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round"><path d={paths[n]}/></svg>
}
export function Logo(){
  return <span className="logo"><svg aria-hidden="true" width="31" height="34" viewBox="0 0 32 36">
    <path fill="#007969" d="M16 35C12 29 1 22 1 15a15 15 0 1 1 30 0c0 8-11 14-15 20Z"/>
    <path d="M10 21h9a3 3 0 0 0 0-6h-6a3 3 0 0 1 0-6h8" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round"/>
    <circle cx="21" cy="9" r="3" fill="#f7c950"/><circle cx="10" cy="21" r="2.7" fill="white"/>
  </svg>Safe Root</span>
}
