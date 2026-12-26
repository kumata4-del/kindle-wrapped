import { crc32, deflateRawSync } from 'node:zlib';

function block(size, fields) {
  const out = Buffer.alloc(size);
  for (const [at, bytes, value] of fields) {
    if (bytes === 8) out.writeBigUInt64LE(BigInt(value), at);
    else out.writeUIntLE(value, at, bytes);
  }
  return out;
}

const FULL = 0xffffffff;

/** データ記述子。先頭の印を省いた形（12 と 20）と、長さを 8 バイトで書く ZIP64 の形（20 と 24）がある */
function trailer(length, crc, packed, size) {
  const wide = length > 16 ? 8 : 4;
  const at = length % 8 ? 0 : 4;
  return block(length, [...(at ? [[0, 4, 0x08074b50]] : []), [at, 4, crc], [at + 4, wide, packed], [at + 4 + wide, wide, size]]);
}

/** files: [{name, data, store?, flags?, descriptor?}]。options: {comment, descriptor, zip64}。descriptor はデータ記述子の長さで、0 なら付けない */
export function makeZip(files, { comment = '', descriptor: trailing = 0, zip64 = false } = {}) {
  const parts = [];
  const directory = [];
  let offset = 0;
  const add = (list, ...chunks) => {
    list.push(...chunks);
    return chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  };

  for (const { name, data, store = false, flags = 0, descriptor = trailing, packed = store ? Buffer.from(data) : deflateRawSync(data) } of files) {
    const raw = Buffer.from(data);
    const path = Buffer.from(name);
    const flag = 0x800 | flags | (descriptor ? 8 : 0);
    const method = store ? 0 : 8;
    const crc = crc32(raw);
    const start = offset;
    const extra = zip64
      ? block(28, [[0, 2, 1], [2, 2, 24], [4, 8, raw.length], [12, 8, packed.length], [20, 8, start]])
      : Buffer.alloc(0);

    // データ記述子付きのときは、ローカルヘッダーの CRC とサイズが 0 になる（ZIP64 なら、サイズは上限値のまま）
    const known = [[14, 4, descriptor ? 0 : crc], [18, 4, zip64 ? FULL : descriptor ? 0 : packed.length], [22, 4, zip64 ? FULL : descriptor ? 0 : raw.length]];
    const long = zip64 ? block(20, [[0, 2, 1], [2, 2, 16], [4, 8, raw.length], [12, 8, packed.length]]) : Buffer.alloc(0);
    offset += add(parts, block(30, [[0, 4, 0x04034b50], [4, 2, 20], [6, 2, flag], [8, 2, method], ...known, [26, 2, path.length], [28, 2, long.length]]), path, long, packed);
    if (descriptor) offset += add(parts, trailer(descriptor, crc, packed.length, raw.length));

    directory.push(block(46, [
      [0, 4, 0x02014b50], [4, 2, 20], [6, 2, 20], [8, 2, flag], [10, 2, method], [16, 4, crc],
      [20, 4, zip64 ? FULL : packed.length], [24, 4, zip64 ? FULL : raw.length],
      [28, 2, path.length], [30, 2, extra.length], [42, 4, zip64 ? FULL : start],
    ]), path, extra);
  }

  const size = directory.reduce((sum, chunk) => sum + chunk.length, 0);
  const end64 = zip64 ? [
    block(56, [[0, 4, 0x06064b50], [4, 8, 44], [12, 2, 45], [14, 2, 45], [24, 8, files.length], [32, 8, files.length], [40, 8, size], [48, 8, offset]]),
    block(20, [[0, 4, 0x07064b50], [8, 8, offset + size], [16, 4, 1]]),
  ] : [];
  const note = Buffer.from(comment);
  const end = block(22, [
    [0, 4, 0x06054b50], [8, 2, zip64 ? 0xffff : files.length], [10, 2, zip64 ? 0xffff : files.length],
    [12, 4, zip64 ? FULL : size], [16, 4, zip64 ? FULL : offset], [20, 2, note.length],
  ]);
  return new Blob([...parts, ...directory, ...end64, end, note]);
}

/** 所有権 JSON の 1 件分。項目名は実物の書き出しと同じ、値は架空 */
export function ownership(asin, title, acquiredDate, { type = 'KindleEBook', status = 'Active', origin = 'Purchase' } = {}) {
  return {
    rights: [{ rightType: 'Download', origin: { originType: origin }, rightStatus: status, acquiredDate, consumptions: [] }],
    lastUpdatedDate: '2026-01-01T00:00:00Z',
    resource: { resourceType: type, catalog: 'Kindle', ASIN: asin, 'Product Name': title },
    entity: { entityType: 'Customer' },
  };
}

export const CREDENTIALS = 'Kindle/Frustration Free Setup Credentials.csv';

const OWNED = [
  ownership('B0TEST0001', '霧の図書館 1 (Japanese Edition)', '2019-08-12T07:05:19Z'),
  ownership('B0TEST0002', '霧の図書館 2', '2019-08-12T07:06:00Z'),
  ownership('B0TEST0003', '数える猫と、眠らない灯台', '2023-12-31T15:30:00Z', { origin: 'Prime' }),
  ownership('B0TEST0004', '月曜日の設計図', '2020-02-28T16:00:00.000+0000', { origin: 'Gift' }),
  ownership('B0TEST0005', 'やさしい統計の台所', '2021-05-01T02:00:00Z', { origin: 'Promotional' }),
  ownership('B0TEST0006', '港町アーカイブ', '2021-05-02T03:00:00Z'),
  ownership('B0TEST0007', '余白の経済学', '2022-01-10T12:00:00Z'),
  ownership('B0TEST0008', '星屑プロトコル', '2022-07-07T13:00:00Z'),
  ownership('B0TEST0009', '古い暦の歩き方', '2024-03-03T20:00:00Z'),
  ownership('B0TEST0010', '日付のない本', undefined),
];

