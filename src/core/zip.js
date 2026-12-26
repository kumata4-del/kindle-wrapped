/** message をそのまま画面に出すエラー */
export class LoadError extends Error {
  name = 'LoadError';
}

const END_SIZE = 22;
const END64_SIZE = 56 + 20; // ZIP64 のとき、終端の手前に入る 2 つの印
const MAX_COMMENT = 0xffff;
const RECORD_SIZE = 46; // 目次（中央ディレクトリ）1 件の、ファイル名を除いた長さ
export const PARALLEL = 24; // 一度に読むファイルの数
const FULL = 0xffffffff; // 32 ビットに収まらず、ZIP64 の欄に書いてあるという印
const BROKEN = 'ZIP ファイルとして読み取れませんでした。ダウンロードが途中で止まったか、別の種類のファイルの可能性があります。もう一度ダウンロードして、そのまま入れてください。';

/** Wi-Fi の名前とパスワードが入ったファイル。どの経路で渡されても開かない */
export const isSecret = (name) => /credentials/i.test(name);

const check = (ok) => { if (!ok) throw new LoadError(BROKEN); };

async function read(blob, start, size) {
  const view = new DataView(await blob.slice(start, start + size).arrayBuffer());
  check(view.byteLength === size);
  return view;
}

const u64 = (view, at) => Number(view.getBigUint64(at, true));

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let bit = 0; bit < 8; bit++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n;
});
function crc32(buffer) {
  let crc = -1;
  for (const byte of new Uint8Array(buffer)) crc = (crc >>> 8) ^ CRC[(crc ^ byte) & 0xff];
  return ~crc >>> 0;
}

/**
 * 末尾の 22 バイトに終端の印が無ければ、コメントのぶんだけさかのぼって探す。
 * 目次は 1 件でも 46 バイトを超えるので、46 バイトずつなら、行き過ぎてもファイルの中身には触れない
 */
async function findEnd(blob) {
  const first = Math.max(0, blob.size - END_SIZE - MAX_COMMENT);
  let to = blob.size - END_SIZE + 1;
  for (let from = to - 1; to > first; from = Math.max(first, to - RECORD_SIZE)) {
    const view = await read(blob, from, to - from + END_SIZE - 1);
    for (let at = to - from - 1; at >= 0; at--) {
      if (view.getUint32(at, true) !== 0x06054b50) continue;
      const end = { start: from + at, count: view.getUint16(at + 10, true), size: view.getUint32(at + 12, true), offset: view.getUint32(at + 16, true) };
      if (end.start + END_SIZE + view.getUint16(at + 20, true) === blob.size) return end;
      // 長さが合わなくても、直前に目次があれば本物の終端。壊れているので、さかのぼって中身に触れる前に止める
      check(end.offset !== FULL && ![0, END64_SIZE].includes(end.start - end.offset - end.size));
    }
    to = from;
  }
  throw new LoadError(BROKEN);
}

async function findDirectory(blob) {
  let { start, count, size, offset } = await findEnd(blob);
  // ZIP64 の印は、終端からあると分かるときだけ探す。目次を消された ZIP では、そこは最後のファイルの中身になる
  if (start >= 20 && ([size, offset].includes(FULL) || start - offset - size === END64_SIZE) && (await read(blob, start - 20, 4)).getUint32(0, true) === 0x07064b50) {
    // ZIP64 の終端は、書いてある位置を信じずに、必ずあるはずの直前から読む
    start -= END64_SIZE;
    const end = await read(blob, start, 56);
    check(end.getUint32(0, true) === 0x06064b50);
    [count, size, offset] = [32, 40, 48].map((at) => u64(end, at));
  }
  // 目次は終端の直前まで続く。違う場所を指していたら、そこにある別のファイルを読まされる
  check(offset + size === start);
  if (size) check((await read(blob, offset, 4)).getUint32(0, true) === 0x02014b50);
  return { count, offset, view: await read(blob, offset, size) };
}

function readZip64(view, at, end, entry) {
  while (at + 4 <= end) {
    const id = view.getUint16(at, true);
    at += 4;
    if (id === 1) {
      // 本体側が上限値の項目だけが、この順で入っている
      for (const key of ['size', 'packed', 'offset']) {
        if (entry[key] !== FULL) continue;
        check(at + 8 <= end);
        entry[key] = u64(view, at);
        at += 8;
      }
      return;
    }
    at += view.getUint16(at - 2, true);
  }
}

/**
 * 書きながら作った ZIP（フラグ 8）が中身の後ろに書く、CRC と長さの控え（データ記述子）を、目次と比べる。
 * length は控えの長さで、頭の印の有無と、ZIP64 の形（長さが 8 バイトずつ）かどうかで 4 通りある。
 * 目次が違っていると、控えのつもりで認証情報の中身を読むことになる。どの形でも控えの中にある最後の 12 バイトから確かめる
 */
