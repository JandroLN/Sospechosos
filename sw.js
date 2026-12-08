// Service worker mínimo: permite instalar la app en la pantalla de inicio.
// No guarda nada en caché, así que cada actualización que subas se ve al momento.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
