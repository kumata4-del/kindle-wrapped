import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { decodeText, parseCsv } from '../src/core/csv.js';
import { booksFromCsv, booksFromJson } from '../src/core/generic.js';
import { isKindleFile, parseKindle } from '../src/core/kindle.js';
import { filesFromDrop, loadFiles, LoadError } from '../src/core/load.js';
import { parseWhen } from '../src/core/when.js';
import { openZip } from '../src/core/zip.js';
import { CREDENTIALS, kindleFiles, makeKindleZip, makeZip, ownership } from './fixtures.js';

const file = (name, ...parts) => new File(parts, name);
const zipFile = (files, options) => file('Kindle.zip', makeZip(files, options));
const at = ({ y, m, d, h }) => [y, m, d, h];
const owner = (data, n = 1) => ({ name: `Digital.Content.Ownership.${n}.json`, data });
const text = async (entry) => decodeText(await entry.bytes());
const hasMessage = (pattern) => (error) => error instanceof LoadError && pattern.test(error.message);

/** Blob のどの範囲が読まれたかを記録する */
function spy(blob, name) {
  const reads = [];
  return {
    name,
    size: blob.size,
    reads,
    slice(start, end) {
      reads.push([start, Math.min(end, blob.size)]);
      return blob.slice(start, end);
    },
    arrayBuffer: () => assert.fail('全体を読んだ'),
    stream: () => assert.fail('全体を読んだ'),
    text: () => assert.fail('全体を読んだ'),
  };
}

test('合成 Kindle.zip の全項目を読む', async () => {
  const progress = [];
  const books = await loadFiles([file('Kindle.zip', makeKindleZip())], (...args) => progress.push(args));
  assert.deepEqual(books.map((b) => [b.id.slice(-2), ...at(b)]), [
    ['09', 2018, 3, 4, 5],
    ['01', 2019, 8, 12, 16],
    ['02', 2019, 8, 12, 16],
    ['04', 2020, 2, 29, 1],
    ['05', 2021, 5, 1, 11],
    ['06', 2021, 5, 2, 12],
    ['07', 2022, 1, 10, 21],
    ['08', 2022, 7, 7, 22],
    ['03', 2024, 1, 1, 0],
    ['10', 0, 0, 0, -1],
  ]);
  const book = (n) => books.find((b) => b.id === `B0TEST00${n}`);
  assert.equal(book('01').title, '霧の図書館 1');
  // 01 は ★5 から付け直した ★3、06 は ★2 から付け直した ★5
  assert.deepEqual(books.map((b) => b.star), [0, 3, 1, 0, 0, 5, 0, 0, 4, 0]);
  assert.deepEqual(books.filter((b) => b.read).map((b) => b.id), ['B0TEST0002']);
  assert.equal(book('01').genre, 'ミステリー');
  assert.equal(book('05').genre, '');
  assert.deepEqual(book('01').authors, ['白川透子']);
  assert.equal(book('03').authors.length, 2);
  assert.deepEqual(book('04').authors, []);
  assert.deepEqual(Object.keys(book('01')).sort(), ['authors', 'd', 'genre', 'h', 'id', 'm', 'pages', 'read', 'star', 'title', 'y']);
  assert.deepEqual(progress.at(-1), [19, 19]);
});

/** ZIP を読ませ、結果と、secret の中身を読んだ範囲を返す */
async function watch(zip, secret) {
  const start = Buffer.from(await zip.arrayBuffer()).indexOf(secret);
  assert.ok(start > 0);
  const watched = spy(zip, 'Kindle.zip');
  const books = await loadFiles([watched]).catch((error) => error);
  const leaks = watched.reads.map(([a, b]) => [Math.max(a, start), Math.min(b, start + secret.length)]).filter(([a, b]) => a < b);
  return { books, reads: watched.reads, leaks };
}

for (const options of [{}, { zip64: true }, ...[12, 16, 20, 24].map((descriptor) => ({ descriptor })), { zip64: true, descriptor: 24 }]) {
  test(`許可していないファイルの中身は 1 バイトも読まない ${JSON.stringify(options)}`, async () => {
    const files = kindleFiles().map((f) => ({ ...f, store: true }));
    const others = files.filter((f) => !isKindleFile(f.name));
    assert.equal(others.length, 3);
    for (const { data } of others) {
      const { books, reads, leaks } = await watch(makeZip(files, options), Buffer.from(data));
      assert.equal(books.length, 10);
      assert.ok(reads.length > 20);
      assert.deepEqual(leaks, []);
    }
  });
}

const secret = { name: CREDENTIALS, data: 'home-wifi,secret\n'.repeat(5000), store: true };
const one = owner(JSON.stringify(ownership('A1', '本', '2024-06-01T00:00:00Z')));

test('ZIP のコメントが何バイトでも、最後に入った認証情報の中身には触れない', async () => {
  for (const zip64 of [false, true]) {
    for (const length of [0, 1, 21, 22, 23, 45, 46, 47, 100, 1000, 65535]) {
      const options = { zip64, comment: 'x'.repeat(length) };
      const { books, leaks } = await watch(makeZip([one, secret], options), secret.data);
      assert.deepEqual([books.length, leaks], [1, []], JSON.stringify([zip64, length]));
      // 目次がいちばん短くなる、短い名前の 1 件だけの ZIP
      const alone = await watch(makeZip([{ ...secret, name: 'credentials' }], options), secret.data);
      assert.deepEqual([alone.books.name, alone.leaks], ['LoadError', []], JSON.stringify([zip64, length]));
    }
  }
});

/** 目次（中央ディレクトリ）の、name の行の位置 */
const recordOf = (raw, name) => raw.lastIndexOf(name) - 46;
const endOf = (raw) => raw.length - 22;
const disguise = 'Digital.Content.Ownership.99.json'.padStart(CREDENTIALS.length, 'x/'); // 長さが認証情報と同じ、許可リストにある名前
const directoryOf = (raw) => raw.indexOf('PK\x01\x02');
/** 所有権 JSON の検査値・長さ・位置を、認証情報のものに差し替える */
function redirect(raw) {
  const [from, to] = [recordOf(raw, CREDENTIALS), recordOf(raw, one.name)];
  raw.copy(raw, to + 16, from + 16, from + 28);
  raw.copy(raw, to + 42, from + 42, from + 46);
}
/** 目次の、name の行の長さと位置を書き換える */
function rewrite(raw, name, fields) {
  const at = recordOf(raw, name);
  const zip64 = raw.readUInt32LE(at + 20) === 0xffffffff;
  for (const [key, value] of Object.entries(fields)) {
    if (key === 'crc') raw.writeUInt32LE(value, at + 16);
    else if (zip64) raw.writeBigUInt64LE(BigInt(value), at + 46 + name.length + { size: 4, packed: 12, offset: 20 }[key]);
    else raw.writeUInt32LE(value, at + { size: 24, packed: 20, offset: 42 }[key]);
  }
}
/** 認証情報の行を目次から消し、終端の件数と目次の長さを合わせた ZIP を返す */
function forget(raw, name = CREDENTIALS) {
  const from = recordOf(raw, name);
  const length = 46 + raw.readUInt16LE(from + 28) + raw.readUInt16LE(from + 30);
  const out = Buffer.concat([raw.subarray(0, from), raw.subarray(from + length)]);
  const end = endOf(out);
  if (out.readUInt32LE(end + 16) === 0xffffffff) {
    for (const [at, less] of [[24, 1], [32, 1], [40, length]]) out.writeBigUInt64LE(out.readBigUInt64LE(end - 76 + at) - BigInt(less), end - 76 + at);
  } else {
    for (const at of [8, 10]) out.writeUInt16LE(out.readUInt16LE(end + at) - 1, end + at);
    out.writeUInt32LE(out.readUInt32LE(end + 12) - length, end + 12);
  }
  return out;
}
/** 認証情報を目次の直前の空のファイルに見せかけ、その手前までを所有権 JSON にする。書き換えるのは目次だけ */
function swallow(raw) {
  const to = directoryOf(raw) - 30 - CREDENTIALS.length;
  const size = to - raw.indexOf(one.data);
  rewrite(raw, one.name, { size, packed: size });
  rewrite(raw, CREDENTIALS, { size: 0, packed: 0, offset: to });
}
/** 認証情報の行を目次から消し、所有権 JSON を目次の手前（gap バイトは記述子のぶん）まで広げる */
function engulf(raw, gap = 0) {
  rewrite(raw, one.name, { packed: directoryOf(raw) - gap - raw.indexOf(one.data) });
  return forget(raw);
}
/** そのうえ、認証情報の控え（データ記述子）が所有権 JSON の控えに見えるよう、目次の CRC と元の長さも合わせる */
function engulfAs(raw, gap, fields) {
  rewrite(raw, one.name, { crc: raw.readUInt32LE(recordOf(raw, CREDENTIALS) + 16), size: secret.data.length, ...fields });
  return engulf(raw, gap);
}
/** 認証情報の見出しだけを書き換える。extra は余白の長さの増減 */
function relabel(raw, { packed, size, extra }) {
  const at = raw.indexOf(CREDENTIALS) - 30;
  raw.writeUInt16LE(raw.readUInt16LE(at + 6) | 8, at + 6);
  raw.writeUInt32LE(packed, at + 18);
  if (size) raw.writeUInt32LE(size, at + 22);
  raw.writeUInt16LE(raw.readUInt16LE(at + 28) + extra, at + 28);
}
/** 目次の終わりを ZIP64 の終端に見せかけ、目次の位置を認証情報の中身にする */
function fakeEnd64(raw) {
  const [at, body] = [endOf(raw) - 76, raw.indexOf(secret.data)];
  raw.fill(0, at, endOf(raw));
  raw.writeUInt32LE(0x06064b50, at);
  for (const [field, value] of [[32, 1], [40, at - body], [48, body]]) raw.writeBigUInt64LE(BigInt(value), at + field);
  raw.writeUInt32LE(0x07064b50, at + 56);
}
/** 認証情報の行を目次から消し、所有権 JSON の位置を認証情報の中身の先頭にする */
function aim(raw) {
  rewrite(raw, one.name, { offset: raw.indexOf(secret.data) });
  return forget(raw);
}

