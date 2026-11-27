const STROKE = {
  back: 'M14.5 5 7.5 12l7 7',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM15.5 15.5 20 20',
  edit: 'M4 20h4L19 9a2.5 2.5 0 0 0-3.5-3.5L4.5 16.5 4 20Z',
  trash: 'M4 7h16M9.5 7V4.8h5V7M6.5 7l1 12.2h9l1-12.2M10 11v5M14 11v5',
  copy: 'M8 8V5.5A1.5 1.5 0 0 1 9.5 4h9A1.5 1.5 0 0 1 20 5.5v9A1.5 1.5 0 0 1 18.5 16H16M5.5 8h9A1.5 1.5 0 0 1 16 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 4 18.5v-9A1.5 1.5 0 0 1 5.5 8Z',
  sparkle: 'M12 3.5l1.7 4.8 4.8 1.7-4.8 1.7L12 16.5l-1.7-4.8L5.5 10l4.8-1.7L12 3.5ZM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z',
  camera: 'M4.5 8.5h3l1.4-2h6.2l1.4 2h3v10h-15v-10ZM12 16.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z',
  image: 'M4 5.5h16v13H4v-13ZM4 15l4.5-4.5 4 4L16 11l4 4M15.5 9.2h.01',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 8v4.4l2.8 1.8',
  users: 'M9 11a3.3 3.3 0 1 0 0-6.6A3.3 3.3 0 0 0 9 11ZM3.5 19.5c0-3 2.5-5 5.5-5s5.5 2 5.5 5M16 5.2a3 3 0 0 1 0 5.7M17.5 14.8c1.8.6 3 2.3 3 4.7',
  check: 'M5 12.5l4.2 4.2L19 6.8',
  bowl: 'M3.5 11h17a8.5 8.5 0 0 1-8.5 8 8.5 8.5 0 0 1-8.5-8ZM8.5 7.5c0-1.5 1.6-1.6 1.6-3M13 7.5c0-1.5 1.6-1.6 1.6-3',
  chevron: 'M9.5 6l6 6-6 6',
  up: 'M7 14l5-5 5 5',
  down: 'M7 10l5 5 5-5',
  grid: 'M4 4h6.5v6.5H4V4ZM13.5 4H20v6.5h-6.5V4ZM4 13.5h6.5V20H4v-6.5ZM13.5 13.5H20V20h-6.5v-6.5Z',
  clock2: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 8v4.4l2.8 1.8',
  settings: 'M12 5.8a6.2 6.2 0 1 0 0 12.4 6.2 6.2 0 0 0 0-12.4ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM12 3.3v2.5M12 18.2v2.5M20.7 12h-2.5M5.8 12H3.3M18.2 5.8l-1.8 1.8M7.6 16.4l-1.8 1.8M18.2 18.2l-1.8-1.8M7.6 7.6 5.8 5.8',
  palette: 'M12 3.6a8.4 8.4 0 1 0 0 16.8c1.5 0 2.2-1.1 1.5-2.2-.7-1.1.1-2.3 1.4-2.3h1.6a3.9 3.9 0 0 0 3.9-3.9c0-4.6-3.8-8.4-8.4-8.4ZM8 9.3h.01M7 13.2h.01M11.2 7h.01M15 8.4h.01',
  box: 'M4 8.2 12 4l8 4.2v7.6L12 20l-8-4.2V8.2ZM4 8.2l8 4.2 8-4.2M12 12.4V20',
  download: 'M12 4.2v10.4M8.2 11l3.8 3.8 3.8-3.8M5 19.6h14',
  upload: 'M12 16V5.6M8.2 9.4 12 5.6l3.8 3.8M5 19.6h14',
  file: 'M7 3.6h6.5L18 8.1v12.3H7V3.6ZM13.2 3.7v4.6h4.6',
  info: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16ZM12 10.8V17M12 7.7h.01',
};

export default function Icon({ name, size = 22, width = 1.9, className = '' }) {
  const path = STROKE[name];
  if (!path) return null;
  return (
    <svg className={`icon ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d={path} stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
