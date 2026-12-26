/** message をそのまま画面に出すエラー */
export class LoadError extends Error {
  name = 'LoadError';
}

const END_SIZE = 22;
const MAX_COMMENT = 0xffff;
const BROKEN = 'ZIP ファイルとして読み取れませんでした。ダウンロードが途中で止まったか、別の種類のファイルの可能性があります。もう一度ダウンロードして、そのまま入れてください。';

async function read(blob, start, size) {
  const view = new DataView(await blob.slice(start, start + size).arrayBuffer());
  if (view.byteLength !== size) throw new LoadError(BROKEN);
  return view;
}

const u64 = (view, at) => Number(view.getBigUint64(at, true));

// 末尾をまとめて読むと、小さい ZIP では開かないと約束したファイルの中身に触れてしまうので、少しずつ広げる
async function findEnd(blob) {
  const max = Math.min(blob.size, END_SIZE + MAX_COMMENT);
  for (let size = END_SIZE; ; size = Math.min(size + 1024, max)) {
    const view = await read(blob, blob.size - size, size);
    for (let at = size - END_SIZE; at >= 0; at--) {
      if (view.getUint32(at, true) === 0x06054b50 && at + END_SIZE + view.getUint16(at + 20, true) === size) {
        return {
          start: blob.size - size + at,
          size: view.getUint32(at + 12, true),
          offset: view.getUint32(at + 16, true),
        };
      }
    }
    if (size === max) throw new LoadError(BROKEN);
  }
}

async function findDirectory(blob) {
  const end = await findEnd(blob);
  if (end.start < 20) return end;
  const locator = await read(blob, end.start - 20, 20);
  if (locator.getUint32(0, true) !== 0x07064b50) return end;
  const end64 = await read(blob, u64(locator, 8), 56);
  if (end64.getUint32(0, true) !== 0x06064b50) throw new LoadError(BROKEN);
  return { size: u64(end64, 40), offset: u64(end64, 48) };
}

function readZip64(view, at, end, entry) {
  while (at + 4 <= end) {
    const id = view.getUint16(at, true);
    at += 4;
    if (id === 1) {
      // 本体側が上限値の項目だけが、この順で入っている
      for (const key of ['size', 'packed', 'offset']) {
        if (entry[key] !== 0xffffffff) continue;
        entry[key] = u64(view, at);
        at += 8;
      }
      return;
    }
    at += view.getUint16(at - 2, true);
  }
}

async function unpack(blob, { flags, method, packed, size, offset }) {
  if (flags & 1) throw new LoadError('パスワード付きの ZIP は読めません。Amazon から届いた Kindle.zip をそのまま入れてください。');
  if (method !== 0 && method !== 8) throw new LoadError('この ZIP の圧縮方式には対応していません。Amazon から届いた Kindle.zip をそのまま入れてください。');
  const header = await read(blob, offset, 30);
  if (header.getUint32(0, true) !== 0x04034b50) throw new LoadError(BROKEN);
  const start = offset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
  const data = blob.slice(start, start + packed);
  const bytes = method === 0
    ? await data.arrayBuffer()
    : await new Response(data.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()
      .catch(() => { throw new LoadError(BROKEN); });
  if (bytes.byteLength !== size) throw new LoadError(BROKEN);
  return bytes;
}

function readDirectory(blob, view) {
  const entries = [];
  const utf8 = new TextDecoder();
  for (let at = 0; at < view.byteLength;) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new LoadError(BROKEN);
    const nameEnd = at + 46 + view.getUint16(at + 28, true);
    const extraEnd = nameEnd + view.getUint16(at + 30, true);
    const name = utf8.decode(new Uint8Array(view.buffer, at + 46, nameEnd - at - 46));
    const entry = {
      flags: view.getUint16(at + 8, true),
      method: view.getUint16(at + 10, true),
      packed: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      offset: view.getUint32(at + 42, true),
    };
    readZip64(view, nameEnd, extraEnd, entry);
    if (!/[\\/]$/.test(name)) entries.push({ name, bytes: () => unpack(blob, entry) });
    at = extraEnd + view.getUint16(at + 32, true);
  }
  return entries;
}

export async function openZip(blob) {
  const { offset, size } = await findDirectory(blob);
  const view = await read(blob, offset, size);
  try {
    return readDirectory(blob, view);
  } catch {
    throw new LoadError(BROKEN); // 長さの値が壊れていると DataView が RangeError を投げる
  }
}