async function checkTrailer(blob, end, length, { name, crc, packed, size }) {
  check([12, 16, 20, 24].includes(length));
  check(packed <= size * 2 + 40); // 圧縮して大きく膨らむことは無い。空のファイルなら、認証情報の見出しと名前（41 バイト以上）も入らない
  const last = await read(blob, end - 12, 12);
  if (length <= 16) return check(last.getUint32(0, true) === crc && last.getUint32(4, true) === packed && last.getUint32(8, true) === size);
  check(last.getUint32(0, true) === Math.floor(packed / 2 ** 32) && u64(last, 4) === size);
  if (isSecret(name)) return; // 控えの長さをごまかされていると、手前の 8 バイトは中身に当たる。どうせ開かないので、ここまでにする
  const first = await read(blob, end - 20, 8);
  check(first.getUint32(0, true) === crc && first.getUint32(4, true) === packed % 2 ** 32);
}

/**
 * 見出し（ローカルヘッダー）を先頭から順にたどり、中身の始まる位置を start に入れる。中身は読まない。
 * 目次の位置をそのまま信じて飛ぶと、書き換えられた ZIP では、飛んだ先が認証情報の中身のことがある。
 * いまのファイルの終わりと、目次にある次の位置が合ったときだけ、次の見出しを読む
 */
async function walk(blob, entries, end) {
  const sorted = [...entries].sort((a, b) => a.offset - b.offset);
  let at = 0;
  for (const [i, entry] of sorted.entries()) {
    const next = sorted[i + 1]?.offset ?? end;
    check(entry.offset === at);
    const header = await read(blob, at, 30);
    check(header.getUint32(0, true) === 0x04034b50 && header.getUint16(26, true) === entry.path.length);
    const streamed = header.getUint16(6, true) & 8;
    const extra = header.getUint16(28, true);
    const local = { crc: header.getUint32(14, true), packed: header.getUint32(18, true), size: header.getUint32(22, true) };
    const unknown = streamed && (!local.packed || [local.packed, local.size].includes(FULL)); // 見出しに長さが無い
    entry.start = at + 30 + entry.path.length + extra;
    const rest = next - entry.start - entry.packed;
    if (unknown && !rest) await checkName(blob, entry); // 控えも無い。空のファイルならあり得るので、認証情報でないことを名前で確かめる
    // 認証情報は、終わりを確かめられないか、目次とフラグが違えば断る。見出しだけの書き換えで、中身を控えや余白のつもりで読まされる
    if (isSecret(entry.name)) check(streamed === (entry.flags & 8) && !(unknown && !rest));
    if (streamed && rest) {
      check(unknown || local.packed === entry.packed);
      await checkTrailer(blob, next, rest, entry);
    } else {
      check(rest === 0);
      if ([local.packed, local.size].includes(FULL)) readZip64(await read(blob, entry.start - extra, extra), 0, extra, local);
      check(local.crc === entry.crc && local.packed === entry.packed && local.size === entry.size);
    }
    at = next;
  }
  check(at === end);
}

async function checkName(blob, { path, offset }) {
  const name = await read(blob, offset + 30, path.length);
  check(path.every((byte, i) => byte === name.getUint8(i)));
}

async function unpack(blob, { flags, method, crc, packed, size, start }) {
  if (flags & 1) throw new LoadError('パスワード付きの ZIP は読めません。Amazon から届いた Kindle.zip をそのまま入れてください。');
  if (method !== 0 && method !== 8) throw new LoadError('この ZIP の圧縮方式には対応していません。Amazon から届いた Kindle.zip をそのまま入れてください。');
  if (!size && !crc && packed <= 2) return new ArrayBuffer(0); // 空のファイルに、圧縮後の 2 バイトだけを残す道具がある
  const data = blob.slice(start, start + packed);
  const bytes = method === 0
    ? await data.arrayBuffer()
    : await new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()
      .catch(() => { throw new LoadError(BROKEN); });
  check(bytes.byteLength === size && crc32(bytes) === crc);
  return bytes;
}

function readDirectory({ count, view }) {
  const entries = [];
  const utf8 = new TextDecoder();
  for (let at = 0; at < view.byteLength;) {
    check(view.getUint32(at, true) === 0x02014b50);
    const path = new Uint8Array(view.buffer, at + RECORD_SIZE, view.getUint16(at + 28, true));
    const nameEnd = at + RECORD_SIZE + path.length;
    const extraEnd = nameEnd + view.getUint16(at + 30, true);
    const entry = {
      name: utf8.decode(path),
      path,
      flags: view.getUint16(at + 8, true),
      method: view.getUint16(at + 10, true),
      crc: view.getUint32(at + 16, true),
      packed: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      offset: view.getUint32(at + 42, true),
    };
    readZip64(view, nameEnd, extraEnd, entry);
    entries.push(entry);
    at = extraEnd + view.getUint16(at + 32, true);
  }
  check(entries.length === count);
  return entries;
}

export async function openZip(blob) {
  const directory = await findDirectory(blob);
  let entries;
  try {
    entries = readDirectory(directory);
  } catch {
    throw new LoadError(BROKEN); // 長さの値が壊れていると DataView が RangeError を投げる
  }
  await walk(blob, entries, directory.offset);
  // 名前が 1 字壊れただけでも許可リストから外れ、本が黙って減る。使わないファイルの見出しとも、先に突き合わせる
  for (let i = 0; i < entries.length; i += PARALLEL) {
    await Promise.all(entries.slice(i, i + PARALLEL).map((entry) => checkName(blob, entry)));
  }
  return entries.filter(({ name }) => !isSecret(name) && !/[\\/]$/.test(name))
    .map((entry) => ({ name: entry.name, bytes: () => unpack(blob, entry) }));
}
