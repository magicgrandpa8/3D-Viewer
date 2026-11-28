function waitForInstall(worker) {
  if (!worker || ['installed', 'activated', 'redundant'].includes(worker.state)) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const finish = () => {
      clearTimeout(timeout);
      worker.removeEventListener('statechange', check);
    };
    const check = () => {
      if (!['installed', 'activated', 'redundant'].includes(worker.state)) return;
      finish();
      if (worker.state === 'redundant') reject(new Error('Update installation failed'));
      else resolve();
    };
    const timeout = setTimeout(() => { finish(); reject(new Error('Update timed out')); }, 30000);
    worker.addEventListener('statechange', check);
  });
}

export function setupUpdates(button, announce) {
  const serviceWorker = navigator.serviceWorker;
  if (!serviceWorker || !import.meta.env.PROD) {
    button.onclick = () => location.reload();
    return;
  }

  const registration = serviceWorker.register('./sw.js').catch(() => null);
  let loadedController = serviceWorker.controller;
  serviceWorker.addEventListener('controllerchange', () => {
    // The first installation claims an already loaded fresh page.
    loadedController ??= serviceWorker.controller;
  });

  button.onclick = async () => {
    button.disabled = true;
    announce('正在檢查更新…');
    const reload = () => location.reload();
    try {
      const registered = await registration;
      if (!registered) throw new Error('No service worker registration');
      if (!registered.waiting) await registered.update();
      await waitForInstall(registered.installing);
      if (registered.waiting) {
        const waiting = registered.waiting;
        const activated = new Promise((resolve, reject) => {
          const finish = () => {
            clearTimeout(timer);
            serviceWorker.removeEventListener('controllerchange', onChange);
          };
          const onChange = () => {
            if (serviceWorker.controller !== waiting) return;
            finish();
            resolve();
          };
          const timer = setTimeout(() => { finish(); reject(new Error('Activation timed out')); }, 12000);
          serviceWorker.addEventListener('controllerchange', onChange);
        });
        waiting.postMessage('activate-update');
        await activated;
        reload();
      } else if (loadedController && serviceWorker.controller !== loadedController) {
        reload();
      } else {
        announce('目前已是最新版。');
      }
    } catch {
      announce('無法檢查更新，請確認網路後再試。');
    } finally {
      button.disabled = false;
    }
  };
}