const EXCLUDED = [
  ownership('B0SKIP0001', '架空国語辞典', '2010-01-01T00:00:00Z', { type: 'KindleDictionary' }),
  ownership('B0SKIP0002', '架空アプリ', '2010-01-01T00:00:00Z', { type: 'MobileApp' }),
  ownership('B0SKIP0003', '架空の試し読み', '2010-01-01T00:00:00Z', { type: 'KindleEBookSample' }),
  ownership('B0SKIP0004', '返品した本', '2010-01-01T00:00:00Z', { status: 'Revoked' }),
  ownership('B0SKIP0005', '読み放題の本', '2010-01-01T00:00:00Z', { origin: 'KindleUnlimited' }),
  ownership('B0SKIP0006', '図書館で借りた本', '2010-01-01T00:00:00Z', { origin: 'PublicLibraryLending' }),
  ownership('B0SKIP0007', '端末に付いてきた辞典', '2010-01-01T00:00:00Z', { origin: 'KindleDictionary' }),
];

const owner = (n, items) => ({ name: `Kindle/Digital.Content.Ownership/Digital.Content.Ownership.${n}.json`, data: JSON.stringify(items) });
const index = (name, data) => ({ name: `Kindle/Kindle.UnifiedLibraryIndex/${name}.3.1/${name}.3.1.csv`, data });
const tag = (asin, name, start = '2024-01-01T00:00:00Z', end = '') => `,${asin},Purchase,${name},Customer,Rating,,,${start},${end}\r\n`;

/** 合成 Kindle.zip の中身。採用される本は 10 冊 */
export const kindleFiles = () => [
  { name: CREDENTIALS, data: 'ssid,password\nfake-home-wifi,do-not-read-me\n', store: true },
  // 1 ファイルに何件入っていてもよい
  owner(1, OWNED.slice(0, 4)),
  ...[...OWNED.slice(4), ...EXCLUDED].map((item, i) => owner(i + 2, [item])),
  // 同じ本を、もっと早い日付でも持っている
  owner(90, [ownership('B0TEST0009', '古い暦の歩き方', '2018-03-03T20:00:00Z')]),
  index('CustomerAuthorNameRelationship', '\uFEFFProduct Name,ASIN,Author Name\r\n'
    + '霧の図書館 1 (Japanese Edition),B0TEST0001,シラカワ トウコ\r\n霧の図書館 1 (Japanese Edition),B0TEST0001,白川 透子\r\n霧の図書館 2,B0TEST0002,白川 透子\r\n'
    + '"数える猫と, 眠らない ""灯台""",B0TEST0003,"灰原 環"\r\n"数える猫と, 眠らない ""灯台""",B0TEST0003,真野 汐里\r\n'
    + '月曜日の設計図,B0TEST0004,Not Available\r\n架空国語辞典,B0SKIP0001,辞典編集部\r\n'),
  index('CustomerGenres', 'Product Name,ASIN,Genre\n霧の図書館 1,B0TEST0001,ミステリー\n霧の図書館 2,B0TEST0002,ミステリー\n,B0TEST0008,SF・ファンタジー\n'),
  index('CustomerTags', '\uFEFFProduct Name,ASIN,Ownership Type,Tag Name,Tag Scope,Tag Source Group,Tag Source Subgroup,Image URL,Validity Start,Validity End\r\n'
    // 前に付けた ★5 は期限切れで残り、いまの評価は ★3
    + tag('B0TEST0001', '5 Star', '2020-01-01T00:00:00Z', '2021-06-01T00:00:00Z') + tag('B0TEST0001', '3 Star', '2021-06-01T00:00:00Z')
    + tag('B0TEST0002', '1 Stars') + tag('B0TEST0003', '★4') + tag('B0TEST0004', '2024') + tag('B0TEST0005', 'Unread')
    + tag('B0TEST0006', '2 Star', '2020-01-01T00:00:00Z', 'Not Available') + tag('B0TEST0006', '5 Star', '2023-01-01T00:00:00Z', '9999-12-31T00:00:00Z')),
  {
    name: 'Kindle/Kindle.Devices.autoMarkAsRead/Kindle.Devices.autoMarkAsRead.csv',
    data: 'created_timestamp,country,preferred_marketplace,device_family,active_ASIN,content_type,file_auto_marked_as_read\n'
      + '2024-01-01T00:00:00Z,JP,JP,eReader,B0TEST0002,EBOK,Yes\n2024-01-01T00:00:00Z,JP,JP,eReader,B0TEST0003,EBOK,No\n',
  },
  { name: 'Kindle/Kindle.Devices.ReadingSession/Kindle.Devices.ReadingSession.csv', data: 'ASIN,start\nB0TEST0001,2020-01-01\n' },
  { name: 'Kindle/README.txt', data: '無関係なファイル' },
];

export const makeKindleZip = () => makeZip(kindleFiles());
