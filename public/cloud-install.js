import { initializeCloudMode } from './cloud-client.js';

async function enableOnlineApp() {
  if (!window.isSecureContext || !/^https?:$/.test(location.protocol)) return;
  const { mode } = await initializeCloudMode();
  if (mode !== 'cloud') return;
  const shortcut = document.getElementById('store-install');
  if (shortcut && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches) shortcut.hidden = false;
  if (!navigator.serviceWorker) return;
  const scope = new URL('./', location.href).href;
  const script = new URL('shop-worker.js', scope).href;
  const previous = await navigator.serviceWorker.getRegistration(scope);
  if (previous && (previous.scope !== scope || [previous.active, previous.installing, previous.waiting]
    .some(worker => worker && worker.scriptURL !== script))) return;
  await navigator.serviceWorker.register(script, { scope, updateViaCache:'none' });
}
enableOnlineApp().catch(() => {
  // Session errors are displayed by the storefront. Installation is optional.
});
