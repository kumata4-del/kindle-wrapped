import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeLibrary } from '../src/samples/library.js';
import { GENRES } from '../src/core/genres.js';

const EXPECT = { night: [420, 4], think: [1280, 6], slow: [185, 3] };

for (const [id, [total, years]] of Object.entries(EXPECT)) {
  test(`サンプル ${id}: 冊数・年数・重複なし・毎回同じ`, async () => {
    const { default: cfg } = await import(`../src/samples/${id}.js`);
    const books = makeLibrary(cfg);
    assert.equal(books.length, total);
    assert.equal(new Set(books.map((b) => b.y)).size, years);
    assert.equal(new Set(books.map((b) => b.title)).size, total, '同じ書名がある');
    assert.deepEqual(books, makeLibrary(cfg));
    const today = Date.UTC(2026, 11, 26);
    for (const b of books) {
      assert.ok(GENRES.includes(b.genre), `ジャンル名が一覧に無い: ${b.genre}`);
      assert.ok(b.title && b.authors[0] && b.h >= 0 && b.h < 24 && Date.UTC(b.y, b.m - 1, b.d) < today, JSON.stringify(b));
    }
  });
}
