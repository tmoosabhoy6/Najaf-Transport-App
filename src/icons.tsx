/** One drawn icon set: 24-unit grid, 1.75 stroke, round joins. */
import type { ReactNode, SVGProps } from 'react';

const P: Record<string, ReactNode> = {
  day: <><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /><path d="M8 14h3" /></>,
  land: <><path d="M3 20h18" /><path d="M5.5 13.5 3.8 9l1.7-.5 2.6 2.8 4.2-1.1L9.9 3.6l2-.5 4.8 6 3.8-1a1.7 1.7 0 0 1 .9 3.3L6.6 15.2a1 1 0 0 1-1.1-.4z" /></>,
  takeoff: <><path d="M3 20h18" /><path d="M4.6 15.8 2.9 11l1.8-.3 2.3 2.4 4.1-1.6L8.5 5l2-.6 5.2 5.3 3.6-1.6a1.7 1.7 0 0 1 1.4 3.1L6 16.2a1.1 1.1 0 0 1-1.4-.4z" /></>,
  plane: <><path d="M10.5 20.5 12 17l-1.5-1.5-5 1v-2l5-3.5V5a1.5 1.5 0 0 1 3 0v6l5 3.5v2l-5-1L12 17l1.5 3.5" /></>,
  dome: <><path d="M4 20h16M6 20v-5M18 20v-5M5 15h14" /><path d="M6.5 15c0-4 2.4-6.2 5.5-8.6 3.1 2.4 5.5 4.6 5.5 8.6" /><path d="M12 6.4V3.5" /><path d="M10 20v-2.5a2 2 0 0 1 4 0V20" /></>,
  swap: <><path d="M4 8h13l-3.5-3.5M20 16H7l3.5 3.5" /></>,
  car: <><path d="M5 16.5V12l1.8-4.6A2 2 0 0 1 8.7 6h6.6a2 2 0 0 1 1.9 1.4L19 12v4.5" /><path d="M3.5 16.5h17M5 12h14" /><circle cx="7.5" cy="17.5" r="1.6" /><circle cx="16.5" cy="17.5" r="1.6" /></>,
  bus: <><rect x="4.5" y="3.5" width="15" height="15" rx="2.5" /><path d="M4.5 12h15M8 18.5V21M16 18.5V21M9 7h6" /><circle cx="8.5" cy="15.2" r=".6" fill="currentColor" /><circle cx="15.5" cy="15.2" r=".6" fill="currentColor" /></>,
  receipt: <><path d="M6 3.5h12v17l-2.2-1.4-1.9 1.4-1.9-1.4-1.9 1.4-1.9-1.4L6 20.5z" /><path d="M9 8h6M9 11.5h6M9 15h3.5" /></>,
  whatsapp: <><path d="M4.5 19.5 5.6 16A7.8 7.8 0 1 1 8.4 18.6z" /><path d="M9.2 8.6c.1 2.9 2.7 5.7 5.7 6l1.2-1.3-1.7-1-1 .8c-.9-.4-1.8-1.3-2.3-2.2l.8-1-1-1.7z" /></>,
  sync: <><path d="M19.5 12a7.5 7.5 0 0 1-13 5.1M4.5 12a7.5 7.5 0 0 1 13-5.1" /><path d="M17.8 3.6v3.6h-3.6M6.2 20.4v-3.6h3.6" /></>,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  left: <path d="m14.5 6-6 6 6 6" />,
  right: <path d="m9.5 6 6 6-6 6" />,
  down: <path d="m6 9.5 6 6 6-6" />,
  search: <><circle cx="10.5" cy="10.5" r="6" /><path d="m15 15 5 5" /></>,
  print: <><path d="M7 8V3.5h10V8" /><rect x="3.5" y="8" width="17" height="8.5" rx="2" /><path d="M7 13.5h10v7H7z" /></>,
  sliders: <><path d="M4 7h9M17 7h3M4 17h3M11 17h9" /><circle cx="15" cy="7" r="2" /><circle cx="9" cy="17" r="2" /></>,
  lang: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.4 2.4 3.4 5.2 3.4 8.5S14.4 18.1 12 20.5M12 3.5C9.6 5.9 8.6 8.7 8.6 12s1 6.1 3.4 8.5" /></>,
  alert: <><path d="M12 4 21 19.5H3z" /><path d="M12 10v4.2M12 16.9v.1" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  trash: <><path d="M4.5 7h15M10 7V4.5h4V7M6.5 7l.9 12.5h9.2L17.5 7" /></>,
  copy: <><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" /></>,
  external: <><path d="M13.5 4.5h6v6M19.5 4.5l-8 8" /><path d="M17.5 14v4a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V8A1.5 1.5 0 0 1 6 6.5h4" /></>,
  sheet: <><rect x="4.5" y="3.5" width="15" height="17" rx="2" /><path d="M4.5 9h15M4.5 14.5h15M10 9v11.5" /></>,
  hotel: <><path d="M4.5 20.5V5a1.5 1.5 0 0 1 1.5-1.5h8A1.5 1.5 0 0 1 15.5 5v15.5M15.5 10h3a1.5 1.5 0 0 1 1.5 1.5v9M3 20.5h18" /><path d="M8 7.5h1M11 7.5h1M8 11h1M11 11h1M8 14.5h1M11 14.5h1M9 20.5v-2.5h2v2.5" /></>,
  bag: <><rect x="5" y="7.5" width="14" height="12" rx="2" /><path d="M9 7.5V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5v2M9 11v5M15 11v5" /><circle cx="8.5" cy="20.5" r=".6" fill="currentColor" /><circle cx="15.5" cy="20.5" r=".6" fill="currentColor" /></>,
  wrench: <><path d="M14.5 4.2a4.5 4.5 0 0 0-5.3 6L4 15.4a1.9 1.9 0 0 0 2.7 2.7l5.2-5.2a4.5 4.5 0 0 0 6-5.3l-2.6 2.6-2.2-.6-.6-2.2z" /></>,
  file: <><path d="M6.5 3.5h7l4 4v13h-11z" /><path d="M13.5 3.5v4h4M9 12.5h6M9 16h6" /></>,
  upload: <><path d="M12 15.5V4.5M7.5 9 12 4.5 16.5 9" /><path d="M4.5 15v3.5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5V15" /></>,
  download: <><path d="M12 4.5v11M7.5 11l4.5 4.5 4.5-4.5" /><path d="M4.5 15v3.5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5V15" /></>,
  logout: <><path d="M14 4.5H6A1.5 1.5 0 0 0 4.5 6v12A1.5 1.5 0 0 0 6 19.5h8" /><path d="M10 12h10M16.5 8.5 20 12l-3.5 3.5" /></>,
  list: <><path d="M9 6.5h11M9 12h11M9 17.5h11" /><circle cx="5" cy="6.5" r="1" /><circle cx="5" cy="12" r="1" /><circle cx="5" cy="17.5" r="1" /></>,
  meal: <><path d="M3.5 13.5h17a8.5 8.5 0 0 1-17 0z" /><path d="M12 13.5V10M9 7c0-1.4 1-1.6 1-3M14 7c0-1.4 1-1.6 1-3" /><path d="M8 21h8" /></>,
  lock: <><rect x="5" y="10.5" width="14" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2.5" /></>,
  paste: <><rect x="6" y="5" width="12" height="15.5" rx="2" /><path d="M9.5 5V4a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1M9 11h6M9 14.5h6" /></>,
  people: <><circle cx="9" cy="8.5" r="3" /><path d="M3.5 19c.6-3.3 2.7-5 5.5-5s4.9 1.7 5.5 5" /><path d="M15.5 5.8a3 3 0 0 1 0 5.4M17 14.3c1.9.6 3.1 2.1 3.5 4.7" /></>,
};

export type IconName = keyof typeof P;

export function Icon({ name, size = 18, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
      {P[name]}
    </svg>
  );
}
