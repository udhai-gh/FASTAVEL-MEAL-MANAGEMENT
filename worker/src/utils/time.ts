export function nowUtcIso(): string {
  return new Date().toISOString();
}

export function addMinutesIso(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toISOString();
}

export function getKolkataDateAndTime(date: Date = new Date()): {
  dateStr: string;
  timeStr: string;
  weekday: number;
  istIso: string;
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const hour = get('hour') === '24' ? '00' : get('hour');
  const dateStr = `${get('year')}-${get('month')}-${get('day')}`;
  const timeStr = `${hour}:${get('minute')}:${get('second')}`;

  // Weekday in Asia/Kolkata: 0 = Monday .. 6 = Sunday (matching Python date.weekday())
  const utcDate = new Date(`${dateStr}T12:00:00Z`);
  const jsDay = utcDate.getUTCDay(); // 0=Sun..6=Sat
  const weekday = (jsDay + 6) % 7;

  return {
    dateStr,
    timeStr,
    weekday,
    istIso: `${dateStr}T${timeStr}+05:30`,
  };
}

export function formatTime24h(timeStr: string): string {
  const parts = timeStr.split(':');
  return `${(parts[0] || '00').padStart(2, '0')}:${(parts[1] || '00').padStart(2, '0')}`;
}

export function formatTime12h(timeStr: string): string {
  const [hRaw, mRaw] = timeStr.split(':');
  let h = Number(hRaw || 0);
  const m = (mRaw || '00').padStart(2, '0');
  const suffix = h >= 12 ? 'PM' : 'AM';
  h = h % 12;
  if (h === 0) h = 12;
  return `${String(h).padStart(2, '0')}:${m} ${suffix}`;
}

export function combineKolkataUtcIso(dateStr: string, timeStr: string): string {
  const normalized = timeStr.length === 5 ? `${timeStr}:00` : timeStr;
  return new Date(`${dateStr}T${normalized}+05:30`).toISOString();
}

export function isoToKolkata12h(isoStr: string): string {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  const { timeStr } = getKolkataDateAndTime(d);
  return formatTime12h(timeStr);
}
