# Kindle Wrapped 仕様

自分の `Kindle.zip` をブラウザに落とすと、読書史が「めくれるストーリー」と X シェア用 PNG になる静的サイト。
サーバーは無く、ファイルはブラウザの外へ出ない。

## 体験

1. 入口：サンプル 3 種と、`Kindle.zip` / JSON / CSV のドロップ口。Amazon でのデータ取得手順 3 ステップ付き。
2. ストーリー：最大 8 枚。左右タップ、スワイプ、矢印キー、上部の進行バー、自動めくりで進む。
3. 期間は「全期間」と年別をワンタップで切り替える。全スライドと画像が選んだ期間で作り直される。
4. 最後の 1 枚で、縦 1080×1920 と横 1200×675 の PNG を保存し、紹介文をコピーできる。
5. 伏せ字モード（プライバシーモード）は著者名と書名を〓に置き換え、数値・ジャンル・称号だけを残す。

| # | スライド | 出す条件 | 無いときの代わり |
|---|---|---|---|
| 1 | 総冊数、読書歴、月平均、積み上げた高さ | 常に | 日付が無ければ冊数と高さだけ |
| 2 | 購入の年表、黄金の年、最多購入日 | 年が分かる本がある | 飛ばす。月が無ければ年の棒だけ |
| 3 | 時間帯、曜日、季節 | 日付が分かる本がある | 時刻が無ければ曜日と月で描く |
| 4 | ジャンル構成と移り変わり | ジャンルが分かる本がある | 飛ばす |
| 5 | 推し著者 TOP5 | 著者が分かる本がある | 飛ばす |
| 6 | ★5 の冊数、厳選率、贈った相手 | ★の記録がある | シリーズ棚に切り替え。それも無ければ飛ばす |
| 7 | 読者タイプの称号 | 常に | — |
| 8 | まとめ画像と保存 | 常に | — |

## デザイン

- 主題は「あなたの読書史を一冊の本に仕立てる」。棒グラフは積んだ本、ジャンル比は面積で割った色面、著者は並んだ背表紙、称号は本の題名、まとめ画像は帯付きの表紙。
- 書体：見出し Kaisei Tokumin 800（特太明朝）、数字 Gravitas One（ファットフェイス）、本文 Zen Kaku Gothic New 700。すべて SIL OFL で同梱し、全文を `licenses.txt` に載せる。
- 配色は 3 種：墨と朱、真夜中と真鍮、リソグラフ。スライドごとに地の色が替わる。
- 横長、縦長、背の低い横長（スマホ横）の 3 つの組み方を持つ。どの画面でもスライドはスクロールせずに収まる。

## 入力

### `Kindle.zip`

開くのは次の名前に一致するファイルだけ（許可リスト方式）。`Frustration Free Setup Credentials.csv` を含むそれ以外は、名前を見るだけで中身のバイトを読まない。

| ファイル | 使う項目 |
|---|---|
| `Digital.Content.Ownership*.json`（配列。1 件だけの物や NDJSON も可） | `resource.resourceType === "KindleEBook"`、`rights[]` のうち `rightStatus === "Active"` かつ `origin.originType` が Purchase / Prime / Gift / Promotional のもの、`resource.ASIN`、`resource["Product Name"]`、`rights[].acquiredDate` |
| `*CustomerAuthorNameRelationship*.csv` | `ASIN`、`Author Name` |
| `*CustomerGenres*.csv` | `ASIN`、`Genre` |
| `*CustomerTags*.csv` | `ASIN`、`Tag Name`（`5 Star` など）、`Validity Start`、`Validity End` |
| `Kindle.Devices.autoMarkAsRead*.csv` | `active_ASIN`、`file_auto_marked_as_read`（No / false / 0 の行は数えない） |

- 日時は UTC とみなして JST に直す。端末のタイムゾーンには左右されない。
- 同じ ASIN は 1 冊にまとめ、最も早い取得日を使う。
- 評価を付け直した本は、いちばん後まで有効な行を採る。
- 著者名は、漢字表記とカタカナの読みが並んでいれば 1 人にまとめて漢字を残す。中黒や空白の有無も同じ名前とみなす。
- 書名が空の本も「書名不明」として冊数に入れる。
- CSV が欠けていても、壊れた JSON が混ざっていても、読めた分で組み立てる。ZIP そのものが壊れていれば止めて知らせる。
- 分割された ZIP と解凍済みフォルダは、まとめて落とせば 1 つとして読む。解凍済みフォルダと一緒に落とした別のファイルは開かない。

### JSON / CSV

`{books:[{title, author, orderDate, year, genre, favorite, pages}]}` と、見出しが日本語・英語の購入履歴 CSV。`favorite` は ★5 とみなす。時差の指定が無い日時は日本時間とみなす。

