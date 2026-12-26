import '@fontsource/kaisei-tokumin/800.css';
import '@fontsource/gravitas-one/400.css';
import '@fontsource/zen-kaku-gothic-new/700.css';
import './style.css';
import { filesFromDrop, loadFiles, LoadError } from './core/load.js';
import { analyze } from './core/stats.js';
import { html } from './dom.js';
import { drawCover, loadFonts } from './poster.js';
import { SAMPLES } from './samples/index.js';
import { openStory } from './story/story.js';
import { THEMES } from './themes.js';

const $ = (id) => document.getElementById(id);
const [home, story, drop, state] = ['home', 'story', 'drop', 'state'].map($);
let theme = 'sumi';

function start(books) {
  home.hidden = true;
  story.hidden = false;
  scrollTo(0, 0);
  return openStory(story, books, {
    theme,
    onTheme: (id) => { theme = id; },
    onClose: () => { story.hidden = true; home.hidden = false; state.textContent = ''; },
  });
}

let asked = 0;
let opened = 0;
/** @param {File[] | Promise<File[]>} picked */
async function read(picked) {
  const mine = ++asked;
  drop.classList.add('busy');
  state.className = 'drop-state';
  state.textContent = '読んでいます';
  try {
    const books = await loadFiles(await picked, (done, all) => { state.textContent = `${all.toLocaleString()}件のうち${done.toLocaleString()}件を読みました`; });
    if (mine < opened) return; // 読んでいるあいだに落とされた別のファイルが、先に開いている
    opened = mine;
    await start(books);
  } catch (e) {
    state.className = 'drop-state error';
    state.textContent = e instanceof LoadError ? e.message : 'ファイルを読めませんでした。Kindle.zip をダウンロードし直して、もう一度お試しください。';
    state.scrollIntoView({ block: 'nearest' }); // スマホでは、ボタンだけが見えていて知らせが画面の外に出ることがある
    if (!(e instanceof LoadError)) console.warn(e);
  } finally {
    drop.classList.remove('busy');
  }
}

const covers = SAMPLES.map((s, i) => {
  const li = document.createElement('li');
  li.innerHTML = html`<button type="button"><canvas aria-hidden="true"></canvas><span>${s.name.map((l) => html`<span class="nb">${l}</span>`)}</span></button>`.toString();
  li.firstElementChild.addEventListener('click', () => { theme = Object.keys(THEMES)[i]; start(s.load()); }); // 表紙と同じ配色で開く
  $('samples').append(li);
  // 背に刷る名前は、この大きさでは読めない。そのために書体を何十も読み込ませない
  const stats = { ...analyze(s.load()), genres: null, authors: null };
  return () => drawCover(li.querySelector('canvas'), { stats, persona: s, theme: Object.values(THEMES)[i] });
});
loadFonts(SAMPLES.map((s) => s.name)).then(() => covers.forEach((paint) => paint()));

$('pick').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', (e) => {
  if (e.target.files.length) read([...e.target.files]);
  e.target.value = '';
});

// ページのどこに落としても受け取る。ブラウザがファイルを開いて画面が消えるのも防ぐ
addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) drop.classList.remove('over'); });
addEventListener('drop', (e) => {
  e.preventDefault();
  drop.classList.remove('over');
  if (!home.hidden && e.dataTransfer.types.includes('Files')) read(filesFromDrop(e.dataTransfer));
});
