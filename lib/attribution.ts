'use client';

const LIMITS = { utm_source: 120, utm_medium: 120, utm_campaign: 160, utm_term: 160, utm_content: 160, gclid: 200, fbclid: 200 } as const;
const KEYS = Object.keys(LIMITS) as (keyof typeof LIMITS)[];
const STORE = 'ah_attribution';
let memory: Record<string, string> = {};

/** Keep the latest tagged visit through subsequent navigation without campaign parameters. */
export function captureAttribution() {
  let stored = memory;
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORE) ?? '{}');
    if (saved && typeof saved === 'object') stored = { ...saved, ...memory };
  } catch {
    /* storage blocked */
  }

  const query = new URLSearchParams(location.search);
  const current: Record<string, string> = {};
  for (const [name, value] of query) {
    const key = name.toLowerCase() as keyof typeof LIMITS;
    if (KEYS.includes(key) && value.trim()) current[key] = value.trim().slice(0, LIMITS[key]);
  }
  const tagged = KEYS.some((key) => current[key]);
  const data = tagged ? current : stored;
  memory = {
    ...Object.fromEntries(KEYS.map((key) => [key, typeof data[key] === 'string' ? data[key].slice(0, LIMITS[key]) : ''])),
    referrer: (tagged ? document.referrer : stored.referrer ?? document.referrer).slice(0, 500),
  };
  try {
    sessionStorage.setItem(STORE, JSON.stringify(memory));
  } catch {
    /* storage blocked */
  }
}

export function getAttribution(): Record<string, string> {
  captureAttribution();
  return { ...memory, page_url: location.href.slice(0, 500) };
}
