(() => {
  const byId = id => document.getElementById(id);
  const feedback = byId('feedback');
  const install = byId('install-web');
  const android = byId('android');
  const choose = name => {
    for (const button of document.querySelectorAll('[data-device]')) {
      const active = name === button.dataset.device;
      button.setAttribute('aria-pressed', String(active));
      byId(button.dataset.device).hidden = !active;
    }
    feedback.hidden = true;
  };
  const showStatus = text => {
    feedback.textContent = text;
    feedback.hidden = false;
  };
  const selectFromLocation = () => {
    const hash = location.hash.slice(1);
    choose(['android', 'ios'].includes(hash) ? hash : /android/i.test(navigator.userAgent) ? 'android' : 'ios');
  };
  for (const button of document.querySelectorAll('[data-device]')) {
    button.addEventListener('click', () => {
      choose(button.dataset.device);
      try { history.replaceState(null, '', '#' + button.dataset.device); } catch {}
    });
  }
  selectFromLocation();
  window.addEventListener('hashchange', selectFromLocation);
  for (const button of document.querySelectorAll('[data-copy]')) {
    button.addEventListener('click', async () => {
      const url = new URL('./index.html#/home', location.href).href;
      try {
        await navigator.clipboard.writeText(url);
        showStatus('已复制商城链接，可以粘贴到手机浏览器打开。');
      } catch {
        showStatus('请长按复制 ' + url);
      }
    });
  }
  let event;
  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    event = e;
    install.hidden = false;
  });
  install.addEventListener('click', async () => {
    if (!event) return;
    const request = event;
    event = null;
    install.hidden = true;
    try {
      await request.prompt();
      const choice = await request.userChoice;
      showStatus(choice.outcome === 'accepted' ? '已提交安装请求，请查看主屏幕。' : '可随时从浏览器菜单安装网页 App。');
    } catch {
      showStatus('请从浏览器菜单安装网页 App。');
    }
  });
  window.addEventListener('appinstalled', () => {
    event = null;
    install.hidden = true;
    showStatus('安装成功，轻点主屏幕上的“陇上鲜集”即可打开商城。');
  });

  // The APK is a release artifact. Never send users to a URL from metadata.
  async function showAndroidRelease() {
    const response = await fetch('./downloads/android.json', { cache:'no-store', redirect:'error' });
    if (!response.ok) throw new Error('no release');
    const { version, size, sha256 } = await response.json();
    if (version !== '2.1.0' || !Number.isSafeInteger(size) || size < 1024 ||
        typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) throw new Error('invalid release');
    byId('apk').href = './downloads/longshang-fresh-2.1.0.apk';
    byId('package-details').textContent = `版本 ${version} · ${(size / 1048576).toFixed(2)} MB · 正式签名`;
    byId('digest').textContent = sha256;
    android.querySelector('.download').hidden = false;
    android.querySelector('ol').hidden = false;
  }
  showAndroidRelease().catch(() => {
    android.querySelector('aside').textContent = '暂时无法读取安装包信息。请用 Chrome 打开商城，在浏览器菜单中选择“安装应用”或“添加到主屏幕”。';
  });
})();
