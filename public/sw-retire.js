// El service worker que se da de baja solo. Se sirve ÚNICAMENTE en el dominio
// anterior, fantasymx.cloud, en lugar de /sw.js y de /firebase-messaging-sw.js
// (config/nginx/old-domain.conf).
//
// Hace falta porque el de la PWA contesta las navegaciones desde su caché: sin
// esto, quien ya visitó la web nunca vería la redirección a site.profantasy.mx y se
// quedaría en la versión vieja para siempre.
//
// No llama a skipWaiting() por su cuenta. Se queda en espera como cualquier versión
// nueva, y la aplica la propia web en un momento seguro (usePwaAutoUpdate: al navegar
// o al volver, nunca a mitad de un draft), que además recarga la página. Sin ninguna
// pestaña abierta, el navegador lo activa solo.

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(retire())
})

async function retire() {
  // Las cachés son del dominio entero, así que solo las borra el que ocupa la raíz:
  // el de Firebase puede retirarse antes, con la PWA todavía sirviendo de ellas.
  if (new URL(self.registration.scope).pathname === '/') {
    const names = await caches.keys()
    await Promise.all(names.map((name) => caches.delete(name)))
  }

  await self.registration.unregister()
}
