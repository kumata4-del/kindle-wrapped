// 数字の偏りから「読者タイプ」を 1 つ選ぶ。同じ蔵書からは必ず同じ称号になる。

import { percent } from './stats.js';

/** ふつう（base）を 0、はっきり偏っている（strong）を 1 とした強さ。1 を超えた分は控えめに数え、極端な 1 項目だけで決まらないようにする */
function lean(value, base, strong) {
  if (value == null) return 0;
  const x = (value - base) / (strong - base);
  return x > 1 ? 1 + (x - 1) / 4 : Math.max(0, x);
}

const starRate = (s) => (s.stars?.rated >= 10 ? s.stars.five / s.stars.rated : null);
const authorShare = (s) => (s.authors?.known >= 10 && s.authors.top[0].n >= 5 ? s.authors.top[0].share : null);
const genreShare = (s) => (s.genres?.known >= 10 ? s.genres.list[0].share : null);
/** least 冊に満たないシリーズは数えない */
const seriesShare = (s, least = 2) => (s.series && s.total >= 10 ? s.series.list.reduce((a, x) => a + (x.n >= least ? x.n : 0), 0) / s.total : null);
/** 記録の後半に買った冊数は、前半の何倍か */
function growth(s) {
  const m = s.timeline?.monthly ?? [];
  if (m.length < 12 || s.total < 24) return null;
  const half = Math.floor(m.length / 2);
  const add = (xs) => xs.reduce((a, b) => a + b, 0);
  const first = add(m.slice(0, half));
  return first ? add(m.slice(-half)) / first : null;
}

const nightFact = (s) => ['22時から3時台の購入', percent(s.rhythm.share.night)];
const genreFact = (s) => ['買ったジャンルの数', `${s.genres.list.length}`];
const totalFact = (s) => ['手に入れた本', `${s.total.toLocaleString()}冊`];

