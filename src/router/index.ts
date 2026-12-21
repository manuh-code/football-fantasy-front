import { createRouter, createWebHistory, RouteRecordRaw, RouteLocationNormalized } from 'vue-router'
import { useAuthStore } from '@/store/auth/useAuthStore'
import { useFootballLeagueStore } from '@/store/football/league/useFootballLeagueStore'
import { detectMobilePlatform, isJoinMode, isStandaloneWebApp, webJoinLocation } from '@/utils/joinLink'
import { openableRoute } from '@/utils/openInApp'

// For anonymous visitors (and search/AdSense crawlers) we auto-select the first
// league returned by the API so public content is reachable without forcing the
// selection screen. Deduped across navigations; retries on a later attempt if it fails.
let defaultLeaguePromise: Promise<boolean> | null = null
async function ensureDefaultLeague(
  store: ReturnType<typeof useFootballLeagueStore>
): Promise<boolean> {
  if (store.existLeague()) return true
  if (!defaultLeaguePromise) {
    defaultLeaguePromise = (async () => {
      try {
        // Lazy import: importing CatalogService at the top level instantiates its
        // singleton (which calls useApiFantasy → imports the router) during module
        // evaluation, creating a startup-crashing circular dependency. Loading it
        // here defers instantiation until runtime, after everything is initialized.
        const { default: catalogService } = await import('@/services/catalog/CatalogService')
        const leagues = await catalogService.getFootballLeagues()
        if (Array.isArray(leagues) && leagues.length > 0) {
          store.setLeague(leagues[0])
          return true
        }
      } catch (e) {
        console.error('Failed to set a default league:', e)
      }
      defaultLeaguePromise = null
      return false
    })()
  }
  return defaultLeaguePromise
}

// Routes that do NOT require a selected football league. Everything else is
// gated: without a selected league the user is redirected to the league
// selection page and cannot leave it until one is chosen.
const LEAGUE_EXEMPT_ROUTES = new Set([
  'login',
  'register',
  'GoogleCallback',
  'FacebookCallback',
  'not-found',
  'footballLeagues',
  // Es la URL que Google Play publica en la ficha: tiene que abrirse sin
  // sesión y sin liga seleccionada, tal cual, o el revisor ve otra pantalla.
  'deleteAccount',
  'about',
  'guides',
  'guideDetail',
  // La landing de Premium es una página de captación: quien llega de una
  // búsqueda no puede toparse antes con el selector de liga.
  'premiumPlans',
  // La invitación llega por correo, muchas veces antes de tener cuenta: no
  // puede pasar por la selección de liga antes de dejarse ver.
  'invitation',
  // El enlace de "Compartir invitación" en un teléfono sin la app: manda a la
  // tienda, y esperar antes a la API de ligas solo retrasaría eso.
  'joinLink',
  // El botón de los correos que abren la app (`/open/…`) en un teléfono sin
  // ella: lo mismo, a la tienda sin esperar a la API de ligas.
  'openInApp',
  // El hub de juego (`/`, alias `/gaming`) es indexable y está prerenderizado:
  // no debe depender de que la API de ligas responda. La vista solo lista los
  // tres modos y navega a otras rutas — esas sí piden liga cuando toca.
  // Ver scripts/prerender.mjs.
  'home',
])