for (const [name, change, options, harmless] of [
  ['所有権 JSON の行を、認証情報の行とそっくりにする', redirect],
  ['そのうえ、認証情報の行を目次から消す', (raw) => { redirect(raw); return forget(raw); }],
  ['認証情報の行を消し、所有権 JSON の位置を認証情報の中身の先頭にする', aim],
  ['同じ書き換え（ZIP64）', aim, { zip64: true }],
  ['同じ書き換え（データ記述子付き）', aim, { descriptor: 16 }],
  ['同じ書き換え（ZIP64 のデータ記述子付き）', aim, { zip64: true, descriptor: 24 }],
  ['認証情報の行を消し、所有権 JSON を目次の手前まで広げる', (raw) => engulf(raw)],
  ['同じ書き換え（ZIP64）', (raw) => engulf(raw), { zip64: true }],
  ['同じ書き換え（データ記述子付き）', (raw) => engulf(raw, 16), { descriptor: 16 }],
  ['同じ書き換え（ZIP64 のデータ記述子付き）', (raw) => engulf(raw, 24), { zip64: true, descriptor: 24 }],
  ['そのうえ、目次の CRC と元の長さを認証情報に合わせる（データ記述子付き）', (raw) => engulfAs(raw, 16), { descriptor: 16 }],
  ['同じ書き換え（印の無いデータ記述子付き）', (raw) => engulfAs(raw, 12), { descriptor: 12 }],
  ['同じ書き換え（ZIP64 の、印の無いデータ記述子付き）', (raw) => engulfAs(raw, 20), { zip64: true, descriptor: 20 }],
  ['同じ書き換え（ZIP64 のデータ記述子付き）', (raw) => engulfAs(raw, 24), { zip64: true, descriptor: 24 }],
  ['同じ書き換えで、短いデータ記述子を ZIP64 の形に見せる', (raw) => engulfAs(raw, 20, { size: secret.data.length * (2 ** 32 + 1) }), { zip64: true, descriptor: 16 }],
  ['同じ書き換えで、ZIP64 のデータ記述子を短い形に見せる', (raw) => {
    // 認証情報の元の長さが、広げた長さとたまたま同じだったとき
    raw.writeBigUInt64LE(BigInt(directoryOf(raw) - 12 - raw.indexOf(one.data)), directoryOf(raw) - 8);
    return engulfAs(raw, 12, { crc: 0, size: 0 });
  }, { descriptor: 24 }],
  ['フラグ 8 が無い ZIP で、認証情報の終わりをデータ記述子に見せる', (raw) => engulf(raw, 16), { zip64: true }],
  ['フラグ 8 があり、見出しに長さもある ZIP で、認証情報の終わりをデータ記述子に見せる', (raw) => engulf(raw, 16), { files: [{ ...one, store: true, flags: 8 }, { ...secret, flags: 8 }] }],
  ['認証情報だけの ZIP で、位置を中身の先頭にする', (raw) => rewrite(raw, CREDENTIALS, { offset: raw.indexOf(secret.data) }), { files: [secret] }],
  ['目次の終わりを ZIP64 の終端に見せかけ、目次の位置を認証情報の中身にする', fakeEnd64],
  ['目次を空にする', (raw) => {
    raw.fill(0, endOf(raw) + 8, endOf(raw) + 16);
    return Buffer.concat([raw.subarray(0, directoryOf(raw)), raw.subarray(endOf(raw))]);
  }],
  ['目次を消し、終端はそのままにする', (raw) => Buffer.concat([raw.subarray(0, directoryOf(raw)), raw.subarray(endOf(raw))])],
  ['目次を、ZIP64 の印だけに置き換える', (raw) => Buffer.concat([raw.subarray(0, directoryOf(raw)), Buffer.from('PK\x06\x07'), Buffer.alloc(16), raw.subarray(endOf(raw))])],
  ['認証情報の見出しだけを、データ記述子が余白に入るように書き換える', (raw) => relabel(raw, { packed: 0xffffffff, extra: 16 }), { descriptor: 16 }],
  ['同じ書き換えで、圧縮後の長さはあるように見せる', (raw) => relabel(raw, { packed: secret.data.length, size: 0xffffffff, extra: 16 }), { descriptor: 16 }],
  ['認証情報の見出しだけを、中身の終わりがデータ記述子に見えるように書き換える', (raw) => relabel(raw, { packed: 0, extra: -16 }), { zip64: true }],
  ['認証情報の見出しとデータ記述子だけを、長いデータ記述子に見えるように書き換える', (raw) => {
    relabel(raw, { packed: 0xffffffff, extra: -4 });
    const end = directoryOf(raw);
    raw.writeUInt32LE(0, end - 12);
    raw.writeBigUInt64LE(BigInt(secret.data.length), end - 8);
  }, { zip64: true, descriptor: 16 }, true],
  ['認証情報の名前を、目次だけ 4 字長くする', (raw) => {
    const [at, end] = [recordOf(raw, CREDENTIALS), endOf(raw)];
    raw.writeUInt16LE(CREDENTIALS.length + 4, at + 28);
    raw.writeUInt32LE(raw.readUInt32LE(end + 12) + 4, end + 12);
    return Buffer.concat([raw.subarray(0, at + 46), Buffer.from('xxxx'), raw.subarray(at + 46)]);
  }, { descriptor: 16 }],
  ['認証情報を、目次だけ空の所有権 JSON にして、次の位置を中身の先頭にする', (raw) => {
    rewrite(raw, CREDENTIALS, { crc: 0, packed: 0, size: 0 });
    rewrite(raw, 'Digital.Content.Ownership.2.json', { offset: raw.indexOf(secret.data) });
    raw.write(disguise, raw.lastIndexOf(CREDENTIALS));
  }, { descriptor: 16, files: [one, secret, owner(one.data, 2)] }],
  ['認証情報の名前を、目次だけ所有権 JSON にする（ファイルが多いとき）', (raw) => { raw.write(disguise, raw.lastIndexOf(CREDENTIALS)); },
    { files: [...Array.from({ length: 30 }, (_, i) => owner(one.data, i)), secret] }],
  // 許可リストにも当てはまる名前でも、認証情報なら開かない
  ['書き換えずに、認証情報をタグの CSV と同じ名前にする', () => {}, { files: [one, { ...secret, name: 'CustomerTags Credentials.csv' }] }, true],
  ['認証情報の長さを 4 バイト縮め、データ記述子を ZIP64 の形に見せる', (raw) => rewrite(raw, CREDENTIALS, { packed: secret.data.length - 4 }), { descriptor: 16 }],
  ['所有権 JSON の位置を、認証情報の中身の途中にする', (raw) => { raw.writeUInt32LE(raw.indexOf(secret.data) + 100, recordOf(raw, one.name) + 42); }],
  ['所有権 JSON の長さを、認証情報に届くまで広げる', (raw) => { for (const at of [20, 24]) raw.writeUInt32LE(one.data.length + 9000, recordOf(raw, one.name) + at); }],
  ['所有権 JSON を認証情報の終わりまで広げ、認証情報を空にする', swallow],
  ['そのうえ、解凍後の長さは元のままにする', (raw) => { swallow(raw); rewrite(raw, one.name, { size: Buffer.byteLength(one.data) }); }],
  ['所有権 JSON を認証情報の終わりまで広げ、認証情報を空にする（ZIP64）', swallow, { zip64: true }],
  ['所有権 JSON の見出しの余白を、認証情報に届くまで広げる', (raw) => { raw.writeUInt16LE(9000, 28); }],
  ['目次の位置を、認証情報の中身にする', (raw) => {
    raw.writeUInt32LE(secret.data.length, endOf(raw) + 12);
    raw.writeUInt32LE(raw.indexOf(secret.data), endOf(raw) + 16);
  }],
  // この位置は使わないので、書き換えられても正しく読める
  ['ZIP64 の終端の位置を、認証情報の中身にする', (raw) => { raw.writeBigUInt64LE(BigInt(raw.indexOf(secret.data)), endOf(raw) - 12); }, { zip64: true }, true],
]) {
  test(`ZIP の改ざんで認証情報を読まされない：${name}`, async () => {
    const raw = Buffer.from(await makeZip(options?.files ?? [{ ...one, store: true }, secret], options).arrayBuffer());
    const { books, leaks } = await watch(new Blob([change(raw) ?? raw]), secret.data);
    assert.deepEqual(leaks, []);
    if (harmless) assert.equal(books.length, 1);
    else assert.ok(hasMessage(/ZIP ファイルとして/)(books), String(books));
  });
}

