import { hourBeside, percent } from './stats.js';

/** X に貼る紹介文。140 字（半角 280 字ぶん）に収める */
export function shareText(stats, persona, masked) {
  const { span, total, rhythm, genres, authors, stars } = stats;
  const author = authors?.top[0];
  const name = [...author?.name ?? ''];
  const hour = rhythm && hourBeside(persona, rhythm);
  const [genre, next] = genres?.list ?? [];
  const lines = [
    `${span?.label ? `${span.label}の読書は` : 'わたしの本棚は'}${total.toLocaleString()}冊。称号は「${persona.title}」でした。`,
    hour && `よく買う時間：${hour}`,
    genres?.topShare && genre.n > (next?.n ?? 0) && `推しジャンル：${genre.name}（${percent(genres.topShare)}）`,
    author?.n > 1 && !masked && `推し著者：${name.length > 24 ? `${name.slice(0, 23).join('')}…` : author.name}（${author.n}冊）`,
    stars && `★5をつけた本：${stars.five}冊`,
    '#KindleWrapped',
  ];
  return lines.filter(Boolean).join('\n');
}
