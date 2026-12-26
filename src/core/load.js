import { decodeText } from './csv.js';
import { booksFromCsv, booksFromJson, hasNumber, withCleanAuthors, withUniqueIds } from './generic.js';
import { byDate, isKindleFile, parseKindle } from './kindle.js';
import { isSecret, LoadError, openZip } from './zip.js';

export { LoadError };

const UNREADABLE = 'ファイルを読み取れませんでした。ほかのアプリで開いていれば閉じて、もう一度入れてください。';
const EMPTY = '本の記録が見つかりませんでした。Amazon から届いた Kindle.zip か、書名の入った CSV・JSON を入れてください。';

// 切り分けた ZIP の片割れ（.z01 や .zip.002 など）も、黙って抜かしたり、一覧とみなして全体を開いたりしないよう、ZIP として扱う
const ZIP_NAME = /\.z(ip(\.\d+)?|\d\d)$/i;
// 読めないファイルは ZIP でないことにしておく。このあと readFile が、ファイル名を付けて知らせる
const isZip = async (file) => ZIP_NAME.test(file.name) || /^PK(\x03\x04|\x07\x08)/.test(await file.slice(0, 4).text().catch(() => ''));

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** 所有権 JSON は後でまとめて読むので kindle に足し、それ以外は本にして返す */
async function readFile(file, kindle) {
  const buffer = await file.arrayBuffer();
  const text = decodeText(buffer);
  if (/"resource"\s*:/.test(text) && /"rights"\s*:/.test(text)) {
    kindle.push([{ name: 'Digital.Content.Ownership.json', bytes: async () => buffer }]);
    return [];
  }
  const data = parseJson(text);
  const isJson = data && typeof data === 'object';
  if (!isJson && /\.json$/i.test(file.name)) throw new LoadError('JSON ファイルの中身が壊れていて読めませんでした。書き出し直して、もう一度入れてください。');
  const books = isJson ? booksFromJson(data) : booksFromCsv(text);
  if (!books.length) throw new LoadError(EMPTY);
  return books;
}

async function readAll(files, onProgress) {
  // 解凍済みの Kindle フォルダ。まるごと選ばれることがあるので、許可リストに無いファイルは開かない
  if (files.some((file) => isKindleFile(file.name))) {
    const loose = files.map((file) => ({ name: file.name, bytes: () => file.arrayBuffer() }));
    const zips = await Promise.all(files.filter((file) => ZIP_NAME.test(file.name)).map(openZip));
    return [await parseKindle([...loose, ...zips.flat()], onProgress)];
  }

  const kindle = [];
  const lists = [];
  const broken = [];
  let failure;
  for (const file of files) {
    // .xlsx の中身は ZIP なので、Kindle.zip と取り違えないうちに断る
    if (/\.(xls[xmb]?|ods|numbers)$/i.test(file.name)) throw new LoadError('Excel や Numbers のファイルは読めません。CSV で保存し直してから入れてください。');
    // Amazon は大きなデータを Kindle-1.zip, Kindle-2.zip に分けることがあるので、まとめて 1 つとして読む。
    // 片方が壊れていたら、半分だけの集計を見せずにここで止める
    if (await isZip(file)) kindle.push((await openZip(file)).filter((entry) => isKindleFile(entry.name)));
    else {
      try {
        // ZIP に見えないほど壊れた Kindle.zip を、一覧とみなして全体を開かない
        if (!/\.(json|csv|tsv|txt)$/i.test(file.name)) throw new LoadError('この形式のファイルは読めません。Kindle.zip か、書名の入った CSV・JSON を入れてください。');
        lists.push(await readFile(file, kindle));
      } catch (error) {
        const { message } = error instanceof LoadError ? error : { message: UNREADABLE };
        failure ??= new LoadError(files.length > 1 ? `${file.name}：${message}` : message, { cause: error });
        broken.push(file.name);
      }
    }
  }
  // 同じ本が CSV にもあれば、時刻や★のある Kindle 側を残したいので先頭に置く
  if (kindle.length) lists.unshift(await parseKindle(kindle.flat(), onProgress));
  if (!lists.flat().length) throw failure ?? new LoadError(EMPTY);
  // 読めない一覧を黙って抜かすと、残りの冊数が全部に見える。Kindle.zip があれば、Kindle の本はそろっている
  if (failure && !kindle.length) throw new LoadError(`${failure.message}${broken.length > 1 ? broken.join('、') : 'このファイル'}を外せば、残りだけで作れます。`);
  return lists;
}

