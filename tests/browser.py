"""docs/ を実 Chrome で開いて検査する。

  python -X utf8 tests/browser.py pc|tall|short [--shots 保存先] [--only night|think|slow|odd]

PC 全体で Chrome は同時に 1 本だけという決まりなので、共有ロックを取ってから起動し、終わったら放す。
"""
import argparse
import base64
import contextlib
import http.server
import io
import json
import msvcrt
import pathlib
import sys
import threading
import time
import zipfile

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
LOCK = pathlib.Path.home() / 'orca/projects/.chrome_webgl.lock'
VIEWS = {'pc': (1440, 900, False), 'tall': (390, 844, True), 'short': (844, 390, True)}
SECRET = 'wifi-password-must-stay-unread'


@contextlib.contextmanager
def chrome_lock():
    with open(LOCK, 'a+b') as f:
        while True:
            f.seek(0)
            try:
                msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
                break
            except OSError:
                time.sleep(1)
        try:
            yield
        finally:
            f.seek(0)
            msvcrt.locking(f.fileno(), msvcrt.LK_UNLCK, 1)


class Pages(http.server.SimpleHTTPRequestHandler):
    """GitHub Pages と同じく /kindle-wrapped/ の下で配る"""

    def translate_path(self, path):
        return str(ROOT / 'docs' / path.split('?')[0].removeprefix('/kindle-wrapped/'))

    def log_message(self, *_):
        pass


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128  # 既定の 5 では、書体をまとめて取りに来た接続を断ることがある


