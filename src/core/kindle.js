import { cleanAuthors } from './authors.js';
import { headerKey, parseCsv } from './csv.js';
import { pickGenre } from './genres.js';
import { cleanTitle, NO_TITLE } from './titles.js';
import { parseWhen } from './when.js';
import { LoadError } from './zip.js';

// 許可リスト。ここに無い名前のファイルは中身を読まない
const FILES = {
  owner: /^Digital\.Content\.Ownership.*\.json$/i,
  author: /CustomerAuthorNameRelationship.*\.csv$/i,
  genre: /CustomerGenres.*\.csv$/i,
  tag: /CustomerTags.*\.csv$/i,
  read: /^Kindle\.Devices\.autoMarkAsRead.*\.csv$/i,
};
const ORIGINS = ['purchase', 'prime', 'gift', 'promotional'];
const PARALLEL = 24;

function kindOf(name) {
  const base = name.split(/[\\/]/).pop();
  return Object.keys(FILES).find((kind) => FILES[kind].test(base));
}

export const isKindleFile = (name) => Boolean(kindOf(name));
export const isOwnershipFile = (name) => kindOf(name) === 'owner';

// Amazon の書き出しは、空の項目に Not Available と入れる
const textOf = (value) => String(value ?? '').trim().replace(/^not (available|applicable)$/i, '');
const asinOf = (value) => textOf(value).toUpperCase();
const same = (value, expected) => textOf(value).toLowerCase() === expected;

function parseRecords(text) {
  try {
    return [JSON.parse(text)].flat();
  } catch {
    return text.split('\n').flatMap((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return [];
      }
    });
  }
}

const isOwned = (right) => same(right?.rightStatus, 'active')
  && ORIGINS.includes(textOf(right.origin?.originType).toLowerCase());

const orderOf = ({ y, m, d, h }) => (y ? ((y * 100 + m) * 100 + d) * 100 + h : Number.MAX_SAFE_INTEGER);
export const byDate = (a, b) => orderOf(a) - orderOf(b);

function ownedBooks(records) {
  const owned = new Map();
  for (const record of records) {
    const resource = record?.resource;
    if (!same(resource?.resourceType, 'kindleebook')) continue;
    const rights = [record.rights].flat().filter(isOwned);
    if (!rights.length) continue;
    const title = cleanTitle(textOf(resource['Product Name']));
    const id = asinOf(resource.ASIN) || `no-asin-${owned.size + 1}`;
    const dates = rights.map((right) => parseWhen(right.acquiredDate, 'utc') ?? { y: 0, m: 0, d: 0, h: -1 });
    const book = { id, title, ...dates.sort(byDate)[0] };
    const known = owned.get(id);
    const first = !known || byDate(book, known) < 0 ? book : known;
    owned.set(id, { ...first, title: first.title || title || known?.title });
  }
  return [...owned.values()].map((book) => ({ ...book, title: book.title || NO_TITLE })).sort(byDate);
}

/** ASIN ごとに、指定した列の値の組を出てきた順に集める。先頭の列が空の行は飛ばす */
function rowsByAsin(texts, asinName, ...names) {
  const found = new Map();
  for (const text of texts) {
    const [head = [], ...rows] = parseCsv(text);
    const keys = head.map(headerKey);
    const [asinAt, ...columns] = [asinName, ...names].map((name) => keys.indexOf(headerKey(name)));
    if (asinAt < 0 || columns[0] < 0) continue;
    for (const row of rows) {
      const asin = asinOf(row[asinAt]);
      const values = columns.map((at) => textOf(row[at]));
      if (!asin || !values[0]) continue;
      if (!found.has(asin)) found.set(asin, []);
      found.get(asin).push(values);
    }
  }
  return found;
}

function starOfTag(tag) {
  const text = tag.normalize('NFKC').replace(/⭐\uFE0F?/g, '★');
  if (/^★{1,5}☆*$/.test(text)) return text.lastIndexOf('★') + 1;
  const found = text.match(/^[★☆星] ?([1-5])$|^([1-5])[ -]?(?:stars?|[★☆]|つ?星)$/i);
  return found ? Number(found[1] ?? found[2]) : 0;
}

/** 評価を付け直すと前の行も期限付きで残るので、いちばん後まで有効なものを採る。期限の無い行は今も有効 */
function starOf(rows = []) {
  const order = (text) => orderOf(parseWhen(text, 'utc') ?? {});
  const [latest] = rows.map(([tag, start, end]) => [starOfTag(tag), order(end), order(start)])
    .filter(([star]) => star)
    .sort((a, b) => b[1] - a[1] || b[2] - a[2] || b[0] - a[0]);
  return latest?.[0] ?? 0;
}

const isMarked = (rows = []) => rows.some(([, mark]) => !/^(no?|false|0)$/i.test(mark));

export async function parseKindle(entries, onProgress) {
  const files = entries.filter((entry) => isKindleFile(entry.name));
  if (!files.some((file) => isOwnershipFile(file.name))) {
    throw new LoadError('本の一覧（Digital.Content.Ownership で始まるファイル）が見つかりませんでした。Amazon の「マイデータをリクエストする」で「Kindle」を選び、届いた Kindle.zip を解凍せずに入れてください。');
  }

  const texts = { owner: [], author: [], genre: [], tag: [], read: [] };
  let failure;
  const readText = async (file) => {
    try {
      return new TextDecoder().decode(await file.bytes());
    } catch (error) {
      if (isOwnershipFile(file.name)) failure ??= error;
      return '';
    }
  };
  for (let i = 0; i < files.length; i += PARALLEL) {
    const batch = files.slice(i, i + PARALLEL);
    const read = await Promise.all(batch.map(readText));
    batch.forEach((file, j) => texts[kindOf(file.name)].push(read[j]));
    onProgress?.(i + batch.length, files.length);
  }

  const books = ownedBooks(texts.owner.flatMap(parseRecords));
  if (!books.length) {
    throw failure ?? new LoadError('ファイルは開けましたが、購入した Kindle 本が 1 冊も見つかりませんでした。読み放題やサンプルだけの記録は数えません。本を買ったアカウントで Amazon からデータを取り寄せ直してください。');
  }

  const names = rowsByAsin(texts.author, 'ASIN', 'Author Name');
  const genres = rowsByAsin(texts.genre, 'ASIN', 'Genre');
  const tags = rowsByAsin(texts.tag, 'ASIN', 'Tag Name', 'Validity Start', 'Validity End');
  const marks = rowsByAsin(texts.read, 'active_ASIN', 'active_ASIN', 'file_auto_marked_as_read');
  const genreOf = (id) => pickGenre((genres.get(id) ?? []).flat());
  const authors = cleanAuthors(new Map(books.map(({ id }) => [id, (names.get(id) ?? []).flat()])), genreOf);
  return books.map((book) => ({
    ...book,
    authors: authors.get(book.id) ?? [],
    genre: genreOf(book.id),
    star: starOf(tags.get(book.id)),
    read: isMarked(marks.get(book.id)),
    pages: 0,
  }));
}
