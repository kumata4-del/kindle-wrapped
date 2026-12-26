import { READINGS } from './readings.js';

// 実測: 本当の読み 608 組の取りこぼしが 4、外国人名 136 × 日本人名 608 の総当たりで誤りが 2
const THRESHOLD = 0.6;
// 「ケン・リュウ」のように短い、切れ目が 1 つでない、「ー」を含む名前は、外国人名が偶然一致しやすい
const STRICT_THRESHOLD = 0.7;
// 同じ本に並んだことがない二人を結ぶときは、ほぼ全部が読めたときだけにする
const SURE = 0.95;

const VARIANTS = new Map(Object.entries({
  髙: '高', 﨑: '崎', 嵜: '崎', 濵: '浜', 濱: '浜', 邊: '辺', 邉: '辺', 齋: '斎', 齊: '斎', 斉: '斎', 澤: '沢', 國: '国',
  龍: '竜', 瀧: '滝', 櫻: '桜', 廣: '広', 眞: '真', 惠: '恵', 嶋: '島', 嶌: '島', 鷗: '鴎', 𠮷: '吉', 槇: '槙', 彌: '弥',
  德: '徳', 淵: '渕', 萬: '万', 榮: '栄', 圓: '円', 實: '実', 壽: '寿', 學: '学', 曾: '曽', 檜: '桧', 藪: '薮', 靜: '静',
  冨: '富', 穗: '穂', 黑: '黒', 淸: '清', 藏: '蔵', 濤: '涛', 會: '会', 條: '条', 豐: '豊', 傳: '伝',
}));
const foldVariants = (s) => s.replace(/\p{Script=Han}/gu, (c) => VARIANTS.get(c) ?? c);

const KANJI = /\p{Script=Han}/u;
const HIRAGANA = /[ぁ-ゖ]/;
const KATAKANA = /[ァ-ヺ]/;
const KANA_ONLY = /^[ぁ-ゖァ-ヺー\s・=.,]+$/;
const FOREIGN_SOUND = /[ァィゥェォヴ]/;
const SEPARATORS = /[\s・=.,]+/;

const tidy = (s) => String(s ?? '').normalize('NFKC').replace(/[·•‧]/g, '・').replace(/\s+/g, ' ').trim();
const toKatakana = (s) => s.replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
const toSeion = (s) => toKatakana(s).normalize('NFD').replace(/[\u3099\u309aー]/g, '').replace(/ヲ/g, 'オ');
const partsOf = (s) => s.split(SEPARATORS).filter(Boolean);

// ---- 読みの照合 ----

const U = 'ウクスツヌフムユル';
const I = 'イキシチニヒミイリ';

/** 訓読みの送り仮名を落とした語幹と連用形、促音便を足す（清 きよい→キヨ、正 ただす→タダ・タダシ、吉 キツ→キッ） */
function inflect(reading) {
  const kana = toKatakana(reading);
  const stem = kana.slice(0, -1);
  const last = kana.at(-1);
  const out = [kana];
  if (stem && kana !== reading && (U.includes(last) || last === 'イ')) {
    out.push(stem);
    if (U.includes(last)) out.push(stem + I[U.indexOf(last)]);
    if (/..[エケセテネヘメレシ]$/.test(stem)) out.push(stem.slice(0, -1));
  }
  if (stem && 'クツチキリ'.includes(last)) out.push(stem + 'ッ');
  return out;
}

let table;
function readingsOf(word) {
  if (!table) {
    table = new Map();
    const add = (key, readings) => {
      if (!table.has(key)) table.set(key, new Set());
      for (const r of readings) table.get(key).add(r);
    };
    for (const [, reading, isWord, kanji] of READINGS.matchAll(/([ぁ-ヺ]+)(=?)([^ぁ-ヺ]+)/g)) {
      const readings = inflect(reading);
      for (const key of isWord ? [kanji] : kanji) add(key, readings);
    }
  }
  return table.get(word) ?? (word.length === 1 && !KANJI.test(word) ? [word] : []);
}

const LONGEST_WORD = 4;

