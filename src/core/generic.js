import { cleanAuthors, splitAuthors } from './authors.js';
import { headerKey, parseCsv } from './csv.js';
import { pickGenre } from './genres.js';
import { cleanTitle } from './titles.js';
import { parseWhen } from './when.js';
import { LoadError } from './zip.js';

// headerKey を通した形で書く。同じ項目の列が複数あれば、先に書いたものを使う
const ALIASES = {
  title: ['title', 'productname', 'itemname', 'booktitle', '書名', '書籍名', '本のタイトル', '作品名', '商品名', 'タイトル'],
  author: ['author', 'authors', 'authorname', '著者', '著者名', '作者', '作者名', '作家'],
  date: ['orderdate', 'purchasedate', 'acquireddate', 'date', '注文日', '注文日時', '注文年月日', '購入日', '購入日時', '購入年月日', '購入日jst', '取得日', '日付', 'datepurchased', 'dateadded'],
  year: ['year', '年', '購入年'],
  genre: ['genre', 'genres', 'category', 'ジャンル', 'カテゴリ', 'カテゴリー', '分類'],
  favorite: ['favorite', 'お気に入り'],
  rating: ['rating', 'star', 'stars', 'myrating', '評価', '星'],
  pages: ['pages', 'numberofpages', 'ページ数', 'ページ'],
  read: ['read', '読了', '既読'],
  id: ['asin', 'isbn', 'id'],
};
const FIELD_OF = new Map(Object.entries(ALIASES).flatMap(([field, names]) => names.map((name) => [name, field])));

const YES = /^(true|1|yes|y|はい|[○◯〇◎★⭐♥❤✓✔✅]\uFE0F?|お気に入り|読了|既読|済み?|read)$/i;
// 「本格ミステリ」や「洋書」は、手作りの一覧ではジャンルとして使われる
const SHOP = /^(?:本(?!\p{sc=Han})|書籍|和書|電子書籍|kindle|books?\b)/iu;
const BOOK = /(?<!日)本(?![体革])|書籍|[和洋]書|kindle|コミック|マンガ|漫画|文庫|新書|雑誌|(?<!note|mac|chrome)book/i;
const NOT_BOOK = /家電|電化製品|家具|食料?品|飲料|雑貨|衣料|衣類|洋服|アパレル|化粧品|ビューティ|ドラッグストア|文房具|おもちゃ|玩具|ゲーム|ビデオ|DVD|ミュージック|アプリ|キッチン|用品|ファッション小物|シューズ|バッグ|ジュエリー|腕時計|ベビー|周辺機器|音響機器|PCソフト|工具|スポーツ&アウトドア|車&バイク|electronics|appliance|grocery|kitchen|office products|pet supplies|shoes|jewelry|clothing|apparel|beauty|toys?\b|video|digital music|\bapps?\b/i;

