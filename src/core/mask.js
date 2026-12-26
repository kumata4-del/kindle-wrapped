// 伏せ字モード。著者名と書名を活版の伏せ字「〓」に置き換え、数字とジャンルだけを残す。
// スライド・画像・紹介文はすべてこの後の値から作るので、置き換えはここ 1 か所で済む。
export const GETA = '〓〓〓〓';

/** @param {ReturnType<import('./stats.js').analyze>} s */
export function maskNames(s) {
  const { timeline, authors, stars, series } = s;
  const hide = (x) => x && { ...x, name: GETA };
  const hideSeries = (x) => x && { ...x, name: GETA, author: GETA };
  const topDay = timeline?.topDay;
  return {
    ...s,
    timeline: timeline && { ...timeline, topDay: topDay && { ...topDay, titles: topDay.titles.map(() => GETA), series: hideSeries(topDay.series) } },
    authors: authors && { ...authors, top: authors.top.map((a) => ({ ...a, name: GETA, work: GETA })) },
    stars: stars && { ...stars, author: hide(stars.author), picks: stars.picks.map(() => GETA) },
    series: series && { ...series, list: series.list.map(hideSeries) },
  };
}