def kindle_zip():
    """合成の Kindle.zip。書き手を変えるため、単体テストとは別に Python の zipfile で作る"""
    out = io.BytesIO()
    lib = 'Kindle.UnifiedLibraryIndex/datasets/Kindle.UnifiedLibraryIndex.'
    owned = []
    authors = ['Product Name,ASIN,Author Name']
    genres = ['Product Name,ASIN,Genre']
    tags = ['Product Name,ASIN,Ownership Type,Tag Name,Tag Scope,Tag Source Group,Tag Source Subgroup,Image URL,Validity Start,Validity End']
    read = ['created_timestamp,country,preferred_marketplace,device_family,active_ASIN,content_type,file_auto_marked_as_read']

    def own(asin, title, date, kind='KindleEBook'):
        return {
            'rights': [{'rightType': 'Download', 'origin': {'originType': 'Purchase'}, 'rightStatus': 'Active', 'acquiredDate': date, 'consumptions': []}],
            'lastUpdatedDate': date,
            'resource': {'resourceType': kind, 'catalog': 'Kindle', 'ASIN': asin, 'Product Name': title},
            'entity': {'entityType': 'Customer'},
        }

    for i in range(60):
        asin = f'B0TEST{i:04}'
        who = i % 4
        title = ['灯台守の帳簿 {}', '余白を編む {}', '<b>山の台所</b> & 道具 {}', '海峡の測量士 {}'][who].format(i // 4 + 1)
        owned.append(own(asin, f'{title} (Japanese Edition)', f'20{22 + i // 20}-{i % 12 + 1:02}-{i % 27 + 1:02}T{(i * 5) % 24:02}:30:00Z'))
        for name in [('朝倉 灯子', 'アサクラ・トウコ'), ('ヨハン・リンドベリ', '水沢 佑介'), ('瀬名 渚', 'セナ ナギサ'), ('ムラセ・ケイタ', '村瀬 圭太')][who]:
            authors.append(f'"{title}",{asin},{name}')
        genres.append(f'"{title}",{asin},"{["Mystery, Thriller & Suspense", "Business & Economics", "料理・グルメ", "Science Fiction & Fantasy"][who]}"')
        if i % 3 == 0:
            tags.append(f'"{title}",{asin},Purchase,{5 - i % 2} Star,Customer,Rating,,,2024-01-01T00:00:00Z,')
        if i % 2:
            read.append(f'2024-01-01T00:00:00Z,JP,JP,eReader,{asin},EBOK,Yes')
    owned.append(own('B0DICT', '除外される辞書', '2020-01-01T00:00:00Z', 'KindleDictionary'))
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        for i in range(0, len(owned), 4):
            z.writestr(f'Digital.Content.Ownership/Digital.Content.Ownership.{i // 4}.json', json.dumps(owned[i:i + 4], ensure_ascii=False))
        for name, rows in [('CustomerAuthorNameRelationship', authors), ('CustomerGenres', genres), ('CustomerTags', tags)]:
            z.writestr(f'{lib}{name}.3.1/Kindle.UnifiedLibraryIndex.{name}.3.1.csv', '\ufeff' + '\r\n'.join(rows))
        z.writestr('Kindle.Devices.autoMarkAsRead/Kindle.Devices.autoMarkAsRead.csv', '\r\n'.join(read))
        # 所有権 JSON が 1 つ収まる長さにして、aimed_zip の書き換えが長さの検査だけでは見つからないようにする
        z.writestr('Kindle.Devices/Frustration Free Setup Credentials.csv', 'ssid,password\r\n' + f'home,{SECRET}\r\n' * 100, zipfile.ZIP_STORED)
    return out.getvalue()


def aimed_zip():
    """認証情報の行を目次から消し、最初の所有権 JSON の位置を認証情報の中身にした ZIP と、その中身の範囲"""
    raw = bytearray(kindle_zip())
    secret = zipfile.ZipFile(io.BytesIO(raw)).infolist()[-1]
    body = secret.header_offset + 30 + len(secret.filename)
    first, last = raw.index(b'PK\x01\x02'), raw.rindex(b'PK\x01\x02')
    raw[first + 42:first + 46] = body.to_bytes(4, 'little')
    del raw[last:-22]
    count = int.from_bytes(raw[last + 10:last + 12], 'little') - 1
    raw[last + 8:last + 16] = count.to_bytes(2, 'little') * 2 + (last - first).to_bytes(4, 'little')
    return bytes(raw), (body, body + secret.compress_size)


def odd_libraries():
    """極端な蔵書。(名前, 本, 出るはずのスライド)"""
    long_name = 'アレクサンドラ・ヴィルヘルミナ・クリストファーソン'
    many = [{
        'title': f'とても長い題名の本がどこまで続いても画面からはみ出さないことを確かめるための一冊 {i // 16 + 1}' if i % 5 == 0 else f'本 {i} の記録',
        'author': [long_name, '五十嵐早百合之介', 'Christopher Alexander Montgomery', '乙', '小鳥遊ゆめみ'][i % 5],
        'orderDate': f'{2011 + i % 16}-{i * 7 % 12 + 1:02}-{i % 28 + 1:02} {i * 5 % 24:02}:10',
        'genre': ['SF', 'ノンフィクション', 'コンピュータ', '郷土資料と自費出版の棚', 'ミステリー', 'ビジネス'][i % 6],
        'favorite': i % 9 == 0,
    } for i in range(1900)]
    dated = [{'title': f'坂の途中の古書店 {i + 1}' if i < 12 else f'一冊きりの本 {chr(0x3042 + i)}', 'author': '芹沢 いろは' if i < 12 else '', 'orderDate': f'2025/{i % 12 + 1}/{i % 27 + 1}'} for i in range(30)]
    return [
        ('16年', many, ['open', 'history', 'rhythm', 'genres', 'authors', 'stars', 'title', 'share']),
        ('時刻と星なし', dated, ['open', 'history', 'rhythm', 'authors', 'series', 'title', 'share']),
        ('年だけ', [{'title': f'本 {chr(0x3042 + i)}', 'author': f'著者{chr(0x3042 + i)}', 'year': 2019 + i % 4} for i in range(20)], ['open', 'history', 'authors', 'title', 'share']),
        ('書名だけ', [{'title': f'本 {chr(0x3042 + i)}'} for i in range(4)], ['open', 'title', 'share']),
        ('一冊', [{'title': '最初の本', 'author': '乙', 'orderDate': '2026-05-05 23:00', 'genre': 'SF', 'favorite': True}], ['open', 'history', 'genres', 'authors', 'stars', 'title', 'share']),
    ]


# 動きを最後まで飛ばし、その状態が画面に出るまで待つ
FINISH = '''() => {
  for (const a of document.getAnimations()) a.finish();
  return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
}'''
# モバイル表示では中身が溢れると innerWidth のほうが広がるので、端末の幅と比べる
# 画面からのはみ出し、切れた文字、見出しと図の重なりを探す
PROBLEMS = r'''([W, H]) => {
  const out = [];
  // 行の箱は字形より背が高い書体があるので、字の大きさの箱に縮めて測る
  const inkOf = (r, style) => {
    const size = parseFloat(style.fontSize);
    const [dx, dy] = style.writingMode === 'vertical-rl' ? [Math.max(0, (r.width - size) / 2), 0] : [0, Math.max(0, (r.height - size) / 2)];
    return { left: r.left + dx, right: r.right - dx, top: r.top + dy, bottom: r.bottom - dy };
  };
  const de = document.documentElement;
  if (de.scrollWidth > W || innerWidth > W) out.push(`横溢れ ${de.scrollWidth} / ${innerWidth} > ${W}`);
  const slide = document.querySelector('.slide:last-child');
  const scope = slide ?? document.getElementById('home');
  const top = slide ? document.querySelector('.head').getBoundingClientRect().bottom : 0;
  const boxes = [];
  const walk = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const node = walk.currentNode;
    if (!node.data.trim() || !node.parentElement.checkVisibility()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const style = getComputedStyle(node.parentElement);
    const lines = [...range.getClientRects()].filter((r) => r.width).map((r) => inkOf(r, style));
    if (!lines.length) continue;
    const r = {
      left: Math.min(...lines.map((l) => l.left)), right: Math.max(...lines.map((l) => l.right)),
      top: Math.min(...lines.map((l) => l.top)), bottom: Math.max(...lines.map((l) => l.bottom)),
    };
    const label = node.data.trim().slice(0, 20);
    if (r.left < -1 || r.right > W + 1) out.push(`横に出ている「${label}」 ${r.left.toFixed(0)}..${r.right.toFixed(0)}`);
    if (slide && (r.bottom > H + 1 || r.top < top - 6)) out.push(`縦に出ている「${label}」 ${r.top.toFixed(0)}..${r.bottom.toFixed(0)}`);
    for (let p = node.parentElement; p && p !== scope; p = p.parentElement) {
      const o = getComputedStyle(p).overflow;
      if (o === 'visible') continue;
      const q = p.getBoundingClientRect();
      if (r.left < q.left - 1.5 || r.right > q.right + 1.5 || r.top < q.top - 1.5 || r.bottom > q.bottom + 1.5) out.push(`枠で切れている「${label}」`);
    }
    if (node.parentElement.closest('svg')) continue;
    if (slide) for (const line of lines) boxes.push([label, line]);
    if (parseFloat(style.fontSize) < 9) out.push(`小さすぎる「${label}」 ${style.fontSize}`);
  }
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const [a, b] = [boxes[i][1], boxes[j][1]];
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (w > 2 && h > 2) out.push(`文字が重なっている「${boxes[i][0]}」と「${boxes[j][0]}」`);
  }
  const text = scope.innerText;
  for (const bad of ['undefined', 'NaN', 'null', '[object']) if (text.includes(bad)) out.push(`${bad} が出ている`);
  return [...new Set(out)];
}'''


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('view', choices=VIEWS)
    ap.add_argument('--shots', type=pathlib.Path)
    ap.add_argument('--only')
    args = ap.parse_args()
    width, height, touch = VIEWS[args.view]
    if args.shots:
        args.shots.mkdir(parents=True, exist_ok=True)
    failures = []
    server = Server(('127.0.0.1', 0), Pages)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_port}'

    asked = time.time()
    with chrome_lock(), sync_playwright() as p:
        started = time.time()
        browser = p.chromium.launch(channel='chrome', args=['--disable-gpu'])
        ctx = browser.new_context(viewport={'width': width, 'height': height}, has_touch=touch, is_mobile=touch,
                                  device_scale_factor=1, locale='ja-JP', timezone_id='America/New_York', accept_downloads=True)
        ctx.grant_permissions(['clipboard-read', 'clipboard-write'], origin=origin)
        page = ctx.new_page()
        page.set_default_timeout(8000)
        page.on('pageerror', lambda e: failures.append(f'例外: {e}'))
        page.on('console', lambda m: failures.append(f'コンソール {m.type}: {m.text}') if m.type in ('error', 'warning') else None)
        page.on('request', lambda r: None if r.url.startswith((origin, 'blob:', 'data:')) else failures.append(f'外部リクエスト: {r.url}'))
        page.on('requestfailed', lambda r: failures.append(f'読めないファイル: {r.url}'))

        def until(js, arg=None, on=page):
            """wait_for_function は eval を使うので CSP に止められる。CSP を外さずに待つ"""
            end = time.time() + 8
            while not on.evaluate(js, arg):
                if time.time() > end:
                    raise TimeoutError(js)
                on.wait_for_timeout(30)

        def check(name, shot=True):
            page.evaluate(FINISH)
            until('() => [...document.querySelectorAll("[data-count]")].every((e) => !e.style.minWidth)')
            failures.extend(f'{name}: {x}' for x in page.evaluate(PROBLEMS, [width, height]))
            if args.shots and shot:
                page.screenshot(path=args.shots / f'{args.view}-{name}.png')

        def slides():
            return page.locator('.progress button').count()

        def label():
            return page.locator('.slide').last.get_attribute('class').split()[1]

        touches = ctx.new_cdp_session(page)

        def swipe(x0, x1):
            y = height * 0.6
            touches.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x0, 'y': y}]})
            for k in range(1, 5):
                touches.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x0 + (x1 - x0) * k / 4, 'y': y + k}]})
            touches.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})

        def turn(i, back=False):
            """画角ごとに、キーとクリック、タップとスワイプを交互に使ってめくる"""
            before = label()
            if not touch:
                page.keyboard.press('ArrowLeft' if back else 'ArrowRight') if i % 2 else page.mouse.click(width * (0.1 if back else 0.7), height * 0.97)
            elif i % 3 != 2:
                # 進むときは、最後の 1 枚で保存やコピーのボタンが来る高さをたたく。スワイプの直後のタップも通る
                page.touchscreen.tap(*((width * 0.1, height * 0.985) if back else (width * 0.75, height * 0.9)))
            else:
                swipe(*((width * 0.3, width * 0.8) if back else (width * 0.8, width * 0.3)))
            until('b => !document.querySelector(".slide:last-child").classList.contains(b)', before)

        def tour(name, shot=True):
            page.locator('.slide').first.wait_for()
            until('() => !document.querySelector(".stage").style.pointerEvents')  # 開いた直後の 0.6 秒は、めくるタップを受けない
            page.locator('.tool[title^=自動でめくる]').first.wait_for()
            if 'playing' in page.locator('#story').get_attribute('class'):
                page.click('[data-act=play]')
            seen = []
            for i in range(slides()):
                if i:
                    turn(i)
                seen.append(label())
                if seen[-1] == 's-share':
                    until('() => document.querySelector(".poster")?.naturalWidth > 0')
                    if page.inner_text('.told'):
                        failures.append(f'{name}: めくっただけなのにボタンが押された')
                check(f'{name}-{i + 1}{label()}', shot)
            return seen

        def save_cards(name):
            """読書史カードを 2 種とも保存し、大きさを確かめる"""
            for fmt, size in (('tall', (1080, 1920)), ('wide', (1200, 675))):
                page.click(f'[data-format={fmt}]')
                until('w => document.querySelector(".poster").naturalWidth === w', size[0])
                with page.expect_download() as d:
                    page.click('[data-save]')
                data = pathlib.Path(d.value.path()).read_bytes()
                got = (int.from_bytes(data[16:20], 'big'), int.from_bytes(data[20:24], 'big'))
                if got != size or data[:4] != b'\x89PNG':
                    failures.append(f'{name}: PNG の大きさが違う {got}')
                if args.shots:
                    (args.shots / f'png-{name}-{fmt}.png').write_bytes(data)
                check(f'{name}-share-{fmt}')

        page.goto(f'{origin}/kindle-wrapped/')
        until('() => document.fonts.status === "loaded"')
        page.wait_for_timeout(400)
        check('home')
        if width > height and page.evaluate('() => { const r = document.createRange(); r.selectNodeContents(document.querySelector(".hero h1")); return r.getClientRects().length; }') != 1:
            failures.append('横長の画面で、題名が 1 行に収まっていない')
        if args.shots and page.evaluate('document.documentElement.scrollHeight > innerHeight + 4'):
            page.screenshot(path=args.shots / f'{args.view}-home-full.png', full_page=True)

        for n, sample in enumerate(['night', 'think', 'slow']):
            if args.only and args.only != sample:
                continue
            page.locator('#samples button').nth(n).click()
            page.locator('.slide').first.wait_for()
            if n == 0:
                # ダブルクリックで開いた人が、1 枚目を見ないまま進んでしまわない
                page.mouse.click(width * 0.5, height * 0.5)
                page.wait_for_timeout(100)
                if label() != 's-open':
                    failures.append('続けて押すと 1 枚目が飛ぶ')
            if n == 1:
                # 開いたばかりの 1 枚目では、左をたたいても先へ進む
                until('() => !document.querySelector(".stage").style.pointerEvents')
                page.mouse.click(width * 0.1, height * 0.97)
                until('() => document.querySelector(".slide:last-child").classList.contains("s-history")')
                page.click('.progress button:first-child')
            seen = tour(sample)
            if len(seen) != 8:
                failures.append(f'{sample}: スライドが {len(seen)} 枚しかない {seen}')
            save_cards(sample)
            page.click('[data-copy]')
            until('() => document.querySelector(".told").textContent.includes("コピーしました")')
            if '#KindleWrapped' not in page.evaluate('navigator.clipboard.readText()'):
                failures.append(f'{sample}: 紹介文がコピーされていない')
            if n == 0:
                for i in (1, 2):
                    turn(i, back=True)
                if label() != 's-stars':
                    failures.append(f'2 枚戻ったのに {label()} にいる')
                page.mouse.click(width * 0.7, height * 0.97, button='right')
                if label() != 's-stars':
                    failures.append('右クリックでめくれた')
                if touch:
                    # 指を置いて読んでいるあいだも、離したときも、めくらない
                    touches.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': width * 0.7, 'y': height * 0.97}]})
                    page.wait_for_timeout(700)
                    touches.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
                    page.wait_for_timeout(100)
                    if label() != 's-stars':
                        failures.append('長押しでめくれた')
                # 1 枚目まで戻ったあと、左を 1 回多くたたいても先へ進まない
                page.click('.progress button:first-child')
                page.mouse.click(width * 0.1, height * 0.97)
                page.wait_for_timeout(100)
                if label() != 's-open':
                    failures.append('1 枚目に戻ったあと、左をたたくと先へ進む')
                # 伏せ字を替えた瞬間から、前の画像と紹介文は持ち出せない
                page.click('.progress button:last-child')
                until('() => document.querySelector("[data-save]")?.disabled === false')
                box = page.locator('.poster').bounding_box()
                if touch and box['x'] < width * 0.2:
                    # 読書史カードの上でも、左のタップで戻れる
                    page.wait_for_timeout(650)
                    page.touchscreen.tap(width * 0.25, box['y'] + box['height'] / 2)
                    until('() => document.querySelector(".slide:last-child").classList.contains("s-title")')
                    page.click('.progress button:last-child')
                    until('() => document.querySelector("[data-save]")?.disabled === false')
                if page.evaluate('() => { document.querySelector(".switch input").click(); return [...document.querySelectorAll(".acts, .s-share .fig")].some((x) => !x.inert); }'):
                    failures.append('伏せ字に替えた直後に、前の画像か紹介文を持ち出せる')
                until('() => document.querySelector(".switch input").checked && !document.querySelector("[data-save]").disabled')
                page.focus('.switch input')
                page.keyboard.press('Space')
                until('() => !document.querySelector(".switch input").checked && document.activeElement.matches(".switch input")')
                page.click('.progress button:first-child')
                page.click('[data-act=play]')
                until('() => { document.querySelector(".progress .now i").getAnimations({ subtree: true }).forEach((a) => a.finish()); return document.querySelector(".slide:last-child").classList.contains("s-history"); }')
            page.click('[data-act=close]')

        # ここから先は「動きを減らす」設定で見る
        page.emulate_media(reduced_motion='reduce')
        if not args.only:
            # 年別、配色、伏せ字を替えながら全スライドを見る
            page.locator('#samples button').nth(0).click()
            page.locator('.slide').first.wait_for()
            if 'playing' in page.locator('#story').get_attribute('class'):
                failures.append('動きを減らす設定なのに自動でめくっている')
            for y in page.locator('[data-period]').evaluate_all('b => b.map(x => x.dataset.period)')[1:]:
                page.click(f'[data-period="{y}"]')
                page.click('.progress button:first-child')
                page.click('[data-act=theme]')
                until('y => document.querySelector(`[data-period="${y}"]`).getAttribute("aria-pressed") === "true"', y)
                page.wait_for_timeout(250)
                tour(f'night{y}', shot=False)
            page.click('[data-period=all]')
            page.click('.progress button:nth-child(5)')
            names = page.locator('.works strong, .works em').all_inner_texts()
            page.click('.progress button:first-child')
            page.click('[data-act=mask]')
            page.wait_for_timeout(300)
            page.evaluate('() => { window.seenHtml = ""; new MutationObserver(() => { window.seenHtml += document.getElementById("story").innerHTML; }).observe(document.getElementById("story"), { childList: true, subtree: true }); }')
            tour('masked')
            save_cards('masked')
            page.click('[data-copy]')
            until('() => document.querySelector(".told").textContent.includes("コピーしました")')
            seen_html = page.evaluate('window.seenHtml') + page.evaluate('navigator.clipboard.readText()')
            if len(names) != 10:
                failures.append(f'伏せ字: 照合する名前が {len(names)} 個しかない')
            failures.extend(f'伏せ字: {x} が残っている' for x in names if x.removesuffix('シリーズ') in seen_html)
            page.click('[data-act=close]')

            # 合成 Kindle.zip を落とす
            page.evaluate('''async (b64) => {
              // 読んでいるあいだに、読めないファイルをうっかり落としても、先に落としたほうは開く
              for (const [name, body] of [['Kindle.zip', Uint8Array.from(atob(b64), (c) => c.charCodeAt())], ['memo.zip', 'not a zip']]) {
                const data = new DataTransfer();
                data.items.add(new File([body], name, { type: 'application/zip' }));
                dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true }));
              }
            }''', base64.b64encode(kindle_zip()).decode())
            tour('zip')
            body = page.evaluate('document.documentElement.outerHTML')
            for bad in (SECRET, '<b>山の台所', '除外される辞書'):
                if bad in body:
                    failures.append(f'zip: 出てはいけない文字列 {bad}')
            page.click('.progress button:nth-child(5)')
            page.wait_for_selector('.s-authors')
            text = page.inner_text('.s-authors')
            for want in ('朝倉灯子', 'ヨハン・リンドベリ', '瀬名渚', '村瀬圭太'):
                if want not in text:
                    failures.append(f'zip: 著者 {want} が無い')
            for bad in ('アサクラ', 'セナ', 'ムラセ', '水沢'):
                if bad in text:
                    failures.append(f'zip: 読みや訳者が混ざっている {bad}')
            page.click('[data-act=close]')

            # 開いたあとに通信が切れても、端末の書体で最後まで進める
            lone = browser.new_context(viewport={'width': width, 'height': height}, has_touch=touch, is_mobile=touch, reduced_motion='reduce').new_page()
            lone.on('pageerror', lambda e: failures.append(f'通信なし: 例外 {e}'))
            lone.goto(f'{origin}/kindle-wrapped/')
            lone.context.set_offline(True)
            lone.locator('#samples button').first.click()
            lone.locator('.slide').first.wait_for(timeout=8000)
            lone.click('.progress button:last-child')
            until('() => document.querySelector(".poster")?.naturalWidth > 0', on=lone)
            lone.context.close()

            # 読めないファイル。形は正しくても、CRC の合わない ZIP は途中まで読めた分で進めずに止める
            damaged = bytearray(kindle_zip())
            damaged[damaged.index(b'PK\x01\x02') + 16] ^= 1
            aimed, (body_from, body_to) = aimed_zip()
            page.evaluate('() => { window.sliced = []; const { slice } = Blob.prototype; Blob.prototype.slice = function (...range) { window.sliced.push(range); return slice.apply(this, range); }; }')
            for name, data in (('memo.zip', b'not a zip'), ('Kindle.zip', bytes(damaged)), ('Kindle-aimed.zip', aimed)):
                page.evaluate('() => { window.sliced = []; }')
                page.set_input_files('#file', {'name': name, 'mimeType': 'application/zip', 'buffer': data})
                page.wait_for_selector('.drop-state.error')
                if 'ZIP ファイルとして読み取れませんでした' not in page.inner_text('.drop-state'):
                    failures.append(f'{name}: 壊れていると伝えていない')
                if page.evaluate('() => { const r = document.querySelector(".drop-state").getBoundingClientRect(); return r.top < 0 || r.bottom > innerHeight; }'):
                    failures.append(f'{name}: 読めなかった知らせが画面の外にある')
                check(f'error-{name}')
            # 最後に落とした、認証情報の中身を指すように書き換えた ZIP
            sliced = page.evaluate('window.sliced')
            if not sliced or any(a < body_to and b > body_from for a, b in sliced):
                failures.append(f'書き換えた ZIP の認証情報を読んでいる {sliced}（中身は {body_from}..{body_to}）')

        if args.only in (None, 'odd'):
            for name, books, expected in odd_libraries():
                page.set_input_files('#file', {'name': 'books.json', 'mimeType': 'application/json', 'buffer': json.dumps({'books': books}).encode()})
                seen = [x.removeprefix('s-') for x in tour(name)]
                if seen != expected:
                    failures.append(f'{name}: スライドが違う {seen}')
                save_cards(name)
                page.click('[data-act=close]')
        browser.close()
    server.shutdown()

    print(f'{args.view}: {"NG " + str(len(failures)) if failures else "OK"}（順番待ち {started - asked:.0f} 秒、検査 {time.time() - started:.0f} 秒）')
    for f in dict.fromkeys(failures):
        print(' -', f)
    sys.exit(bool(failures))


if __name__ == '__main__':
    main()
