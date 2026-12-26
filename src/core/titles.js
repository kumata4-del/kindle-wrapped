const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const unescapeHtml = (s) => s.replace(/&(?:#(\d{1,6})|#x([\da-f]{1,5})|(amp|lt|gt|quot|apos|nbsp));/gi, (_, dec, hex, name) =>
  (name ? ENTITIES[name.toLowerCase()] : String.fromCodePoint(dec ? Number(dec) : parseInt(hex, 16))));

/** 書き出しに書名が入っていない本 */
export const NO_TITLE = '書名不明';

const EDITION = /(?:\s*[(（[［【]\s*(?:Japanese Edition|English Edition|Kindle\s*版)\s*[)）\]］】]|\s+Kindle\s*版)$/i;

/** 書名から版の表記だけを除く。巻数とレーベルは残す */
export function cleanTitle(raw) {
  const whole = unescapeHtml(String(raw ?? '')).replace(/\s+/g, ' ').trim();
  let title = whole;
  while (EDITION.test(title)) title = title.replace(EDITION, '');
  return title || whole;
}

// 「(アクションコミックス(月刊アクション))」のように、レーベルの中に括弧がもう 1 段入ることがある
const LAST_BRACKET = /\s*[(（[［<＜〈]((?:[^()（）[\]［］<>＜＞〈〉]|[(（][^()（）]*[)）])*)[)）\]］>＞〉]$/;
const LABEL = /文庫|新書|コミックス|ブックス|バックス|選書|叢書|ノベル|COMICS|COMIX|BOOKS|NOVELS/i;
const PROMOTION = /\s*【[^【】]*(?:電子|特典|限定|無料|試し読み|お試し|増量|割引|セール|付き?(?=】))[^【】]*】\s*/g;
// 「Re:ゼロ」のコロンと「12:30」は副題の区切りではない
const SUBTITLE = /^(.*?[^\s:：―—–])\s*(?:(?<!^[!-~！-～]{1,3})[:：](?!\d|\s+\d{1,3}(?:\s|$))|[―—–]+|\s-\s)\s*(.{8,})$/;

const orKeep = (shorter, title) => ([...shorter.trim()].length >= 2 ? shorter.trim() : title);

function dropLabels(title) {
  const [label, inside] = title.match(LAST_BRACKET) ?? [];
  if (!label || !LABEL.test(inside.normalize('NFKC'))) return title;
  const shorter = orKeep(title.slice(0, -label.length), title);
  return shorter === title ? title : dropLabels(shorter);
}

/** 画面に出す短い書名。巻数は残す */
export function shortTitle(title) {
  const short = dropLabels(orKeep(title.replace(PROMOTION, ' '), title));
  const [, main, subtitle] = short.match(SUBTITLE) ?? [];
  // 副題の後ろに巻数があるなら、切ると巻数が消える
  return main && !readVolume(subtitle.normalize('NFKC')) ? orKeep(main, short) : short;
}

const DIGITS = '\\d{1,3}';
const KANSUJI = '[一二三四五六七八九十]{1,3}';
const PARTS = '[上中下]';
const NOT_RANGE = '(?<![\\d.,/~〜全-])';
/** 巻数の書き方。上から順に試す。1 つ目の組が名前、2 つ目が巻 */
const VOLUME_FORMS = [
  `^(.+?)\\s*[(\\[<〈【](?:第|vol\\.?)?\\s*(${DIGITS}|${KANSUJI}|${PARTS})\\s*巻?[)\\]>〉】]`,
  `^(.+?)\\s*${NOT_RANGE}第?\\s*(${DIGITS}|${KANSUJI}|${PARTS})\\s*巻`,
  `^(.+?)\\s*第\\s*(${DIGITS}|${KANSUJI})`,
  `^(.+?)\\s*(?:\\bvol(?:ume)?\\.?|#)\\s*(${DIGITS})`,
  `^(.+?)\\s(${PARTS})`,
  `^(.+?)\\s*${NOT_RANGE}(?<!\\w)(${DIGITS})`,
];
const ROMAN = '^(.+?)(?:\\s|(?<=[^\\x00-\\x7f]))(X{0,3}(?:IX|IV|V?I{1,3}|V)|X{1,3})';
const SUBTITLE_START = '\\s*(?:[~〜:―—–「『<〈(【](?!\\d)|\\s-)';
const ended = (forms) => ['$', SUBTITLE_START].flatMap((after) => forms.map((form) => `${form}(?=${after})`));
const VOLUME_PATTERNS = [
  ...[
    ...ended(VOLUME_FORMS),
    // 「サピエンス全史(上)文明の構造」「第3巻 副題」「オンライン1 アインクラッド」のように、区切り記号なしで副題が続く形
    VOLUME_FORMS[0], `${VOLUME_FORMS[1]}(?=\\s)`, `${VOLUME_FORMS[5]}(?=\\s)`,
  ].map((form) => new RegExp(form, 'i')),
  // ローマ数字は「オンライン27 リングVI」のように副題の一部のこともあるので、数字の巻数が無いときだけ読む
  ...ended([ROMAN]).map((form) => new RegExp(form)),
];

const KANSUJI_DIGITS = '〇一二三四五六七八九';
function toNumber(text) {
  if (/^\d+$/.test(text)) return Number(text);
  if ('上中下'.includes(text)) return '上中下'.indexOf(text) + 1;
  if (/^[IVX]+$/.test(text)) {
    const values = [...text].map((c) => ({ I: 1, V: 5, X: 10 })[c]);
    return values.reduce((sum, v, i) => sum + (v < values[i + 1] ? -v : v), 0);
  }
  const [tens, ones] = text.includes('十') ? text.split('十') : ['〇', text];
  return (tens ? KANSUJI_DIGITS.indexOf(tens) : 1) * 10 + (ones ? KANSUJI_DIGITS.indexOf(ones) : 0);
}

function readVolume(text) {
  for (const pattern of VOLUME_PATTERNS) {
    const [, rawName, rawVol] = text.match(pattern) ?? [];
    if (!rawName) continue;
    // 「NARUTO―ナルト― 1」の閉じるダッシュは名前の一部なので残す
    const name = rawName.replace(/(?:[\s,、:・]|(?<![―—–-].+)[―—–-])+$/, '');
    // 「17 師族会議編〈上〉」の巻は 17。「ミレニアム1（上）」と「（下）」は別の本なので、上中下は端数で残す
    const numbered = '上中下'.includes(rawVol) && /\d/.test(name) && readVolume(name);
    if (numbered) return { ...numbered, vol: numbered.vol + '上中下'.indexOf(rawVol) / 10 };
    const vol = toNumber(rawVol);
    return name && vol < 300 ? { name, vol } : null;
  }
  return null;
}

/** 末尾の巻数を読む。「Python 3」のような誤検出は使う側（同じ name が 2 冊以上）で落とす */
export const seriesOf = (title) => readVolume(shortTitle(title).normalize('NFKC').replace(/\s+/g, ' ').trim());
