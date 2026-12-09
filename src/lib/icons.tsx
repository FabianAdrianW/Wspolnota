// Własny zestaw ikon Fiołkowej — jedna grubość linii (1.7), zaokrąglone końce, siatka 24 px.
import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement> & { size?: number };
const base = (size = 20, rest: SVGProps<SVGSVGElement>) => ({
  width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
  strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const,
  "aria-hidden": true, ...rest,
});
const make = (d: React.ReactNode) => ({ size, ...rest }: P) => <svg {...base(size, rest)}>{d}</svg>;

// Znak marki: fiołek o czterech płatkach z pyłkiem w środku
export function Mark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient id="mk-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7A5BD0" /><stop offset="1" stopColor="#3F2A80" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="14" fill="url(#mk-bg)" />
      <g fill="#E9DEFF">
        <ellipse cx="24" cy="14.5" rx="6" ry="8" />
        <ellipse cx="24" cy="14.5" rx="6" ry="8" transform="rotate(90 24 24)" opacity=".85" />
        <ellipse cx="24" cy="14.5" rx="6" ry="8" transform="rotate(180 24 24)" opacity=".7" />
        <ellipse cx="24" cy="14.5" rx="6" ry="8" transform="rotate(270 24 24)" opacity=".85" />
      </g>
      <circle cx="24" cy="24" r="4.2" fill="#E9B949" />
    </svg>
  );
}