test('目次の行・位置・長さをどう組み合わせて書き換えても、認証情報の中身を読まされない', async () => {
  const small = { ...secret, data: 'home-wifi,secret\n' };
  const genre = { name: 'CustomerGenres.csv', data: 'ASIN,Genre\nA1,ミステリー\n', store: true };
  const same = (raw) => raw;
  const hollow = (raw) => { rewrite(raw, CREDENTIALS, { crc: 0, packed: 0, size: 0 }); return raw; };
  // 記述子付きの ZIP は、長さが目次にしか無い。つじつまを合わせて書き換えられると、記述子のつもりで確かめる 12 バイトだけが中身に当たる
  for (const [options, most] of [[{}, 0], [{ zip64: true }, 0], [{ descriptor: 16 }, 12], [{ zip64: true, descriptor: 24 }, 12]]) {
    const good = Buffer.from(await makeZip([{ ...one, store: true }, small, genre], options).arrayBuffer());
    const [start, body] = [good.indexOf(one.data), good.indexOf(small.data)];
    for (let offset = body - 30; offset < body + small.data.length + 30; offset++) {
      for (const name of [one.name, genre.name]) {
        for (const fit of [false, true]) {
          for (const change of [same, forget, hollow]) {
            const raw = Buffer.from(good);
            rewrite(raw, name, { offset });
            // 前のファイルの終わりも、書き換えた位置に合わせる
            if (fit) rewrite(raw, one.name, { packed: offset - start - (options.descriptor ?? 0) });
            const changed = change(raw);
            if (changed.equals(good)) continue; // 元の位置と長さに当たった
            const { books, leaks } = await watch(new Blob([changed]), small.data);
            assert.equal(books.name, 'LoadError');
            const total = leaks.reduce((sum, [a, b]) => sum + b - a, 0);
            assert.ok(total <= (fit || change === hollow ? most : 0), JSON.stringify({ options, offset: offset - body, name, fit, change: change.name, leaks }));
          }
        }
      }
    }
  }
});

test('空のファイルのデータ記述子が、たまたま長い形に見えても、認証情報を前のファイルの続きとして読まない', async () => {
  // 記述子の手前にある、名前の終わりの sv と圧縮後の 2 バイトが、ちょうど広げた長さ（0x37673）になる ZIP
  const files = (length) => [{ ...one, store: true }, { ...secret, data: 'x'.repeat(length) }, { name: 'empty.csv', data: '', store: true, packed: Buffer.from([3, 0]) }];
  const build = async (length) => Buffer.from(await makeZip(files(length), { descriptor: 12 }).arrayBuffer());
  const reach = (raw) => directoryOf(raw) - 20 - raw.indexOf(one.data);
  const length = 0x37673 - reach(await build(0));
  const raw = await build(length);
  const [packed, front] = [reach(raw), directoryOf(raw) - 20];
  assert.deepEqual([packed, raw.readUInt32LE(front + 4)], [0x37673, 0x37673]);
  rewrite(raw, one.name, { crc: raw.readUInt32LE(front), packed, size: 2 });
  const { books, leaks } = await watch(new Blob([forget(forget(raw, 'empty.csv'))]), files(length)[1].data);
  assert.deepEqual([books.name, leaks], ['LoadError', []]);
});

test('名前からも先頭からも ZIP だと分からないファイルは、認証情報が入っているかもしれないので開かない', async () => {
  const raw = Buffer.from(await makeZip([one, secret]).arrayBuffer());
  raw[0] ^= 1;
  for (const name of ['Kindle', 'Kindle.zip.download', 'Kindle.part2', 'photo.jpg']) {
    const watched = spy(new Blob([raw]), name);
    await assert.rejects(loadFiles([watched]), hasMessage(/この形式のファイルは読めません/));
    assert.deepEqual(watched.reads, [[0, 4]], name);
  }
});

const flip = (raw, at) => { raw[at] ^= 1; };
for (const [name, files, change, options] of [
  ['無圧縮の中身の 2024 を 1999 に', [{ ...one, store: true }], (raw) => raw.write('1999', raw.indexOf('2024'))],
  ['目次の CRC（無圧縮）', [{ ...one, store: true }], (raw) => flip(raw, recordOf(raw, one.name) + 16)],
  ['目次の CRC（圧縮）', [one], (raw) => flip(raw, recordOf(raw, one.name) + 16)],
  ['目次の CRC（データ記述子付き）', [one], (raw) => flip(raw, recordOf(raw, one.name) + 16), { descriptor: 16 }],
  ['見出しの CRC', [one], (raw) => flip(raw, 14)],
  ['本の一覧ではなく、ジャンルの CSV だけが壊れている', kindleFiles(), (raw) => flip(raw, recordOf(raw, 'Kindle/Kindle.UnifiedLibraryIndex/CustomerGenres') + 16)],
  ['目次の CRC と長さが 0 に化けて、空のファイルに見える（データ記述子付き）', kindleFiles(), (raw) => {
    const at = recordOf(raw, 'Kindle/Kindle.UnifiedLibraryIndex/CustomerGenres') + 16;
    raw.fill(0, at, at + 12);
  }, { descriptor: 16 }],
]) {
  test(`CRC の合わない ZIP は、壊れていると伝えて止める：${name}`, async () => {
    const raw = Buffer.from(await makeZip(files, options).arrayBuffer());
    change(raw);
    await assert.rejects(loadFiles([file('Kindle.zip', raw)]), hasMessage(/ZIP ファイルとして/));
  });
}

test('終端の長さが合わない ZIP でも、認証情報の中身まで終端を探しに行かない', async () => {
  for (const zip64 of [false, true]) {
    const raw = Buffer.from(await makeZip([one, secret], { zip64 }).arrayBuffer());
    const long = Buffer.from(raw);
    flip(long, raw.length - 2);
    for (const broken of [long, Buffer.concat([raw, Buffer.alloc(1)])]) {
      const { books, leaks } = await watch(new Blob([broken]), secret.data);
      assert.deepEqual([books.name, leaks], ['LoadError', []]);
    }
  }
});