/** name の字の読みを左から順に当てて、対応が付いた「拍の数＋字の数」の最大 */
function explained(kana, name) {
  const chars = [...name];
  const best = [new Array(kana.length + 1).fill(0)];
  for (let j = 1; j <= chars.length; j++) {
    const row = [...best[j - 1]];
    for (let len = 1; len <= Math.min(LONGEST_WORD, j); len++) {
      for (const r of readingsOf(chars.slice(j - len, j).join(''))) {
        for (let i = kana.indexOf(r); i >= 0; i = kana.indexOf(r, i + 1)) {
          row[i + r.length] = Math.max(row[i + r.length], best[j - len][i] + r.length + len);
        }
      }
    }
    for (let i = 1; i <= kana.length; i++) row[i] = Math.max(row[i], row[i - 1]);
    best.push(row);
  }
  return best.at(-1).at(-1);
}

const cutsOf = (s) => [...s].slice(1).map((_, i) => [s.slice(0, i + 1), s.slice(i + 1)]);

/** 姓どうし・名どうしを組にする。片方にしか切れ目が無ければ、もう片方の切れ目を総当たりする */
function alignments(kanaParts, nameParts) {
  const kana = kanaParts.join('');
  const name = nameParts.join('');
  if (kanaParts.length === 2 && name.length > 1) {
    return (nameParts.length === 2 ? [nameParts] : cutsOf(name)).map(([a, b]) => [[kanaParts[0], a], [kanaParts[1], b]]);
  }
  if (kanaParts.length === 1 && nameParts.length === 2) {
    return cutsOf(kana).map(([a, b]) => [[a, nameParts[0]], [b, nameParts[1]]]);
  }
  return [[[kana, name]]];
}

const spellOut = (name) => foldVariants(tidy(name)).replace(/(\p{Script=Han})々/gu, '$1$1');

/** 読みで対応が付いた拍と字の割合（0–1） */
function readingScore(kana, name) {
  const reading = tidy(kana);
  const target = spellOut(name);
  if (!KANA_ONLY.test(reading) || (FOREIGN_SOUND.test(reading) && !/[ァ-ヺa-z]/i.test(target))) return 0;
  const kanaParts = partsOf(toSeion(reading));
  const nameParts = partsOf(toSeion(target));
  const joined = kanaParts.join('');
  if (!KANJI.test(target) && !/[a-z]/i.test(target)) return joined === nameParts.join('') ? 1 : 0;
  // 名前の中のかな（湊 かなえ の「かなえ」）は、読みにもそのまま出てくるはず
  if (nameParts.some((part) => part.match(/[ァ-ヺ]{2,}/g)?.some((run) => !joined.includes(run)))) return 0;
  // 「精神科医Tomy」の Tomy は読みの表に無いので、字数に入れない
  const total = joined.length + nameParts.join('').replace(KANJI.test(target) ? /[a-z\d@]/gi : '', '').length;
  const scores = alignments(kanaParts, nameParts).map((pairs) => {
    const hits = pairs.map(([k, n]) => explained(k, n));
    // 「カズキ」は「高橋 和希」の読みではない。姓か名の片方だけの一致は別の筆名とみなす
    return kanaParts.length === 1 && hits.includes(0) ? 0 : hits.reduce((a, b) => a + b, 0) / total;
  });
  return Math.max(0, ...scores);
}

function thresholdOf(kana) {
  const parts = partsOf(tidy(kana));
  return parts.length === 2 && parts.join('').length > 6 && !kana.includes('ー') ? THRESHOLD : STRICT_THRESHOLD;
}
export const isReadingOf = (kana, name) => readingScore(kana, name) >= thresholdOf(kana);

/** 蔵書全体から kana の持ち主の候補を引く関数を返す。総当たりは数千人で数十秒かかるので、最初と最後の字の読みで絞る */
function candidateFinder(people) {
  const lengths = [1, 2, 3, 4];
  const byStart = new Map();
  const ends = new Map();
  for (const [key, name] of people) {
    const word = partsOf(toSeion(spellOut(name))).join('');
    if (!word) continue;
    for (const start of new Set(lengths.flatMap((n) => [...readingsOf(word.slice(0, n))]))) {
      if (!byStart.has(start)) byStart.set(start, []);
      byStart.get(start).push(key);
    }
    ends.set(key, lengths.flatMap((n) => [...readingsOf(word.slice(-n))]));
  }
  return (kana) => {
    const reading = partsOf(toSeion(kana)).join('');
    const starts = [...reading].map((_, i) => reading.slice(0, i + 1));
    return new Set(starts.flatMap((start) => byStart.get(start) ?? []).filter((key) => ends.get(key).some((end) => reading.endsWith(end))));
  };
}