const routes: Array<RouteRecordRaw> = [
  {
    path: '/',
    // Hub de modos de juego: fantasy, quinielas y Survivor. La raíz es el
    // producto (jugar), no el consumo de datos — los datos de liga viven en
    // `leagueOverview`.
    //
    // `/gaming` se conserva como alias, no como redirección: era la URL del hub
    // y sigue indexada con su HTML prerenderizado (dist/gaming/index.html). Un
    // alias la mantiene sirviendo ese estático a los crawlers y montando el hub
    // cuando entra el JS, sin romper enlaces ni marcadores existentes.
    alias: '/gaming',
    name: 'home',
    component: () => import(/* webpackChunkName: "home" */ '@/views/HomeView.vue'),
    meta: {
      title: 'Pro Fantasy — Juega fantasy, quinielas y Survivor gratis',
      description: 'Juega gratis con tus amigos: fantasy con draft en vivo, quinielas de marcador exacto y Survivor por eliminación, en Liga MX, Premier League, LaLiga, Serie A y Bundesliga.',
      requiresAuth: false
    }
  },
  {
    path: '/liga',
    name: 'leagueOverview',
    // Posiciones, partidos, estadísticas, versus, TOTW y fichajes. Estuvo en `/`
    // hasta que la raíz pasó a ser el hub de juego; hereda tal cual las
    // metaetiquetas de aquella ruta para no perder el posicionamiento que ya
    // tenía en "posiciones y resultados en vivo".
    component: () => import(/* webpackChunkName: "league-overview" */ '@/views/football/LeagueOverviewView.vue'),
    meta: {
      title: 'Pro Fantasy — Posiciones, resultados y estadísticas en vivo',
      description: 'Sigue en vivo las posiciones, resultados y estadísticas de la Liga MX, Premier League, LaLiga, Serie A y Bundesliga, y juega fantasy, quinielas y Survivor gratis.',
      requiresAuth: false
    }
  },
  {
    path: '/about',
    name: 'about',
    // Route level code-splitting for better performance
    component: () => import(/* webpackChunkName: "about" */ '@/views/AboutView.vue'),
    meta: {
      title: 'Acerca de Pro Fantasy — Fantasy, quinielas y Survivor de 5 grandes ligas',
      description: 'Conoce Pro Fantasy: sigue en vivo la Liga MX, Premier League, LaLiga, Serie A y Bundesliga, arma tu fantasy con draft en tiempo real, crea quinielas y juega Survivor. Gratis.',
      requiresAuth: false
    }
  },
  {
    path: '/login',
    name: 'login',
    // Route level code-splitting for better performance
    component: () => import(/* webpackChunkName: "login" */ '@/views/login/LoginView.vue'),
    meta: {
      title: 'Sign In - Pro Fantasy',
      description: 'Sign in to your Pro Fantasy account',
      requiresAuth: false
    }
  },
  {
    path: '/auth/google/callback', // Debe coincidir con lo que pusiste en Google Cloud
    name: 'GoogleCallback',
    component: () => import('../views/login/SocialCallback.vue'),
    props: { provider: 'google' }
  },
  {
    // Debe coincidir con las "Valid OAuth Redirect URIs" de la app de Meta y
    // con FACEBOOK_REDIRECT_URI del API.
    path: '/auth/facebook/callback',
    name: 'FacebookCallback',
    component: () => import('../views/login/SocialCallback.vue'),
    props: { provider: 'facebook' }
  },
  {
    path: '/register',
    name: 'register',
    // Route level code-splitting for better performance
    component: () => import(/* webpackChunkName: "register" */ '@/views/user/store/UserStoreView.vue'),
    meta: {
      title: 'Create Account - Pro Fantasy',
      description: 'Create your Pro Fantasy account',
      requiresAuth: false
    }
  },
  {
    path: '/dashboard',
    name: 'dashboard',
    // Route level code-splitting for better performance
    component: () => import(/* webpackChunkName: "dashboard" */ '@/views/dashboard/DashboardView.vue'),
    meta: {
      title: 'Dashboard - Pro Fantasy',
      description: 'Pro Fantasy dashboard with your team overview and statistics',
      requiresAuth: true
    }
  },
  {
    path: '/profile',
    name: 'profile',
    // Route level code-splitting for better performance
    component: () => import(/* webpackChunkName: "profile" */ '@/views/user/ProfileView.vue'),
    meta: {
      title: 'Profile - Pro Fantasy',
      description: 'View and manage your Pro Fantasy profile information',
      requiresAuth: true
    }
  },
  {
    path: '/settings',
    name: 'userSettings',
    component: () => import(/* webpackChunkName: "user-settings" */ '@/views/user/settings/UserSettingsView.vue'),
    meta: {
      title: 'Settings - Pro Fantasy',
      description: 'Manage your account settings',
      requiresAuth: true
    }
  },
  {
    path: '/settings/system',
    name: 'system-settings',
    component: () => import(/* webpackChunkName: "system-settings" */ '@/views/user/settings/SystemSettingsView.vue'),
    meta: {
      title: 'System Settings - Pro Fantasy',
      description: 'Customize appearance and system preferences',
      requiresAuth: true
    }
  },
  {
    path: '/premium',
    name: 'subscription',
    component: () => import(/* webpackChunkName: "subscription" */ '@/views/user/billing/SubscriptionView.vue'),
    meta: {
      title: 'Premium - Pro Fantasy',
      description: 'Subscribe to Pro Fantasy Premium',
      requiresAuth: true
    }
  },
  {
    path: '/payment/methods',
    name: 'payment-methods',
    component: () => import(/* webpackChunkName: "payment-methods" */ '@/views/user/billing/PaymentMethodsView.vue'),
    meta: {
      title: 'Payment Methods - Pro Fantasy',
      description: 'Manage the cards saved in your Pro Fantasy account',
      requiresAuth: true
    }
  },
  {
    // Stripe's `return_url` after an off-site authentication step (3DS). It
    // registers the confirmed SetupIntent and bounces to the list.
    path: '/payment/methods/callback',
    name: 'payment-methods-callback',
    component: () => import(/* webpackChunkName: "payment-methods-callback" */ '@/views/user/billing/PaymentMethodCallbackView.vue'),
    meta: {
      title: 'Payment Methods - Pro Fantasy',
      description: 'Confirming your payment method',
      requiresAuth: true
    }
  },
  {
    path: '/change/password',
    name: 'change-password',
    // Route level code-splitting for better performance
    component: () => import(/* webpackChunkName: "change-password" */ '@/views/user/password/ChangePasswordView.vue'),
    meta: {
      title: 'Change Password - Pro Fantasy',
      description: 'Update your account password',
      requiresAuth: true
    }
  },
  {
    path: '/favorite/football/team',
    name: 'favorite-football-team',
    // Route level code-splitting for better performance
    component: () => import(/* webpackChunkName: "favorite-team" */ '@/views/user/favoriteTeam/FavoriteTeamView.vue'),
    meta: {
      title: 'Favorite Football Team - Pro Fantasy',
      description: 'Select your favorite football team',
      requiresAuth: true
    }
  },
  {
    path: '/avisos',
    name: 'notices',
    component: () => import(/* webpackChunkName: "notices" */ '@/views/notice/NoticesView.vue'),
    meta: {
      title: 'Avisos - Pro Fantasy',
      description: 'Invitaciones y novedades de tus ligas y quinielas',
      requiresAuth: true
    }
  },
  {
    // Destino del enlace del correo de invitación. Pública: quien la abre puede
    // no tener cuenta todavía — la pantalla lo manda a registrarse y vuelve.
    path: '/invitations/:token',
    name: 'invitation',
    component: () => import(/* webpackChunkName: "invitation" */ '@/views/invitation/InvitationView.vue'),
    meta: {
      title: 'Invitación - Pro Fantasy',
      description: 'Acepta tu invitación a una liga fantasy o quiniela',
      requiresAuth: false
    }
  },
  {
    // El enlace de "Compartir invitación" (`src/utils/joinLink.ts`). Con la app
    // instalada esta ruta no llega a abrirse: la reclaman los Universal Links /
    // App Links y el sistema abre la app. Si llega aquí:
    // - en un ordenador, o en la web instalada como PWA, sigue a la hoja de
    //   unirse de esta web (las rutas `?join=` de siempre), sin pintar nada;
    // - en un teléfono, `JoinLinkView` manda a la tienda.
    path: '/join/:mode/:code',
    name: 'joinLink',
    component: () => import(/* webpackChunkName: "invitation" */ '@/views/invitation/JoinLinkView.vue'),
    beforeEnter: (to) => {
      const mode = String(to.params.mode ?? '').toLowerCase()
      const code = String(to.params.code ?? '').trim()
      if (!isJoinMode(mode) || !code) return { name: 'home' }
      if (!detectMobilePlatform() || isStandaloneWebApp()) return webJoinLocation(mode, code)
      return true
    },
    meta: {
      title: 'Invitación - Pro Fantasy',
      description: 'Únete a una liga fantasy, quiniela o survivor de Pro Fantasy',
      requiresAuth: false
    }
  },
  {
    // El botón de los correos que tienen que abrir la app, p. ej. «Anotar mis
    // marcadores» del recordatorio de quiniela (`src/utils/openInApp.ts`):
    // `/open/pools/{uuid}?tab=predictions`. Igual que `/join/`: con la app
    // instalada esta ruta no llega a abrirse, la reclaman los Universal Links /
    // App Links. Si llega aquí:
    // - en un ordenador, o en la web instalada como PWA, sigue a la misma ruta de
    //   esta web (lo que el correo abría antes), sin pintar nada;
    // - en un teléfono, `OpenInAppView` manda a la tienda.
    path: '/open/:rest(.*)',
    name: 'openInApp',
    component: () => import(/* webpackChunkName: "invitation" */ '@/views/invitation/OpenInAppView.vue'),
    beforeEnter: (to) => {
      const route = openableRoute(String(to.params.rest ?? ''))
      if (!route) return { name: 'home' }
      if (!detectMobilePlatform() || isStandaloneWebApp()) {
        return { path: route, query: to.query, hash: to.hash, replace: true }
      }
      return true
    },
    meta: {
      title: 'Abrir en la app - Pro Fantasy',
      description: 'Abre tu quiniela, liga o survivor en la app de Pro Fantasy',
      requiresAuth: false
    }
  },
  {
    path: '/my/fantasy/leagues',
    name: 'userFantasyLeague',
    // Route level code-splitting for better performance
    component: () => import(/* webpackChunkName: "user-fantasy-leagues" */ '@/views/user/fantasy/UserFantasyLeagueView.vue'),
    meta: {
      title: 'My Fantasy Leagues - Pro Fantasy',
      description: 'View and manage your fantasy football leagues',
      requiresAuth: true
    }
  },
  {
    path: '/fantasy/league/:uuid',
    name: 'fantasyLeagueDetail',
    // Route level code-splitting for better performance
    component: () => import(/* webpackChunkName: "fantasy-league-detail" */ '@/views/fantasy/FantasyLeagueDetailView.vue'),
    meta: {
      title: 'Fantasy League Details - Pro Fantasy',
      description: 'View detailed information about a fantasy football league',
      requiresAuth: true
    }
  },
  {
    // The trades tab lives in fantasyLeagueDetail behind a ?tab= query param,
    // but the backend's push-notification deep link points at this path
    // segment (see SendTradeNotificationJob) — redirect it to the real route.
    path: '/fantasy/league/:uuid/trades',
    redirect: (to) => ({ name: 'fantasyLeagueDetail', params: { uuid: to.params.uuid }, query: { tab: 'trades' } }),
  },
  {
    path: '/fantasy/league/:uuid/team/create',
    name: 'fantasyTeamCreate',
    component: () => import(/* webpackChunkName: "fantasy-team-create" */ '@/views/fantasy/FantasyTeamUserView.vue'),
    meta: {
      title: 'Create Team - Pro Fantasy',
      description: 'Create your fantasy team with a custom shield',
      requiresAuth: true
    }
  },
  {
    path: '/fantasy/league/:uuid/draft',
    name: 'playersToDraft',
    // Route level code-splitting for better performance
    component: () => import(/* webpackChunkName: "players-to-draft" */ '@/views/user/fantasy/PlayersToDraftView.vue'),
    meta: {
      title: 'Draft Players - Pro Fantasy',
      description: 'Select players to build your fantasy team',
      requiresAuth: true
    }
  },
  {
    path: '/fantasy/mock-draft',
    name: 'mockDraftSetup',
    component: () => import(/* webpackChunkName: "mock-draft-setup" */ '@/views/user/fantasy/MockDraftSetupView.vue'),
    meta: {
      title: 'Mock Draft - Pro Fantasy',
      description: 'Ensaya tu draft fantasy contra bots: prueba estrategias, descubre el valor de cada jugador y ve qué se queda disponible en cada ronda.',
      requiresAuth: true
    }
  },
  {
    path: '/fantasy/mock-draft/:uuid',
    name: 'mockDraftRoom',
    component: () => import(/* webpackChunkName: "mock-draft-room" */ '@/views/user/fantasy/MockDraftRoomView.vue'),
    meta: {
      title: 'Mock Draft - Pro Fantasy',
      description: 'Sala de mock draft: practica tus selecciones contra equipos automáticos.',
      requiresAuth: true
    }
  },
  {
    path: '/fantasy/league/:uuid/search-players',
    name: 'searchPlayerFantasy',
    component: () => import(/* webpackChunkName: "search-player-fantasy" */ '@/views/user/fantasy/SearchPlayerFantasyView.vue'),
    meta: {
      title: 'Search Players - Pro Fantasy',
      description: 'Search and add players to your fantasy team',
      requiresAuth: true
    }
  },
  {
    path: '/leagues',
    name: 'footballLeagues',
    // Route level code-splitting for better performance
    component: () => import(/* webpackChunkName: "football-leagues" */ '@/views/football/leagues/FootballLeagueSelectionView.vue'),
    meta: {
      title: 'Select League - Pro Fantasy',
      description: 'Select the football league you want to follow',
      requiresAuth: false
    }
  },
  {
    path: '/pools',
    name: 'pools',
    // Route level code-splitting for better performance
    component: () => import(/* webpackChunkName: "pools" */ '@/views/pool/PoolView.vue'),
    meta: {
      title: 'Pools - Pro Fantasy',
      description: 'View the pools you are participating in',
      requiresAuth: true
    }
  },
  {
    path: '/pools/:uuid',
    name: 'poolGroup',
    // Route level code-splitting for better performance
    component: () => import(/* webpackChunkName: "pool-group" */ '@/views/pool/PoolGroupView.vue'),
    meta: {
      title: 'Pool Group - Pro Fantasy',
      description: 'View your pool group details, predictions and standings',
      requiresAuth: true
    }
  },
  {
    path: '/survivor',
    name: 'survivor',
    // Route level code-splitting for better performance
    component: () => import(/* webpackChunkName: "survivor" */ '@/views/survivor/SurvivorView.vue'),
    meta: {
      title: 'Survivor - Pro Fantasy',
      description: 'View the Survivor games you are participating in',
      requiresAuth: true
    }
  },
  {
    path: '/survivor/:uuid',
    name: 'survivorDetail',
    // Route level code-splitting for better performance
    component: () => import(/* webpackChunkName: "survivor-detail" */ '@/views/survivor/SurvivorDetailView.vue'),
    meta: {
      title: 'Survivor - Pro Fantasy',
      description: 'View your Survivor picks round by round',
      requiresAuth: true
    }
  },
  {
    path: '/football/player/statistics',
    name: 'footballPlayerStatistics',
    // Route level code-splitting for better performance
    component: () => import(/* webpackChunkName: "football-player-statistics" */ '@/views/football/player/FootballPlayerStatisticsView.vue'),
    meta: {
      title: 'Football Player Statistics - Pro Fantasy',
      description: 'View detailed statistics for football players',
      // Fantasy-league-scoped tool (needs a fantasyLeagueUuid); not public content.
      requiresAuth: true
    }
  },
  {
    // URL declarada en Google Play Console (Política de Datos del Usuario): la
    // tienda exige un enlace público —sin sesión— donde pedir el borrado de la
    // cuenta. El borrado real sigue estando en Ajustes; esta página es la
    // puerta para quien ya no puede entrar. El alias en inglés existe porque es
    // la forma en que la piden y enlazan otras tiendas y buscadores.
    path: '/eliminar-cuenta',
    alias: '/delete-account',
    name: 'deleteAccount',
    component: () => import(/* webpackChunkName: "delete-account" */ '@/views/legal/DeleteAccountView.vue'),
    meta: {
      title: 'Borrar tu cuenta - Pro Fantasy',
      description: 'Cómo solicitar el borrado de tu cuenta de Pro Fantasy y de los datos asociados: qué se elimina, qué se conserva y en qué plazos.',
      requiresAuth: false
    }
  },
  {
    path: '/premium/planes',
    name: 'premiumPlans',
    // Landing pública de Premium. Aparte de `/premium` (name: subscription), que
    // es la pantalla de gestión y exige sesión: esta tiene que poder verse desde
    // Google, sin cuenta y sin liga seleccionada.
    component: () => import(/* webpackChunkName: "premium-plans" */ '@/views/premium/PremiumPlansView.vue'),
    meta: {
      title: 'Premium — Fantasy y quinielas de Premier, LaLiga, Serie A y Bundesliga | Pro Fantasy',
      description: 'Con Premium juegas fantasy, quinielas y Survivor en la Premier League, LaLiga, la Serie A y la Bundesliga, pones tus propias reglas e invitas a tus amigos aunque ellos no paguen. La Liga MX sigue gratis.',
      requiresAuth: false
    }
  },
  {
    path: '/guias',
    name: 'guides',
    // Public content hub: original guides that explain how to play each mode.
    component: () => import(/* webpackChunkName: "guides" */ '@/views/guides/GuidesView.vue'),
    meta: {
      title: 'Guías y reglas — Pro Fantasy',
      description: 'Aprende a jugar Pro Fantasy: fantasy con draft en vivo, quinielas de marcador exacto, Survivor con vidas y el sistema de puntos. Paso a paso y gratis.',
      requiresAuth: false
    }
  },
  {
    path: '/guias/:slug',
    name: 'guideDetail',
    // Individual guide. Title/description are refined per-slug inside the view.
    component: () => import(/* webpackChunkName: "guide-detail" */ '@/views/guides/GuideDetailView.vue'),
    meta: {
      title: 'Guía — Pro Fantasy',
      description: 'Guía de Pro Fantasy: aprende a jugar y a competir con tus amigos.',
      requiresAuth: false
    }
  },
  // Catch-all route for 404 pages
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import(/* webpackChunkName: "not-found" */ '@/views/NotFoundView.vue'),
    meta: {
      title: 'Página no encontrada — Pro Fantasy',
      description: 'La página que buscas no existe o cambió de dirección. Vuelve al inicio de Pro Fantasy o consulta las guías.'
    }
  }
]

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL || '/'),
  routes,
  // Smooth scrolling behavior
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) {
      return savedPosition
    } else if (to.hash) {
      return {
        el: to.hash,
        behavior: 'smooth'
      }
    } else {
      return { top: 0 }
    }
  }
})

