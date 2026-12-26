# 引き継ぎ

このファイルだけ読めば続きを始められるようにしておく。仕様は `SPEC.md`、残り作業は `TASKS.md`、決めたことの理由は `DECISIONS.md`。

## いまの状態

- 依頼された機能はすべて動く。`docs/` は公開できるビルド済みの状態。push はしていない。
- 2026-12-27 に、外部レビューの指摘 4 件（ZIP の終端の探し方、目次の改ざん、CRC、評価の時分秒）を直し、読書史カードと表紙を作り直した。再検証で残った 1 件（目次を書き換えた ZIP で、見出しかどうかを確かめる 30 バイトが認証情報に当たる）も、見出しを先頭から順にたどる読み方（`src/core/zip.js` の `walk`）に変えて直した。3,000 冊の ZIP を開く時間は 3 秒から 5〜7 秒に延びた。
- 残っているのは、オーナーの実データでの確認、iPhone の Safari で画像を保存する確認、公開の 3 つ（`TASKS.md`）。

## 動かし方

```
npm install
npm run dev        # 開発
npm test           # 単体テスト（Node だけで動く）
npm run build      # docs/ に出力。ソースを直したら必ず実行し、docs/ も一緒にコミットする
python -X utf8 tests/browser.py pc      # 実 Chrome で docs/ を検査。tall（390×844）と short（844×390）も
```

- Node 24 を使う。
- `tests/browser.py` は Python の Playwright と、PC に入っている Chrome を使う。Windows 専用で、1 画角 1〜2 分。`--only night|think|slow|odd` で一部だけ、`--shots 保存先` でスクリーンショットと PNG を残す。
- 起動前に共有ロック（`~/orca/projects/.chrome_webgl.lock`。場所はコードの `LOCK` に固定）を取り、終わったら放す。PC 全体で Chrome は 1 本だけという決まりなので、ロックを外して動かさない。ほかの検査が動いていれば、終わるまで待つ。

## コードの読み始め

| 知りたいこと | 見る場所 |
|---|---|
| ファイルを落としてから本の一覧になるまで | `src/main.js` → `src/core/load.js` → `kindle.js` / `generic.js` |
| 数字の計算 | `src/core/stats.js` |
| 称号の条件と文 | `src/core/persona.js` |
| スライドの中身と文 | `src/story/slides.js` |
| めくり、自動再生、期間・配色・伏せ字の切り替え | `src/story/story.js` |
| 最後の 1 枚の操作（縦横、保存、コピー） | `src/story/share.js`。紹介文は `src/core/share.js` |
| 読書史カード（PNG 2 種）と表紙の絵 | `src/poster.js`。色は `src/themes.js` の `card` と `wall` |

## 触るときに気をつけること

- ZIP は許可リスト（`src/core/kindle.js` の `FILES`）にある 5 種類だけを読む。壊れても書き換えられてもいない ZIP では、`Frustration Free Setup Credentials.csv` の中身に 1 バイトも触れない（壊れた物と書き換えられた物は `SPEC.md` の「`Kindle.zip`」）。この性質は `tests/io.test.js` が見張っている。
- カードの見た目を直したら、3 配色、縦横、伏せ字、1 冊、1,900 冊、長い著者名を必ず目で見る。`tests/browser.py` の `--shots` で PNG が残る。文字が切れていないかまでは、自動では分からない。
- オーナーの実データは読まない・置かない。試すときは合成 ZIP（`tests/fixtures.js`、`tests/browser.py`）を使う。
- 著者名や書名を新しく画面へ出すときは、`src/core/mask.js` の伏せ字も足す。
- 差し込む文字は必ず `html` テンプレート（`src/dom.js`）を通す。書名には `<` や `&` が入る。
- サンプルの設定（冊数・棚・重み）を変えると並びが変わる。最多購入日や年ごとの 1 位を確かめ直し、必要なら `seed` を選び直す。
- `src/core/readings.js` は生成物。直すときは `scripts/make_readings.py` を変えて作り直す（Unihan.zip が要る。使い方はファイルの先頭）。

## 分かっている限界

- 本物の `Kindle.zip`、iPhone の Safari、Firefox では試していない。検査は合成データと PC の Chrome（画面の大きさとタッチだけスマホに合わせたもの）で行った。
- ZIP の照合は厳しい。最後に余分なバイトが付いただけの ZIP も、ファイルの前やあいだに余分なバイトがある ZIP も断る。終わりを確かめられない形も断る（`DECISIONS.md` の「プライバシー」）。本物の `Kindle.zip` が「ZIP ファイルとして読み取れませんでした」になったら、ダウンロードし直す前に `src/core/zip.js` の `findDirectory` と `walk` を疑う。
- マンガとライトノベルでは、カタカナの筆名の作家より、漢字名の絵師が主著者になることがある（`src/core/authors.js` の `rank`）。
- サンプルの題名はすべて創作だが、同じ題名の実在の本が無いかは一部しか調べていない。
- 巻数が別の列にある一覧では、シリーズとしては数えない（書名に巻数があるときだけ数える）。
