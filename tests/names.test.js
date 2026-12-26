import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanAuthors, isReadingOf, splitAuthors } from '../src/core/authors.js';
import { cleanTitle, seriesOf, shortTitle } from '../src/core/titles.js';
import { GENRES, pickGenre } from '../src/core/genres.js';

const pairs = (text) => text.trim().split(/[,\n]+/).map((pair) => pair.split('/'));
const clean = (books) => Object.fromEntries(cleanAuthors(new Map(Object.entries(books))));

const SAME = pairs(`
夏目 漱石/ナツメ ソウセキ,太宰 治/ダザイ オサム,芥川 龍之介/アクタガワ リュウノスケ,宮沢 賢治/ミヤザワ ケンジ,江戸川 乱歩/エドガワ ランポ
森 鷗外/モリ オウガイ,樋口 一葉/ヒグチ イチヨウ,与謝野 晶子/ヨサノ アキコ,夢野 久作/ユメノ キュウサク,小林 多喜二/コバヤシ タキジ
坂口 安吾/サカグチ アンゴ,川端 康成/カワバタ ヤスナリ,谷崎 潤一郎/タニザキ ジュンイチロウ,泉 鏡花/イズミ キョウカ,中島 敦/ナカジマ アツシ
梶井 基次郎/カジイ モトジロウ,島崎 藤村/シマザキ トウソン,国木田 独歩/クニキダ ドッポ,正岡 子規/マサオカ シキ,石川 啄木/イシカワ タクボク
北原 白秋/キタハラ ハクシュウ,萩原 朔太郎/ハギワラ サクタロウ,直木 三十五/ナオキ サンジュウゴ,菊池 寛/キクチ カン,横光 利一/ヨコミツ リイチ
織田 作之助/オダ サクノスケ,堀 辰雄/ホリ タツオ,幸田 露伴/コウダ ロハン,尾崎 紅葉/オザキ コウヨウ,二葉亭 四迷/フタバテイ シメイ
田山 花袋/タヤマ カタイ,志賀 直哉/シガ ナオヤ,武者小路 実篤/ムシャノコウジ サネアツ,有島 武郎/アリシマ タケオ,里見 弴/サトミ トン
永井 荷風/ナガイ カフウ,岡本 綺堂/オカモト キドウ,海野 十三/ウンノ ジュウザ,小栗 虫太郎/オグリ ムシタロウ,吉川 英治/ヨシカワ エイジ
新美 南吉/ニイミ ナンキチ,小川 未明/オガワ ミメイ,折口 信夫/オリクチ シノブ,柳田 國男/ヤナギタ クニオ,南方 熊楠/ミナカタ クマグス
寺田 寅彦/テラダ トラヒコ,中原 中也/ナカハラ チュウヤ,高村 光太郎/タカムラ コウタロウ,長塚 節/ナガツカ タカシ,土井 晩翠/ドイ バンスイ
種田 山頭火/タネダ サントウカ,河東 碧梧桐/カワヒガシ ヘキゴトウ,金子 みすゞ/カネコ ミスズ,岡本 かの子/オカモト カノコ,幸田 文/コウダ アヤ
大佛 次郎/オサラギ ジロウ,子母澤 寛/シモザワ カン,久生 十蘭/ヒサオ ジュウラン,司馬 遼太郎/シバ リョウタロウ,松本 清張/マツモト セイチョウ
遠藤 周作/エンドウ シュウサク,安部 公房/アベ コウボウ,井伏 鱒二/イブセ マスジ,大江 健三郎/オオエ ケンザブロウ,開高 健/カイコウ タケシ
栗本 薫/クリモト カオル,邱 永漢/キュウ エイカン,埴谷 雄高/ハニヤ ユタカ,澁澤 龍彦/シブサワ タツヒコ,手塚 治虫/テヅカ オサム
五十嵐 貴久/イガラシ タカヒサ,長谷川 海月/ハセガワ クラゲ,服部 大翔/ハットリ ヒロト,日下部 陽葵/クサカベ ヒマリ,東海林 さだお/ショウジ サダオ
小鳥遊 六花/タカナシ リッカ,四月一日 薫/ワタヌキ カオル,佐々木 美月/ササキ ミヅキ,髙﨑 齊/タカサキ ヒトシ,渡邉 濵子/ワタナベ ハマコ
湊 かなえ/ミナト カナエ,よしもと ばなな/ヨシモト バナナ,三浦 しをん/ミウラ シオン,東野 圭吾/ヒガシノ ケイゴ
太田 泰三/オオタ タイゾウ,藤原 雄三/フジワラ ユウゾウ,清水 三郎/シミズ サブロウ,飯田 剛/イイダ ツヨシ,菅原 基/スガワラ ハジメ,菅野 旭/カンノ アキラ
渋谷 傑/シブヤ スグル,河野 樹/コウノ イツキ,真田 十兵衛/サナダ ジュウベエ,麻生 純子/アソウ スミコ,河合 今日子/カワイ キョウコ,諸田 睦/モロタ ムツミ`);