- 番号（ASIN か ISBN）と巻数が同じ行は 1 冊にまとめる。番号が無い一覧では、書名・著者・日付・巻数がすべて同じ行をまとめる。片方の行にしか無い★や日付は残す。
- 複数のファイルに同じ本があれば 1 冊にまとめる。ASIN どうし、ISBN どうし（10 桁と 13 桁は同じ番号とみなす）は番号で、それ以外は書名・著者・巻数で見比べる。どちらにも番号が無ければ日付も見る。
- 読めないファイルや、本だと分かる行の無い一覧が混ざっていれば、ファイル名を挙げて止める。`Kindle.zip` も一緒にあれば、読めた分で組み立てる。
- 「カテゴリ」に「本」「Kindle」などの売り場名があれば、本以外の商品と、分類が「その他」で著者も分からない行を除く。
- 注文番号の列がある一覧（Amazon の注文履歴）は、著者・カテゴリ・ISBN・書名の「Kindle版」のどれかで本と分かる行だけを数える。1 行も無ければ、足りない列を伝えて止める。「書名」の列があれば、注文番号があっても本だけの一覧とみなす。
- Excel（.xlsx など）は読まず、CSV で保存し直すよう伝える。

## モジュール契約

すべて ES modules。実行時の依存パッケージは無し（フォントのみ）。ブラウザと Node 24 の両方で動く書き方にする（`src/core` と `src/samples` は DOM に触らない）。

```js
/**
 * @typedef {Object} Book
 * @property {string} id         ASIN。無ければ連番
 * @property {string} title      cleanTitle 済みの書名（巻数・レーベルは残る）
 * @property {string[]} authors  整理済み。先頭が主著者。不明なら []
 * @property {string} genre      GENRES のどれか、または元の表記。不明なら ''
 * @property {number} y          JST の年。不明なら 0
 * @property {number} m          月 1–12。不明なら 0
 * @property {number} d          日。不明なら 0
 * @property {number} h          時 0–23。不明なら -1
 * @property {number} star       1–5。評価なしは 0
 * @property {boolean} read      読了印
 * @property {number} pages      不明なら 0
 * @property {number} [vol]      巻数の列。不明なら 0。JSON / CSV の本だけが持ち、ファイルをまたいで合わせるときに使う
 */
```

| モジュール | 公開関数 |
|---|---|
| `core/when.js` | `parseWhen(value, assume: 'utc' \| 'jst') → {y,m,d,h} \| null` |
| `core/csv.js` | `decodeText(ArrayBuffer) → string`、`parseCsv(text) → string[][]` |
| `core/zip.js` | `openZip(blob) → Promise<{name, bytes(): Promise<ArrayBuffer>}[]>` |
| `core/kindle.js` | `isKindleFile(name) → boolean`、`parseKindle(entries, onProgress) → Promise<Book[]>` |
| `core/generic.js` | `booksFromJson(data) → Book[]`、`booksFromCsv(text) → Book[]` |
| `core/load.js` | `loadFiles(files, onProgress) → Promise<Book[]>`（古い順。日付の無い本は最後）、`filesFromDrop(dataTransfer) → Promise<File[]>`、`class LoadError` |
| `core/titles.js` | `cleanTitle(raw)`、`shortTitle(title)`、`seriesOf(title) → {name, vol} \| null` |
| `core/authors.js` | `cleanAuthors(Map<id, string[]>, genreOf?: (id) => string) → Map<id, string[]>`、`splitAuthors(raw) → string[]`、`isReadingOf(kana, name) → boolean` |
| `core/genres.js` | `GENRES`、`pickGenre(string[]) → string` |
| `core/stats.js` | `analyze(books, 'all' \| year) → Stats`、`yearsOf(books) → number[]` |
| `core/persona.js` | `personaOf(stats, usual?: Stats) → Persona`。年別のときは全期間の集計を `usual` に渡し、ふだんより強い癖を選ぶ |
| `core/mask.js` | `maskNames(stats) → Stats`。伏せ字はここ 1 か所。画面・画像・紹介文はすべてこの後の値から作る |
| `core/share.js` | `shareText(stats, persona, masked) → string` |
| `samples/library.js` | `makeLibrary(config) → Book[]` |
| `story/slides.js` | `buildSlides(stats, persona) → {key, label, tone, body}[]`。DOM に触らないので Node から検査できる |
| `poster.js` | `drawPoster(ctx, 'tall' \| 'wide', view)`、`drawCover(ctx, w, h, book)` |

## 合格条件

- 単体テスト（`npm test`）がすべて通る。
- 実 Chrome で `docs/` を配信し、1440×900、390×844、844×390 で例外・コンソールエラー・外部リクエスト・横溢れが 0。
- サンプル 3 種と合成 `Kindle.zip` のドロップ、全スライド、伏せ字、PNG 2 種が動く。
