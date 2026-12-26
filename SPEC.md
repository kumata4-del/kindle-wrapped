# Kindle Wrapped 仕様

自分の `Kindle.zip` をブラウザに落とすと、読書史が「めくれるストーリー」と X シェア用 PNG になる静的サイト。
サーバーは無く、ファイルはブラウザの外へ出ない。

## 体験

1. 入口：サンプル 3 種と、`Kindle.zip` / JSON / CSV のドロップ口。Amazon でのデータ取得手順 3 ステップ付き。
2. ストーリー：最大 8 枚。左右タップ、スワイプ、矢印キー、上部の進行バー、自動めくりで進む。
3. 期間は「全期間」と年別をワンタップで切り替える。全スライドと画像が選んだ期間で作り直される。
4. 最後の 1 枚に「読書史カード」を大きく見せる。縦 1080×1920 と横 1200×675 の PNG を保存し、紹介文をコピーできる。はじめに見せるのは、縦長の画面なら縦、横長の画面なら横。
5. 伏せ字モード（プライバシーモード）は著者名と書名を〓に置き換え、数値・ジャンル・称号だけを残す。

| # | スライド | 出す条件 | 無いときの代わり |
|---|---|---|---|
| 1 | 総冊数、読書歴、月平均、積み上げた高さ | 常に | 日付が無ければ冊数と高さだけ |
| 2 | 購入の年表、黄金の年、最多購入日 | 年が分かる本がある | 飛ばす。月が無ければ年の棒だけ（全期間で 2 年以上あるとき） |
| 3 | 時間帯、曜日、季節 | 月まで分かる本が 5 冊以上ある | 飛ばす。時刻の分かる本が 5 冊に満たなければ曜日と月で、日の分かる本も 5 冊に満たなければ月だけで描く |
| 4 | ジャンル構成と移り変わり | ジャンルが分かる本がある | 飛ばす |
| 5 | 推し著者 TOP5 | 著者が分かる本がある | 飛ばす |
| 6 | ★5 の冊数、厳選率、贈った相手 | ★5 の本がある | シリーズ棚に切り替え。それも無ければ飛ばす |
| 7 | 読者タイプの称号 | 常に | — |
| 8 | 読書史カードと保存 | 常に | — |

## デザイン

- 主題は「あなたの読書史を一冊の本に仕立てる」。棒グラフは積んだ本、ジャンル比は面積で割った色面、著者は並んだ背表紙、称号は本の題名、読書史カードは本のカバー。
- 書体：見出し Kaisei Tokumin 800（特太明朝）、数字 Gravitas One（ファットフェイス）、本文 Zen Kaku Gothic New 700。すべて SIL OFL で同梱し、全文を `licenses.txt` に載せる。
- 配色は 3 種：墨と朱、真夜中と真鍮、リソグラフ。スライドごとに地の色が替わる。サンプルは、入口の表紙と同じ配色で開く。
- 横長、縦長、背の低い横長（スマホ横）の 3 つの組み方を持つ。どの画面でもスライドはスクロールせずに収まる。

### 読書史カード

1 冊の本のカバーを平らに広げた形で、3 つの面からなる。

| 面 | 刷るもの |
|---|---|
| 表紙 | 総冊数。数字そのものが本棚で、「冊」と並んで棚板に立つ。右上に称号の一言 |
| 背 | 称号を、縦書きの大きな題名として組む |
| 帯 | 1 位のジャンルの割合、いちばん買った著者、よく買う時間、★5 の冊数、期間 |

- 帯には、言い切れる事実だけを刷る。ジャンルの割合と期間は、それが分かる本が半分に満たなければ出さない。著者は 2 冊以上のときだけ出す。時間は 1 つの時間に偏っているときだけ出し（称号が時間帯の話なら、その時間帯に入るときだけ）、出せなければ、はっきり多い季節を代わりに出す。偏りの基準は `DECISIONS.md` の「称号」。
- 紹介文に入れる項目も同じ基準で選ぶ。季節と、同数で並ぶ 1 位のジャンルは書かない。
- 期間のほかに 1 つも無ければ「わたしの読書史」と刷る。名前が長くて入りきらないときは、★5、時間の順に省く。
- 本棚の絵は集計から決まる。棚の本の高さは月ごとの冊数、帯と同じ色の本の割合は 1 位のジャンルの割合（ジャンルの分かる本に対する割合）で、並ぶ本は実際の冊数を超えない。
- 帯と同じ色の本には 1 位のジャンル名を（段ごとに 1 度まで）、ほかの本には上位 5 人の著者名と残りのジャンル名を（それぞれ 1 度まで）刷る。英語の名前は、ひと続きのまま寝かせる（SF のような短い略語と J.K. のような頭文字は立てる）。長くて入らない名前は飛ばし、数字の縁で字が欠ける場所には刷らない。1 位のジャンルが多いほど著者名の載る本は減り、100% なら 1 冊も無い。
- 帯にジャンルの割合を出さないときと、入口のサンプルの表紙では、帯と同じ色の本を 3 割に固定する。サンプルの表紙の棚の本には名前を刷らない。
- 伏せ字では、帯の著者名を塗りつぶし、棚の本にも著者名を刷らない。
- 入口のサンプルと称号のスライドに置く表紙（`drawCover`。上の表の「表紙」の面とは別の絵）も、同じ部品で描く。こちらは題名が主役になる。