const DIFFERENT = pairs(`
村岡 花子/ルーシー・モード・モンゴメリ,瀬田 貞二/J・R・R・トールキン,中野 好夫/ウィリアム・シェイクスピア,野崎 孝/J・D・サリンジャー
田村 隆一/アガサ・クリスティー,清水 俊二/レイモンド・チャンドラー,新庄 哲夫/ジョージ・オーウェル,高橋 健二/ヘルマン・ヘッセ
高橋 義孝/フランツ・カフカ,大久保 康雄/アーネスト・ヘミングウェイ,龍口 直太郎/トルーマン・カポーティ,米川 正夫/ドストエフスキー
原 久一郎/トルストイ,神西 清/アントン・チェーホフ,窪田 啓作/アルベール・カミュ,内藤 濯/サン・テグジュペリ,白井 浩司/ジャン・ポール・サルトル
生田 耕作/セリーヌ,鼓 直/ガブリエル・ガルシア・マルケス,延原 謙/アーサー・コナン・ドイル,堀口 大學/モーリス・ルブラン,秦 豊吉/レマルク
福島 正実/ロバート・A・ハインライン,澁澤 龍彦/マルキ・ド・サド,森 鷗外/ハンス・クリスチャン・アンデルセン,上田 敏/ダンテ・アリギエーリ
永井 荷風/エミール・ゾラ,神谷 美恵子/マルクス・アウレリウス,浅倉 久志/カート・ヴォネガット,伊藤 典夫/レイ・ブラッドベリ
丸谷 才一/ジェイムズ・ジョイス,小野田 和子/アンディ・ウィアー,土屋 政雄/カズオ・イシグロ,古沢 嘉通/ケン・リュウ,斎藤 真理子/ハン・ガン
成田 良悟/ヤスダ スズヒト,さがら総/カントク,高橋 和希/カズキ`);

test('isReadingOf: 本当の読みの取りこぼしは 3% 以下', () => {
  assert.ok(SAME.length >= 60);
  for (const spell of [(s) => s, (s) => s.replace(' ', ''), (s) => s.replace(' ', '・')]) {
    const missed = SAME.filter(([name, kana]) => !isReadingOf(spell(kana), name));
    assert.ok(missed.length <= SAME.length * 0.03, missed.join(' '));
    const missedUnspaced = SAME.filter(([name, kana]) => !isReadingOf(spell(kana), name.replace(' ', '')));
    assert.ok(missedUnspaced.length <= SAME.length * 0.03, missedUnspaced.join(' '));
  }
});

test('isReadingOf: 別人を読みと間違えない', () => {
  assert.ok(DIFFERENT.length >= 30);
  assert.deepEqual(DIFFERENT.filter(([name, kana]) => isReadingOf(kana, name)), []);
  // 翻訳者が誰に替わっても、外国人の著者が消えない
  const foreign = DIFFERENT.map(([, kana]) => kana).filter((kana) => /[ァィゥェォー・]/.test(kana));
  assert.deepEqual(foreign.flatMap((kana) => SAME.filter(([name]) => isReadingOf(kana, name)).map(([name]) => `${kana}=${name}`)), []);
});

test('cleanAuthors: 漢字名とカタカナ読みは 1 人。読みだけの本にも漢字名を当てる', () => {
  assert.deepEqual(clean({
    a: ['ヒガシノ・ケイゴ', '東野 圭吾'], b: ['ヒガシノ・ケイゴ'], c: ['ひがしの けいご'],
    d: ['湊 かなえ'], e: ['ミナト・カナエ'],
    f: ['吉本 ばなな'], g: ['ヨシモト・バナナ', 'よしもと ばなな'], h: ['ヒガシノ•ケイゴ'], i: ['ヒガシノ, ケイゴ'],
  }), {
    a: ['東野圭吾'], b: ['東野圭吾'], c: ['東野圭吾'], d: ['湊かなえ'], e: ['湊かなえ'], f: ['吉本ばなな'], g: ['吉本ばなな'],
    h: ['東野圭吾'], i: ['東野圭吾'],
  });
});