// Global navigation guards
// Routes whose guard logic actually reads the auth state. For every other
// (public) route we skip token validation entirely, so browsing public content
// never hits the API to validate a token — and can't be bounced to login when a
// stale token fails validation.
const AUTH_STATE_ROUTES = new Set(['login', 'register'])

/** Origen público del sitio; las URLs de canonical y og:url deben ser absolutas. */
const SITE_ORIGIN = 'https://site.profantasy.mx'

/**
 * Sincroniza title, description, canonical y Open Graph con la ruta activa.
 *
 * index.html trae estos tags con los valores de la home; sin esto, navegar por
 * la SPA dejaba `canonical` y `og:*` congelados en la home para todas las
 * rutas, y cualquier URL con parámetros (?utm_source=, ?ref=) podía indexarse
 * como página distinta. Las páginas prerenderizadas ya vienen con los suyos
 * desde scripts/prerender.mjs; esto cubre la navegación en cliente.
 */
function updateSeoTags(to: RouteLocationNormalized) {
  const title = to.meta?.title as string | undefined
  const description = to.meta?.description as string | undefined
  // `to.path`, no `fullPath`: la canónica nunca debe arrastrar query params.
  const url = `${SITE_ORIGIN}${to.path}`

  if (title) {
    document.title = title
    setMeta('property', 'og:title', title)
  }

  if (description) {
    setMeta('name', 'description', description)
    setMeta('property', 'og:description', description)
  }

  setMeta('property', 'og:url', url)

  const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (canonical) canonical.href = url
}