// ---- 表記の整理 ----

const ROLE = '(?:著者?|共著|編著|原著|編者?|編集|訳者?|共訳|監訳|翻訳者?|監修者?|原作|原案|作画|漫画|マンガ|写真|挿絵|装画|装丁|解説|構成|脚本|企画|協力|朗読|寄稿|ナレーター|ナレーション|その他|[作文]・絵|絵・文'
  + '|イラスト(?:レーター)?|キャラクター(?:デザイン|原案)|ほか|他|author|editor|translator|illustrator|narrator|contributor|foreword|introduction|photographer)';
// 「幸田 文」のように名前にもなる字は、括弧かコロンが付いているときだけ役割とみなす
const ANY_ROLE = `(?:${ROLE}|作|画|絵|文|監)`;
const listOf = (role) => `${role}(?:\\s*[・/,、&]\\s*${role})*`;
const BRACKETED_ROLE = new RegExp(`\\s*[(\\[【〔<]\\s*${listOf(ANY_ROLE)}\\s*[)\\]】〕>]\\s*`, 'gi');
const LEADING_ROLE = new RegExp(`^${listOf(ANY_ROLE)}\\s*:\\s*`, 'i');
const TRAILING_ROLE = new RegExp(`(?:\\s+${listOf(ROLE)}|(?<=[\\p{Script=Han}ぁ-ヺ])(?:著|訳|共著|編著|翻訳|監修|イラスト))$`, 'iu');
const BEFORE_ROLE = new RegExp(`\\s+(?=${listOf(ANY_ROLE)}\\s*:)`, 'gi');
const ROLE_ONLY = new RegExp(`^${listOf(ANY_ROLE)}$`, 'i');
const NOBODY = /^(?:unknown|not available|不明|著者不明)$/i;

