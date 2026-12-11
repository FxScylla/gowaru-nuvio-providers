import { fetchJson, fetchText, setCurrentSignal } from './http.js';
import {
  resolveStream, withTimeout, safeFetch, USER_AGENT, isAborted,
  isBudgetExhausted, getScraperSettings, sanitizeSearchQuery,
} from '../utils/resolvers.js';
import { getTmdbTitles } from '../utils/metadata.js';
import { scoreMatch, getUrlOrigin, resolveSeasonEpisodeInputs } from '../utils/dle-extractor.js';
import {
  API, SITE, TIMEOUTS, MAX_STREAMS, TARGET_STREAMS, BUDGET_MS,
  PROVIDER_NAME, SCORES, DEAD_HOSTS, HOST_ORDER,
  LEGACY_CDN_HOST, CDN_HOST, MOVIEZ,
} from './config.js';

// ─── Settings ─────────────────────────────────────────────────────────────

function getPrefs() {
  let s = {};
  try { s = getScraperSettings() || {}; } catch (e) { s = {}; }
  let excludeHosts = [];
  if (typeof s.excludeHosts === 'string' && s.excludeHosts.trim()) {
    excludeHosts = s.excludeHosts.split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
  }
  return {
    language: (s.language === 'vf' || s.language === 'vostfr') ? s.language : 'all',
    excludeHosts,
  };
}

function filterByLanguagePref(streams, pref) {
  if (!pref || pref === 'all' || !Array.isArray(streams) || streams.length === 0) return streams;
  const isVOSTFR = (x) => `${x.language || ''} ${x.title || ''}`.toUpperCase().includes('VOSTFR');
  const wanted = pref === 'vf' ? ((x) => !isVOSTFR(x)) : isVOSTFR;
  const filtered = streams.filter(wanted);
  return filtered.length > 0 ? filtered : streams;
}

// ─── Langue / qualité ─────────────────────────────────────────────────────
// On propage TOUJOURS le brut VF/VOSTFR et on laisse expandStreamQualities +
// normalizeLanguageCode normaliser vers fr. Le tag reste visible dans title.