test('cleanAuthors: 主著者は行の順序によらない', () => {
  const cases = [
    [['アンディ・ウィアー', '小野田 和子', 'オノダ・カズコ'], ['アンディ・ウィアー', '小野田和子']],
    [['成田 良悟', 'ヤスダ スズヒト', 'ナリタ・リョウゴ'], ['成田良悟', 'ヤスダ スズヒト']],
    [['さがら総', 'カントク'], ['さがら総', 'カントク']],
    [['ケン・リュウ', '古沢 嘉通', 'Ken Liu'], ['ケン・リュウ', '古沢嘉通', 'Ken Liu']],
    [['J・K・ローリング', '松岡 佑子'], ['J・K・ローリング', '松岡佑子']],
  ];
  for (const [names, expected] of cases) {
    assert.deepEqual(clean({ a: names }).a, expected);
    assert.deepEqual(clean({ a: [...names].reverse() }).a, expected);
  }
});

test('cleanAuthors: 表記揺れは多いほうに、役割と不明は除く', () => {
  assert.deepEqual(clean({
    a: ['アンディ・ウィアー'], b: ['アンディ・ウィアー（著）'], c: ['アンディ ウィアー'], d: ['ｱﾝﾃﾞｨ・ｳｨｱｰ'],
    e: ['J.K. Rowling'], f: ['J.K. Rowling'], g: ['j k rowling'],
    h: ['渡辺　美樹 著'], i: ['渡辺 美樹'], j: ['渡邉 美樹'],
    k: ['Unknown', '不明', '-', '', '幸田 文'], l: [],
  }), {
    a: ['アンディ・ウィアー'], b: ['アンディ・ウィアー'], c: ['アンディ・ウィアー'], d: ['アンディ・ウィアー'],
    e: ['J.K. Rowling'], f: ['J.K. Rowling'], g: ['J.K. Rowling'],
    h: ['渡辺美樹'], i: ['渡辺美樹'], j: ['渡辺美樹'], k: ['幸田文'], l: [],
  });
});

test('cleanAuthors: 読みが特殊な名前や、漢字に英字の混ざる名前も 1 人にする', () => {
  for (const [name, kana] of pairs('姜 尚中/カン・サンジュン,梁 石日/ヤン・ソギル,西部 邁/ニシベ・ススム,許斐 剛/コノミ・タケシ,精神科医Tomy/セイシンカイ・トミー,南Q太/ミナミ・キュータ')) {
    const shown = [name.replace(' ', '')];
    assert.deepEqual(clean({ a: [kana, name], b: [kana] }), { a: shown, b: shown });
  }
});

test('cleanAuthors: 長音やヴの書き方が違っても 1 人にする', () => {
  const { a, b, c, d } = clean({ a: ['アガサ・クリスティ'], b: ['アガサ・クリスティー'], c: ['スティーヴン・キング'], d: ['スティーブン・キング'] });
  assert.deepEqual([a, c], [b, d]);
});

test('cleanAuthors: 1 語だけの外国人名でも、翻訳者ではなく著者を先頭にする', () => {
  assert.deepEqual(clean({ a: ['灰原 環', 'ダン ブラウン'] }).a, ['ダン ブラウン', '灰原環']);
  assert.deepEqual(clean({ a: ['灰原 環', 'シミズ ユウ'] }).a, ['灰原環', 'シミズ ユウ']);
  assert.deepEqual(clean({ a: ['亀山 郁夫', 'ドストエフスキー'] }).a, ['ドストエフスキー', '亀山郁夫']);
  assert.deepEqual(clean({ a: ['中山 元', 'カント'] }).a, ['カント', '中山元']);
  // 「・」の無い書き方のほうが多くても
  assert.deepEqual(clean({ a: ['灰原 環', 'アンデシュ・ハルセン'], b: ['アンデシュ ハルセン'], c: ['アンデシュ ハルセン'] }).a, ['アンデシュ ハルセン', '灰原環']);
});

