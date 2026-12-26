// 並びは優先順位。1 冊に複数のジャンルがあれば上にあるものを採る
export const GENRES = [
  'マンガ', 'ライトノベル', 'ミステリー', 'SF・ファンタジー', '歴史・時代小説', '恋愛・ロマンス', 'エッセイ',
  '哲学・思想', '心理学', '自己啓発', '投資・お金', 'ビジネス・経済', '社会・政治', '歴史・地理', 'ノンフィクション',
  '科学・数学', 'IT・コンピュータ', '医学・健康', '料理・グルメ', 'アート・デザイン', '旅行・紀行', '語学・教育',
  '絵本・児童書', '暮らし・趣味', '雑誌', '小説・文芸',
];

// 共有画像に出さない
const ADULT = /アダルト|官能|(?<![ヒピ])エロ|(?<!未)成[人年](?:向|指定|コミック|マンガ|漫画|小説|雑誌|写真|$)|グラビア|ヌード|ポルノ|セックス|(?:タレント|アイドル)写真集|18(?:禁|歳)|\bR-?18|erotic|porn|hentai|fetish|\bsex(?:uality)?\b|(?<!young )\badult\b(?! (?:education|learning|coloring))/i;

const SAYS_NOTHING = /^(?:kindle ?(?:本|洋書|ストア|e?books?|store|unlimited)?|e-?books?|books?|本|kindle ?(?:版|edition)|(?:単行本|文庫|新書|大型本)(?:\((?:ハード|ソフト)カバー\))?|(?:ハード|ソフト)カバー|ペーパーバック|paperback|hardcover|和書|洋書|電子書籍|(?:フォーマット|ジャンル|カテゴリー?)別?|subjects?|categories|general|全般|その他|others?|not available|n\/a|unknown|不明|[-\s]*)$/i;