## 入力

### `Kindle.zip`

開くのは次の名前に一致するファイルだけ（許可リスト方式）。`Frustration Free Setup Credentials.csv` を含むそれ以外は、中身のバイトを読まない。

ZIP は、各ファイルの手前に見出し（ローカルヘッダー）、最後に目次（中央ディレクトリ）と終端の印（コメントが無ければ最後の 22 バイト）を持つ。本体を読む前に、見出しをファイルの先頭から順にたどり、目次の全件と、件数・名前・CRC・長さ・位置がすき間なく合うことを確かめる。次の見出しを読むのは、いまのファイルの終わりと、目次に書いてある次の位置（最後は目次の始まり）が合ってから。目次の位置だけを頼りに飛ぶことはなく、1 つでも合わなければ止める。使うファイルの CRC と長さは、解凍した中身とも照合する。

中身の後ろに CRC と長さを書き足す形式（見出しのフラグが 8）では、たいてい見出しに長さが無い。目次の長さで終わりを決め、そこから次の位置までが控え（データ記述子）の長さ（12・16・20・24 バイトのどれか）であることと、控えの中身が目次と合うことを確かめる。見出しに長さが無く、控えも無い物は、空のファイルだけを認める。認証情報がその形なら、どこで終わるかを確かめられないので止める。目次と見出しで認証情報のフラグ 8 が違うときも止める。

壊れても書き換えられてもいない ZIP では、認証情報の中身に 1 バイトも触れない。もともと読める ZIP を次のように書き換えた物でも同じ。

- 見出しのフラグ 8 が立っていない ZIP の、目次だけを書き換えた物。認証情報の行を消し、終端の件数と長さを合わせた物も含む（目次が 1 件も残らない物を除く）。
- 見出しと控えだけを書き換えた物。

ほかの壊れた ZIP と書き換えられた ZIP では、触れることがある。主な場合は次のとおり。

- 途中で切れた ZIP と、終端の印が壊れた ZIP。印を探すあいだ、末尾の約 64KB までを読む。見比べるだけで、中身としては使わない。
- 終端の印に書いてある目次の位置と長さを、つじつまが合うように書き換えた ZIP。目次の始まりか ZIP64 の印を確かめる 4 バイトが、認証情報の中身に当たることがある。目次の始まりとして読んだ 4 バイトが目次の印と同じなら、そこから先も目次として読む。
- 目次が丸ごと消えた、コメント付きの ZIP。印を探す途中で、最後のファイルの終わりの 45 バイトまでを読む。見比べるだけで、中身としては使わない。
- 見出しのフラグ 8 が立っている ZIP で、目次の位置と長さを、つじつまが合うように書き換えた物。控えを確かめる 12 バイト（中身に 0 が 4 つ続く所があれば 20 バイト）が、認証情報の中身に当たることがある。控えではないと分かった時点で止まる。
- 目次と、見出しか控えの両方を、つじつまが合うように書き換えた ZIP。見比べる相手も書き換わっているので、認証情報までを前のファイルの続きとして読ませられる。
- 目次と見出しの名前を両方とも書き換え、認証情報を別の名前のファイルに見せかけた ZIP。見分けられない。

