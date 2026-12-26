// Present only in the standalone Web export. File URLs already work offline.
(async () => {
  if (!window.isSecureContext || !['https:', 'http:'].includes(location.protocol)) return;
  const link = document.createElement('link');
  link.rel = 'manifest';
  link.href = './manifest.webmanifest';
  document.head.appendChild(link);
  if (!('serviceWorker' in navigator)) return;

  const scope = new URL('./', location.href).href;
  const script = new URL('./offline-worker.js', scope).href;
  const existing = await navigator.serviceWorker.getRegistration(scope);
  // A storefront export must not take over another site's worker.
  if (existing && (existing.scope !== scope || [existing.active, existing.installing, existing.waiting]
    .some(worker => worker && worker.scriptURL !== script))) return;
  await navigator.serviceWorker.register(script, { scope, updateViaCache: 'none' });
})().catch(() => {
  // Blocked private storage must not prevent a normal online visit.
  console.warn('浏览器未开启离线缓存，仍可在线浏览商城。');
});