/** 上から順に最初に当たったものを採る。広い語（科学、歴史、ビジネス）は、それを含む狭い語より後ろに置く */
const RULES = [
  ['マンガ', /コミック|マンガ|漫画|まんが|劇画|4コマ|\bcomics?\b|\bmanga\b|graphic novel/i],
  ['ライトノベル', /ライトノベル|ラノベ|light novel/i],
  ['雑誌', /雑誌|マガジン|新聞|magazine|newspaper|periodical/i],
  ['絵本・児童書', /絵本|児童|子ども(?:の本|向け)|キッズ|children|juvenile|picture book|\bkids\b/i],
  ['ノンフィクション', /ノンフィクション|伝記|自伝|回顧録|評伝|ルポ|ドキュメン|non-?\s?fiction|biograph|memoir|true crime/i],
  ['歴史・時代小説', /(?:歴史|時代).*小説|historical (?:.*fiction|novel)|fiction.*\bhistorical\b/i],
  ['恋愛・ロマンス', /恋愛小説|恋愛もの|ロマンス|ハーレクイン|ラブストーリー|ボーイズラブ|ティーンズラブ|\b[BT]L\b|(?<!love (?:&|and) )\bromance\b|\bromantic\b/i],
  ['SF・ファンタジー', /\bSF\b|サイエンス・?フィクション|ファンタジー|ホラー|science fiction|sci-?fi\b|fantasy|horror/i],
  ['ミステリー', /ミステリ|サスペンス|スリラー|ハードボイルド|推理|探偵|警察小説|myster(?:y|ies)|thriller|suspense|detective|crime fiction/i],
  ['エッセイ', /エッセ|随筆|日記|書簡|essay/i],
  ['小説・文芸', /小説|(?<!ン)フィクション|\bfiction\b|\bnovels?\b/i],
  ['暮らし・趣味', /恋愛.*(?:結婚|指南|術|論)|結婚|離婚|relationship|love (?:&|and) romance|martial art|武道|武術/i],
  ['心理学', /心理|メンタル|psycholog|mental health/i],
  ['自己啓発', /自己啓発|人生論|生き方|成功哲学|成功法則|self-?\s?help|self-?improvement|personal (?:growth|development|transformation)|motivation/i],
  ['IT・コンピュータ', /コンピュータ|プログラミング|ソフトウェア|データベース|インターネット|人工知能|情報(?:処理|科学|工学|セキュリティ)|\b(?:IT|AI)\b|computer|programming|software|internet|\bweb\b|artificial intelligence/i],
  ['語学・教育', /語学|英語|外国語|日本語|辞書|辞事典|辞典|事典|教育|教科書|学参|受験|資格|検定|参考書|education|teaching|language|linguistic|dictionar|reference|study aids|test prep/i],
  ['料理・グルメ', /料理|グルメ|レシピ|お菓子|ワイン|cook|\bfoods?\b|recipe|\bwine\b|baking/i],
  ['旅行・紀行', /旅行|紀行|トラベル|観光|travel/i],
  ['ビジネス・経済', /\bbusiness\b/i],
  ['投資・お金', /投資|金融|株式|家計|節約|貯蓄|資産運用|年金|保険|税金|不動産|お金|マネー(?!ジ)|invest|financ|\bmoney\b/i],
  ['ビジネス・経済', /ビジネス|経済|経営|マネジメント|マーケティング|起業|会計|就職|仕事術|リーダーシップ|産業|econom|management|marketing|leadership|entrepreneur|accounting/i],
  ['アート・デザイン', /アート|美術|芸術|建築|デザイン|写真|イラスト|音楽|楽譜|映画|演劇|芸能|アニメ|エンター?テイ|エンタメ|(?<!(?:martial|language|liberal) )\barts?\b|\bdesign\b|photograph|\bmusic\b|architecture|\bfilms?\b|\bmovies?\b|entertainment/i],
  ['科学・数学', /natural history|自然史/i],
  ['歴史・地理', /歴史|日本史|世界史|地理|考古|地図|\bhistory\b|civilization|geograph|archaeolog/i],
  ['社会・政治', /社会|政治|法律|外交|国際|軍事|福祉|人類学|民俗学|ジャーナリズム|マスメディア|politic|social science|sociolog|anthropolog|\blaw\b|current affairs|military/i],
  ['哲学・思想', /哲学|思想|人文|倫理|宗教|スピリチュアル|仏教|キリスト教|philosoph|religio|spirit|christian|buddhis|\bbibles?\b|ethics|humanities/i],
  ['暮らし・趣味', /暮らし|くらし|生活|家事|子育て|育児|趣味|実用|スポーツ|アウトドア|園芸|ガーデニング|手芸|ペット|鉄道|ゲーム|将棋|囲碁|占い|ファッション|美容|住まい|インテリア|crafts?\b|hobb|\bhome\b|garden|\bsports?\b|outdoor|parenting|famil|\bpets?\b|\bgames?\b|fashion|beauty|humor/i],
  ['医学・健康', /医学|医療|薬学|看護|歯科|介護|健康|ダイエット|フィットネス|medical|medicine|nursing|\bhealth|fitness|\bdiet/i],
  ['科学・数学', /科学|数学|物理|化学|生物|宇宙|天文|工学|農学|地学|環境|自然|サイエンス|テクノロジー|\bsciences?\b|\bmath|physics|chemistry|biolog|astronom|engineering|technology|\bnature\b/i],
  ['小説・文芸', /文学|文芸|詩|俳句|短歌|戯曲|評論|古典|litera(?:ry|ture)|poetry|poems|young adult|\bteens?\b|\bdrama\b|classics|adventure|short stories/i],
];

const genreOf = (name) => RULES.find(([, pattern]) => pattern.test(name))?.[0];

export function pickGenre(names) {
  const spoken = names.map((name) => String(name ?? '').trim()).filter((name) => !SAYS_NOTHING.test(name.normalize('NFKC')));
  if (spoken.some((name) => ADULT.test(name.normalize('NFKC')))) return '';
  const known = new Set(spoken.map((name) => genreOf(name.normalize('NFKC'))));
  return GENRES.find((genre) => known.has(genre)) ?? spoken.find((name) => [...name].length <= 14) ?? '';
}