// name は縦書きで 2 行に割る位置で区切る。band は、時間帯の称号が指す時間帯（stats.js の RHYTHMS）。同じ強さなら上にあるものを採る
const TYPES = [
  {
    key: 'kaiyu',
    band: 'night',
    name: ['深夜の', '知的回遊魚'],
    lead: '街が眠るころ、本の海を泳ぎだす。',
    body: ({ genres: { list: [a, b] } }) => `夜更けに冴えた頭で、ジャンルの潮目を渡っていく読者。昨日は${a.name}、今夜は${b.name}。寝不足は、この読書の副産物です。`,
    score: (s) => Math.min(lean(s.rhythm?.share.night, 0.3, 0.5), lean(s.genres?.variety, 2.5, 5)) * 1.25,
    facts: (s) => [nightFact(s), genreFact(s)],
  },
  {
    key: 'library',
    name: ['一人図書館の', '館長'],
    lead: 'もう、貸出カードが必要です。',
    body: 'ひとりの本棚と呼ぶには、冊数が多すぎる読者。分類も選書も開館時間も、すべてあなたが決めています。',
    score: (s) => (s.total >= 100 ? lean(s.perMonth, 12, 22) : 0),
    facts: (s) => [totalFact(s), ['1ヶ月に迎える本', `${s.perMonth.toFixed(1)}冊`]],
  },
  {
    key: 'spree',
    name: ['一気買いの', '蒐集家'],
    lead: '火がついた日は、棚ごと連れて帰る。',
    body: 'ふだんは静かなのに、これと決めたら一気に集める読者。注文履歴には、忘れられない一日が残っています。',
    score: (s) => (s.total >= 20 ? lean(s.timeline?.spreeShare, 0.25, 0.5) : 0),
    facts: (s) => [['1日5冊以上買った日の本', percent(s.timeline.spreeShare)], ['いちばん買った日', `${s.timeline.topDay.n}冊`]],
  },
  {
    key: 'finisher',
    name: ['全巻そろえる', '完走者'],
    lead: '一巻を買うのは、最終巻を買う約束。',
    body: '長い物語から途中で降りない読者。背表紙の番号が途切れずに並ぶ眺めを、だれよりもよく知っています。',
    // 無料の 1 巻だけを集めた棚は、完走とは言えない
    score: (s) => lean(seriesShare(s, 5), 0.4, 0.7),
    facts: (s) => [['シリーズものの割合', percent(seriesShare(s))], ['いちばん長いシリーズ', `${s.series.list[0].n}冊`]],
  },
  {
    key: 'patron',
    name: ['推し作家の', '専属読者'],
    lead: '新刊が出た。理由はそれで足りる。',
    body: '信じた書き手を、最初の一冊から追いかける読者。本棚には、ひとりの作家のための特等席があります。',
    score: (s) => lean(authorShare(s), 0.12, 0.3),
    facts: (s) => [['いちばんの推し著者', `${s.authors.top[0].n}冊`], ['全体に占める割合', percent(s.authors.top[0].n / s.total)]],
  },
  {
    key: 'driller',
    name: ['一点を掘る', '地底探検家'],
    lead: '好きな地層を、底が見えるまで。',
    body: '気に入ったジャンルを見つけたら、どこまでも掘りつづける読者。この分野で困った友人は、まずあなたに聞くべきです。',
    score: (s) => lean(genreShare(s), 0.5, 0.75),
    facts: (s) => [[s.genres.list[0].name, percent(genreShare(s))], ['そのジャンルの本', `${s.genres.list[0].n}冊`]],
  },
  {
    key: 'explorer',
    name: ['ジャンル横断の', '冒険家'],
    lead: '本棚に、国境がない。',
    body: ({ genres: { list: [a, b, c] } }) => `${a.name}の隣に${b.name}、その隣に${c.name}。分類表のほうが追いつかない読者。次の一冊を予想できた人は、まだいません。`,
    score: (s) => (s.genres?.known >= 10 ? lean(s.genres.variety, 5, 9) : 0),
    facts: (s) => [genreFact(s), ['1位のジャンルでも', percent(genreShare(s))]],
  },
  {
    key: 'owl',
    band: 'night',
    name: ['夜ふけの', '書店主'],
    lead: 'よその店が閉まるころ、開店します。',
    body: '一日のおわりに静かな画面をひらき、もう一冊だけ、と棚に並べていく読者。それが一冊で終わった夜は、あまりないはずです。',
    score: (s) => lean(s.rhythm?.share.night, 0.35, 0.6),
    facts: (s) => [nightFact(s), totalFact(s)],
  },
  {
    key: 'dawn',
    band: 'morning',
    name: ['夜明けの', 'ページめくり'],
    lead: '目覚ましより先に、本をひらく。',
    body: 'だれにも邪魔されない時間が朝にあると知っている読者。あなたの一日は、もう一章ぶん先に始まっています。',
    score: (s) => lean(s.rhythm?.share.morning, 0.15, 0.35),
    facts: (s) => [['4時から6時台の購入', percent(s.rhythm.share.morning)], totalFact(s)],
  },
  {
    key: 'commuter',
    band: 'commute',
    name: ['車窓の', '読書家'],
    lead: '改札を抜けたら、次の一冊。',
    body: '行きと帰りの電車で、読む本も買う本も決まっていく読者。乗り過ごした駅の数だけ、いい本に出会ってきました。',
    score: (s) => lean(s.rhythm?.share.commute, 0.3, 0.55),
    facts: (s) => [['平日の朝夕の購入', percent(s.rhythm.share.commute)], totalFact(s)],
  },
  {
    key: 'lunch',
    band: 'lunch',
    name: ['昼休みの', '密猟者'],
    lead: '午後の始業まで、あと10分。',
    body: 'ごはんのあとの短い時間に、獲物を一冊しとめて戻る読者。同僚はまだ、その成果に気づいていません。',
    score: (s) => lean(s.rhythm?.share.lunch, 0.22, 0.45),
    facts: (s) => [['11時から13時台の購入', percent(s.rhythm.share.lunch)], totalFact(s)],
  },
  {
    key: 'weekender',
    name: ['週末だけの', '館長'],
    lead: '平日は休館、土日に開きます。',
    body: '一週間ためた読みたさを、休みの日にまとめて解き放つ読者。館長の機嫌がいちばんいいのは、予定のない午後です。',
    score: (s) => lean(s.rhythm?.share.weekend, 0.6, 0.75),
    facts: (s) => [['土日の購入', percent(s.rhythm.share.weekend)], totalFact(s)],
  },
  {
    key: 'strict',
    name: ['星を惜しむ', '目利き'],
    lead: '★5は、めったに出ない。',
    body: 'たくさん読んで、ほんの少しだけ褒める読者。だからこそ、この人の★5には重みがあります。',
    score: (s) => (starRate(s) == null ? 0 : lean(-starRate(s), -0.15, -0.04)),
    facts: (s) => [['評価した本', `${s.stars.rated}冊`], ['そのうち★5', `${s.stars.five}冊`]],
  },
  {
    key: 'generous',
    name: ['惜しみなく', '星を贈る人'],
    lead: '良い本は、良いと言う。',
    body: 'おもしろかった気持ちを、きちんと星にして残す読者。作家がいちばん隣にいてほしいのは、こういう人です。',
    // 評価がすべて★5なら、お気に入り印しか無いデータなので気前の良さは分からない。評価した本が少なければ、惜しみなくとは言えない
    score: (s) => (starRate(s) === 1 || s.stars?.rated < s.total * 0.3 ? 0 : lean(starRate(s), 0.4, 0.7)),
    facts: (s) => [['評価した本', `${s.stars.rated}冊`], ['そのうち★5', percent(starRate(s))]],
  },
  {
    key: 'tsundoku',
    name: ['積ん読の', '建築家'],
    lead: '積むのも、読書のうち。',
    body: '読む速さを、出会う速さがいつも追い越していく読者。基礎工事は万全、完成予定日は未定です。',
    // 読了印は端末が自動で付けた分しか無い。印の無さは弱い根拠なので、ほかにはっきりした癖があれば譲る
    score: (s) => (s.read && s.total >= 50 ? Math.min(0.6, lean(1 - s.read.share, 0.55, 0.85)) : 0),
    facts: (s) => [['読了印のない本', `${(s.total - s.read.n).toLocaleString()}冊`], ['積んだ高さ', `約${s.stack.meters.toFixed(1)}m`]],
  },
  {
    key: 'ironman',
    name: ['読み切る', '鉄人'],
    lead: '買った本は、読む。',
    body: 'あたりまえのようで、いちばん難しいことを続けている読者。積ん読という言葉が、この本棚ではほこりをかぶっています。',
    score: (s) => (s.total >= 10 ? lean(s.read?.share, 0.8, 0.98) : 0),
    facts: (s) => [['読了印のある本', `${s.read.n.toLocaleString()}冊`], ['読み切った割合', percent(s.read.share)]],
  },
  {
    key: 'rising',
    name: ['加速する', '本の虫'],
    lead: 'きのうより、もっと。',
    body: '読むほどに読みたい本が増えていく読者。購入グラフは右肩上がり、本棚の空きは右肩下がりです。',
    score: (s) => lean(growth(s), 1.5, 3),
    facts: (s) => [['後半に買った冊数', `前半の${growth(s).toFixed(1)}倍`], totalFact(s)],
  },
  {
    key: 'season',
    name: ['季節風の', '読み手'],
    lead: 'その季節が来ると、本が増える。',
    body: '気温や日の長さと一緒に、読みたい気持ちが満ちてくる読者。本棚を見れば、いつが読書の旬かすぐに分かります。',
    // 記録が 1 年に満たないと、暦の都合だけで季節が偏る。2 つの季節が並んでいたら、どちらが旬とも言えない
    score: (s) => (s.total >= 20 && s.span?.months >= 12 && s.rhythm?.topSeason.clear ? lean(s.rhythm.topSeason.share, 0.38, 0.6) : 0),
    facts: (s) => [[`${s.rhythm.topSeason.name}に買った本`, percent(s.rhythm.topSeason.share)], totalFact(s)],
  },
  {
    key: 'steady',
    name: ['月刊わたしの', '編集長'],
    lead: '毎月、きちんと本が届く。',
    body: '多すぎず、途切れず、自分だけの定期便を続けてきた読者。その一定の歩幅が、いちばん遠くまで行けます。',
    score: (s) => (s.timeline?.monthly.length >= 12 && s.timeline.monthly.every(Boolean) && s.total >= 24 ? lean(-s.timeline.unevenness, -0.55, -0.2) : 0),
    facts: (s) => [['本を買った月', `${s.timeline.monthly.length}ヶ月中${s.timeline.monthly.filter(Boolean).length}ヶ月`], ['1ヶ月に迎える本', `${s.perMonth.toFixed(1)}冊`]],
  },
  {
    key: 'wander',
    name: ['気ままな', '栞の旅人'],
    lead: '読みたいときに、読みたい本を。',
    body: '流行にも締め切りにも追われず、気になったページで足を止める読者。寄り道の多い本棚ほど、歩いて楽しいものです。',
    score: () => 0.1,
    facts: (s) => [totalFact(s)],
  },
];

export const PERSONA_KEYS = TYPES.map((t) => t.key);

const CLEAR = 0.4;

/**
 * @param {ReturnType<import('./stats.js').analyze>} stats
 * @param {typeof stats} [usual] 年別のときに渡す全期間の集計。はっきり出た癖のうち、ふだんより強いものを選ぶ
 */
export function personaOf(stats, usual) {
  const scored = TYPES.map((type) => {
    const score = type.score(stats);
    return { type, score, rank: score - (usual ? type.score(usual) / 2 : 0) };
  });
  const clear = scored.filter((s) => s.score >= CLEAR);
  const { type } = (clear.length ? clear : scored).reduce((a, b) => (b.rank > a.rank ? b : a));
  const { key, band, name, lead, body, facts } = type;
  return { key, band, name, title: name.join(''), lead, body: typeof body === 'function' ? body(stats) : body, facts: facts(stats) };
}
