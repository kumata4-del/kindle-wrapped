import { hourName, percent } from './stats.js';

/** X に貼る紹介文。140 字（半角 280 字ぶん）に収める */
export function shareText(stats, persona, masked) {
  const { span, total, rhythm, genres, authors, stars } = stats;
  const author = authors?.top[0];
  const lines = [
    `${span ? `${span.label}の読書は` : 'わたしの本棚は'}${total.toLocaleString()}冊。称号は「${persona.title}」でした。`,
    rhythm?.hours && `よく買う時間：${hourName(rhythm.peakHour)}`,
    genres && `推しジャンル：${genres.list[0].name}（${percent(genres.list[0].share)}）`,
    author?.n > 1 && !masked && `推し著者：${author.name.length > 24 ? `${author.name.slice(0, 23)}…` : author.name}（${author.n}冊）`,
    stars && `★5をつけた本：${stars.five}冊`,
    '#KindleWrapped',
  ];
  return lines.filter(Boolean).join('\n');
}