/** Actualiza un <meta> existente; no crea tags que index.html no declare. */
function setMeta(attr: 'name' | 'property', key: string, content: string) {
  document.querySelector(`meta[${attr}="${key}"]`)?.setAttribute('content', content)
}

router.beforeEach(async (to, from, next) => {
  const authStore = useAuthStore();
  const needAuth = to.meta.requiresAuth;
  const isAuthenticated =
    needAuth || AUTH_STATE_ROUTES.has(to.name as string)
      ? await authStore.isAuthenticated()
      : false;

  updateSeoTags(to)

  // Check authentication for protected routes
  if (needAuth && !isAuthenticated) {
    return next({
      name: "login",
      query: { redirect: to.fullPath },
    });
  }

  // `userStore.userData` is persisted separately from the auth token and is
  // only ever populated by login()/loginWithGoogle()/loginWithFacebook() — nothing re-fetches it
  // on a resumed session. If it's ever missing while the token is valid (e.g.
  // a partial localStorage write survives on an iOS PWA that gets killed
  // mid-write while backgrounded), every feature that derives the current
  // user's uuid from it — like the fantasy trade drawer's own-roster fetch —
  // silently operates on a null/stale uuid with no visible error. Self-heal it
  // here so a valid session always has its user data before proceeding.
  if (needAuth && isAuthenticated) {
    // Lazy import: useUserStore → UserService's eager `export default
    // getUserService()` calls useApiFantasy() → imports the router at module
    // evaluation time, the same startup-crashing circular dependency
    // CatalogService works around above. Deferring the import until the
    // guard actually runs (well after boot) avoids it.
    const { useUserStore } = await import('@/store/user/useUserStore')
    const userStore = useUserStore();
    if (!userStore.getUserData) {
      try {
        await userStore.setUserDataFromApi();
      } catch {
        // Don't block navigation over this — worst case, uuid-dependent
        // features degrade until the next successful fetch.
      }
    }
  }

  // An already-authenticated user hitting login/register is sent into the app.
  // Honor an explicit ?redirect= target; otherwise land on the game hub at `/`
  // (matches the post-login flows in LoginComponent / SocialCallback). The old
  // /dashboard route is deprecated and must not be used here.
  if ((to.name === 'login' || to.name === 'register') && isAuthenticated) {
    const redirect = to.query.redirect as string | undefined;
    return next(redirect && redirect.startsWith('/') ? redirect : { name: "home" });
  }

  // League gate: a football league must be selected to use the app. Without one,
  // we auto-select the default league (the first the API returns — Liga MX) for
  // everyone (anonymous and authenticated alike) so nobody is forced through the
  // selection screen; they can still change it later from the league selector.
  // Only if the default can't be resolved do we fall back to the selection page.
  const footballLeagueStore = useFootballLeagueStore();
  if (!footballLeagueStore.existLeague() && !LEAGUE_EXEMPT_ROUTES.has(to.name as string)) {
    if (await ensureDefaultLeague(footballLeagueStore)) {
      return next();
    }
    return next({ name: "footballLeagues", query: { redirect: to.fullPath } });
  }

  // Continue to the requested route
  next();
})

