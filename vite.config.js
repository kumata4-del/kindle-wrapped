import { defineConfig } from 'vite';

// 公開版は、ページからの通信そのものをブラウザに禁じる。開発中は Vite の更新通知が要るので外す
const csp = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' blob:; base-uri 'none'; form-action 'none'";

export default defineConfig({
  build: { assetsInlineLimit: 0 },
  plugins: [{
    name: 'csp',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: csp }, injectTo: 'head-prepend' }],
  }],
});
