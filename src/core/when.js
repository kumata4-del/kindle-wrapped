const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAY = /^(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*,? |\([日月火水木金土](?:曜日?)?\)/i;
const TIME = /(?:,?[T ] *|(?<=日))(\d{1,2})[:時](\d{1,2})(?:[:分](\d{1,2}(?:[.,]\d+)?))?[分秒]? ?([ap]m)? ?(Z|UTC|GMT|JST|[+-]\d{2}(?::?\d{2})?)?$/i;
const EPOCH = /^\d{9,13}(\.\d+)?$/;
const DATES = [
  /^(?<y>\d{4})(?<m>\d{2})(?<d>\d{2})$/,
  /^(?<y>\d{4}) ?[-/.年] ?(?<m>\d{1,2}) ?[-/.月] ?(?<d>\d{1,2})日?$/,
  /^(?<y>\d{4})(?:年|\.0)?$/, // 表計算や pandas は年を 2019.0 と書き出すことがある
  /^(?<y>\d{4}) ?[-/.年] ?(?<m>\d{1,2})月?$/,
  /^(?<d>1[3-9]|[23]\d)[-/.](?<m>\d{1,2})[-/.](?<y>\d{4})$/,
  /^(?<m>\d{1,2})[-/.](?<d>\d{1,2})[-/.](?<y>\d{4})$/,
  /^(?<m>[a-z]{3,9})\.? (?<d>\d{1,2})(?:st|nd|rd|th)?,? (?<y>\d{4})$/i,
  /^(?<d>\d{1,2})(?:st|nd|rd|th)?[ -](?<m>[a-z]{3,9})\.?,?[ -](?<y>\d{4})$/i,
];

const inRange = (when) => (when.y >= 1990 && when.y < 2100 ? when : null);

// 端末のタイムゾーンに左右されないよう、9 時間ずらした値を UTC として読む
function toJst(ms) {
  const t = new Date(ms + 9 * 3600e3);
  return inRange({ y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours() });
}

function parseDate(text) {
  let found;
  for (const shape of DATES) if ((found = text.match(shape)?.groups)) break;
  if (!found) return null;
  const y = Number(found.y);
  if (!found.m) return { y, m: 0, d: 0 };
  const m = Number(found.m) || MONTHS.indexOf(found.m.slice(0, 3).toLowerCase()) + 1;
  if (m < 1 || m > 12) return null;
  if (!found.d) return { y, m, d: 0 };
  const d = Number(found.d);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDate() === d ? { y, m, d } : null;
}

function offsetMinutes(zone) {
  if (/jst/i.test(zone)) return 540;
  if (!/\d/.test(zone)) return 0;
  const digits = zone.replace(/\D/g, '').padEnd(4, '0');
  return (zone[0] === '-' ? -1 : 1) * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2)));
}

/** 時刻と時差が分かれば UTC の ms、分からなければ書いてあるままの年月日を返す */
function read(value, assume) {
  const text = String(value ?? '').normalize('NFKC').replace(WEEKDAY, ' ').replace(/\s+/g, ' ').trim();
  if (EPOCH.test(text)) return Number(text) * (Number(text) < 1e11 ? 1000 : 1);

  const time = text.match(TIME);
  const date = parseDate(time ? text.slice(0, time.index).trim() : text);
  if (!date) return null;
  if (!time || !date.d) return { ...date, h: -1 };

  const [, hour, minute, second = '0', half, zone] = time;
  const h = half ? (hour % 12) + (/p/i.test(half) ? 12 : 0) : Number(hour);
  if (h > 23 || minute > 59) return null;
  if (!zone && assume === 'jst') return { ...date, h };
  return Date.UTC(date.y, date.m - 1, date.d, h, minute - offsetMinutes(zone ?? 'Z')) + Number(second.replace(',', '.')) * 1000;
}

export function parseWhen(value, assume) {
  const when = read(value, assume);
  return typeof when === 'number' ? toJst(when) : when && inRange(when);
}

/** 前後を比べるための ms。時刻が無ければその日の 0 時（UTC）。9999 年のような、期限なしを表す日付は null */
export function parseMs(value) {
  const when = read(value, 'utc');
  if (when === null) return null;
  const ms = typeof when === 'number' ? when : Date.UTC(when.y, (when.m || 1) - 1, when.d || 1);
  return toJst(ms) && ms;
}