// Resiliencia ante chunks purgados: si el import dinámico de una ruta falla porque
// su chunk ya no existe (un deploy nuevo mientras la pestaña seguía abierta),
// recargamos UNA sola vez para traer el index.html + assets nuevos. El flag en
// sessionStorage evita un bucle de recargas si el fallo persiste por otra causa.
const CHUNK_RELOAD_KEY = 'pwa-chunk-reloaded'
function reloadOnceForChunkError(message: string | undefined): void {
  const isChunkError =
    !!message &&
    /dynamically imported module|Importing a module script failed|Failed to fetch/i.test(message)
  if (isChunkError && !sessionStorage.getItem(CHUNK_RELOAD_KEY)) {
    sessionStorage.setItem(CHUNK_RELOAD_KEY, '1')
    window.location.reload()
  }
}
router.onError((error) => reloadOnceForChunkError(error?.message))
// Vite emite este evento cuando falla la precarga de un módulo dinámico.
window.addEventListener('vite:preloadError', (event) => {
  reloadOnceForChunkError((event as unknown as { payload?: Error }).payload?.message)
})

// Scroll to top on every navigation
router.afterEach((to, from) => {
  // Una navegación completada implica que los chunks cargaron bien: limpiamos el
  // guard para que un fallo futuro pueda volver a recargar una vez.
  sessionStorage.removeItem(CHUNK_RELOAD_KEY)
  // Skip if navigating to same route (e.g. query changes)
  if (to.path === from.path) return;
  window.scrollTo({ top: 0, left: 0 });
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
})

export default router