test('cleanAuthors: ライトノベルとマンガでは、カタカナ名の絵師より漢字名を先にする', () => {
  const names = new Map([['a', ['カカオ・ランタン', '白川 透子']]]);
  assert.deepEqual(cleanAuthors(names, () => 'ライトノベル').get('a'), ['白川透子', 'カカオ・ランタン']);
  assert.deepEqual(cleanAuthors(names, () => '小説・文芸').get('a'), ['カカオ・ランタン', '白川透子']);
});

test('cleanAuthors: 並び立つ二人は蔵書に多いほうを先にし、巻ごとに入れ替わらない', () => {
  assert.deepEqual(clean({ a: ['原 作太', '絵川 描子'], b: ['絵川 描子', '原 作太'] }), { a: ['原作太', '絵川描子'], b: ['原作太', '絵川描子'] });
  assert.deepEqual(clean({ a: ['原 作太', '絵川 描子'], b: ['絵川 描子'] }).a, ['絵川描子', '原作太']);
});

test('cleanAuthors: 整理後の主著者に、別の主著者の読みが残らない', () => {
  let seed = 7;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const people = SAME.slice(0, 40);
  const books = new Map();
  const expected = new Map();
  for (let i = 0; i < 400; i++) {
    const [name, kana] = people[i % 40];
    const reading = kana.replace(' ', '・');
    const shape = i < 40 ? 0 : random(4);
    const rows = [[name, reading], [name], [reading], [reading, name.replace(' ', ''), 'ヤスダ スズヒト']][shape];
    if (random(2)) rows.reverse();
    books.set(`B${i}`, rows);
    expected.set(`B${i}`, name.replace(' ', ''));
  }
  const shuffled = [...books].sort(() => random(3) - 1);
  const cleaned = cleanAuthors(new Map(shuffled));
  for (const [id, name] of expected) assert.equal(cleaned.get(id)[0], name);

  const mains = [...new Set([...cleaned.values()].map((names) => names[0]))];
  assert.equal(mains.length, 40);
  assert.deepEqual(mains.filter((a) => mains.some((b) => a !== b && isReadingOf(a, b))), []);
});

test('splitAuthors', () => {
  const cases = [
    ['夏目漱石 (著), 山田太郎 (翻訳)', ['夏目漱石', '山田太郎']],
    ['夏目漱石／山田太郎', ['夏目漱石', '山田太郎']],
    ['夏目漱石; 太宰治', ['夏目漱石', '太宰治']],
    ['A & B', ['A', 'B']],
    ['原作:山田太郎／作画：鈴木花子', ['山田太郎', '鈴木花子']],
    ['さいとう・たかを', ['さいとう・たかを']],
    ['白川透子・灰原環太', ['白川透子', '灰原環太']],
    ['白川透子\n灰原環', ['白川透子', '灰原環']],
    ['原作：白川透子　漫画：灰原環', ['白川透子', '灰原環']],
    ['白川透子ほか', ['白川透子']], ['白川透子 他2名', ['白川透子']], ['白川透子 その他', ['白川透子']], ['その他', []],
    [['夏目漱石（著・編集）', '太宰治、幸田 文 著'], ['夏目漱石', '太宰治', '幸田 文']],
    ['夏目漱石 (ナレーター), 山田太郎 (その他), Stephen King (Foreword)', ['夏目漱石', '山田太郎', 'Stephen King']],
    ['山田花子 作・絵', ['山田花子']],
    [null, []], [undefined, []], ['', []],
  ];
  for (const [raw, expected] of cases) assert.deepEqual(splitAuthors(raw), expected);
});

test('cleanTitle', () => {
  const cases = [
    ['こころ (Japanese Edition)', 'こころ'],
    ['こころ (新潮文庫) [Kindle版] (Japanese Edition)', 'こころ (新潮文庫)'],
    ['こころ（Kindle版）', 'こころ'],
    ['こころ Kindle版', 'こころ'],
    ['Dune (English Edition)', 'Dune'],
    ['Q&amp;A &#39;x&#39; &quot;y&quot;', 'Q&A \'x\' "y"'],
    ['夜　は  短し 3', '夜 は 短し 3'],
    ['(Japanese Edition)', '(Japanese Edition)'],
  ];
  for (const [raw, expected] of cases) assert.equal(cleanTitle(raw), expected);
});