test('終端に書いてある目次の位置と長さを、つじつまが合うように書き換えても、認証情報に触れるのは 4 バイトまで', async () => {
  const raw = Buffer.from(await makeZip([one, secret]).arrayBuffer());
  const at = raw.indexOf(secret.data);
  raw.writeUInt32LE(endOf(raw) - at, endOf(raw) + 12);
  raw.writeUInt32LE(at, endOf(raw) + 16);
  const { books, leaks } = await watch(new Blob([raw]), secret.data);
  assert.deepEqual([books.name, leaks], ['LoadError', [[at, at + 4]]]);
});

test('ZIP の目次の 1 ビットが壊れても、本や評価が黙って減らない', async () => {
  const csv = (name, rows) => ({ name: `${name}.csv`, data: `ASIN,${rows}` });
  const files = [one, csv('CustomerGenres', 'Genre\nA1,ミステリー'), csv('CustomerTags', 'Tag Name\nA1,3 Star'), csv('CustomerAuthorNameRelationship', 'Author Name\nA1,白川透子'), secret];
  for (const options of [{}, { zip64: true }, { descriptor: 16 }]) {
    const raw = Buffer.from(await makeZip(files, options).arrayBuffer());
    const whole = await loadFiles([file('Kindle.zip', raw)]);
    assert.deepEqual([whole[0].genre, whole[0].star, whole[0].authors], ['ミステリー', 3, ['白川透子']]);
    // 7 ビットおきなら、どのバイトも 1 度は壊れる
    for (let i = recordOf(raw, one.name) * 8; i < raw.length * 8; i += 7) {
      raw[i >> 3] ^= 1 << (i & 7);
      const books = await loadFiles([file('Kindle.zip', raw)]).catch((error) => error);
      if (!(books instanceof LoadError)) assert.deepEqual(books, whole, `${JSON.stringify(options)} ${i}`);
      raw[i >> 3] ^= 1 << (i & 7);
    }
  }
});

test('付け直した評価は、有効期間を時分秒まで比べて選ぶ', async () => {
  const starOf = async (...rows) => {
    const csv = `ASIN,Tag Name,Validity Start,Validity End\n${rows.map((row) => `A1,${row}`).join('\n')}`;
    return (await loadFiles([zipFile([one, { name: 'CustomerTags.csv', data: csv }])]))[0].star;
  };
  for (const [early, late] of [
    ['2024-05-01T10:15:00Z', '2024-05-01T10:45:00Z'],
    ['2024-05-01T10:15:00Z', '2024-05-01T10:15:01Z'],
    ['2024-05-01T10:15:00.100Z', '2024-05-01T10:15:00.200Z'],
    ['2024-05-01T10:15:00Z', '2024-05-01T19:45:00+09:00'],
  ]) {
    const ends = [`5 Star,2024-01-01T00:00:00Z,${early}`, `2 Star,2024-01-01T00:00:00Z,${late}`];
    const starts = [`5 Star,${early},`, `2 Star,${late},`];
    for (const rows of [ends, starts, ends.toReversed(), starts.toReversed()]) assert.equal(await starOf(...rows), 2, rows.join(' / '));
  }
  // 日付だけの行は、その日の 0 時から
  assert.equal(await starOf('5 Star,2024-05-01,', '2 Star,2024-05-01T00:00:01Z,'), 2);
});

test('許可リストは 5 種類だけ', async () => {
  for (const { name } of kindleFiles()) {
    assert.equal(isKindleFile(name), !/Credentials|ReadingSession|README/.test(name), name);
  }
  assert.ok(isKindleFile('a\\b\\digital.content.ownership.12.JSON'));
  assert.ok(!isKindleFile('Digital.Content.Ownership/secret.csv'));
  assert.ok(!isKindleFile('CustomerTags.csv/other.txt'));

  const trap = { name: CREDENTIALS, bytes: () => assert.fail('読んではいけない') };
  const good = { name: 'Digital.Content.Ownership.json', bytes: async () => new TextEncoder().encode(JSON.stringify(ownership('A1', '本', '2020'))).buffer };
  assert.equal((await parseKindle([trap, good])).length, 1);
});

test('CSV が無くても、壊れた JSON が混ざっていても読む', async () => {
  const books = await loadFiles([zipFile([
    owner('{"resource": {"resourceTy', 1), owner('', 2), owner('null', 3),
    owner(JSON.stringify(ownership('A1', '残る本', '2020-01-01T00:00:00Z')), 4),
  ])]);
  assert.deepEqual(books, [{ id: 'A1', title: '残る本', authors: [], genre: '', y: 2020, m: 1, d: 1, h: 9, star: 0, read: false, pages: 0 }]);
});

test('所有権 JSON は NDJSON・配列・単体の rights でも読む', async () => {
  const items = [ownership('A1', '一冊目', '2020-01-01T00:00:00Z'), ownership('A2', '二冊目', '2021-01-01T00:00:00Z')];
  const single = { ...items[0], rights: items[0].rights[0] };
  for (const data of [JSON.stringify(items), items.map((x) => JSON.stringify(x)).join('\r\n'), `${JSON.stringify(single)}\n壊れた行\n${JSON.stringify(items[1])}`]) {
    assert.deepEqual((await loadFiles([zipFile([owner(data)])])).map((b) => b.id), ['A1', 'A2']);
    assert.deepEqual((await loadFiles([file('名前を変えた.json', data)])).map((b) => b.id), ['A1', 'A2']);
  }
});

test('条件を満たす権利のうち最も早い日付を使う', async () => {
  const item = ownership('a1', '本', '2022-01-01T00:00:00Z', { status: 'ACTIVE', origin: 'purchase' });
  item.rights.push(...ownership('', '', '2021-01-01T00:00:00Z').rights, ...ownership('', '', '2010-01-01T00:00:00Z', { status: 'Revoked' }).rights, null);
  const [book] = await loadFiles([zipFile([owner(JSON.stringify(item))])]);
  assert.deepEqual([book.id, book.y], ['A1', 2021]);
});

test('ZIP64・データ記述子・コメント・無圧縮・フォルダ', async () => {
  const files = [
    { name: 'フォルダ/', data: '', store: true, descriptor: 0 },
    { name: 'フォルダ/本.txt', data: 'あ'.repeat(5000) },
    { name: 'b.txt', data: 'plain', store: true },
    // 記述子付きの ZIP を書き直して、印（フラグ 8）だけを残す道具がある
    { name: 'c.txt', data: 'known', flags: 8, descriptor: 0 },
    { name: 'd.txt', data: '', store: true, flags: 8, descriptor: 0 },
  ];
  for (const options of [{}, { zip64: true }, ...[12, 16, 20, 24].map((descriptor) => ({ descriptor })), { zip64: true, descriptor: 24 }, { comment: 'PK\x05\x06'.repeat(20) }, { comment: 'x'.repeat(65535) }]) {
    const entries = await openZip(makeZip(files, options));
    assert.deepEqual(entries.map((e) => e.name), ['フォルダ/本.txt', 'b.txt', 'c.txt', 'd.txt']);
    assert.deepEqual(await Promise.all(entries.map(text)), ['あ'.repeat(5000), 'plain', 'known', '']);
  }
  assert.deepEqual(await openZip(makeZip([])), []);
  // 目次の順番が中身と違う ZIP と、目次にフラグ 8 を書かない ZIP
  const raw = Buffer.from(await makeZip([one, { ...one, name: 'Digital.Content.Ownership.2.json' }], { descriptor: 16 }).arrayBuffer());
  const [first, second, end] = [directoryOf(raw), raw.lastIndexOf('PK\x01\x02'), endOf(raw)];
  raw.writeUInt16LE(0, first + 8);
  const swapped = new Blob([raw.subarray(0, first), raw.subarray(second, end), raw.subarray(first, second), raw.subarray(end)]);
  assert.deepEqual((await Promise.all((await openZip(swapped)).map(text))), [one.data, one.data]);
  // ファイル数だけが上限を超え、目次の長さと位置は終端にもそのまま書いてある ZIP64
  const counted = Buffer.from(await makeZip([one], { zip64: true }).arrayBuffer());
  counted.writeUInt32LE(endOf(counted) - 76 - directoryOf(counted), endOf(counted) + 12);
  counted.writeUInt32LE(directoryOf(counted), endOf(counted) + 16);
  assert.equal((await openZip(new Blob([counted]))).length, 1);
  // Windows の Compress-Archive で更新すると、空のファイルに圧縮後の 2 バイトが残る
  const empty = { name: 'Kindle/CustomerGenres.csv', data: '', store: true, packed: Buffer.from([3, 0]) };
  assert.equal((await loadFiles([file('Kindle.zip', makeZip([...kindleFiles(), empty]))])).length, 10);
});

