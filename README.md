# Kindle Wrapped

**公開ページ（ブラウザで今すぐ試す）**: https://kumata4-del.github.io/kindle-wrapped/

Amazon から届く `Kindle.zip` をブラウザに落とすと、自分の読書史が「めくれるストーリー」と X 用の画像になるページです。

- 購入の年表、買う時間帯と曜日、ジャンルの移り変わり、推し著者 TOP5、★5 の傾向、読者タイプの称号を、最大 8 枚のスライドで見せます。
- 最後の 1 枚で、縦 1080×1920 と横 1200×675 の PNG を保存できます。伏せ字にすると、著者名と書名が画面・画像・紹介文のすべてから消えます。
- ファイルはブラウザの中だけで読みます。サーバーも外部サービスも使わず、公開版はページからの通信を CSP で禁じています。
- 手元にデータが無くても、サンプル 3 種で試せます。

## 使い方

1. Amazon の「[マイデータをリクエストする](https://www.amazon.co.jp/gp/privacycentral/dsar/preview.html)」で「Kindle」を選んで送信する。
2. 届いたメールの確認リンクを押し、準備完了の知らせを待つ。
3. 届いた `Kindle.zip` を、解凍せずにページへ落とす。

次の形の JSON や、書名の列がある CSV も読めます。Amazon の注文履歴のように本以外の商品も並ぶ CSV には、「著者」か「カテゴリ」の列が要ります。

```json
{ "books": [{ "title": "書名", "author": "著者", "orderDate": "2025-04-01 21:30", "genre": "小説", "favorite": true, "pages": 320 }] }
```

ZIP の中で開くのは、本の一覧・著者・ジャンル・タグ・読了印の 5 種類だけです。Wi-Fi の認証情報が入った `Frustration Free Setup Credentials.csv` は開きません。

## 開発

Node 24 で動かしています。

```
npm install
npm run dev      # 開発サーバー
npm test         # 単体テスト
npm run build    # docs/ に出力
```

GitHub Pages では、公開元に main ブランチの `/docs` を選びます。

仕様は `SPEC.md`、決めたことの理由は `DECISIONS.md`、作業を引き継ぐときは `HANDOFF.md` を見てください。

## ライセンス表記

同梱している書体（SIL OFL 1.1）と漢字の読みの表（Unicode License V3）の全文は `public/licenses.txt` にあります。

Amazon とは関係のない個人制作です。Kindle は Amazon.com, Inc. またはその関連会社の商標です。
