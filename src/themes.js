// 配色。画面（CSS 変数）と画像（Canvas）の両方がここを見る。
// bg 地、fg 文字、sub 補足の文字、hot 強調する面、onHot その上の文字。
// card は読書史カードの色で、bg 表紙、fg 背と棚板と数字、hot 帯、third 棚の本の 3 色目。wall はカードを掛ける壁で、カードのどの面とも重ならない色にする
export const THEMES = {
  sumi: {
    name: '墨と朱',
    accent: { bg: '#c4301a', fg: '#f8efdd', sub: '#fdeae0', hot: '#1a1512', onHot: '#f8efdd' },
    paper: { bg: '#f4ead5', fg: '#1a1512', sub: '#6b5c49', hot: '#c4301a', onHot: '#f8efdd' },
    ink: { bg: '#1a1512', fg: '#f4ead5', sub: '#b9ab92', hot: '#e9573c', onHot: '#1a1512' },
    alt: { bg: '#dfcba2', fg: '#1a1512', sub: '#5a4a36', hot: '#b92b16', onHot: '#f8efdd' },
    card: { bg: '#f4ead5', fg: '#1a1512', hot: '#c4301a', onHot: '#f8efdd', third: '#6f2318', onThird: '#f4ead5' },
  },
  brass: {
    name: '真夜中と真鍮',
    accent: { bg: '#c9a24d', fg: '#0f1a2c', sub: '#322d1d', hot: '#0f1a2c', onHot: '#f1e4c2' },
    paper: { bg: '#efe5cd', fg: '#0f1a2c', sub: '#5c5a50', hot: '#86661b', onHot: '#fff8e6' },
    ink: { bg: '#0f1a2c', fg: '#efe5cd', sub: '#a3acb9', hot: '#d9b25c', onHot: '#0f1a2c' },
    alt: { bg: '#17383d', fg: '#efe5cd', sub: '#aec1bc', hot: '#d9b25c', onHot: '#0f1a2c' },
    card: { bg: '#0f1a2c', fg: '#efe5cd', hot: '#d9b25c', onHot: '#0f1a2c', third: '#8a652b', onThird: '#efe5cd' },
  },
  riso: {
    name: 'リソグラフ',
    accent: { bg: '#ff6b86', fg: '#1b2875', sub: '#1b2875', hot: '#1b2875', onHot: '#ffe98a' },
    paper: { bg: '#f7f2e6', fg: '#1b2875', sub: '#4a558f', hot: '#ff6b86', onHot: '#1b2875' },
    ink: { bg: '#1b2875', fg: '#f7f2e6', sub: '#bcc3ea', hot: '#ffd93b', onHot: '#1b2875' },
    alt: { bg: '#ffd93b', fg: '#1b2875', sub: '#39427f', hot: '#ff6b86', onHot: '#1b2875' },
    card: { bg: '#ffd93b', fg: '#1b2875', hot: '#ff6b86', onHot: '#1b2875', third: '#f7f2e6', onThird: '#1b2875' },
  },
};
THEMES.sumi.wall = THEMES.sumi.alt;
THEMES.brass.wall = THEMES.brass.alt;
THEMES.riso.wall = THEMES.riso.paper;

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** a を ratio だけ b に混ぜた色 */
const mix = (a, b, ratio) => {
  const [x, y] = [channels(a), channels(b)];
  return `#${x.map((v, i) => Math.round(v * ratio + y[i] * (1 - ratio)).toString(16).padStart(2, '0')).join('')}`;
};

/** 要素に配色を当てる。mark は強調しない図形、line は罫線 */
export const toneStyle = (tone) =>
  Object.entries({ ...tone, mark: mix(tone.fg, tone.bg, 0.42), line: mix(tone.fg, tone.bg, 0.2) })
    .map(([k, v]) => `--${k.toLowerCase()}:${v}`)
    .join(';');