| ファイル | 使う項目 |
|---|---|
| `Digital.Content.Ownership*.json`（配列。1 件だけの物や NDJSON も可） | `resource.resourceType === "KindleEBook"`、`rights[]` のうち `rightStatus === "Active"` かつ `origin.originType` が Purchase / Prime / Gift / Promotional のもの、`resource.ASIN`、`resource["Product Name"]`、`rights[].acquiredDate` |
| `*CustomerAuthorNameRelationship*.csv` | `ASIN`、`Author Name` |
| `*CustomerGenres*.csv` | `ASIN`、`Genre` |
| `*CustomerTags*.csv` | `ASIN`、`Tag Name`（`5 Star` など）、`Validity Start`、`Validity End` |
| `Kindle.Devices.autoMarkAsRead*.csv` | `active_ASIN`、`file_auto_marked_as_read`（No / false / 0 の行は数えない） |

- 日時は UTC とみなして JST に直す。端末のタイムゾーンには左右されない。
- 同じ ASIN は 1 冊にまとめ、最も早い取得日を使う。
- 評価を付け直した本は、いちばん後まで有効な行を採る。有効期間はミリ秒まで比べる。
- 著者名は、漢字表記とカタカナの読みが並んでいれば 1 人にまとめて漢字を残す。中黒や空白の有無も同じ名前とみなす。
- 書名が空の本も「書名不明」として冊数に入れる。
- CSV が欠けていても、途中で切れた JSON が混ざっていても、読めた分で組み立てる。ZIP が壊れていれば止めて知らせる。使うファイルに CRC の合わないものが 1 つでもあれば、壊れているとみなす。
- Amazon が分けて送る ZIP（`Kindle-1.zip` など）と解凍済みフォルダは、まとめて落とせば 1 つとして読む。解凍済みフォルダと一緒に落とした別のファイルは、ZIP のほかは開かない。1 つの ZIP を途中で切り分けた形（`.z01` や `.zip.001` など）は読めないと伝える。

### JSON / CSV

`{books:[{title, author, orderDate, year, genre, favorite, pages}]}` と、列の名前が日本語・英語の購入履歴 CSV。`favorite` は ★5 とみなす。時差の指定が無い日時は日本時間とみなす。

- ZIP のほかに開くのは、名前が `.json` `.csv` `.tsv` `.txt` で終わるファイルだけ。
- 番号（ASIN か ISBN）と巻数が同じ行は 1 冊にまとめる。番号が無い一覧では、書名・著者・日付・巻数がすべて同じ行をまとめる（`id` や「No.」の列があれば、それも同じとき。巻数かもしれないため）。片方の行にしか無い★や日付は残す。
- 複数のファイルに同じ本があれば 1 冊にまとめる。ASIN どうし、ISBN どうし（10 桁と 13 桁は同じ番号とみなす）は番号で、それ以外は書名・著者・巻数で見比べる。どちらにも番号が無ければ日付も見る。
- 読めないファイルや、本だと分かる行の無い一覧が混ざっていれば、ファイル名を挙げて止める。`Kindle.zip` も一緒にあれば、読めた分で組み立てる。
- 「カテゴリ」に「本」「Kindle」などの売り場名があれば、本以外の商品と、本と分かる言葉の無い分類（「その他」など）で、著者も ISBN も書名の「Kindle版」も無い行を除く。
- 注文番号の列がある一覧（Amazon の注文履歴）は、著者・カテゴリ・ISBN・書名の「Kindle版」のどれかで本と分かる行だけを数える。1 行も無ければ、足りない列を伝えて止める。ただし、カテゴリに売り場名が 1 つも無ければジャンルの列とみなし、本でないと分かる分類の行だけを除く。「書名」の列があれば、注文番号があっても本だけの一覧とみなす。
- Excel（.xlsx など）は読まず、CSV で保存し直すよう伝えて止める。`Kindle.zip` と一緒でも止める。

## モジュール契約

すべて ES modules。実行時の依存パッケージは無し（フォントのみ）。ブラウザと Node 24 の両方で動く書き方にする（`src/core` と `src/samples` は DOM に触らない）。

```js
/**
 * @typedef {Object} Book
 * @property {string} id         ASIN、ISBN（13 桁に直す）、一覧の id 列のどれか。無ければ連番（Kindle の本は `no-asin-` と連番）
 * @property {string} title      cleanTitle 済みの書名（巻数・レーベルは残る）
 * @property {string[]} authors  整理済み。先頭が主著者。不明なら []
 * @property {string} genre      GENRES のどれか、または 14 文字までの元の表記。不明なら ''
 * @property {number} y          JST の年。不明なら 0
 * @property {number} m          月 1–12。不明なら 0
 * @property {number} d          日。不明なら 0
 * @property {number} h          時 0–23。不明なら -1
 * @property {number} star       1–5。評価なしは 0
 * @property {boolean} read      読了印
 * @property {number} pages      不明なら 0
 * @property {number} [vol]      巻数の列。不明なら 0。JSON / CSV の本と、それに合わせた Kindle の本だけが持つ。ファイルをまたいで合わせるときに使う
 */
```