test('shortTitle', () => {
  const cases = [
    ['こころ (新潮文庫)', 'こころ'],
    ['狼と香辛料 3 (電撃文庫)', '狼と香辛料 3'],
    ['呪術廻戦 5 (ジャンプコミックスDIGITAL)', '呪術廻戦 5'],
    ['【期間限定無料】呪術廻戦 1【電子版特典付き】（ジャンプＣＯＭＩＣＳ）', '呪術廻戦 1'],
    ['【推しの子】 2 (ヤングジャンプコミックス)', '【推しの子】 2'],
    ['嫌われる勇気―――自己啓発の源流「アドラー」の教え', '嫌われる勇気'],
    ['イシューからはじめよ：知的生産の「シンプルな本質」', 'イシューからはじめよ'],
    ['Ｒｅ：ゼロから始める異世界生活 4 (MF文庫J)', 'Ｒｅ：ゼロから始める異世界生活 4'],
    ['剣の物語：もうひとつの長い長い旅の記録 3', '剣の物語：もうひとつの長い長い旅の記録 3'],
    ['雪 (新潮文庫)', '雪 (新潮文庫)'],
    ['竜馬がゆく（一） (文春文庫)', '竜馬がゆく（一）'],
    ['ダンジョン飯 1巻 (HARTA COMIX)', 'ダンジョン飯 1巻'],
    ['小林さんちのメイドラゴン（１） (アクションコミックス(月刊アクション))', '小林さんちのメイドラゴン（１）'],
    ['無職転生 2 (GAノベル)', '無職転生 2'],
    ['【付喪神】の宿', '【付喪神】の宿'],
  ];
  for (const [title, expected] of cases) assert.equal(shortTitle(title), expected);
});

test('seriesOf', () => {
  const name = '狼と香辛料';
  const volumes = {
    3: ['○ 3', '○ 3巻', '○ 第3巻', '○（3）', '○(3)', '○ vol.3', '○ vol3', '○ Vol. 3', '○ #3', '○ 下', '○ Ⅲ', '○ 三巻', '○ 第三巻', '○ 第三', '○３',
      '○ 3 (電撃文庫)', '○(3) (電撃文庫)', '○ 3 ～黒狼の揺り籠～', '○ 3: 黒狼', '○（下）', '○(3) 黒狼の揺り籠', '○ 下巻'],
    12: ['○ 12', '○ 第十二巻', '○ XII'],
    0: ['○ 0'],
  };
  for (const [vol, titles] of Object.entries(volumes)) {
    for (const title of titles) assert.deepEqual(seriesOf(title.replace('○', name)), { name, vol: Number(vol) }, title);
  }
  assert.deepEqual(seriesOf('20世紀少年 5'), { name: '20世紀少年', vol: 5 });
  assert.deepEqual(seriesOf('1Q84 BOOK 1'), { name: '1Q84 BOOK', vol: 1 });
  assert.deepEqual(seriesOf('ソードアート・オンライン1 アインクラッド (電撃文庫)'), { name: 'ソードアート・オンライン', vol: 1 });
  assert.deepEqual(seriesOf('ソードアート・オンライン27 ユナイタル・リングVI (電撃文庫)'), { name: 'ソードアート・オンライン', vol: 27 });
  assert.deepEqual(seriesOf('るろうに剣心―明治剣客浪漫譚― 1'), { name: 'るろうに剣心―明治剣客浪漫譚―', vol: 1 });
  assert.equal(seriesOf('無職転生 ～異世界行ったら本気だす～ 3').vol, 3);
  assert.deepEqual(seriesOf('魔法科高校の劣等生(17) 師族会議編〈上〉 (電撃文庫)'), { name: '魔法科高校の劣等生', vol: 17 });
  // 同じ番号の上下は別の本。日付のような書名の数字は巻数ではない
  assert.deepEqual(['ミレニアム1（上）', 'ミレニアム1（下）', 'ミレニアム2（上）'].map((t) => seriesOf(t)), [1, 1.2, 2].map((vol) => ({ name: 'ミレニアム', vol })));
  assert.deepEqual(['11/22/63（上）', '11/22/63（中）'].map((t) => seriesOf(t)), [1, 2].map((vol) => ({ name: '11/22/63', vol })));
  assert.deepEqual(seriesOf('ヲタクに恋は難しい: 11 (comic POOL)'), { name: 'ヲタクに恋は難しい', vol: 11 });
  assert.deepEqual(seriesOf('3月のライオン 12 (ヤングアニマルコミックス)'), { name: '3月のライオン', vol: 12 });
  for (const title of ['1984', '1984年', '2001年宇宙の旅', '1Q84', '100', '手帳 2024', '名簿 300', '(3)', '○○ 三', '年上', '第三の男',
    '入門 第2版', '狼と香辛料 全3巻', '狼と香辛料 1-3巻セット', 'こころ', '']) {
    assert.equal(seriesOf(title), null, title);
  }
});