function detectLangRaw(apiLang, url, defaultLang, extraHaystack) {
  const raw = String(apiLang || '').toUpperCase();
  if (raw.includes('VOSTFR') || raw.includes('VOST')) return 'VOSTFR';
  if (raw === 'VF' || raw === 'VFF' || raw === 'VFQ' || raw === 'FR') return 'VF';
  const u = String(url || '');
  const extra = String(extraHaystack || '');
  const hay = extra ? `${u} ${extra}` : u;
  if (/\/VOSTFR\//i.test(hay) || /vostfr/i.test(hay)) return 'VOSTFR';
  if (/\/VF\//.test(hay) || /-vf\b/i.test(hay)) return 'VF';
  if (raw) return raw;
  return defaultLang || 'VF';
}

// Défaut de langue quand AUCUN signal explicite (ni language API, ni
// marqueur /VF/, -vf, vostfr dans l'URL/slug) : on se base sur la langue
// originale TMDB. Une émission ko/ja/en sans piste VF signalée est
// presque sûrement VOSTFR — l'ancien défaut aveugle 'VF' est conservé
// uniquement pour les contenus fr ou quand la metadata est indisponible.
function defaultLangForOriginal(origLang) {
  const o = String(origLang || '').trim().toLowerCase();
  if (!o) return 'VF';
  return o === 'fr' ? 'VF' : 'VOSTFR';
}

function hasExplicitLangSignal(apiLang, url, extraHaystack) {
  if (String(apiLang || '').trim()) return true;
  const hay = `${String(url || '')} ${String(extraHaystack || '')}`;
  return /\/VOSTFR\//i.test(hay) || /vostfr/i.test(hay) || /\/VF\//.test(hay) || /-vf\b/i.test(hay);
}

// Best-effort, jamais bloquant : réutilise les titres déjà en main (leur
// _metadata contient originalLanguage, coût nul), sinon 1 appel TMDB capé
// à 2 s (withTimeout actif sous Node ; sur QuickJS le deadline interne
// metadata + les timeouts natifs bornent). Échec/timeout → '' → défaut VF.
async function fetchOriginalLanguage(tmdbId, mediaType, cachedTitles, startTime) {
  try {
    const meta = cachedTitles && cachedTitles._metadata;
    if (meta && meta.originalLanguage) return String(meta.originalLanguage).trim().toLowerCase();
  } catch (e) {}
  try {
    if (startTime && (Date.now() - startTime) > (BUDGET_MS - 8000)) return '';
    const t = await withTimeout(getTmdbTitles(tmdbId, mediaType), 2000, 'webflix-origlang');
    const m = t && t._metadata;
    if (m && m.originalLanguage) return String(m.originalLanguage).trim().toLowerCase();
  } catch (e) {}
  return '';
}

function qualityFromApi(apiQuality, size) {
  const q = String(apiQuality || '').trim();
  if (q && !/^unknown$/i.test(q)) return q.toUpperCase();
  // Size-based : les MP4 FastFlux > 3 GB sont du 1080p typique, sinon HD→720p via expand
  const m = String(size || '').match(/([\d.,]+)\s*(TB|GB|MB|KB)/i);
  if (m) {
    const v = parseFloat(m[1].replace(',', '.'));
    const unit = m[2].toUpperCase();
    const gb = unit === 'TB' ? v * 1024 : unit === 'GB' ? v : unit === 'MB' ? v / 1024 : v / 1048576;
    if (gb >= 3) return '1080p';
  }
  return 'HD';
}

// Plus haute résolution annoncée par un manifeste HLS master.
function qualityFromManifest(body) {
  let best = 0;
  const re = /RESOLUTION=(\d+)x(\d+)/gi;
  let m;
  while ((m = re.exec(String(body || ''))) !== null) {
    const h = parseInt(m[2], 10);
    if (h > best) best = h;
  }
  return best > 0 ? `${best}p` : 'HD';
}

// ─── Fabrication des flux ──────────────────────────────────────────────────

function cdnHeaders() {
  return { Referer: `${SITE.BASE_URL}/`, Origin: SITE.BASE_URL, 'User-Agent': USER_AGENT };
}

function hlsHeaders() {
  return { Referer: `${MOVIEZ.ORIGIN}/`, Origin: MOVIEZ.ORIGIN, 'User-Agent': USER_AGENT };
}

function makeDirect(url, langRaw, size, apiQuality, label, defaultLang, extraHaystack) {
  const lang = detectLangRaw(langRaw, url, defaultLang, extraHaystack);
  return {
    name: PROVIDER_NAME,
    title: `[${lang}] Webflix FastFlux ${label}`,
    url,
    quality: qualityFromApi(apiQuality, size),
    language: lang,
    ...(size ? { size: String(size) } : {}),
    type: /\.m3u8([?#]|$)/i.test(url) ? 'hls' : 'mp4',
    isDirect: true,
    headers: cdnHeaders(),
  };
}

function makeHls(url, lang, quality, label) {
  return {
    name: PROVIDER_NAME,
    title: `[${lang}] Webflix ${label}`,
    url,
    quality: quality || 'HD',
    language: lang,
    type: 'hls',
    isDirect: true,
    headers: hlsHeaders(),
  };
}

function makeEmbed(url, langRaw, source, defaultLang, extraHaystack) {
  const lang = detectLangRaw(langRaw, url, defaultLang, extraHaystack);
  return {
    name: PROVIDER_NAME,
    title: `[${lang}] Webflix ${source}`,
    url,
    quality: 'HD',
    language: lang,
    headers: cdnHeaders(),
  };
}

// Fiches : l'ancien hôte CDN cdn.fastflux.xyz est mort, le même chemin vit
// sur le CDN actuel (vérifié 2026-12) → réécriture de l'hôte seule.
function reviveDirect(url) {
  if (!url || typeof url !== 'string') return null;
  if (!url.toLowerCase().includes(LEGACY_CDN_HOST)) return url;
  return url.replace(/^(https?:\/\/)[^/]+/i, `$1${CDN_HOST}`);
}

const isAnimeUrl = (url) => /\/animes\//i.test(String(url || ''));

// ─── Hosts : morts / exclus / ordre ────────────────────────────────────────

function isDeadHost(url) {
  const u = String(url || '').toLowerCase();
  return DEAD_HOSTS.some((h) => u.includes(h));
}

// Rang du lecteur dans HOST_ORDER ; hôte inconnu → tenté après les connus.
function hostRank(url) {
  const u = String(url || '').toLowerCase();
  const i = HOST_ORDER.findIndex((h) => u.includes(h));
  return i === -1 ? HOST_ORDER.length : i;
}

function isExcludedByUser(url, excludeHosts) {
  if (!excludeHosts || excludeHosts.length === 0) return false;
  const u = String(url || '').toLowerCase();
  return excludeHosts.some((h) => h && u.includes(h));
}

function embedPriority(a, b) {
  const dt = hostRank(a.url) - hostRank(b.url);
  if (dt !== 0) return dt;
  const la = String(a.language || '').toUpperCase();
  const lb = String(b.language || '').toUpperCase();
  const rank = (l) => (l === 'VOSTFR' ? 1 : 0);
  return rank(la) - rank(lb);
}

function isPlayableUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const u = url.toLowerCase();
  return /\.(mp4|m3u8|mkv|webm|mpd)(\?.*)?$/.test(u) || u.includes('/hls2/') || u.includes('/hls/');
}

// ─── Sondes avant retour ──────────────────────────────────────────────────
// L'API et les fiches annoncent des liens qui n'existent pas toujours
// (fichier parti du CDN, HLS 404, ancien hôte mort). Un flux certainement
// mort est écarté ; un échec technique (timeout, 403, anti-bot IP-dépendant)
// n'écarte rien : le flux peut très bien jouer sur le réseau de l'utilisateur.

async function probeDirect(url, headers, signal) {
  try {
    const res = await safeFetch(url, { method: 'HEAD', headers, timeout: TIMEOUTS.PROBE, signal });
    if (!res) return 'unknown';
    const status = Number(res.status) || 0;
    if (status === 404 || status === 410) return 'dead';
    return status >= 200 && status < 300 ? 'ok' : 'unknown';
  } catch (e) {
    return 'unknown';
  }
}

async function probeHls(url, headers, signal) {
  try {
    const res = await safeFetch(url, { headers, timeout: TIMEOUTS.PROBE, signal });
    if (!res) return { verdict: 'unknown', body: '' };
    const status = Number(res.status) || 0;
    if (status === 403 || status === 404 || status === 410) return { verdict: 'dead', body: '' };
    if (status < 200 || status >= 300) return { verdict: 'unknown', body: '' };
    let body = '';
    try { body = await res.text(); } catch (e) { return { verdict: 'unknown', body: '' }; }
    if (typeof body !== 'string' || !body) return { verdict: 'unknown', body: '' };
    if (body.includes('#EXTM3U')) return { verdict: 'ok', body };
    // Page HTML d'erreur servie en 200 (anti-hotlink, stub expiré) → mort
    if (/^\s*<(!doctype|html|head|body)/i.test(body)) return { verdict: 'dead', body };
    return { verdict: 'unknown', body };
  } catch (e) {
    return { verdict: 'unknown', body: '' };
  }
}

// ─── API : fastflux / discovery ───────────────────────────────────────────

export async function fetchFastfluxMovie(tmdbId) {
  const data = await fetchJson(API.FASTFLUX_MOVIE(tmdbId), { timeout: TIMEOUTS.FASTFLUX });
  if (!data || data.success !== true || data.available !== true) return null;
  const d = data.data;
  if (!d || !d.url || typeof d.url !== 'string') return null;
  return d;
}

export async function fetchFastfluxEpisode(tmdbId, season, episode) {
  const data = await fetchJson(API.FASTFLUX_EPISODE(tmdbId, season, episode), { timeout: TIMEOUTS.FASTFLUX });
  if (!data || data.success !== true || data.available !== true) return null;
  const d = data.data;
  if (!d || !d.url || typeof d.url !== 'string') return null;
  return d;
}

export async function fetchDiscovery(tmdbId) {
  const data = await fetchJson(API.DISCOVERY(tmdbId), { timeout: TIMEOUTS.DISCOVERY });
  if (!data || data.success !== true || !data.fastflux || typeof data.fastflux !== 'object') return null;
  return data.fastflux;
}

// Épisode : discovery d'abord (1 appel = tous les épisodes, clé exacte
// "{s}-{e}"), enrichi best-effort par l'API fastflux épisode (size/language),
// sinon API fastflux épisode seule.
async function fetchSeriesDirect(tmdbId, season, episode) {
  const s = Number(season) || 1;
  const e = Number(episode) || 1;
  try {
    const disc = await fetchDiscovery(tmdbId);
    if (disc) {
      const entry = disc[`${s}-${e}`];
      if (entry && entry.url && typeof entry.url === 'string') {
        let size = entry.size;
        let lang = entry.language;
        let quality = entry.quality;
        if (!size || !lang) {
          try {
            const ffEp = await fetchFastfluxEpisode(tmdbId, s, e);
            if (ffEp && ffEp.url) {
              size = size || ffEp.size;
              lang = lang || ffEp.language;
              quality = quality || ffEp.quality;
            }
          } catch (e2) {}
        }
        return { url: entry.url, size, language: lang, quality };
      }
      console.log(`[Webflix] Discovery: clé ${s}-${e} absente (${Object.keys(disc).length} entrée(s))`);
    }
  } catch (err) {
    console.log(`[Webflix] Discovery error: ${err?.message}`);
  }
  return fetchFastfluxEpisode(tmdbId, s, e);
}

// ─── Embeds nexus (lecteur public api.moviez.ac) ──────────────────────────
// Le site lit lui-même ses titres sans fichier FastFlux par cette voie :
//   GET /api/player-embed/nexus-path?kind=&tmdbId=&lang=[&season=&episode=]
//     → {url:"/api/v/n/<jeton>"} ; GET du chemin → 302 vers la page lecteur
//     api.moviez.ac, qui porte `window.P2.t` (jeton 15 min) ;
//   POST api.moviez.ac/api/v2/stream {t} → {hls, duration, expires}.
// VF et VOSTFR y sont des requêtes distinctes. Sans cookie ni captcha
// (vérifié 2026-12) ; indisponible côté amont → page 404 « pas encore
// disponible » → null.

// ─── Identité du contenu servi par nexus ───────────────────────────────────
// La voie nexus désigne un contenu par son id TMDB, jamais par un titre :
// pour un film absent de son catalogue, l'amont peut servir un AUTRE contenu
// du même numéro — constaté (diag 2026-12) sur 3 films de l'échantillon :
// l'épisode S1E1 d'une série de même id TMDB (ex. film 1736 « Shoppen » →
// « Les Sauvages S1E1 », 20 min au lieu de 91). La page lecteur porte le
// titre réel du contenu (« <Série> S<n>E<m> » pour une série, le titre du film
// sinon) et l'API sa durée : on les confronte à la demande.

const HTML_ENTITIES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
const EPISODE_MARKER = /\bS(\d{1,3})E(\d{1,4})\b/i;

function decodeEntities(text) {
  return String(text || '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (whole, ent) => {
    const e = ent.toLowerCase();
    if (e[0] === '#') {
      const cp = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(cp) && cp > 0 ? String.fromCodePoint(cp) : whole;
    }
    return Object.prototype.hasOwnProperty.call(HTML_ENTITIES, e) ? HTML_ENTITIES[e] : whole;
  });
}

function pageTitleOf(html) {
  const m = String(html || '').match(/<title>([\s\S]*?)<\/title>/i);
  return m ? decodeEntities(m[1]).replace(/\s+/g, ' ').trim() : '';
}

// Mots significatifs d'un titre (accents pliés, chiffres conservés — un numéro
// de suite distingue « Shrek » de « Shrek 2 »), bruit et mots de 1 lettre écartés.
function identityTokens(title) {
  const folded = String(title || '')
    .toLowerCase()
    .replace(/[àáâãäåèéêëìíîïòóôõöùúûüçñýÿœæß]/g, (c) => TITLE_FOLD[c] || c)
    .replace(/[^a-z0-9]+/g, ' ');
  const out = [];
  for (const w of folded.split(' ')) {
    if (w.length < 2 || SEARCH_NOISE.has(w) || out.includes(w)) continue;
    out.push(w);
  }
  return out;
}

const TITLE_FOLD = {
  à: 'a', á: 'a', â: 'a', ã: 'a', ä: 'a', å: 'a', è: 'e', é: 'e', ê: 'e', ë: 'e',
  ì: 'i', í: 'i', î: 'i', ï: 'i', ò: 'o', ó: 'o', ô: 'o', õ: 'o', ö: 'o',
  ù: 'u', ú: 'u', û: 'u', ü: 'u', ç: 'c', ñ: 'n', ý: 'y', ÿ: 'y', œ: 'oe', æ: 'ae', ß: 'ss',
};

// Part des mots du titre le plus long (titre servi vs un titre TMDB) qui sont
// communs ; null = rien de comparable (titre non latin, TMDB indisponible).
function titleCoverage(pageTitle, titles) {
  const page = identityTokens(pageTitle);
  if (page.length === 0 || !Array.isArray(titles) || titles.length === 0) return null;
  let best = 0;
  let compared = false;
  for (const t of titles) {
    const ref = identityTokens(t);
    if (ref.length === 0) continue;
    compared = true;
    let shared = 0;
    for (const w of page) if (ref.includes(w)) shared++;
    const c = shared / Math.max(page.length, ref.length);
    if (c > best) best = c;
  }
  return compared ? best : null;
}

// Titres + durée du film demandé : mêmes titres que la recherche de fiches
// (cache du run commun → aucune requête en plus quand les fiches suivent).
// Échec/timeout → null : les contrôles qui en dépendent sont sautés.
async function movieIdentity(ctx, startTime) {
  if (ctx.identity !== undefined) return ctx.identity;
  ctx.identity = null;
  try {
    if (isBudgetExhausted(startTime, BUDGET_MS)) return null;
    const t = await withTimeout(getTmdbTitles(ctx.tmdbId, 'movie'), 4000, 'webflix-identity');
    if (Array.isArray(t) && t.length > 0) {
      ctx.identity = { titles: t, runtime: Number((t._metadata && t._metadata.runtime) || 0) || 0 };
    }
  } catch (e) {}
  return ctx.identity;
}

// Écart de durée rédhibitoire pour un film : l'extrait, la bande-annonce ou
// l'épisode d'une série tiennent en général en moins d'un tiers du métrage.
// Cuts alternatifs (Amadeus 180 min pour 160 sur TMDB, mesuré) conservés :
// pas de borne haute.
function durationIsOff(durationSec, runtimeMin) {
  const rt = Number(runtimeMin);
  const d = Number(durationSec);
  if (!rt || !d) return false;
  return d < 60 * 0.35 * rt;
}

// Le titre de la page lecteur trahit un autre contenu que celui demandé.
async function nexusServesOther(ctx, hit, startTime) {
  const title = String(hit.pageTitle || '');
  const m = title.match(EPISODE_MARKER);
  if (m) {
    if (ctx.kind === 'movie') return `épisode servi pour un film (« ${title} »)`;
    if (Number(m[1]) !== ctx.season || Number(m[2]) !== ctx.episode) {
      return `autre épisode servi (« ${title} » au lieu de ${ctx.label})`;
    }
  }
  if (ctx.kind !== 'movie') return '';
