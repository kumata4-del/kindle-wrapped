// 架空の蔵書設定から、いつ実行しても同じ本棚を作る。
// shelves に書いた本は必ず全部入る。残りの冊数を tail（一冊きりの著者の本）で埋めて years の合計に合わせる。

/**
 * @typedef {Object} LibraryConfig
 * @property {number} seed
 * @property {string} since   最初の日 'YYYY-MM-DD'
 * @property {string} until   最後の日 'YYYY-MM-DD'
 * @property {Record<number, number>} years   年ごとの冊数
 * @property {number[]} months  12 か月の買いやすさ（1 月から）
 * @property {number[]} dows    曜日の買いやすさ（日曜から 7 つ）
 * @property {number[]} hours   24 時間の買いやすさ（0 時から）
 * @property {number} burst     同じ会計でもう 1 冊買う確率
 * @property {number} rated     ★をつける確率
 * @property {number} love      ★をつけた本のうち ★5 の確率（棚ごとの love が優先）
 * @property {number} read      読了印がつく確率
 * @property {{date: string, hour: number, n: number, author?: string}[]} sprees  まとめ買いの日。author を書くとその著者の本から先に買う
 * @property {{author: string, genre: string, from: number, to: number, love?: number, works?: string[], series?: [string, number][]}[]} shelves
 * @property {{genre: string, weight: Record<number, number>, titles: string[]}[]} tail
 * @property {{family: string[], given: string[]}} names  tail の著者名
 */

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAY = 86400000;

/** @param {LibraryConfig} cfg @returns {import('../core/stats.js').Book[]} */
export function makeLibrary(cfg) {
  const rnd = rng(cfg.seed);
  const weighted = (weights) => {
    let r = rnd() * weights.reduce((a, b) => a + b, 0);
    return Math.max(0, weights.findIndex((w) => (r -= w) < 0));
  };
  const years = Object.keys(cfg.years).map(Number);
  const shelf = new Map(years.map((y) => [y, []]));

  for (const s of cfg.shelves) {
    const span = s.to - s.from + 1;
    const put = (title, y, order) => shelf.get(y).push({ title, author: s.author, genre: s.genre, love: s.love ?? cfg.love, order });
    for (const [name, vols] of s.series ?? []) {
      const start = rnd();
      for (let v = 0; v < vols; v++) {
        const at = (v / vols) * span;
        put(`${name} ${v + 1}`, s.from + Math.floor(at), start * 0.3 + (at % 1) * 0.7);
      }
    }
    for (const title of s.works ?? []) put(title, s.from + Math.floor(rnd() * span), rnd());
  }

  const pools = cfg.tail.map((t) => ({ ...t, titles: [...t.titles] }));
  const used = new Set(cfg.shelves.map((s) => s.author));
  const newAuthor = () => {
    for (;;) {
      const name = cfg.names.family[weighted(cfg.names.family.map(() => 1))] + cfg.names.given[weighted(cfg.names.given.map(() => 1))];
      if (!used.has(name)) return used.add(name), name;
    }
  };
  for (const y of years) {
    const list = shelf.get(y);
    const need = cfg.years[y] - list.length;
    if (need < 0) throw new Error(`${y}年: shelves の本が ${-need} 冊多い`);
    for (let i = 0; i < need; i++) {
      const pool = pools[weighted(pools.map((p) => (p.titles.length ? p.weight[y] ?? 0 : 0)))];
      if (!pool?.titles.length) throw new Error(`${y}年: tail の書名が足りない`);
      const [title] = pool.titles.splice(Math.floor(rnd() * pool.titles.length), 1);
      list.push({ title, author: newAuthor(), genre: pool.genre, love: cfg.love, order: rnd() });
    }
  }

  const books = [];
  for (const y of years) {
    const list = shelf.get(y).sort((a, b) => a.order - b.order);
    const first = Math.max(Date.UTC(y, 0, 1), Date.parse(cfg.since));
    const last = Math.min(Date.UTC(y, 11, 31), Date.parse(cfg.until));
    const days = [];
    for (let t = first; t <= last; t += DAY) days.push(t);
    const dayWeights = days.map((t) => cfg.months[new Date(t).getUTCMonth()] * cfg.dows[new Date(t).getUTCDay()]);
    const stamp = (book, t, h) => {
      const date = new Date(t);
      Object.assign(book, { y, m: date.getUTCMonth() + 1, d: date.getUTCDate(), h, t: t + h * 3600000 });
    };

    for (const s of cfg.sprees.filter((x) => +x.date.slice(0, 4) === y)) {
      const free = list.filter((b) => !b.t);
      const picks = [...free.filter((b) => b.author === s.author), ...free.filter((b) => b.author !== s.author)].slice(0, s.n);
      for (const b of picks) stamp(b, Date.parse(s.date), s.hour);
    }
    const rest = list.filter((b) => !b.t);
    const visits = [];
    while (visits.length < rest.length) {
      const visit = [days[weighted(dayWeights)], weighted(cfg.hours)];
      do visits.push(visit);
      while (visits.length < rest.length && rnd() < cfg.burst);
    }
    visits.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    rest.forEach((b, i) => stamp(b, ...visits[i]));
    books.push(...list);
  }

  books.sort((a, b) => a.t - b.t);
  return books.map(({ title, author, genre, love, y, m, d, h }, i) => ({
    id: `S${i + 1}`,
    title,
    authors: [author],
    genre,
    y, m, d, h,
    star: rnd() < cfg.rated ? (rnd() < love ? 5 : [4, 4, 4, 3, 3, 3, 3, 2, 1][Math.floor(rnd() * 9)]) : 0,
    read: rnd() < cfg.read,
    pages: 0,
  }));
}
