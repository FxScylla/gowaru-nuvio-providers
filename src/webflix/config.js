export const PROVIDER_NAME = 'Webflix';

// Domaine officiel (propriété canonique en .life ; .art/.bio/.surf servent le
// même backend). Il fixe les en-têtes Origin/Referer des appels API ET le
// Referer qu'exige le CDN FastFlux (anti-hotlink vérifié 2026-12 : sans
// `https://webflix.life/` exact → page HTML / 403).
export const SITE = {
  BASE_URL: 'https://webflix.life',
  DOMAIN: 'webflix.life',
};

export const API = {
  FASTFLUX_MOVIE: (tmdbId) =>
    `${SITE.BASE_URL}/api/fastflux?type=movie&tmdb_id=${encodeURIComponent(tmdbId)}`,
  FASTFLUX_EPISODE: (tmdbId, season, episode) =>
    `${SITE.BASE_URL}/api/fastflux?type=episode&tmdb_id=${encodeURIComponent(tmdbId)}&season=${Number(season) || 1}&episode=${Number(episode) || 1}`,
  DISCOVERY: (tmdbId) =>
    `${SITE.BASE_URL}/api/series-season-discovery?tmdb_id=${encodeURIComponent(tmdbId)}`,
  SEARCH: (query) =>
    `${SITE.BASE_URL}/api/search?q=${encodeURIComponent(query)}&page=1&limit=5`,
  MOVIE_BY_SLUG: (slug) =>
    `${SITE.BASE_URL}/api/movies?slug=${encodeURIComponent(slug)}`,
  SERIES_BY_SLUG: (slug) =>
    `${SITE.BASE_URL}/api/series?slug=${encodeURIComponent(slug)}`,
  // Embed "nexus" : voie publique par laquelle le site lit lui-même les
  // titres sans fichier FastFlux (discovery `embed`, sources "tmdb").
  NEXUS_PATH: (kind, tmdbId, lang, season, episode) => {
    const q = `kind=${kind}&tmdbId=${encodeURIComponent(tmdbId)}&lang=${lang}`;
    if (kind !== 'serie') return `${SITE.BASE_URL}/api/player-embed/nexus-path?${q}`;
    return `${SITE.BASE_URL}/api/player-embed/nexus-path?${q}&season=${Number(season) || 1}&episode=${Number(episode) || 1}`;
  },
};

// Lecteur public de l'embed nexus : chemin masqué `/api/v/n/<jeton>` → 302 vers
// une page api.moviez.ac portant `window.P2.t` (jeton 15 min) → POST /api/v2/stream
// {t} → {hls, duration}. Sans cookie ni captcha (vérifié 2026-12).
export const MOVIEZ = {
  ORIGIN: 'https://api.moviez.ac',
  STREAM: 'https://api.moviez.ac/api/v2/stream',
};

export const TIMEOUTS = {
  SEARCH: 10000,
  FASTFLUX: 10000,
  DISCOVERY: 12000,
  FICHE: 10000,
  EMBED: 10000,
  RESOLVE: 8000,
  PROBE: 6000,
  PROVIDER: 45000,
};

export const MAX_STREAMS = 6;
export const TARGET_STREAMS = 4;
export const BUDGET_MS = 40000;

// CDN FastFlux actuel : les MP4 de l'API atterrissent ici (miroirs d'un même
// stockage). Les fiches exposent encore l'ancien hôte cdn.fastflux.xyz, mort
// (TLS EOF, vérifié 2026-12) → même chemin rejoué sur le CDN actuel
// (reviveDirect dans extractor.js), puis sonde HEAD avant retour.
export const CDN_HOST = 'pro1.goliath.website';
export const LEGACY_CDN_HOST = 'cdn.fastflux.xyz';

// Exclus sans tentative (vérifié 2026-12) :
//   kakaflix.lol  : résolution qui pend 20 s puis échoue
//   dsvplay.com   : domaine en SERVFAIL (plus de DNS)
//   frembed.best  : domaine en NXDOMAIN (frembed.cyou ne sert plus de lecteur)
//   dood / streamtape : exclusions historiques du provider (non retestées)
export const DEAD_HOSTS = ['kakaflix', 'dood', 'streamtape', 'dsvplay', 'frembed'];

// Ordre de tentative des lecteurs des fiches (le premier est le seul qui
// résolu de façon fiable en 2026-12 : uqload → HLS). multiup et vidzy
// échouent aujourd'hui : tentés seulement si rien n'a marché avant eux.
export const HOST_ORDER = ['uqload', 'multiup', 'vidzy'];

export const SCORES = {
  MIN_MATCH: 30,
  EXACT_MATCH: 150,
  STRONG_MATCH: 100,
};