// 表計算や pandas が空欄の代わりに書き出す値
const NOTHING = /^(?:#?n\/a|#(?:value|ref|name)[!?]|null|none|nan|なし|無し|未分類|未設定|不明|[-‐–—―?\s]*)$/i;

const textOf = (value) => String(value ?? '').trim();
/** ASIN か ISBN が分かっている。表計算が丸めた 9784100000000 のような番号は、別の本と重なるので使わない */
export const hasNumber = ({ id }) => /^(?!\d+0{6}$)(?:[A-Z\d]{10}|97[89]\d{10})$/.test(id);
const isYes = (value) => YES.test(textOf(value).normalize('NFKC'));
const hasTitle = (names) => names.some((name) => FIELD_OF.get(headerKey(name)) === 'title');

const VOLUME = /巻|話|(?<!番)号|vol|issue|シリーズ番号|series.?(?:no|num|index)/i;
// 巻数のことも、ただの通し番号のこともある
const SERIAL = /^\s*(?:no|number|番号|#|.*冊目)\.?\s*$/i;

/** 10 桁の ISBN を 13 桁に直す。検査数字の合わない番号は、ただの通し番号なので触らない */
function toIsbn13(id) {
  const sum = (digits, weight) => [...digits].reduce((total, digit, i) => total + (digit === 'X' ? 10 : Number(digit)) * weight(i), 0);
  if (!/^\d{9}[\dX]$/.test(id) || sum(id, (i) => 10 - i) % 11) return id;
  const body = `978${id.slice(0, 9)}`;
  return `${body}${(10 - (sum(body, (i) => (i % 2 ? 3 : 1)) % 10)) % 10}`;
}

/** [見出し, 値] の並びを、別名表の項目名で引ける形にする */
function toRecord(pairs) {
  const isEmpty = (name, value) => (FIELD_OF.get(headerKey(name)) === 'title' ? !textOf(value) : NOTHING.test(textOf(value).normalize('NFKC')));
  const values = new Map(pairs.filter(([name, value]) => !isEmpty(name, value)).map(([name, value]) => [headerKey(name), value]));
  const record = {};
  for (const [field, names] of Object.entries(ALIASES)) {
    const name = names.find((key) => values.has(key));
    if (name) record[field] = values.get(name);
  }
  if (record.id) record.id = textOf(record.id).replaceAll('-', '').toUpperCase();
  if (hasNumber(record)) record.id = toIsbn13(record.id);
  const under = (names) => pairs.filter(([name]) => names.test(name.normalize('NFKC'))).map(([, value]) => textOf(value)).join();
  record.volume = under(VOLUME);
  record.serial = under(SERIAL);
  return record;
}

function parseRating(value) {
  // Amazon の「5つ星のうち3.0」は 3
  const text = textOf(value).normalize('NFKC').replace(/^.*のうち/, '');
  const star = Math.round(text.match(/\d+(\.\d+)?/)?.[0] ?? text.split(/[★⭐]/).length - 1);
  return star <= 5 ? star : 0;
}

const parsePages = (value) => Number(textOf(value).normalize('NFKC').replaceAll(',', '').match(/\d+/)?.[0] ?? 0);
// 「A (著), B (翻訳)」のように役割が書いてあれば、著者でない人を外す
const HELPER = /[^,、;/|&\r\n()]+\((?:翻訳|訳|共訳|監訳|監修|イラスト|挿絵|挿画|写真|解説|序文|translator|illustrator|foreword|introduction|narrator)[^()]*\)/gi;
function parseAuthors(value) {
  const text = [value ?? []].flat().map((author) => textOf(author?.name ?? author).normalize('NFKC')).join(',');
  const main = splitAuthors(text.replace(HELPER, ','));
  return main.length ? main : splitAuthors(text);
}
const parseGenres = (value) => [value ?? []].flat()
  .flatMap((genre) => textOf(genre).split(/[,/>;、]/)).map((genre) => genre.trim()).filter(Boolean);

/** 読み返した記録や引用の一覧では、1 冊が何行にもなる。巻数が別の列にあると書名も日付も同じ別の本が並ぶので、巻数も見比べる */
function distinct(records) {
  const found = new Map();
  for (const r of records) {
    const key = JSON.stringify(hasNumber(r) ? [r.id, r.volume] : [r.id, r.title, r.author, r.date, r.year, r.volume, r.serial]);
    found.set(key, { ...r, ...found.get(key) }); // ★や書名が 1 行目にしか無いことがある。後の行は空きを埋めるだけにする
  }
  return [...found.values()];
}

/** 番号が無い本と、番号が重なった本に連番を振る */
export function withUniqueIds(books) {
  const used = new Set();
  let serial = 0;
  return books.map((book) => {
    let { id } = book;
    while (!id || used.has(id)) id = String(++serial);
    used.add(id);
    return { ...book, id };
  });
}

function toBook(record) {
  const when = parseWhen(record.date, 'jst') ?? parseWhen(record.year, 'jst') ?? { y: 0, m: 0, d: 0, h: -1 };
  return {
    id: textOf(record.id),
    title: cleanTitle(textOf(record.title)),
    authors: parseAuthors(record.author),
    genre: pickGenre(parseGenres(record.genre)),
    ...when,
    star: isYes(record.favorite) ? 5 : parseRating(record.rating),
    read: isYes(record.read),
    pages: parsePages(record.pages),
    vol: Number(record.volume.normalize('NFKC').match(/\d+/)?.[0] ?? 0),
  };
}

export function withCleanAuthors(books) {
  const authors = cleanAuthors(new Map(books.map((book, i) => [i, book.authors])), (i) => books[i].genre);
  return books.map((book, i) => ({ ...book, authors: authors.get(i) }));
}

function toBooks(records) {
  return withCleanAuthors(withUniqueIds(records.map(toBook).filter((book) => book.title)));
}

export function booksFromJson(data) {
  const isBook = (item) => item && typeof item === 'object' && hasTitle(Object.keys(item));
  const list = [data, ...Object.values(data ?? {})].find((value) => Array.isArray(value) && value.some(isBook));
  if (!list) throw new LoadError('JSON の中に本の一覧が見つかりませんでした。title（書名）の入った一覧になっているか確かめてください。');
  return toBooks(distinct(list.filter(isBook).map((item) => toRecord(Object.entries(item)))));
}

function findHeader(rows) {
  const known = (row) => new Set(row.map((name) => FIELD_OF.get(headerKey(name))).filter(Boolean)).size;
  return rows.slice(0, 20).filter(hasTitle).reduce((best, row) => (best && known(best) >= known(row) ? best : row), null);
}

const ISBN = /^(?:97[89])?\d{9}[\dX]$/;
const EBOOK = /(?:Japanese|English|Kindle) Edition|Kindle\s*版/i;

/** 本以外の商品が並ぶ一覧から、本だけを残す */
function booksOnly(records, isOrders) {
  const genreOf = (record) => textOf(record.genre).normalize('NFKC');
  // 「マンガ」「ゲーム」は本だけの一覧にもある。売り場の名前があるときだけ、ほかの商品も混ざっているとみなす
  const isShop = records.some((record) => SHOP.test(genreOf(record)));
  if (!isOrders && !isShop) return records;
  const books = records.filter((record) => {
    const genre = genreOf(record);
    if (BOOK.test(genre) || (record.author && !isShop)) return true;
    if (NOT_BOOK.test(genre)) return false;
    if (record.author || ISBN.test(record.id) || EBOOK.test(record.title)) return true;
    // 手がかりの無い行。売り場で分けた一覧の「その他」や、分類の無い注文履歴は、本とは言えない
    return genre ? !isShop : !isOrders;
  });
  if (!books.length) throw new LoadError('この一覧には、本だと分かる行がありませんでした。Kindle.zip を入れるか、「著者」か「カテゴリ」の列を足してください。');
  return books;
}

export function booksFromCsv(text) {
  const rows = parseCsv(text);
  const header = findHeader(rows);
  if (!header) throw new LoadError('書名の列が見つかりませんでした。見出しの行に「書名」「タイトル」「title」のどれかを入れてください。');
  const records = distinct(rows.slice(rows.indexOf(header) + 1).map((row) => toRecord(header.map((name, i) => [name, row[i]]))));
  const has = (names) => header.some((name) => names.test(headerKey(name)));
  // 「書名」の列があれば、注文番号があっても本だけの一覧
  return toBooks(booksOnly(records, has(/^(?:orderid|注文番号)$/) && !has(/^(?:書名|書籍名|本のタイトル|booktitle)$/)));
}