const stripRole = (raw) => tidy(raw).replace(BRACKETED_ROLE, ' ').trim().replace(LEADING_ROLE, '').replace(TRAILING_ROLE, '').trim();
/** 表記揺れを同じ人とみなすための鍵 */
const keyOf = (name) => foldVariants(name).toLowerCase().replace(/[\s・.,'’=゠‐–ー-]/g, '')
  .replace(/ヴ([ァィェォ]?)/g, (_, vowel) => ({ ァ: 'バ', ィ: 'ビ', ェ: 'ベ', ォ: 'ボ' })[vowel] ?? 'ブ');
const isSomebody = (name) => keyOf(name) !== '' && !NOBODY.test(name) && !ROLE_ONLY.test(name);

export function splitAuthors(raw) {
  if (Array.isArray(raw)) return raw.flatMap(splitAuthors);
  return tidy(String(raw ?? '').replace(/[\r\n|｜]+/g, ',')).replace(BRACKETED_ROLE, ',')
    .replace(BEFORE_ROLE, ',')
    .replace(/(?:ほか|(?:その)?他)(?:\s*\d+\s*[名人])?(?=$|[,、;/&])/g, '')
    .split(/[,、;/&]/)
    .flatMap((part) => (part.split('・').every((name) => KANJI.test(name) && [...name.trim()].length >= 3) ? part.split('・') : part))
    .map(stripRole).filter(isSomebody);
}

const count = (tally, key) => tally.set(key, (tally.get(key) ?? 0) + 1);
const mostCommon = (tally) => [...tally].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
const tallyIn = (map, key) => map.get(key) ?? map.set(key, new Map()).get(key);

const isJapanese = (name) => KANJI.test(name) || HIRAGANA.test(name);
const canHaveReading = (name, kana) => KANJI.test(name) || (HIRAGANA.test(name) && !HIRAGANA.test(kana));

// 外国人名と分かる音が無いので、1 語だけで書かれると日本の筆名と区別できない古典の著者
const CLASSICS = /^(?:アリストテレス|エピクテトス|カフカ|カミュ|カント|キケロ|サルトル|スタンダール|スピノザ|セネカ|デカルト|トルストイ|バタイユ|パスカル|バルザック|プラトン|フロイト|フロム|ヘッセ|マキアヴェリ|マルクス|モンテスキュー|リルケ|アラン|アンデルセン|イソップ|イプセン|カズオ ?イシグロ|グリム|ジッド|セルバンテス|ゾラ|ソポクレス|ダンテ|ヘロドトス|ホッブズ|ホメロス|ミル|モンゴメリ|ラッセル|ワイルド)$/;
const DRAWN = ['マンガ', 'ライトノベル'];

/** 主著者らしさ。翻訳書ではカタカナの外国人名が著者で、漢字名は翻訳者。マンガとライトノベルのカタカナ名は、挿絵や作画のことが多い */
function rank(name, genre) {
  if (isJapanese(name)) return 2;
  if (!KATAKANA.test(name)) return 0;
  if (DRAWN.includes(genre)) return 1;
  // 「ダン ブラウン」「ハンス ロスリング」のような終わり方をする姓は日本にほぼ無い（ズは清水がある）
  if (/[ァィゥェォヴー]|[スドグブプフムルン]\s|\s\S+\s/.test(name) || CLASSICS.test(name)) return 4;
  return /[^\s・=.][・=.]+\s*[^\s・=.]/.test(name) ? 3 : 1;
}

/**
 * @param {Map<string, string[]>} byBook
 * @param {(id: string) => string} [genreOf]
 * @returns {Map<string, string[]>} 先頭が主著者
 */
export function cleanAuthors(byBook, genreOf = () => '') {
  const spellings = new Map();
  const books = new Map();
  for (const [id, raws] of byBook) {
    const names = raws.map(stripRole).filter(isSomebody);
    for (const name of names) count(tallyIn(spellings, keyOf(name)), name);
    books.set(id, [...new Set(names.map(keyOf))]);
  }
  const people = new Map([...spellings].map(([key, tally]) => [key, mostCommon(tally)]));

  /** keys のうち、kana を読みに持つ人。いなければ undefined */
  const ownerIn = (keys, kana, threshold) => {
    let owner;
    let best = threshold;
    for (const key of keys) {
      if (!canHaveReading(people.get(key), people.get(kana))) continue;
      const score = readingScore(people.get(kana), people.get(key));
      if (score > best || (score === best && !owner)) [owner, best] = [key, score];
    }
    return owner;
  };

  const readings = [...people.keys()].filter((key) => KANA_ONLY.test(people.get(key)));
  const votes = new Map();
  const dropped = new Map();
  for (const [id, keys] of books) {
    dropped.set(id, new Set());
    for (const kana of keys) {
      if (!KANA_ONLY.test(people.get(kana))) continue;
      const owner = ownerIn(keys, kana, thresholdOf(people.get(kana)));
      if (!owner) continue;
      dropped.get(id).add(kana);
      count(tallyIn(votes, kana), owner);
    }
  }
  const candidates = candidateFinder(people);
  const owners = new Map(readings.map((kana) => [
    kana, votes.has(kana) ? mostCommon(votes.get(kana)) : ownerIn(candidates(people.get(kana)), kana, SURE)]));
  // カタカナ → ひらがな → 漢字 と 2 段でつながることがある
  const resolve = (key) => owners.get(owners.get(key)) ?? owners.get(key) ?? key;

  const kept = [...books].map(([id, keys]) => [id, [...new Set(keys.filter((key) => !dropped.get(id).has(key)).map(resolve))]]);
  const owned = new Map();
  for (const key of kept.flatMap(([, keys]) => keys)) count(owned, key);
  const firstSeen = new Map([...owned.keys()].map((key, i) => [key, i]));
  // 「・」か空白かは一覧ごとに違う。いちばん外国人名らしい書き方で比べないと、翻訳者が先頭に来ることがある
  const rankOf = (key, genre) => Math.max(...[...spellings.get(key).keys()].map((name) => rank(name, genre)));
  return new Map(kept.map(([id, keys]) => {
    const genre = genreOf(id);
    // 原作と作画のように並び立つ二人は、蔵書に多いほうを先にする。本ごとの行の順に任せると、シリーズの途中で主著者が入れ替わる
    keys.sort((a, b) => rankOf(b, genre) - rankOf(a, genre) || owned.get(b) - owned.get(a) || firstSeen.get(a) - firstSeen.get(b));
    return [id, keys.map((key) => people.get(key)).map((name) => (isJapanese(name) ? name.replace(/\s/g, '') : name))];
  }));
}