| モジュール | 主な公開関数 |
|---|---|
| `core/when.js` | `parseWhen(value, assume: 'utc' \| 'jst') → {y,m,d,h} \| null`、`parseMs(value) → number \| null`（前後を比べるための UTC のミリ秒。期限なしを表す 9999 年などは null） |
| `core/csv.js` | `decodeText(ArrayBuffer) → string`、`parseCsv(text) → string[][]` |
| `core/zip.js` | `openZip(blob) → Promise<{name, bytes(): Promise<ArrayBuffer>}[]>`（認証情報のファイルは返さない）、`isSecret(name) → boolean` |
| `core/kindle.js` | `isKindleFile(name) → boolean`、`parseKindle(entries, onProgress) → Promise<Book[]>` |
| `core/generic.js` | `booksFromJson(data) → Book[]`、`booksFromCsv(text) → Book[]` |
| `core/load.js` | `loadFiles(files, onProgress) → Promise<Book[]>`（古い順。日付の無い本は最後）、`filesFromDrop(dataTransfer) → Promise<File[]>`、`class LoadError` |
| `core/titles.js` | `cleanTitle(raw)`、`shortTitle(title)`、`seriesOf(title) → {name, vol} \| null` |
| `core/authors.js` | `cleanAuthors(Map<id, string[]>, genreOf?: (id) => string) → Map<id, string[]>`、`splitAuthors(raw) → string[]`、`isReadingOf(kana, name) → boolean` |
| `core/genres.js` | `GENRES`、`pickGenre(string[]) → string` |
| `core/stats.js` | `analyze(books, 'all' \| year) → Stats`、`yearsOf(books) → number[]`、`percent(0.33) → '33%'`、`hourName(1) → '深夜1時台'`、`hourBeside(persona, rhythm) → string`（称号の隣に書ける、よく買う時間。無ければ `''`） |
| `core/persona.js` | `personaOf(stats, usual?: Stats) → {key, band, name, title, lead, body, facts}`。`band` は時間帯の称号が指す時間帯（ほかは undefined）、`name` は題名を割った 2 行、`lead` は称号の一言、`facts` は `[項目, 値][]`。年別のときは全期間の集計を `usual` に渡し、ふだんより強い癖を選ぶ |
| `core/mask.js` | `maskNames(stats) → Stats`。伏せ字はここ 1 か所。画面・画像・紹介文はすべてこの後の値から作る |
| `core/share.js` | `shareText(stats, persona, masked) → string` |
| `samples/library.js` | `makeLibrary(config) → Book[]`。サンプル 3 種は `samples/index.js` の `SAMPLES` |
| `themes.js` | `THEMES`（配色 3 種。スライドの `accent` `paper` `ink` `alt`、読書史カードの `card`、称号と読書史カードのスライドの地の色 `wall`）、`toneStyle(tone) → string` |
| `dom.js` | `html`（差し込む値をエスケープするテンプレート） |
| `story/story.js` | `openStory(root, books, {theme, onTheme, onClose}) → Promise<void>`。`theme` は `'sumi'` などの id |
| `story/slides.js` | `buildSlides(stats, persona) → {key, label, tone, body}[]`。DOM に触らないので Node から検査できる |
| `story/share.js` | `mountShare(el, view, {theme, mask}) → Promise<void>`。`view` は `{stats, persona, theme, masked, period}` で、`theme` は `THEMES` の値、`period` は `'all'` か年。`theme(id)` と `mask(on)` は、配色と伏せ字を替えるときに呼ぶ関数 |
| `poster.js` | `drawPoster(ctx, 'tall' \| 'wide', view)`（canvas は `FORMATS` の大きさにして渡す）、`drawCover(canvas, view)`（800×1200 の表紙）、`loadFonts(...values)`（描く前に待つ）。`view` は `{stats, persona, theme}` で、`theme` は `THEMES` の値 |

## 合格条件

- 単体テスト（`npm test`）がすべて通る。
- 実 Chrome で `docs/` を配信し、1440×900、390×844、844×390 で例外・コンソールエラー・外部リクエスト・横溢れが 0。
- サンプル 3 種と合成 `Kindle.zip` のドロップ、全スライド、伏せ字、PNG 2 種が動く。