test('読めない ZIP は分かるエラーになる', async () => {
  const good = Buffer.from(await makeKindleZip().arrayBuffer());
  const badDirectory = Buffer.from(good);
  badDirectory.writeUInt16LE(0xffff, badDirectory.lastIndexOf('PK\x01\x02') + 28);
  for (const data of ['', 'ZIP ではない', 'x'.repeat(100000), good.subarray(0, good.length / 2), good.subarray(100), badDirectory]) {
    await assert.rejects(loadFiles([file('Kindle.zip', data)]), hasMessage(/ZIP ファイルとして読み取れません/));
  }
  const data = JSON.stringify(ownership('A1', '本', '2020'));
  await assert.rejects(loadFiles([zipFile([{ ...owner(data), flags: 1 }])]), hasMessage(/パスワード/));

  const unknown = Buffer.from(await makeZip([owner(data)]).arrayBuffer());
  unknown.writeUInt16LE(12, unknown.lastIndexOf('PK\x01\x02') + 10);
  await assert.rejects(loadFiles([file('Kindle.zip', unknown)]), hasMessage(/圧縮方式/));

  const damaged = Buffer.from(await makeZip([owner(data)]).arrayBuffer());
  damaged.fill(0xff, 62, 80);
  await assert.rejects(loadFiles([file('Kindle.zip', damaged)]), hasMessage(/ZIP ファイルとして/));
});

test('本が無いときは原因を伝える', async () => {
  await assert.rejects(loadFiles([zipFile([{ name: 'a.txt', data: 'a' }])]), hasMessage(/本の一覧/));
  await assert.rejects(loadFiles([zipFile([owner(JSON.stringify(ownership('A', '辞書', '2020', { type: 'KindleDictionary' })))])]), hasMessage(/1 冊も/));
  await assert.rejects(loadFiles([]), LoadError);
  await assert.rejects(loadFiles([file('a.json', '{"books": [')]), hasMessage(/壊れて/));
  await assert.rejects(loadFiles([file('a.json', '{"items": [{"price": 1}]}')]), hasMessage(/本の一覧/));
  await assert.rejects(loadFiles([file('a.csv', '注文番号,価格\n1,100')]), hasMessage(/書名の列/));
  await assert.rejects(loadFiles([file('a.csv', '書名,著者\n,誰か')]), LoadError);
  await assert.rejects(loadFiles([file('購入履歴.xlsx', 'PK\x03\x04')]), hasMessage(/CSV で保存し直して/));
  await assert.rejects(loadFiles([{ name: 'a.csv', slice: () => new Blob(), arrayBuffer: () => Promise.reject(new Error('NotReadable')) }]), LoadError);
});

test('分割された ZIP と展開済みフォルダをまとめて読む', async () => {
  const files = kindleFiles();
  const split = await loadFiles([zipFile(files.slice(0, 8)), zipFile(files.slice(8))]);
  assert.equal(split.length, 10);
  assert.equal(split.find((b) => b.id === 'B0TEST0001').star, 3);

  const loose = files.map(({ name, data }) => file(name.split('/').pop(), data));
  for (const f of loose) if (!isKindleFile(f.name)) f.arrayBuffer = f.slice = f.text = () => assert.fail(f.name);
  assert.deepEqual(await loadFiles(loose), split);
  await assert.rejects(loadFiles(loose.filter((f) => /Genres/.test(f.name))), hasMessage(/Digital\.Content\.Ownership/));
  // 片方だけ壊れているときに、半分の集計を黙って見せない
  await assert.rejects(loadFiles([zipFile(files), file('Kindle-2.zip', 'PK\x03\x04 途中で切れた')]), hasMessage(/ZIP/));
  // 自分で分割した ZIP の片割れ。一覧の CSV とみなして全体を開かない
  for (const [name, head] of [['Kindle.z01', 'PK\x07\x08'], ['Kindle.z02', ''], ['Kindle.zip.002', ''], ['Kindle', 'PK\x07\x08']]) {
    const part = spy(new Blob([head, secret.data]), name);
    await assert.rejects(loadFiles([part]), hasMessage(/ZIP ファイルとして/));
  }
});

test('展開済みフォルダに ZIP や別のファイルが混ざっても、許可した分だけを全部読む', async () => {
  const files = kindleFiles();
  const loose = files.map(({ name, data }) => file(name.split('/').pop(), data));
  const whole = await loadFiles(loose);
  assert.equal(whole.length, 10);
  assert.deepEqual(await loadFiles([...loose.slice(0, 8), zipFile(files.slice(8))]), whole);
  assert.deepEqual(await loadFiles([zipFile(files), loose.find((f) => /AuthorName/.test(f.name))]), whole);
  for (const name of ['Kindle-2.zip', 'Kindle-2.zip.001', 'Kindle-2.z01']) {
    await assert.rejects(loadFiles([...loose.slice(0, 8), file(name, 'PK\x03\x04 途中で切れた')]), hasMessage(/ZIP/), name);
  }
  const stranger = file('paper.csv', '書名\n紙の本');
  stranger.arrayBuffer = stranger.slice = () => assert.fail('開いた');
  assert.deepEqual(await loadFiles([...loose, stranger]), whole);
});

test('Kindle.zip が読めなければ、一緒に落とした CSV だけで進まない', async () => {
  const locked = zipFile([{ ...owner(JSON.stringify(ownership('A1', '本', '2020'))), flags: 1 }]);
  await assert.rejects(loadFiles([locked, file('a.csv', '書名\n紙の本')]), hasMessage(/パスワード/));
});

test('書名の無い本も冊数に入れ、壊れた 1 バイトで著者名を化けさせない', async () => {
  const items = ['残る本', 'Not Available', '', undefined].map((title, i) => ownership(`A${i}`, title, '2020-01-01T00:00:00Z'));
  assert.deepEqual((await loadFiles([zipFile([owner(JSON.stringify(items))])])).map((b) => b.title), ['残る本', '書名不明', '書名不明', '書名不明']);
  // 新しい書き出しで書名が消えていても、古い書き出しにあれば使う
  const [lost, kept] = ['Not Available', '霧の図書館'].map((title) => zipFile([owner(JSON.stringify([ownership('B0TEST0001', title, '2020-01-01T00:00:00Z')]))]));
  for (const zips of [[lost, kept], [kept, lost]]) assert.deepEqual((await loadFiles(zips)).map((b) => b.title), ['霧の図書館']);

  const files = kindleFiles().map((f) => (/AuthorName/.test(f.name) ? { ...f, data: Buffer.concat([Buffer.from(f.data), Buffer.from([0xff])]) } : f));
  assert.deepEqual((await loadFiles([zipFile(files)])).find((b) => b.id === 'B0TEST0001').authors, ['白川透子']);
});

test('Credentials は単体で渡されても開かない', async () => {
  const secret = file('Frustration Free Setup Credentials.csv', 'title,password\nhome-wifi,secret');
  secret.arrayBuffer = secret.slice = secret.text = secret.stream = () => assert.fail('開いた');
  await assert.rejects(loadFiles([secret]), LoadError);
  assert.equal((await loadFiles([secret, file('a.csv', '書名\n紙の本')])).length, 1);
});

test('本は古い順に並べ、日付の無い本は最後に置く', async () => {
  const books = await loadFiles([file('a.csv', '書名,注文日\n新しい本,2024/05/01\n日付なし,\n古い本,2019/01/02')]);
  assert.deepEqual(books.map((b) => b.title), ['古い本', '新しい本', '日付なし']);
});

test('複数のファイルを合わせ、id を重ねない', async () => {
  const books = await loadFiles([
    file('Kindle.zip', makeKindleZip()),
    file('a.csv', 'id,書名\n1,紙の本\n2,重なる本'), file('b.csv', 'id,書名\n1,別の本\n2,重なる本'),
    file('memo.csv', '本ではない'),
  ]);
  assert.equal(books.length, 13);
  assert.equal(new Set(books.map((b) => b.id)).size, 13);
});

test('同じ本が Kindle.zip と CSV の両方にあれば、情報の多い Kindle 側を残す', async () => {
  const csv = file('a.csv', 'ASIN,商品名,注文日\nB0TEST0002,霧の図書館 2,2019/8/12');
  const books = await loadFiles([csv, file('Kindle.zip', makeKindleZip())]);
  assert.equal(books.length, 10);
  const book = books.find((b) => b.id === 'B0TEST0002');
  assert.deepEqual([book.h, book.star, book.read], [16, 1, true]);
});

