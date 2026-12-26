// 最後の 1 枚。読書史カードの下見と、保存・コピー・伏せ字・配色の切り替え。
import { html } from '../dom.js';
import { shareText } from '../core/share.js';
import { THEMES } from '../themes.js';
import { drawPoster, FORMATS, loadFonts } from '../poster.js';

let format; // 選び直した形は、配色や期間を替えて描き直しても残す
let url;
let turn = 0;

export async function mountShare(el, view, { theme, mask }) {
  format ??= matchMedia('(orientation: landscape)').matches ? 'wide' : 'tall'; // はじめは画面に大きく映る形
  el.innerHTML = html`
    <div class="copy">
      <div class="opts in">
        <div class="seg" role="group" aria-label="画像の形">
          <button type="button" data-format="tall"><i></i>縦</button><button type="button" data-format="wide"><i></i>横</button>
        </div>
        <div class="inks" role="group" aria-label="画像の色">${Object.entries(THEMES).map(([id, t]) => html`
          <button type="button" data-ink="${id}" aria-pressed="${t === view.theme}" aria-label="${t.name}" title="${t.name}"><i style="background:linear-gradient(90deg, ${t.card.bg} 50%, ${t.card.hot} 50%)"></i></button>`)}</div>
        <label class="switch"><input type="checkbox"${view.masked && html` checked`}><i></i><span>伏せ字</span></label>
      </div>
      <div class="acts in">
        <button type="button" class="primary" data-save>画像を保存</button>
        <button type="button" class="second" data-copy>紹介文をコピー</button>
      </div>
      <p class="told" role="status"></p>
    </div>
    <div class="fig"><img class="poster in" alt=""></div>`.toString();

  const $ = (q) => el.querySelector(q);
  const img = $('.poster');
  const told = $('.told');
  const paint = async () => {
    const mine = ++turn;
    $('[data-save]').disabled = true; // できあがる前に押すと、伏せる前の画像が保存されてしまう
    const { w, h, name } = FORMATS[format];
    el.querySelectorAll('[data-format]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.format === format));
    await loadFonts(view.persona, view.stats.genres, view.stats.authors);
    const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
    drawPoster(canvas.getContext('2d'), format, view);
    const blob = await new Promise((done) => { canvas.toBlob(done, 'image/png'); });
    if (mine !== turn) return;
    URL.revokeObjectURL(url);
    url = URL.createObjectURL(blob);
    img.width = w;
    img.height = h;
    img.dataset.file = `kindle-wrapped-${view.period}-${name}.png`;
    img.alt = `読書史カード。${shareText(view.stats, view.persona, view.masked)}`;
    img.src = url;
    $('[data-save]').disabled = false;
  };

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.format) { format = b.dataset.format; paint(); }
    if (b.dataset.ink) theme(b.dataset.ink);
    if ('save' in b.dataset) {
      Object.assign(document.createElement('a'), { href: url, download: img.dataset.file }).click();
      // アプリ内のブラウザなど、保存が無視される環境がある。成否は分からないので、スマホでは確実な方法を伝える
      told.textContent = matchMedia('(pointer: coarse)').matches ? '保存できないときは、画像を長押ししてください' : '画像を保存しました';
    }
    if ('copy' in b.dataset) {
      await navigator.clipboard.writeText(shareText(view.stats, view.persona, view.masked)).then(
        () => { told.textContent = '紹介文をコピーしました'; },
        () => { told.textContent = 'コピーできませんでした。ブラウザの許可を確認してください'; },
      );
    }
  });
  $('input').addEventListener('change', (e) => mask(e.target.checked));
  await paint();
}