/** 書名が同じで番号の一致しない 2 冊を、同じ本とみなすか */
function isSame(a, b) {
  const isIsbn = ({ id }) => /^\d/.test(id);
  const numbered = [a, b].filter(hasNumber).length;
  // ASIN どうし、ISBN どうしなら、番号が違えば別の本
  if (numbered === 2 && isIsbn(a) === isIsbn(b)) return false;
  if (a.vol && b.vol && a.vol !== b.vol) return false;
  // 番号の無い一覧どうしは、日付も見比べる
  if (!numbered && a.y && b.y && (a.y !== b.y || a.m !== b.m || a.d !== b.d)) return false;
  return !a.authors.length || !b.authors.length || a.authors.some((name) => b.authors.includes(name));
}

/** 空いている項目だけを、同じ本のもう 1 つの記録で埋める */
function fillGaps(book, other) {
  if (!book.y) Object.assign(book, { y: other.y, m: other.m, d: other.d, h: other.h });
  if (!book.authors.length) book.authors = other.authors;
  for (const key of ['genre', 'star', 'read', 'pages', 'vol']) book[key] ||= other[key];
}

/** 一覧をまたいで同じ本を 1 冊にする。1 つの一覧の中では、書名も日付も同じ別の巻が並ぶことがあるので比べない */
function mergeSame(lists) {
  if (lists.length < 2) return lists.flat();
  // 著者名の書き方は一覧ごとに違う。先に全部でそろえてから見比べる
  const from = lists.flatMap((books, i) => books.map(() => i));
  const all = withCleanAuthors(lists.flat());
  const kept = [];
  // 番号のある一覧を先に置き、渡された順で結果が変わらないようにする
  for (const i of [...lists.keys()].sort((a, b) => lists[b].some(hasNumber) - lists[a].some(hasNumber))) {
    const free = new Set(kept);
    const byId = new Map(kept.filter(hasNumber).map((book) => [book.id, book]));
    const byTitle = new Map(kept.map((book) => [book.title, []]));
    for (const book of kept) byTitle.get(book.title).push(book);
    const books = all.filter((_, at) => from[at] === i);
    // 1 冊は 1 冊とだけ合わせる。書名が同じ別の巻まで除かない。番号の合う相手から先に決める
    for (const book of books.sort((a, b) => byId.has(b.id) - byId.has(a.id))) {
      const twin = byId.get(book.id) ?? byTitle.get(book.title)?.find((old) => free.has(old) && isSame(old, book));
      if (twin) fillGaps(twin, book);
      else kept.push(book);
      free.delete(twin);
    }
  }
  return withUniqueIds(kept);
}

// 何日ぶんもの記録が全部同じ時刻なら、日付だけの記録に仮の時刻が付いたものとみなす
function dropFakeHours(books) {
  const timed = books.filter((book) => book.h >= 0);
  const kinds = (of) => new Set(timed.map(of)).size;
  // 1 日だけなら、まとめ買いの本当の時刻かもしれない。ただし 0 時は、時刻の無い日付が化けたもの
  if (timed.length < 5 || kinds((book) => book.h) > 1 || (timed[0].h && kinds((book) => `${book.y}/${book.m}/${book.d}`) < 2)) return books;
  return books.map((book) => ({ ...book, h: -1 }));
}

/** 読めた本を古い順に返す。日付の無い本は最後 */
export async function loadFiles(files, onProgress) {
  try {
    const safe = [...files].filter((file) => !isSecret(file.name));
    return dropFakeHours(mergeSame((await readAll(safe, onProgress)).map(dropFakeHours))).sort(byDate);
  } catch (error) {
    throw error instanceof LoadError ? error : new LoadError(UNREADABLE, { cause: error });
  }
}

async function filesInFolder(folder) {
  const reader = folder.createReader();
  const files = [];
  for (;;) {
    const entries = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
    if (!entries.length) return files;
    const found = await Promise.all(entries.map((entry) => {
      if (entry.isDirectory) return filesInFolder(entry);
      return isKindleFile(entry.name) || (/^kindle/i.test(entry.name) && ZIP_NAME.test(entry.name)) ? new Promise((resolve, reject) => entry.file(resolve, reject)) : [];
    }));
    for (const file of found.flat()) files.push(file);
  }
}

export async function filesFromDrop(dataTransfer) {
  // 最初の await を過ぎると DataTransferItem は空になるので、先に全部取り出す
  const dropped = [...dataTransfer.items].filter((item) => item.kind === 'file').map((item) => {
    const entry = item.webkitGetAsEntry?.();
    return entry?.isDirectory ? entry : item.getAsFile();
  });
  try {
    const files = await Promise.all(dropped.map((item) => (item?.isDirectory ? filesInFolder(item) : item ?? [])));
    return files.flat();
  } catch (error) {
    throw new LoadError(UNREADABLE, { cause: error });
  }
}
