(() => {
  const button = document.getElementById('installApp');
  let promptEvent = null;
  const installed = () => ['fullscreen','standalone','minimal-ui'].some(mode => matchMedia(`(display-mode: ${mode})`).matches) || navigator.standalone === true;
  const refresh = () => { if (button) button.hidden = installed() || !promptEvent; };
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault(); promptEvent = event; refresh();
  });
  button?.addEventListener('click', async () => {
    const event = promptEvent;
    if (!event) return;
    promptEvent = null; refresh();
    try { await event.prompt(); await event.userChoice; } catch (error) { console.warn('Instalación:', error); }
  });
  window.addEventListener('appinstalled', () => { promptEvent = null; refresh(); });
  refresh();
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'}).catch(error => console.warn('PWA:', error));
  }
})();
