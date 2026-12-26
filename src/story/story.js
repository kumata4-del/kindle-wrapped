// ストーリーの再生。スライドの差し替え、めくり、自動再生、期間・配色・伏せ字の切り替えを受け持つ。
import { html } from '../dom.js';
import { analyze, yearsOf } from '../core/stats.js';
import { personaOf } from '../core/persona.js';
import { maskNames } from '../core/mask.js';
import { THEMES, toneStyle } from '../themes.js';
import { drawCover, loadFonts, raysOf } from '../poster.js';
import { buildSlides } from './slides.js';
import { mountShare } from './share.js';

const ICONS = {
  play: '<path d="M7 4v16l13-8z"/>',
  pause: '<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>',
  color: '<path d="M12 3a9 9 0 1 0 0 18z"/><path d="M12 3a9 9 0 0 1 0 18" fill="none" stroke="currentColor" stroke-width="2"/>',
  close: '<path d="M5 5l14 14M19 5L5 19" fill="none" stroke="currentColor" stroke-width="3"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
let current; // 開いているストーリー。ファイルを読むあいだにサンプルを開くと、2 つ目が始まる

/** 数字を 0 から数え上げる。最後の値は HTML に書いてあるものに戻す */
function countUp(el) {
  const goal = Number(el.dataset.count);
  const last = el.textContent;
  const digits = (el.dataset.count.split('.')[1] ?? '').length;
  const start = performance.now() + 250;
  el.style.minWidth = `${el.offsetWidth}px`;
  const tick = (now) => {
    const t = Math.min(1, Math.max(0, (now - start) / 900));
    el.textContent = t < 1 ? (goal * (1 - (1 - t) ** 3)).toLocaleString('ja-JP', { minimumFractionDigits: digits, maximumFractionDigits: digits }) : last;
    if (t < 1) requestAnimationFrame(tick);
    else el.style.minWidth = '';
  };
  requestAnimationFrame(tick);
}

/**
 * @param {HTMLElement} root
 * @param {import('../core/load.js').Book[]} books
 * @param {{theme: string, onTheme: (id: string) => void, onClose: () => void}} options
 */
export function openStory(root, books, { theme, onTheme, onClose }) {
  const state = { period: 'all', theme, masked: false, playing: !calm.matches, at: 0 };
  let slides = [];
  let view;
  const leave = new AbortController();
  current?.abort();
  current = leave;
  const on = (target, type, fn) => target.addEventListener(type, fn, { signal: leave.signal });

  const years = yearsOf(books).reverse();
  root.innerHTML = html`
    <header class="head">
      <nav class="progress" aria-label="スライド"></nav>
      <div class="tools">
        <div class="periods" role="group" aria-label="対象期間">
          ${years.length > 0 && html`<button type="button" data-period="all">全期間</button>${years.length > 1 && years.map((y) => html`<button type="button" data-period="${y}">${y}<span>年</span></button>`)}`}
        </div>
        <button type="button" class="tool" data-act="play"></button>
        <button type="button" class="tool" data-act="mask" title="著者名と書名を伏せる"><b aria-hidden="true">〓</b><span>伏せ字</span></button>
        <button type="button" class="tool" data-act="theme" title="色を替える"><span>色</span></button>
        <button type="button" class="tool" data-act="close" title="はじめの画面に戻る"><span>閉じる</span></button>
      </div>
    </header>
    <main class="stage"></main>`.toString();
  const $ = (q) => root.querySelector(q);
  const stage = $('.stage');
  const progress = $('.progress');
  $('[data-act=theme]').insertAdjacentHTML('afterbegin', icon('color'));
  $('[data-act=close]').insertAdjacentHTML('afterbegin', icon('close'));

  function build() {
    const stats = analyze(books, state.period);
    const usual = state.period === 'all' ? null : analyze(books);
    view = { stats: state.masked ? maskNames(stats) : stats, persona: personaOf(stats, usual), theme: THEMES[state.theme], masked: state.masked, period: state.period };
    const key = slides[state.at]?.key;
    slides = buildSlides(view.stats, view.persona);
    state.at = Math.max(0, slides.findIndex((s) => s.key === key));
    progress.innerHTML = html`${slides.map((s, i) => html`<button type="button" data-to="${i}" aria-label="${i + 1}枚目 ${s.label}"><i></i></button>`)}`.toString();
  }

  /** @param {number} dir 1 で次へめくる、-1 で前へ戻す、0 はその場で描き直す */
  function show(dir) {
    const slide = slides[state.at];
    const tone = view.theme[slide.tone];
    const el = document.createElement('section');
    el.className = `slide s-${slide.key}`;
    el.style.cssText = toneStyle(tone);
    el.setAttribute('aria-label', `${slides.length}枚中${state.at + 1}枚目 ${slide.label}`);
    if (slide.body) el.innerHTML = slide.body.toString();
    if (state.at === 0) el.insertAdjacentHTML('beforeend', `<p class="hint">${matchMedia('(pointer: coarse)').matches ? 'タップでめくる' : 'クリックか矢印キーでめくる'}</p>`);

    const last = stage.lastElementChild;
    const held = dir || !last ? -1 : [...last.querySelectorAll('button,input')].indexOf(document.activeElement);
    [...stage.children].slice(0, -1).forEach((x) => x.remove());
    stage.append(el);
    if (dir || !last) {
      // めくったタップの続きが、出てきた画面のボタンに届かないようにする。開いた直後は、ダブルクリックの 2 回目でめくれないように全体を止める
      const shield = last ? el : stage;
      shield.style.pointerEvents = 'none';
      setTimeout(() => { shield.style.pointerEvents = ''; }, 600);
    }
    if (last && dir && !calm.matches) {
      // 次へ進むときは古いページが、戻るときは新しいページが、綴じ目を軸に回る
      const page = dir > 0 ? last : el;
      last.inert = true;
      page.classList.add(dir > 0 ? 'turn' : 'back');
      page.addEventListener('animationend', (e) => {
        if (e.target !== page) return;
        last.remove();
        page.classList.remove('back');
      });
    } else last?.remove();

    root.style.cssText = toneStyle(tone);
    if (slide.key === 'share') mountShare(el, view, { theme: setTheme, mask: setMask });
    el.querySelectorAll('button,input')[held]?.focus(); // キーボードで配色や伏せ字を替えた人を、同じボタンに残す
    const cover = el.querySelector('canvas.cover');
    if (cover) paintCover(cover);
    if (!calm.matches) el.querySelectorAll('[data-count]').forEach(countUp);
    sync();
  }

  function paintCover(canvas) {
    const { stats, persona } = view;
    canvas.width = 800;
    canvas.height = 1200;
    drawCover(canvas.getContext('2d'), 800, 1200, {
      name: persona.name, rays: raysOf(stats), tone: view.theme.alt, band: [`${stats.total.toLocaleString('ja-JP')}冊`, `${stats.span ? `${stats.span.label}の` : 'わたしの'}読書史`],
    });
  }

  /** 進行バーとボタンの見た目を状態に合わせる */
  function sync() {
    [...progress.children].forEach((b, i) => {
      b.className = i < state.at ? 'done' : i === state.at ? 'now' : '';
      b.setAttribute('aria-current', i === state.at ? 'step' : 'false');
    });
    stage.setAttribute('aria-live', state.playing ? 'off' : 'polite');
    root.classList.toggle('playing', state.playing && state.at < slides.length - 1);
    const play = $('[data-act=play]');
    play.innerHTML = `${icon(state.playing ? 'pause' : 'play')}<span>${state.playing ? '止める' : '自動でめくる'}</span>`;
    play.title = state.playing ? '自動でめくるのを止める' : '自動でめくる';
    $('[data-act=mask]').setAttribute('aria-pressed', state.masked);
    root.querySelectorAll('[data-period]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.period === String(state.period)));
  }

  function go(to) {
    if (!stage.firstElementChild || to < 0 || to >= slides.length || to === state.at) return;
    const dir = Math.sign(to - state.at);
    state.at = to;
    state.back = dir < 0;
    show(dir);
  }
  async function refresh() {
    // 作り直すあいだに、伏せる前の画像や紹介文を持ち出させない
    stage.querySelectorAll('.acts, .s-share .fig').forEach((x) => { x.inert = true; });
    build();
    await fonts();
    if (leave.signal.aborted) return;
    show(0);
    const chip = $('.periods [aria-pressed=true]');
    chip?.parentElement.scrollTo({ left: chip.offsetLeft - chip.parentElement.offsetWidth / 3, behavior: calm.matches ? 'auto' : 'smooth' });
  }
  const setTheme = (id) => { state.theme = id; onTheme(id); refresh(); };
  const setMask = (v) => { state.masked = v; refresh(); };
  /** 書体の差し替わりで行がずれないよう、出てくる文字の書体を先に読む。遅い回線では待ちすぎない */
  const fonts = () => Promise.race([loadFonts(slides.map((s) => String(s.body)), view.persona), new Promise((r) => { setTimeout(r, 2500); })]);

  on(root, 'click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (e.detail) b.blur(); // マウスで押したボタンに、あとの矢印キーで枠が出ないように
    if (b.dataset.to) go(Number(b.dataset.to));
    if (b.dataset.period) { state.period = b.dataset.period === 'all' ? 'all' : Number(b.dataset.period); refresh(); }
    if (b.dataset.act === 'play') { state.playing = !state.playing; sync(); }
    if (b.dataset.act === 'mask') setMask(!state.masked);
    if (b.dataset.act === 'theme') { const ids = Object.keys(THEMES); setTheme(ids[(ids.indexOf(state.theme) + 1) % ids.length]); }
    if (b.dataset.act === 'close') { leave.abort(); root.replaceChildren(); onClose(); }
  });
  on($('.periods'), 'wheel', (e) => { e.currentTarget.scrollLeft += e.deltaY; });
  on(progress, 'animationend', () => go(state.at + 1));
  on(window, 'keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowRight') go(state.at + 1);
    if (e.key === 'ArrowLeft') go(state.at - 1);
  });

  let down = null;
  on(stage, 'pointerdown', (e) => { down = e.isPrimary && !e.button ? e : null; });
  on(stage, 'pointercancel', () => { down = null; });
  // click は使わない。払った勢いが残っているあいだ、Chrome は次のタップの click を捨てる
  on(stage, 'pointerup', (e) => {
    if (!down || !e.isPrimary) return;
    const [dx, dy] = [e.clientX - down.clientX, e.clientY - down.clientY];
    // 長押しは、画像の保存や読み止まり。描き直しを待つボタンは押せないので、押すと後ろの画面に届く
    const held = e.pointerType !== 'mouse' && e.timeStamp - down.timeStamp > 500;
    const control = held || down.target.closest('button,a,label,input') || stage.querySelector('.acts[inert]');
    down = null;
    // ボタンの上から始めたスワイプでもめくる。押しただけならボタンに任せる。
    // 左のタップは前へ戻る。開いたばかりの 1 枚目では戻る先が無いので、どこを押しても次へ進む
    if (Math.abs(dx) < 10 && Math.abs(dy) < 10) { if (!control) go(state.at + ((state.at || state.back) && e.clientX < innerWidth * 0.3 ? -1 : 1)); }
    else if (e.pointerType !== 'mouse' && Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) go(state.at - Math.sign(dx));
  });

  return refresh();
}
