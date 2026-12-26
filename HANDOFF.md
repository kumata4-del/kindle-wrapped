# 引き継ぎ

このファイルだけ読めば続きを始められるようにしておく。仕様は `SPEC.md`、残り作業は `TASKS.md`、決めたことの理由は `DECISIONS.md`。

## いまの状態

- 依頼された機能はすべて動く。`docs/` は公開できるビルド済みの状態。push はしていない。
- 残っているのは、オーナーの実データでの確認と公開だけ（`TASKS.md`）。

## 動かし方

```
npm install
npm run dev        # 開発
npm test           # 単体テスト（Node だけで動く）
npm run build      # docs/ に出力。ソースを直したら必ず実行し、docs/ も一緒にコミットする
python -X utf8 tests/browser.py pc      # 実 Chrome で docs/ を検査。tall（390×844）と short（844×390）も
```

- `tests/browser.py` は Python の Playwright と、PC に入っている Chrome を使う。1 画角およそ 1 分。`--only night|think|slow|odd` で一部だけ、`--shots 保存先` でスクリーンショットと PNG を残す。
- 起動前に共有ロック（このフォルダの 1 つ上にある `.chrome_webgl.lock`）を取り、終わったら放す。PC 全体で Chrome は 1 本だけという決まりなので、ロックを外して動かさない。

## コードの読み始め

| 知りたいこと | 見る場所 |
|---|---|
| ファイルを落としてから本の一覧になるまで | `src/main.js` → `src/core/load.js` → `kindle.js` / `generic.js` |
| 数字の計算 | `src/core/stats.js` |
| 称号の条件と文 | `src/core/persona.js` |
| スライドの中身と文 | `src/story/slides.js` |
| めくり、自動再生、期間・配色・伏せ字の切り替え | `src/story/story.js` |
| まとめ画像 | `src/poster.js` |

## 触るときに気をつけること

- ZIP は許可リスト（`src/core/kindle.js` の `FILES`）にある 5 種類だけを読む。`Frustration Free Setup Credentials.csv` は中身のバイトにも触れない。この性質は `tests/io.test.js` が見張っている。
- オーナーの実データは読まない・置かない。試すときは合成 ZIP（`tests/fixtures.js`、`tests/browser.py`）を使う。
- 著者名や書名を新しく画面へ出すときは、`src/core/mask.js` の伏せ字も足す。
- 差し込む文字は必ず `html` テンプレート（`src/dom.js`）を通す。書名には `<` や `&` が入る。
- サンプルの設定（冊数・棚・重み）を変えると並びが変わる。最多購入日や年ごとの 1 位を確かめ直し、必要なら `seed` を選び直す。
- `src/core/readings.js` は生成物。直すときは `scripts/make_readings.py` を変えて作り直す（Unihan.zip が要る。使い方はファイルの先頭）。

## 分かっている限界

- 本物の `Kindle.zip`、iPhone の Safari、Firefox では試していない。検査は合成データと PC の Chrome（画面の大きさとタッチだけスマホに合わせたもの）で行った。
- マンガとライトノベルでは、カタカナの筆名の作家より、漢字名の絵師が主著者になることがある（`src/core/authors.js` の `rank`）。
- サンプルの題名はすべて創作だが、同じ題名の実在の本が無いかは一部しか調べていない。
- 巻数が別の列にある一覧では、シリーズとしては数えない（書名に巻数があるときだけ数える）。