test('書名や番号の書き方が違う一覧を合わせても、同じ本は 1 冊、別の本は別の本として数える', async () => {
  const total = async (...lists) => (await loadFiles(lists.map((text, i) => file(text[0] === '[' ? `${i}.json` : `${i}.csv`, text)))).length;
  // ISBN。片方には日付が無く、番号にハイフンがある
  assert.equal(await total('ISBN,書名,購入日\n9784101010014,灯台,2024/1/1\n9784101010021,港,2024/1/2', 'ISBN,書名\n978-4-10-101001-4,灯台\n978-4-10-101002-1,港'), 2);
  // 番号の無い一覧が先でも後でも同じ
  const [plain, coded] = ['[{"title":"灯台"},{"title":"港"}]', 'ASIN,書名\nB0AAAA0001,灯台\nB0AAAA0002,港'];
  assert.deepEqual([await total(plain, coded), await total(coded, plain)], [2, 2]);
  // 共著者の順だけが違う
  assert.equal(await total('書名,著者\n灯台,"原作太, 絵川描子"', '書名,著者\n灯台,"絵川描子, 原作太"'), 1);
  // 同じ書名でも著者が違えば別の本。巻数の無い 1 冊は、10 巻のうち 1 冊とだけ合わせる
  assert.equal(await total('ASIN,書名,著者\nB0AAAA0001,告白,白川透子', '書名,著者\n告白,灰原環'), 2);
  const volumes = Array.from({ length: 10 }, (_, i) => `灯台,${i + 1},2024/1/${i + 1}`).join('\n');
  assert.equal(await total('ASIN,書名\nB0AAAA0001,灯台', `書名,巻数,購入日\n${volumes}`), 10);
  // 巻数が別の列にある、Kindle の 1・2 巻と紙の 2・3 巻
  assert.equal(await total('ASIN,書名,巻\nB0AAAA0001,灯台,1\nB0AAAA0002,灯台,2', 'ISBN,書名,巻\n9784101010014,灯台,第２巻\n9784101010021,灯台,第３巻'), 3);
  // ISBN の 13 桁と 10 桁（書名の書き方は違ってよい）、Kindle の番号と紙の番号、一覧ごとに違う著者名の書き方
  assert.equal(await total('ISBN,書名\n4101010013,灯台 (架空文庫)\n410101003X,霧', 'ISBN,書名\n9784101010014,灯台\n9784101010038,霧の図書館'), 2);
  assert.equal(await total('ASIN,書名,著者\nB0AAAA0001,灯台,白川透子', 'ISBN,書名,著者\n9784101010014,灯台,白川 透子'), 1);
  assert.equal(await total('ASIN,書名\nB0AAAA0001,灯台', 'ASIN,書名\nB0AAAA0002,灯台'), 2);
  assert.equal(await total('ASIN,書名,著者\nB0AAAA0001,灯台,ダン ブラントン\nB0AAAA0002,港,髙橋渚', '書名,著者\n灯台,ダン・ブラントン\n港,高橋渚'), 2);
  // 年ごとに分けた一覧の、同じ書名の別の巻
  assert.equal(await total('書名,購入日\n灯台,2023/1/1', '書名,購入日\n灯台,2024/1/1'), 2);
});

test('合わせた一覧では、同じ著者は 1 人になり、片方にしか無い日付や★も残る。渡す順では変わらない', async () => {
  const coded = 'ISBN,書名,著者\n9784101010014,灯台,ダン ブラントン\n9784101010021,港,ダン ブラントン';
  const dated = '書名,著者,購入日,評価\n灯台,ダン・ブラントン,2024/1/1,5\n別の本,ダン・ブラントン,2024/1/2,3';
  for (const lists of [[coded, dated], [dated, coded]]) {
    const books = await loadFiles(lists.map((csv, i) => file(`${i}.csv`, csv)));
    assert.deepEqual(books.map((b) => [b.title, ...at(b), b.star]), [['灯台', 2024, 1, 1, -1, 5], ['別の本', 2024, 1, 2, -1, 3], ['港', 0, 0, 0, -1, 0]]);
    assert.equal(new Set(books.flatMap((b) => b.authors)).size, 1);
  }
});

test('1 冊が何行にもなる一覧は、本の数で数える', () => {
  const total = (csv) => booksFromCsv(csv).length;
  assert.equal(total('ASIN,書名,購入日,読了日\nB0AAAA0001,灯台,2024/1/1,2024/2/1\nB0AAAA0001,灯台,2024/1/1,2025/2/1\nB0AAAA0002,港,2024/1/1,'), 2);
  assert.equal(total(`Highlight,Book Title\n${Array.from({ length: 40 }, (_, i) => `文${i},${i % 2 ? '灯台' : '港'}`).join('\n')}`), 2);
  // ★や書名が 1 行目にしか無い
  assert.deepEqual(booksFromCsv('ASIN,書名,評価\nB0AAAA0001,灯台,5\nB0AAAA0001,,').map((b) => [b.title, b.star]), [['灯台', 5]]);
  // 巻数の列の名前。番号の分かる本では、「No.」や「冊目」はただの通し番号とみなす
  for (const name of ['巻数', '話数', 'シリーズ番号', 'Issue', '冊目', 'No.', 'Ｎｏ．', '番号', '#']) {
    assert.equal(total(`書名,${name}\n${Array.from({ length: 20 }, (_, i) => `灯台,${i + 1}`).join('\n')}`), 20, name);
  }
  for (const name of ['No.', '冊目', '今年 何冊目']) assert.equal(total(`${name},ASIN,書名\n1,B0AAAA0001,灯台\n2,B0AAAA0001,灯台`), 1, name);
  // 表計算が丸めた ISBN は、別の本どうしで重なる
  assert.equal(total('ISBN,書名\n9784100000000,灯台\n9784100000000,港'), 2);
});

test('読めない一覧があれば、残りの冊数だけを全部のように見せない', async () => {
  const [good, bad] = [file('a.csv', '書名\n灯台'), file('b.json', '{"books": [')];
  await assert.rejects(loadFiles([good, bad]), hasMessage(/^b\.json：.*壊れて.*このファイルを外せば/));
  await assert.rejects(loadFiles([bad, bad]), hasMessage(/^b\.json：.*入れてください。$/));
  await assert.rejects(loadFiles([bad]), hasMessage(/^JSON/));
  // 見出しはあっても、書名が 1 つも無い
  for (const empty of [file('d.csv', '書名,著者\n,乙川'), file('d.json', '{"books":[{"title":""}]}')]) {
    await assert.rejects(loadFiles([good, empty]), hasMessage(/^d\..*本の記録が見つかりません.*このファイルを外せば/));
    await assert.rejects(loadFiles([empty]), hasMessage(/^本の記録が.*入れてください。$/));
  }
  const fail = () => Promise.reject(new Error('NotReadableError'));
  const locked = Object.assign(file('c.csv', '書名\n港'), { arrayBuffer: fail, slice: () => ({ text: fail }) });
  await assert.rejects(loadFiles([good, locked]), hasMessage(/^c\.csv：ファイルを読み取れません/));
  await assert.rejects(loadFiles([bad, good, locked]), hasMessage(/^b\.json：.*b\.json、c\.csvを外せば/));
  assert.equal((await loadFiles([locked, file('Kindle.zip', makeKindleZip())])).length, 10);
});

test('同じ一覧を二度入れても増えず、同じ書名の別の巻は減らない', async () => {
  const list = (from) => file('a.csv', `書名,注文日\n${Array.from({ length: 101 - from }, (_, i) => `本${100 - i},2024/5/1`).join('\n')}`);
  assert.equal((await loadFiles([list(0), list(0)])).length, 101);
  assert.equal((await loadFiles([list(0), list(1)])).length, 101);
  const volumes = Array.from({ length: 23 }, (_, i) => `灯台の物語,${i + 1},白川透子,2020/1/1`).join('\n');
  assert.equal((await loadFiles([file('b.csv', `タイトル,巻数,作者,購入日\n${volumes}`)])).length, 23);
  // 店によって書名の書き方が違っても、ASIN が同じなら同じ本
  const renamed = file('c.csv', 'ASIN,商品名\nb0test0002,霧の図書館 2 (架空文庫)');
  assert.equal((await loadFiles([file('Kindle.zip', makeKindleZip()), renamed])).length, 10);
});

