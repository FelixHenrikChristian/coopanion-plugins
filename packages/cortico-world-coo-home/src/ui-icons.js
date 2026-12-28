const paths = {
  notebook: 'M5 3h15v18H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM7 3v18M12 3v9l2.5-2L17 12V3',
  brush: 'm8 14 9-10c3-3 6 0 3 3l-10 9ZM10 17c0 3-2 4-8 4 2-1 0-5 4-6 2-.5 4 0 4 2',
  snow: 'M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M9 4l3 3 3-3M9 20l3-3 3 3M4 10l4-1-1-4m10 14-1-4 4-1M4 14l4 1-1 4M17 5l-1 4 4 1',
  check: 'm5 12 4 4L19 6',
  home: 'M3 11 12 3l9 8M5 10v11h14V10M9 21v-7h6v7',
  backpack:
    'M8 7V5a4 4 0 0 1 8 0v2M6 7h12a3 3 0 0 1 3 3v10H3V10a3 3 0 0 1 3-3ZM7 14h10v6M7 10v2m10-2v2',
  coin: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM15 8h-4a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4H9m3-10v12',
  shop: 'm3 9 2-6h14l2 6M4 9v12h16V9M3 9c0 4 4 4 5 0 0 4 4 4 4 0 0 4 4 4 4 0 1 4 5 4 5 0M9 21v-7h6v7',
  tea: 'M4 9h12v7a5 5 0 0 1-10 0V9m10 0h2a3 3 0 0 1 0 6h-2M3 22h16M8 3v3m5-4v4',
  drink: 'M8 3h8v4l2 3v11H6V10l2-3ZM8 3v4h8M6 12h12',
  food: 'M4 8h16v12H4ZM4 8l3-5h10l3 5M8 12h8m-8 4h5',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  chat: 'M20 15a3 3 0 0 1-3 3H9l-6 3V6a3 3 0 0 1 3-3h11a3 3 0 0 1 3 3ZM7 8h9M7 12h6',
  focus: 'M4 8V4h4m8 0h4v4m0 8v4h-4M8 20H4v-4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
  expand: 'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5',
  moon: 'M20 14a8 8 0 1 1-10-10 7 7 0 0 0 10 10Z',
  bowl: 'M3 11h18a9 9 0 0 1-18 0Zm4 9h10M8 3v4m4-5v5m4-4v4',
  drop: 'M12 3C9 7 5 11 5 15a7 7 0 0 0 14 0c0-4-4-8-7-12ZM9 16a3 3 0 0 0 3 3',
  heart: 'm12 20-8-8C-1 5 8 1 12 7c4-6 13-2 8 5Z',
  leaf: 'M12 21V10M12 15C4 15 3 10 3 6c6 0 9 3 9 9ZM12 10c0-6 4-8 9-8 0 5-3 8-9 8',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l3 2',
  harvest: 'm3 10 3 10h12l3-10ZM7 10l5-7 5 7M9 13v4m6-4v4',
  send: 'm3 3 18 9-18 9 4-9Zm4 9h14',
  close: 'm6 6 12 12M18 6 6 18',
  pause: 'M9 5v14M15 5v14',
  play: 'm8 4 12 8-12 8Z',
};
export function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name] ?? paths.leaf}"/></svg>`;
}