export const Icon = {
  home: make(<><path d="M4 11.2 12 4.5l8 6.7" /><path d="M6 10v9.5h4.5v-5h3v5H18V10" /></>),
  chat: make(<><path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 17H11l-4.5 3.2V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5Z" /><path d="M8 10.5h8M8 13.5h5" /></>),
  envelope: make(<><rect x="3.5" y="5.5" width="17" height="13" rx="2" /><path d="m4.5 7 7.5 6 7.5-6" /></>),
  issues: make(<><path d="M12 3.8 20.5 19H3.5Z" /><path d="M12 10v4" /><circle cx="12" cy="16.6" r=".4" fill="currentColor" /></>),
  calendar: make(<><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /><circle cx="8.5" cy="14.5" r=".5" fill="currentColor" /><circle cx="12" cy="14.5" r=".5" fill="currentColor" /></>),
  wallet: make(<><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H17v2.5" /><rect x="4" y="7.5" width="16.5" height="11.5" rx="2.5" /><path d="M16 13.2h4.5" /><circle cx="16.3" cy="13.2" r=".6" fill="currentColor" /></>),
  ballot: make(<><path d="M5 11h14v8.5H5z" /><path d="M8.5 11 11 4.5l5.5 2-1.6 4.5" /><path d="M9 15h6" /></>),
  quotes: make(<><path d="M4 19.5h16" /><path d="M6.5 16V11M11 16V6.5M15.5 16v-3.5" /><path d="m17.5 6.5 2 2-2 2" /></>),
  folder: make(<><path d="M3.5 7A1.5 1.5 0 0 1 5 5.5h4.2l2 2.2H19a1.5 1.5 0 0 1 1.5 1.5v8.3a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5Z" /></>),
  phone: make(<path d="M6.6 4h2.6l1.4 4-2 1.3a10 10 0 0 0 6.1 6.1l1.3-2 4 1.4v2.6A1.8 1.8 0 0 1 18.2 19 14.2 14.2 0 0 1 5 5.8 1.8 1.8 0 0 1 6.6 4Z" />),
  people: make(<><circle cx="9" cy="9" r="3.2" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0" /><path d="M15.5 6.2a3 3 0 0 1 0 5.6M17.5 14.3A5.4 5.4 0 0 1 20.5 19" /></>),
  user: make(<><circle cx="12" cy="8.5" r="3.6" /><path d="M5 20a7 7 0 0 1 14 0" /></>),
  logout: make(<><path d="M14 5H6.5A1.5 1.5 0 0 0 5 6.5v11A1.5 1.5 0 0 0 6.5 19H14" /><path d="M10.5 12H20m-3-3 3 3-3 3" /></>),
  menu: make(<path d="M4.5 7.5h15M4.5 12h15M4.5 16.5h9" />),
  plus: make(<path d="M12 5v14M5 12h14" />),
  check: make(<path d="m5 12.5 4.3 4.3L19 7.2" />),
  pin: make(<><path d="M9 4h6l-1 5 3 3H7l3-3Z" /><path d="M12 12v8" /></>),
  arrowRight: make(<path d="M5 12h14m-5-5 5 5-5 5" />),
  arrowLeft: make(<path d="M19 12H5m5-5-5 5 5 5" />),
  chevronLeft: make(<path d="m14.5 6-6 6 6 6" />),
  chevronRight: make(<path d="m9.5 6 6 6-6 6" />),
  up: make(<path d="m6.5 14 5.5-5.5 5.5 5.5" />),
  download: make(<><path d="M12 4v11m-4.5-4.5L12 15l4.5-4.5" /><path d="M5 19.5h14" /></>),
  print: make(<><path d="M7 8V4h10v4" /><rect x="4" y="8" width="16" height="8" rx="2" /><path d="M7 13h10v7H7z" /></>),
  clip: make(<path d="m19 11.5-6.8 6.8a4.2 4.2 0 0 1-6-6l7.3-7.3a2.8 2.8 0 0 1 4 4l-7.2 7.2a1.4 1.4 0 0 1-2-2l6.6-6.6" />),
  doc: make(<><path d="M7 3.5h7l4.5 4.5v11A1.5 1.5 0 0 1 17 20.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5Z" /><path d="M13.5 3.5V8.5h5M8.5 13h7M8.5 16.5h5" /></>),
  star: make(<path d="m12 4.5 2.3 4.7 5.2.7-3.8 3.6.9 5.1L12 16.2l-4.6 2.4.9-5.1-3.8-3.6 5.2-.7Z" />),
  send: make(<><path d="M20 4 3.5 11l6.5 2.5L12.5 20Z" /><path d="m10 13.5 4-4" /></>),
  // „automat” — iskra z płatkiem: znak zadań, które aplikacja robi sama
  auto: make(<><path d="M12 3.5c.6 3.7 2.4 5.6 6.2 6.3-3.8.7-5.6 2.6-6.2 6.3-.6-3.7-2.4-5.6-6.2-6.3 3.8-.7 5.6-2.6 6.2-6.3Z" /><path d="M18.5 15.5c.3 1.6 1 2.3 2.5 2.6-1.5.3-2.2 1-2.5 2.6-.3-1.6-1-2.3-2.5-2.6 1.5-.3 2.2-1 2.5-2.6Z" /></>),
  qr: make(<><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><path d="M14 14h2.5v2.5H14zM18 18h2M20 14v2M14 20h2" /></>),
  copy: make(<><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 8.5V6A1.5 1.5 0 0 0 14 4.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" /></>),
  trash: make(<><path d="M5 7h14M10 4.5h4M7 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h5.4a1.5 1.5 0 0 0 1.5-1.4L17 7" /></>),
  edit: make(<><path d="m15 5 4 4-10 10H5v-4Z" /><path d="m13 7 4 4" /></>),
  camera: make(<><path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2.3L9.5 5h5l1.7 2h2.3A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5Z" /><circle cx="12" cy="12.8" r="3.3" /></>),
  pulse: make(<path d="M3.5 12h4l2.5-6 4 12 2.5-6h4" />),
  refresh: make(<><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" /><path d="M19.5 4.5v4h-4" /></>),
  close: make(<path d="M6 6l12 12M18 6 6 18" />),
  assistant: make(<><path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7a2.5 2.5 0 0 1-2.5 2.5H12l-4 3.5V16h-.5A2.5 2.5 0 0 1 5 13.5Z" /><path d="M12 7c.3 1.7 1.1 2.5 2.8 2.8-1.7.3-2.5 1.1-2.8 2.8-.3-1.7-1.1-2.5-2.8-2.8C10.9 9.5 11.7 8.7 12 7Z" /></>),
  comment: make(<><path d="M5 5.5h14v10H10l-4 3.5v-3.5H5z" /></>),
};
