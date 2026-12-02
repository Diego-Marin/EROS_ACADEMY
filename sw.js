// v4.25
// Sin Cache Storage: el contenido privado y las solicitudes de autenticación no se almacenan aquí.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate' || event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(event.request, {cache:'no-store'}).catch(() => new Response('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Eros · Sin conexión</title><body style="background:#101012;color:white;font:18px system-ui;padding:32px"><h1>EROS</h1><p>Necesitas conexión a internet para acceder a la academia.</p><button onclick="location.reload()">Reintentar</button></body></html>', {status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
});