test('文字コードを見分ける', () => {
  const le = Buffer.from('\uFEFF書名', 'utf16le');
  const buffer = (bytes) => new Uint8Array(bytes).buffer;
  assert.equal(decodeText(buffer(Buffer.from('\uFEFF書名'))), '書名');
  assert.equal(decodeText(buffer([0xef, 0xbb, 0xbf, ...Buffer.from('書名'), 0xff])), '書名\uFFFD');
  assert.equal(decodeText(buffer(le)), '書名');
  assert.equal(decodeText(buffer(Buffer.from(le).swap16())), '書名');
  assert.equal(decodeText(buffer([0x8f, 0x91, 0x96, 0xbc])), '書名');
});

test('Shift_JIS の CSV を読む', async () => {
  // 書名,著者 / 猫,林
  const bytes = [0x8f, 0x91, 0x96, 0xbc, 0x2c, 0x92, 0x98, 0x8e, 0xd2, 0x0d, 0x0a, 0x94, 0x4c, 0x2c, 0x97, 0xd1];
  const [book] = await loadFiles([file('a.csv', new Uint8Array(bytes))]);
  assert.deepEqual([book.title, book.authors], ['猫', ['林']]);
});

test('CSV の書式', () => {
  assert.deepEqual(parseCsv('a,b\r\n"1\r\n2","x, ""y"""\r\n\r\n,\n'), [['a', 'b'], ['1\r\n2', 'x, "y"'], ['', '']]);
  assert.deepEqual(parseCsv('a\tb,c\td\n1\t2\t3'), [['a', 'b,c', 'd'], ['1', '2', '3']]);
  assert.deepEqual(parseCsv('"a,b,c";d\n1;2'), [['a,b,c', 'd'], ['1', '2']]);
  assert.deepEqual(parseCsv('a,b\n1,"閉じない\n2'), [['a', 'b'], ['1', '閉じない\n2']]);
  assert.deepEqual(parseCsv('a,b\r1,"x\ry"\r'), [['a', 'b'], ['1', 'x\ry']]);
  assert.deepEqual(parseCsv('a, b\n1, "x, y"').map((row) => row.map((cell) => cell.trim())), [['a', 'b'], ['1', 'x, y']]);
  assert.deepEqual(parseCsv(''), []);
});

test('{books: […]} の全項目を読む', async () => {
  const data = { version: 1, books: [
    { title: '霧の図書館 (Japanese Edition)', author: '白川透子', orderDate: '2020-01-01 23:30', year: 2019, genre: 'ミステリー', favorite: true, pages: 320, vol: 0 },
    { title: '星屑プロトコル', authors: ['灰原環', '真野汐里'], year: 2018, rating: 4.5, id: 'X1', read: true },
    { title: '', author: '誰か' },
  ] };
  const books = await loadFiles([file('books.json', JSON.stringify(data))]);
  assert.deepEqual(books, [
    { id: 'X1', title: '星屑プロトコル', authors: ['灰原環', '真野汐里'], genre: '', y: 2018, m: 0, d: 0, h: -1, star: 5, read: true, pages: 0, vol: 0 },
    { id: '1', title: '霧の図書館', authors: ['白川透子'], genre: 'ミステリー', y: 2020, m: 1, d: 1, h: 23, star: 5, read: false, pages: 320, vol: 0 },
  ]);
  assert.deepEqual(booksFromJson(data.books).toReversed(), books);
  assert.throws(() => booksFromJson({ books: [] }), LoadError);
});

test('前置きの行がある日本語の CSV を読む', () => {
  const books = booksFromCsv('注文履歴の書き出し\n作成日,2024/1/1\nお気に入り,商品 名,著者名,購入日時,評価,ページ数,読了\n○,"改行の\nある本",白川透子,2019年8月12日 23:05,3,"1,024ページ",済\n,二冊目,,2019/8/13,★★★★☆,,未読\n,二冊目,,2019/8/13,★★★★☆,,未読\n');
  assert.deepEqual(books.map((b) => [b.title.replace(/\s/g, ''), ...at(b), b.star, b.pages, b.read]), [
    ['改行のある本', 2019, 8, 12, 23, 5, 1024, true],
    ['二冊目', 2019, 8, 13, -1, 4, 0, false],
  ]);
});

test('本のカテゴリがある購入履歴に限り、本以外の商品を除く', () => {
  const titles = (csv) => booksFromCsv(`商品名,カテゴリー\n${csv}`).map((b) => b.title);
  assert.deepEqual(titles('小説,本\n炊飯器,家電\n漫画,Kindleストア\n謎,\n攻略,ゲーム攻略本\n水,食品・飲料'), ['小説', '漫画', '謎', '攻略']);
  assert.deepEqual(titles('小説,本\n靴下,服＆ファッション小物\n鍋,Home & Kitchen\n映画,ＤＶＤ\n財布,本革小物・バッグ'), ['小説']);
  assert.deepEqual(titles('遊びの歴史,ゲーム\n小説,日本文学'), ['遊びの歴史', '小説']);
  assert.deepEqual(titles('灯台,マンガ\n遊びの作り方,ゲーム制作\n装う,ビューティー'), ['灯台', '遊びの作り方', '装う']);
  assert.deepEqual(titles('灯台,本格ミステリ\n港,洋書\n霧,SF'), ['灯台', '港', '霧']);
  assert.deepEqual(titles('灯台,本・コミック\n電池,その他'), ['灯台']);
});

test('商品の種類が分からない注文履歴では、ISBN のある紙の本だけを数える', () => {
  const orders = 'Order ID,Order Date,ASIN,Product Name\n1,2024-01-01T00:00:00Z,4101010013,紙の本\n2,2024-01-02T00:00:00Z,B0AAAA0001,洗剤';
  assert.deepEqual(booksFromCsv(orders).map((b) => b.title), ['紙の本']);
  assert.throws(() => booksFromCsv(orders.replace('4101010013', 'B0AAAA0002')), hasMessage(/本だと分かる行がありません/));
  // 著者かカテゴリを書き足した履歴、書名に版の表記がある履歴、本だけの一覧
  const titles = (csv) => booksFromCsv(csv).map((b) => b.title);
  assert.deepEqual(titles('注文番号,商品名,著者\n1,小説,白川透子\n2,洗剤,'), ['小説']);
  assert.deepEqual(titles('注文番号,タイトル,著者,ジャンル\n1,灯台,白川透子,ゲーム・アニメ\n2,港,灰原環,小説'), ['灯台', '港']);
  assert.deepEqual(titles('注文番号,商品名,カテゴリ\n1,灯台,漫画\n2,港,文庫\n3,炊飯器,家電\n4,洗剤,日用品'), ['灯台', '港']);
  assert.deepEqual(titles('注文番号,商品名\n1,灯台 (Japanese Edition)\n2,洗剤'), ['灯台']);
  assert.deepEqual(titles('注文番号,商品名,カテゴリ\n1,灯台,本\n2,電池,その他\n3,米,食料品\n4,鍵,'), ['灯台']);
  assert.deepEqual(titles('注文番号,書名,価格\n1,灯台,500\n2,港,600'), ['灯台', '港']);
});

test('著者でない人と、値なしの印を著者やジャンルにしない', () => {
  const one = (author, genre = '') => booksFromCsv(`書名,著者,ジャンル\n本,"${author}",${genre}`)[0];
  assert.deepEqual(one('白川 透子 (著), 灰原 環 (翻訳), ワン・チャイ (翻訳)').authors, ['白川透子']);
  assert.deepEqual(one('灰原 環 (翻訳)').authors, ['灰原環']);
  for (const mark of ['\n', ' | ', ' & ', ' ']) assert.deepEqual(one(`白川 透子(著)${mark}灰原 環(翻訳)${mark}架空社編集部(編集)`).authors, ['白川透子', '架空社編集部'], mark);
  for (const empty of ['#N/A', 'N/A', 'なし', '未分類', 'null', 'nan', '—', '?']) assert.deepEqual([one(empty, empty).authors, one(empty, empty).genre], [[], ''], empty);
});