test('pickGenre', () => {
  const cases = {
    マンガ: ['コミック', 'Comics & Graphic Novels', '少年コミック', 'Manga', '歴史漫画'],
    ライトノベル: ['ライトノベル', 'Light Novels'],
    ミステリー: ['文庫（ミステリー）', 'Mystery, Thriller & Suspense', 'ミステリー・サスペンス・ハードボイルド', 'Psychological Thrillers'],
    'SF・ファンタジー': ['Science Fiction & Fantasy', 'SF・ホラー・ファンタジー'],
    '歴史・時代小説': ['歴史・時代小説', 'Historical Fiction'],
    '恋愛・ロマンス': ['恋愛小説', 'Romance', 'Historical Romance', 'Romantic Suspense', 'ロマンス'],
    エッセイ: ['エッセー・随筆', 'Essays'],
    '哲学・思想': ['人文・思想', 'Philosophy', 'Religion & Spirituality'],
    心理学: ['心理学', 'Psychology', '社会心理学'],
    自己啓発: ['Self-Help', '自己啓発'],
    '投資・お金': ['投資・金融・会社経営', 'Personal Finance'],
    'ビジネス・経済': ['ビジネス・経済', 'Business & Economics', 'Business & Money', 'マネージメント・経営'],
    '社会・政治': ['社会・政治', 'Political Science', 'Politics & Social Sciences', '社会科学'],
    '歴史・地理': ['歴史・地理', 'History'],
    ノンフィクション: ['ノンフィクション', 'Nonfiction', 'Biographies & Memoirs', 'True Crime'],
    '科学・数学': ['科学・テクノロジー', 'Science', 'Science & Math', 'Technology & Engineering'],
    'IT・コンピュータ': ['コンピュータ・IT', 'Computer Science', 'Computers & Technology'],
    '医学・健康': ['医学・薬学・看護学・歯科学', 'Health, Fitness & Dieting'],
    '料理・グルメ': ['料理・グルメ', 'Cookbooks, Food & Wine'],
    'アート・デザイン': ['アート・建築・デザイン', 'Arts & Photography', 'Art'],
    '旅行・紀行': ['旅行ガイド・マップ', 'Travel'],
    '語学・教育': ['語学・辞事典・年鑑', '教育・学参・受験', 'Education & Teaching'],
    '絵本・児童書': ['絵本・児童書', "Children's Books", 'Juvenile Fiction'],
    '暮らし・趣味': ['暮らし・健康・子育て', '趣味・実用', 'Martial Arts', '恋愛・結婚', 'Love & Romance', 'Crafts, Hobbies & Home'],
    雑誌: ['雑誌', 'Magazines'],
    '小説・文芸': ['文学・評論', 'Literature & Fiction', '日本文学', 'Young Adult Fiction', '経済・社会小説'],
  };
  assert.deepEqual(Object.keys(cases).sort(), [...GENRES].sort());
  for (const [genre, names] of Object.entries(cases)) {
    for (const name of names) assert.equal(pickGenre([name]), genre, name);
  }
  assert.equal(pickGenre(['文学・評論', 'Kindle本', 'ミステリー']), 'ミステリー');
  for (const name of ['Kindle本', 'Kindle eBooks', 'Books', '本', '和書', '洋書', 'フォーマット別', 'Subjects', 'Categories', 'その他', 'Not Available', 'Kindle版', 'Kindle Edition', 'Paperback', '単行本', '単行本（ソフトカバー）', '']) {
    assert.equal(pickGenre([name]), '', name);
  }
  for (const name of ['アダルト', '官能小説', '成人向け', '成年コミック', 'グラビア', 'アイドル写真集', '18歳以上', 'Erotica', 'Sexuality']) assert.equal(pickGenre(['コミック', name]), '', name);
  for (const name of ['ピエロ', '教養', 'Smart', '本の雑学']) assert.equal(pickGenre([name]), name);
  assert.equal(pickGenre(['どの棚にも入らないとても長い名前の分類']), '');
  assert.equal(pickGenre([]), '');
});
