// Online mode never caches sessions, catalog APIs, private pages, orders or
// signed media. A fresh navigation without a connection shows a retry page.
const pages = new Set(['', 'index.html', 'install', 'install.html', 'admin', 'admin.html']);
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  const path = url.pathname.slice(new URL(self.registration.scope).pathname.length);
  if (!pages.has(path)) return;
  event.respondWith(fetch(request).catch(() => new Response(`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#104a39"><title>请连接网络 · 陇上鲜集</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f9f8f4;color:#163d30;font:16px/1.7 system-ui,sans-serif}main{max-width:22em;padding:2rem}h1{font-size:1.65rem}p{color:#466052}button{background:#104a39;color:white;border:0;padding:13px 25px;font:inherit;border-radius:25px}</style></head>
<body><main><strong>陇上鲜集</strong><h1>暂时连不上商城</h1>
<p>请连接网络再试。如果刚刚提交了订单，请先到“我的订单”核对结果。</p>
<button onclick="location.reload()">重新连接</button></main></body></html>`,
  {status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
});