test('列の名前と★の書き方の揺れ', () => {
  for (const name of ['購入年月日', '注文年月日', '購入日(JST)', 'Date Purchased', 'Date Added']) assert.deepEqual(at(booksFromCsv(`書名,${name}\n本,2024/5/6`)[0]), [2024, 5, 6, -1], name);
  assert.equal(booksFromCsv('書名,評価\n本,5つ星のうち3.0')[0].star, 3);
});

test('表計算や読書メモのアプリが書き出す形を読む', () => {
  const books = booksFromCsv('書名,作者名,評価,年,書名\n猫,白川透子,⭐️⭐️⭐️⭐️,2019.0,\n犬,灰原環,⭐⭐,2020.0,');
  assert.deepEqual(books.map((b) => [b.title, b.authors.length, b.star, ...at(b)]), [['猫', 1, 4, 2019, 0, 0, -1], ['犬', 1, 2, 2020, 0, 0, -1]]);
});

test('年だけのデータ', async () => {
  const books = await loadFiles([file('a.csv', '書名,年\nあ,2019\nい,2020年\nう,不明')]);
  assert.deepEqual(books.map(at), [[2019, 0, 0, -1], [2020, 0, 0, -1], [0, 0, 0, -1]]);
});

test('全部が同じ時刻なら時刻は不明とみなす', async () => {
  const load = (hours) => loadFiles([file('a.csv', `書名,注文日\n${hours.map((h, i) => `本${i},2020-01-0${i + 1} ${h}:00`).join('\n')}`)]);
  assert.deepEqual((await load([9, 9, 9, 9, 9])).map((b) => b.h), [-1, -1, -1, -1, -1]);
  assert.deepEqual((await load([9, 9, 9, 9])).map((b) => b.h), [9, 9, 9, 9]);
  assert.deepEqual((await load([9, 9, 9, 9, 10])).map((b) => b.h), [9, 9, 9, 9, 10]);
  // 一晩で 5 冊買った日の時刻は本物
  const night = file('a.csv', `書名,注文日\n${[1, 2, 3, 4, 5].map((v) => `灯台 ${v},2024-05-06 22:1${v}`).join('\n')}`);
  assert.deepEqual((await loadFiles([night])).map((b) => b.h), [22, 22, 22, 22, 22]);
  // 1 日にまとめて登録した一覧の 0:00 は、時刻が無いのと同じ
  const bulk = file('a.csv', `書名,登録日,注文日\n${[1, 2, 3, 4, 5].map((v) => `灯台 ${v},,2024-05-06 0:00`).join('\n')}`);
  assert.deepEqual((await loadFiles([bulk])).map((b) => b.h), [-1, -1, -1, -1, -1]);
  // Kindle.zip の本当の時刻と混ざっても見分ける
  const paper = file('a.csv', `書名,注文日\n${[1, 2, 3, 4, 5].map((d) => `紙の本${d},2021/1/${d} 0:00`).join('\n')}`);
  const mixed = await loadFiles([file('Kindle.zip', makeKindleZip()), paper]);
  assert.deepEqual(mixed.filter((b) => b.title.startsWith('紙')).map((b) => b.h), [-1, -1, -1, -1, -1]);
  assert.equal(mixed.find((b) => b.id === 'B0TEST0001').h, 16);
});

const WHEN = [
  ['2019-08-12T07:05:19Z', 'jst', [2019, 8, 12, 16]],
  ['2019-08-12T07:05:19.000Z', 'jst', [2019, 8, 12, 16]],
  ['2019-08-12T07:05:19.000+0000', 'jst', [2019, 8, 12, 16]],
  ['2019-08-12T07:05:19+00:00', 'jst', [2019, 8, 12, 16]],
  ['2019-08-12T07:05:19-07:00', 'jst', [2019, 8, 12, 23]],
  ['2019-08-12T07:35:00+05:30', 'jst', [2019, 8, 12, 11]],
  ['2019-08-12 07:05:19 UTC', 'jst', [2019, 8, 12, 16]],
  ['2019-08-12 07:05:19 GMT', 'jst', [2019, 8, 12, 16]],
  ['Mon, 12 Aug 2019 07:05:19 GMT', 'jst', [2019, 8, 12, 16]],
  ['2023-12-31T15:30:00Z', 'utc', [2024, 1, 1, 0]],
  ['2019-08-12 07:05:19', 'utc', [2019, 8, 12, 16]],
  ['2019-08-12 07:05:19', 'jst', [2019, 8, 12, 7]],
  ['2019年8月12日 23:05', 'jst', [2019, 8, 12, 23]],
  ['２０１９／８／１２（月）　２３：０５', 'jst', [2019, 8, 12, 23]],
  ['2019年8月12日(月)23:05', 'jst', [2019, 8, 12, 23]],
  ['2019年8月12日 23時5分10秒', 'jst', [2019, 8, 12, 23]],
  ['2019-08-12 07:05:19 JST', 'utc', [2019, 8, 12, 7]],
  ['2019.0', 'jst', [2019, 0, 0, -1]],
  ['12-Aug-2019', 'jst', [2019, 8, 12, -1]],
  ['8/12/2019 12:05 AM', 'jst', [2019, 8, 12, 0]],
  ...['2019-08-12', '2019/8/12', '2019.8.12', '20190812', 20190812, '2019年8月12日', '08/12/2019', 'Aug 12, 2019', '12 August 2019']
    .flatMap((value) => [[value, 'utc', [2019, 8, 12, -1]], [value, 'jst', [2019, 8, 12, -1]]]),
  ['13/08/2019', 'jst', [2019, 8, 13, -1]],
  ['2019-08', 'utc', [2019, 8, 0, -1]],
  ['2019年8月', 'utc', [2019, 8, 0, -1]],
  ['2019', 'utc', [2019, 0, 0, -1]],
  [2019, 'utc', [2019, 0, 0, -1]],
  [1565593519, 'jst', [2019, 8, 12, 16]],
  ['1565593519000', 'jst', [2019, 8, 12, 16]],
  ...['2019-02-30', '2019-13-01', '2019-08-12 25:00', '1989-12-31', '2100-01-01', '2099-12-31T20:00:00Z', 'Foo 12, 2019', '不明', '', null, undefined, 0, NaN]
    .map((value) => [value, 'utc', null]),
];

test('日時の読み取り', () => {
  for (const [value, assume, expected] of WHEN) {
    const when = parseWhen(value, assume);
    assert.deepEqual(when && at(when), expected, `${value} (${assume})`);
  }
});

test('端末のタイムゾーンが違っても同じ結果になる', () => {
  const script = `import { parseWhen } from ${JSON.stringify(new URL('../src/core/when.js', import.meta.url).href)};
    const cases = JSON.parse(process.argv[1]);
    console.log(JSON.stringify([new Date(2020, 0, 1).getTimezoneOffset(), cases.map(([v, a]) => parseWhen(v, a))]));`;
  const here = WHEN.map(([value, assume]) => parseWhen(value, assume));
  for (const [TZ, offset] of [['America/New_York', 300], ['Asia/Tokyo', -540]]) {
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', script, JSON.stringify(WHEN)], { env: { ...process.env, TZ } });
    assert.deepEqual(JSON.parse(out), [offset, here]);
  }
});

test('ドロップされたフォルダから、許可したファイルだけを取り出す', async () => {
  const opened = [];
  const leaf = (name) => ({ name, isDirectory: false, file: (done) => { opened.push(name); done(file(name)); } });
  const folder = (name, children) => ({
    name,
    isDirectory: true,
    createReader: () => ({ readEntries: (done) => done(children.splice(0, 100)) }),
  });
  const many = Array.from({ length: 250 }, (_, i) => leaf(`Digital.Content.Ownership.${i}.json`));
  const root = folder('Kindle', [leaf('Frustration Free Setup Credentials.csv'), folder('sub', many), leaf('README.txt'), leaf('写真.zip'), leaf('Kindle-1.zip')]);
  let expired = false;
  const item = (entry, dropped) => ({
    kind: 'file',
    webkitGetAsEntry: () => (expired ? null : entry),
    getAsFile: () => (expired ? null : dropped),
  });
  const promise = filesFromDrop({ items: [{ kind: 'string' }, item(root), item(leaf('mine.csv'), file('mine.csv'))] });
  expired = true;
  const files = await promise;
  assert.equal(files.length, 252);
  assert.equal(files.at(-1).name, 'mine.csv');
  assert.equal(opened.length, 251);
  assert.ok(opened.includes('Kindle-1.zip'));
});
