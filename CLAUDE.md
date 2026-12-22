# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev       # Vite dev server on http://localhost:5174
npm run build     # Production build to dist/ (Vite 8 / rolldown)
npm run preview   # Serve the built dist/ on http://localhost:8080
npm run lint      # ESLint (--fix) over .vue/.ts/.js
```

- **No test runner is configured.** The README mentions Jest/Cypress but they are not installed and there are no test files. Do not assume `npm test` exists.
- **`build` does not typecheck.** `vite build` transpiles without `vue-tsc`, so type errors do not fail the build. Rely on the IDE/`tsc` for type safety; `strict: true` is on in `tsconfig.json`.
- Node 22 (see Dockerfile). Dependencies were installed with `npm install --legacy-peer-deps`.

## Architecture

Vue 3 (Composition API, `<script setup>`) + TypeScript + Vite. State via Pinia, i18n via vue-i18n, styling via TailwindCSS 3 + SCSS. Path alias `@/` → `src/`.

The app is organized by **feature domain** — the same domain names recur across `views/`, `components/`, `services/`, `store/`, and `interfaces/`: **fantasy** (leagues, draft, teams), **football** (leagues, teams, players, fixtures), **pool** (quinielas), **survivor**, **user/auth**, plus `dashboard`, `home`, `legal`.

### API / service layer — the core pattern

All HTTP goes through `useApiFantasy()` in [src/composables/useApiFantasy.ts](src/composables/useApiFantasy.ts), which builds one preconfigured axios instance:
- `baseURL` from `VITE_API_BASE_URL`. **Never use optional chaining on `import.meta.env`** (e.g. `import.meta?.env?.X`) — it breaks Vite's static env replacement in production builds.
- Request interceptor injects `Authorization: Bearer <token>` from the auth store, `Accept-Language` from the locale store, and a `TimeZone` header.
- Response interceptor centralizes error handling: shows a toast, and on **401** clears auth + redirects to login, on **422** pushes field errors into the validation store. Set `config._silent = true` on a request to suppress its error toast.

Services live in `src/services/<domain>/*Service.ts` as classes whose constructor calls `useApiFantasy()`. The backend wraps every response as `ApiResponse<T>` (`{ code, data, ... }`); service methods check `response.data.code === 200`, return `response.data.data`, and otherwise `throw new AxiosError(...)`.

**Instantiation is deliberately split to avoid a circular-import crash** (router → service → `useApiFantasy` → imports router):
- Most services export an eager singleton (`export default new XService()`).
- Auth-critical ones use a lazy factory (e.g. `getLoginService()` in [LoginService.ts](src/services/login/LoginService.ts)) so `import.meta.env` and the router are ready first.
- The router **dynamically imports** `CatalogService` inside the guard rather than at the top level — see the comment in [src/router/index.ts](src/router/index.ts). Preserve these patterns when adding services touched during startup/navigation.

### Routing & the two gates

[src/router/index.ts](src/router/index.ts) uses lazy-loaded route components and a single `beforeEach` guard that enforces two things:
1. **Auth gate** — routes with `meta.requiresAuth` redirect unauthenticated users to `login` (with a `redirect` query). Auth state comes from `useAuthStore().isAuthenticated()`, which validates the token against the API with a 5-minute cache (see `LoginService`).
2. **League gate** — a football league must be selected to use the app. For everyone (anonymous included) the guard auto-selects the default league (the first the API returns, i.e. Liga MX) so nobody is forced through the selection screen. Routes in `LEAGUE_EXEMPT_ROUTES` skip this. Only if the default can't be resolved does it redirect to `footballLeagues`.

The guard also sets `document.title` / meta description from route `meta`.

### State (Pinia)

Stores in `src/store/<domain>/`. Persistence uses `pinia-plugin-persistedstate` with an explicit `pick` (e.g. auth persists only `token`, locale only `locale`). Stores frequently call other stores and services from within actions (e.g. `authStore.login` populates the user store and claims push tokens).

### i18n

vue-i18n in Composition mode (`legacy: false`), **default `es`, fallback `en`**. Translations are modular: one JSON per domain under `src/locales/{es,en}/<domain>.json`, aggregated into namespaces in [src/i18n/messages.ts](src/i18n/messages.ts) (key path is `<domain>.<...>`, e.g. `auth.login.title`). **When adding keys, add them to both `es` and `en`; a new domain file must also be imported and registered in `messages.ts`.** Use `t()` exported from `@/i18n` to translate outside component setup (interceptors, composables); `setI18nLocale()` is the single place that mutates the active locale. Legal pages are intentionally Spanish-only (Mexican LFPDPPP compliance).

### Real-time (Ably) & the draft

Realtime uses Ably ([src/broadcast/ably.ts](src/broadcast/ably.ts), `echo.ts`) wrapped by `useAblyClient`/`useAblyChannel`/`useAblyBroadcast` in `src/composables/broadcast/`. The **fantasy draft** is the main realtime feature: `useDraft` + `useDraftChannel` + `useDraftTimer` coordinate live turn changes, player picks, presence (who's online), and a per-turn countdown over an Ably channel per league.

### Push notifications & PWA

Firebase Cloud Messaging is configured in [src/firebase/config.ts](src/firebase/config.ts); `usePushNotifications` claims/unregisters FCM tokens on login/logout. The app is an installable PWA via `vite-plugin-pwa` (`registerType: 'prompt'`); `usePwaInstall`/`usePwaUpdate` drive the install and update prompts.

**Fantasy push switches (2026-10-19, not deployed):** Settings has a card, [`FantasyPushPreferences.vue`](src/components/user/settings/FantasyPushPreferences.vue), with one switch per kind of alert that goes to whoever *owns* a player (a starter's goals/cards, a starter's injury or suspension, the round-deadline reminder). It reads `GET user/notification/fantasy` through `fantasyPushPreferenceService` and draws whatever list comes back: **`name` and `description` arrive already translated from the API**, so a new type on the backend shows up without touching the component (only its icon falls back to a bell). Two things differ from `TeamNotificationsDrawer.vue`: the `PUT` is **partial** (`setPreference(type, enabled)` sends only that type; the per-team one replaces the whole set), so each switch saves on its own and only the one in flight is disabled; and the optimistic toggle reverts just that type on failure. Mirrored by the mobile apps (`FantasyPushPreferencesSection`). Verified with ESLint and `vite build` only; the endpoint has never been called.

### Ads (policy-sensitive)

Google AdSense config in [src/config/ads.ts](src/config/ads.ts). **Do not enable AdSense "Auto ads"** — only manual `<AdUnit>` components placed inside content-rich screens are allowed. A slot whose id still starts with `[` is intentionally disabled and renders nothing (safe to ship before real ids exist).

## Account deletion

Store-required: App Store Guideline 5.1.1 v and Google Play both demand in-app account deletion
for any app that allows sign-up. The row lives at the bottom of
[`UserSettingsComponent.vue`](src/components/user/settings/UserSettingsComponent.vue), separate
from logout in its own card — the two are both red and one is reversible, so keeping them apart
matters. [`DeleteAccountSheet.vue`](src/components/user/settings/DeleteAccountSheet.vue) is the
confirmation: **two locks that check different things** — the password field is required by the
API and proves *who* is asking; typing the confirm word (`user.settings.deleteAccount.confirmWord`,
localized: "BORRAR"/"DELETE") is client-only and proves *the warning was actually read*. Neither
substitutes for the other.

`UserService.deleteAccount()` calls `DELETE /api/user`. **Axios quirk to remember**: a DELETE's
body goes in the request config (`{ data: payload }`), not as a second positional argument like a
`post` — passing it positionally sends it as config instead of a body, and the API sees an empty
request. The payload only ever carries `current_password` here; the API also accepts an `id_token`
path for Google-only accounts with no password, which mobile uses (Sign in with Google returns a
token to resend) but the web login goes through redirect and never has one available.

The 422 for a wrong password bypasses the `ApiResponse` envelope (Laravel's raw
`{ message, errors }` shape) — see the `AxiosError` handling in the sheet's `catch` block, same
pattern as the rest of the app's validation-store handling.

After a successful delete there is no dedicated success screen: the sheet emits `deleted`,
`UserSettingsComponent` shows a toast, calls `authStore.logout()` to drop the now-revoked local
token (wrapped in `try`/`catch` — it can 401 and that must not block navigating away), and redirects
home.

## Temporada del jugador (cajón)

[`PlayerSeasonScoreDrawer.vue`](src/components/fantasy/score/PlayerSeasonScoreDrawer.vue) — la temporada fantasy
de un jugador con las reglas de la liga: cifras de cabecera, gráfica de puntos por jornada, de dónde salen los
puntos (por estadística) y el registro jornada a jornada. Endpoint `GET fantasy/leagues/statistics/{league}/player/{player}`
(`fantasyLeagueService.getPlayerSeasonScore`). **Su total es el mismo que el de la fila de Jugadores**: el API usa
la misma fuente (torneo en curso, o el anterior si aún no tiene puntos — `scope.is_fallback`, que el cajón avisa).

- Se abre tocando una fila de `SearchPlayerFantasy.vue` — y como ese componente también es el pool del draft,
  ahí también; **no** en el mock draft (`canOpenSeason`: sin liga no hay reglas). La fila de móvil es un botón
  hermano de las acciones, y en la tabla de escritorio la celda de acciones lleva `@click.stop`: fichar nunca abre
  el cajón. También desde el pie de `PlayerFantasyScoreDrawer.vue` ("Ver temporada completa"), que se cierra y
  abre el de temporada (lo lleva dentro).
- Recibe una `PlayerSeasonSeed` (`playerSeasonSeed.ts`), no ninguna de las tres formas de jugador: la fila de
  Jugadores la trae con sus total/promedio/partidos, así que el cajón abre ya con esas cifras.
- La aritmética de la gráfica vive en `playerSeasonChart.ts`, **espejo exacto de `PlayerSeasonChart` del móvil**
  (tope de eje "redondo", el eje incluye el promedio, mejor jornada solo si sumó). La gráfica es HTML/CSS, no
  chart.js: barras de 4px de extremo redondeado, una sola etiqueta directa (la mejor), promedio discontinuo; con
  el dedo se puede arrastrar para recorrer las jornadas.
- Verificado con ESLint, `vite build` y un arnés temporal con datos simulados (móvil y escritorio, claro/oscuro,
  carga/error/vacío/torneo anterior), ya borrado. **El endpoint nunca se ha llamado de verdad.**
- **Premium (2026-09-24)**: cabecera y las tres cifras (promedio, partidos, mejor jornada) son de todos; gráfica,
  desglose y registro son de Premium (`PREMIUM_FEATURES.fantasyPlayerSeason`). Quien recorta es el API: sin
  suscripción manda `rounds`/`stats` vacíos con `requires_premium`, y el cajón pinta
  [`PlayerSeasonLockedSections.vue`](src/components/fantasy/score/PlayerSeasonLockedSections.vue) — títulos nítidos,
  una silueta de **formas, no datos** (`playerSeasonTeaser.ts`, espejo de `PlayerSeasonTeaser` del móvil)
  difuminada, y la venta encima de la primera. Tocar cualquiera abre `openPremiumUpsell(fantasyPlayerSeason)`
  **encima** del cajón (z 200 sobre 120; el bloqueo de scroll ya se cuenta por capas), así que quien no compra
  vuelve al mismo jugador. "Sin puntos" se sigue decidiendo con `summary.rounds_played`: con candado `rounds`
  siempre llega vacío. El velo del modo oscuro va con `.dark .locked-veil` y no `:global(.dark)`, que en
  `scoped` se come el resto del selector. El beneficio está en las cuatro listas de Premium: hoja de venta
  (`premium.upsell.benefits.season`), landing `/premium/planes` (7.ª tarjeta, a lo ancho para cerrar la rejilla, y
  fila de la comparativa), `billing.subscription.features`, y los textos de `guides.json` (la landing de
  profantasy.mx no lista beneficios de Premium: solo dice "con Premium" junto a las ligas de Europa).

## Landing de descarga

Vive en su propio proyecto: el repo `profantasy` (Nuxt 3 + Tailwind, sitio estático), publicado en
**https://profantasy.mx/landingpage**, con su sistema visual (`DESIGN.md`, "Noche lima") y su contexto de producto.
Aquí solo queda la redirección:

- nginx (`config/nginx/nginx.conf`) responde `/landingpage` con **301** a profantasy.mx y conserva la query (UTM).
- El service worker no la intercepta (`navigateFallbackDenylist` en `vite.config.ts`): con la PWA instalada, sin
  eso contestaría el SPA desde caché, que ya no tiene esa ruta.
- No hay ruta en el router, ni prerender, ni entrada en el sitemap. El footer (`AppFooter.vue`, "Descarga la app")
  y el nav del HTML prerenderizado (`scripts/prerender.mjs`) enlazan a la URL nueva.

## Abrir la app desde un enlace (Universal Links / App Links)

Añadido 2026-10-12. El correo de invitación manda a `https://site.profantasy.mx/invitations/{token}`; para que en un
teléfono con la app instalada ese mismo enlace la abra, este dominio publica dos archivos de verificación, que Apple
y Google leen por su cuenta:

- `public/.well-known/apple-app-site-association` (JSON **sin extensión**): `LPMGZPFY25.org.profantasy.mobile.football-fantasy-mobile`
  (Team ID + bundle id de iOS, el mismo que `APPSTORE_BUNDLE_ID` del API) con `components: [{ "/": "/invitations/*" }]`.
- `public/.well-known/assetlinks.json`: paquete `org.profantasy.mobile` y dos huellas SHA-256 en
  `sha256_cert_fingerprints`. La **primera es la del certificado de firma de la app** de Play Console (Firma de apps →
  "Certificado de la clave de firma de la app"): con Play App Signing, Google vuelve a firmar lo que sube el equipo,
  así que es la que llevan las instalaciones desde la tienda y **la única que hace falta para ellas**. La segunda es la
  de la **clave de carga**, que solo cubre un build de release firmado en local. **Poner solo la de carga no verifica
  nada en Play, y falla sin ningún error**: el enlace sigue abriendo el navegador. Un build de depuración se firma con
  otra clave: para probar App Links con él hay que **añadir su huella** a la lista.

Se reclaman `/invitations/*`, desde 2026-10-13 `/join/*` y desde 2026-11-02 `/open/*` (abajo). El resto de rutas del
dominio siguen abriéndose en el navegador; ampliar es añadir un `components` aquí y un `pathPrefix` en el `AndroidManifest.xml` del móvil.

### El enlace personal de un amigo: `/open/invitations/{token}`

Añadido 2026-12-21. En `InviteMemberModal`, el admin elige a un amigo (`InviteFriendsSection`) o una invitación pendiente y
`InvitationLinkPanel` da WhatsApp, Copiar y la hoja del sistema. La `url` y el `text` los arma el API (`invitations/link`); aquí
sólo se juntan. **Sólo lo acepta la cuenta invitada**, a diferencia de `/join`, que sirve a cualquiera. `InvitationView` decide si es
de otra cuenta con `is_mine`, nunca comparando correos (en las de amigos llega enmascarado). El survivor invita desde
`SurvivorInviteCard`, y la quiniela enseña Invitar al admin aunque no haya `access_code`.

### El enlace de "Compartir invitación": `/join/{modo}/{código}`

Lo que comparten los botones de liga y quiniela (`buildJoinLink` en `src/utils/joinLink.ts`, usado por
`UserFantasyLeagueComponent`, `PoolComponent` y `PoolGroupComponent`) es `https://site.profantasy.mx/join/fantasy/BR5io`
(o `pool`/`survivor`), **el mismo enlace byte a byte que arman las apps** (`JoinLink.build` en el móvil). Antes eran
`/my/fantasy/leagues?join=`, `/pools?join=` y `/survivor?join=`: esas rutas siguen leyendo `?join=` y abriendo la hoja,
así que los enlaces viejos siguen sirviendo, pero no abren la app.

- **Con la app instalada** el sistema la abre directo (este archivo y el manifiesto reclaman `/join/*`) en el cajón de
  unirse con el código puesto. La web no se entera.
- **Sin la app, en un ordenador o en la PWA instalada**: el `beforeEnter` de la ruta `joinLink` redirige a la hoja de
  unirse de siempre (`webJoinLocation`), sin pintar nada; si no hay sesión, el login vuelve ahí.
- **Sin la app, en un teléfono**: `JoinLinkView.vue` manda **una vez** a la tienda (App Store o Google Play, en
  `src/config/appStores.ts`; `sessionStorage` evita el bucle al volver) y deja debajo el código con "Copiar", el botón de
  la tienda, "Ya tengo la app" y "Continuar en la web". "Ya tengo la app" es un `intent:` con el paquete en Android
  (casa con el filtro aunque la verificación falle, y sin la app sigue a Google Play) y `profantasy://join/…` en iOS
  (Safari no abre un Universal Link desde una página de su mismo dominio).
- A la tienda se manda con la ficha `https` y no con el `intent:`: Chrome puede bloquear un `intent:` sin toque, y si
  esta página se abrió casi siempre es porque la app no está.

### El botón de un correo que abre la app: `/open/{ruta}`

Añadido 2026-11-02 (sin desplegar). El «Anotar mis marcadores» del recordatorio de quiniela manda a
`https://site.profantasy.mx/open/pools/{uuid}?tab=predictions` (el API lo arma con `PushRoute::openInApp`). Detrás de
`/open` va **una ruta de esta misma web**, y `src/utils/openInApp.ts` solo acepta las que la app sabe abrir (`pools`,
`survivor`, `fantasy`, `my`): no es un redireccionador abierto.

- **Con la app** el sistema la abre directo en esa partida y pestaña (AASA `/open/*` y `pathPrefix /open/` del manifiesto).
- **Sin la app, en un ordenador o en la PWA**: el `beforeEnter` de la ruta `openInApp` sigue (con `replace`, query
  incluida) a la misma ruta de la web, que es lo que el correo abría antes.
- **Sin la app, en un teléfono**: `OpenInAppView.vue` manda **una vez** a la tienda, igual que `JoinLinkView`, y deja
  "Ya tengo la app" (`intent:` en Android, `profantasy://open/…` en iOS) y "Continuar en la web". Sin el código para copiar:
  aquí no hay código que pegar.
- Como la tienda no le pasa nada a la app, quien instala desde aquí tiene que volver a tocar el correo.

**Desplegar después de publicar las apps.** Una versión de iOS anterior a este cambio también recibe los enlaces `/join/`
en cuanto el AASA los reclama (el archivo es del servidor), no sabe abrirlos y se queda en el inicio. Detalle y estado de
verificación en el `CLAUDE.md` del móvil ("Abrir la app desde Compartir invitación").

**Qué se rompe en silencio**, y por eso el bloque `location ^~ /.well-known/` de nginx:

- Con el fallback SPA (`try_files … /index.html`) un archivo ausente se contesta con el HTML de la app y un **200**, y la
  verificación falla sin ningún error. Ahí un archivo que no existe es un 404.
- Apple y Google **no siguen redirecciones** en estos archivos, y el de iOS necesita `Content-Type: application/json`
  aunque no tenga extensión (`default_type`).
- El service worker no los intercepta (`navigateFallbackDenylist`), por si alguien los abre en un navegador con la PWA
  instalada.
- Vite 8 copia `public/.well-known/` a `dist/` (probado) y `scripts/prerender.mjs` solo añade archivos, no limpia.

**Not verified**: nginx no se ejecutó (la máquina no lo tenía), y nada de esto se ha desplegado. Después de desplegar:
`curl -sI https://site.profantasy.mx/.well-known/apple-app-site-association` (200, `application/json`, sin redirección),
`https://app-site-association.cdn-apple.com/a/v1/site.profantasy.mx` (lo que Apple tiene en caché; tarda en actualizarse) y
`https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://site.profantasy.mx&relation=delegate_permission/common.handle_all_urls`.
Si hay un CDN o proxy delante de nginx, comprobar que no sirve un desafío o un HTML distinto a esos dos lectores.

## Cambio de dominio: `fantasymx.cloud` → `site.profantasy.mx`

Desplegado el 2026-12-20, salvo la redirección del dominio anterior. Plan de los tres repos: `PLAN-cambio-dominio-profantasy.md` en la raíz del workspace.

- **El origen público está en cuatro sitios que cambian juntos**: `SITE_ORIGIN` (`src/router/index.ts`), `SITE`
  (`scripts/prerender.mjs`, que da también el sitemap), `index.html` y `public/robots.txt`.
- **`APP_LINK_HOST` sigue en `fantasymx.cloud` a propósito**: es el host de los `intent:` de "Ya tengo la app", y las apps de
  Android anteriores al cambio solo declaran ése. Las nuevas declaran los dos.
- **El dominio anterior redirige** (encendido el 2026-12-21, sin desplegar): `config/nginx/old-domain.conf` responde 301 a la misma
  ruta de `site.` y sigue contestando directo `.well-known`, `ads.txt` y `app-ads.txt`. Lo activa su `COPY` en el `Dockerfile`, y el
  `RUN nginx -t` de al lado hace fallar la build si alguna configuración está mal. Depende de que el proxy del VPS pase el `Host`
  original de cada dominio. Los navegadores guardan un 301: apagarlo no lo deshace para quien ya pasó por él.
- **Sin `public/sw-retire.js` la redirección no llega a quien ya visitó la web**: el service worker de la PWA contesta las
  navegaciones desde su caché. En el dominio anterior, `/sw.js` y `/firebase-messaging-sw.js` entregan ese archivo, que borra
  las cachés y se da de baja. Espera como cualquier versión nueva y lo aplica `usePwaAutoUpdate`, así que tampoco interrumpe un
  draft. **Probado** en Chrome sin ventana con dos servidores locales: la pestaña abierta se queda en la caché vieja, y al
  cambiar de pantalla pasa a la misma ruta del dominio nuevo. **No probado**: nginx de verdad (no está instalado aquí), Safari
  ni una PWA instalada.
- La sesión no pasa de un dominio al otro (`localStorage` es por origen): hay que volver a entrar, reinstalar la PWA y volver a
  dar permiso de avisos.

## Aviso de privacidad y términos

También viven en el repo `profantasy`: **https://profantasy.mx/privacidad** y **https://profantasy.mx/terminos**, una
sola versión para la web y las dos apps. Aquí solo quedan sus URLs, en `src/config/legal.ts` (`LEGAL_URLS`):

- nginx responde `/privacy` (la URL que declaran App Store Connect y Play Console) y `/terminos`/`/terms` con **301**
  hacia allá, y el service worker no las intercepta (`navigateFallbackDenylist`).
- No hay `PrivacyView` ni ruta `privacy`. Registro (casilla de términos y aviso), login, Ajustes, Acerca de, el footer
  y el HTML prerenderizado enlazan a `LEGAL_URLS`; los que están dentro de un formulario o de la app abren otra pestaña
  para no perder lo escrito.
- `/eliminar-cuenta` (`DeleteAccountView.vue`) sigue aquí porque es la URL que publica Google Play y lleva a Ajustes.
  No repite el nombre ni el domicilio del Responsable: cita el aviso. Su correo de contacto es el mismo que el del aviso
  (`admin@profantasy.mx`); si uno cambia, cambian los dos.
- Si cambia algo que el aviso describe (un SDK, un proveedor, un dato personal nuevo), el aviso se actualiza en
  `profantasy` en el mismo cambio.

## Environment variables

All client vars are prefixed `VITE_`. See `.env.example`:
- `VITE_API_BASE_URL` — backend API base (e.g. `http://localhost:8084/api/`).
- `VITE_ABLY_KEY`, `VITE_ABLY_CLUSTER` — Ably realtime. (Note: `src/broadcast/ably.ts` and `echo.ts` are unused legacy files; the live path is the `useAbly*` composables, which read `VITE_ABLY_KEY`.)
- `VITE_FIREBASE_*` (API key, auth domain, project id, storage bucket, messaging sender id, app id, VAPID key).
- `VITE_APP_TITLE`, `VITE_APP_NAME`, `VITE_APP_SHORT_NAME`.

## Deployment

Push to `main` triggers [.github/workflows/deploy.yml](.github/workflows/deploy.yml): it builds the multi-stage `Dockerfile` (`production` target = nginx serving `dist/`), pushes the image to Docker Hub, and deploys to the VPS (production: `site.profantasy.mx`; until the domain change ships, `fantasymx.cloud`). `VITE_*` values are passed as Docker **build args** — a new env var must be added to both the workflow and the `Dockerfile` `ARG`/`ENV` list to reach the production build. Active development happens on `develop`.
