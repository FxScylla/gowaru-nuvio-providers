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
  const identity = await movieIdentity(ctx, startTime);
  if (identity) {
    if (durationIsOff(hit.duration, identity.runtime)) {
      return `durée ${Math.round(hit.duration / 60)} min pour un film de ${identity.runtime} min`;
    }
    const coverage = titleCoverage(title, identity.titles);
    if (coverage !== null && coverage < 0.5) return `titre servi « ${title} » inconnu des titres TMDB`;
  }
  return '';
}

async function nexusHls(kind, tmdbId, lang, season, episode, signal) {
  const path = await fetchJson(API.NEXUS_PATH(kind, tmdbId, lang, season, episode), { timeout: TIMEOUTS.EMBED, signal });
  if (!path || typeof path.url !== 'string' || !path.url.startsWith('/api/')) return null;
  const html = await fetchText(`${SITE.BASE_URL}${path.url}`, { timeout: TIMEOUTS.EMBED, signal });
  if (!html) return null;
  const m = html.match(/window\.P2\s*=\s*(\{[\s\S]*?\})\s*;/);
  if (!m) return null;
  let token = '';
  try { token = String((JSON.parse(m[1]) || {}).t || ''); } catch (e) { return null; }
  if (token.length < 20) return null;
  let res = null;
  try {
    res = await safeFetch(MOVIEZ.STREAM, {
      method: 'POST',
      body: JSON.stringify({ t: token }),
      timeout: TIMEOUTS.EMBED,
      signal,
      headers: {
        ...hlsHeaders(),
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
    });
  } catch (e) {
    return null;
  }
  if (!res || !res.ok) return null;
  let data = null;
  try { data = await res.json(); } catch (e) { return null; }
  const hls = data && data.hls;
  if (typeof hls !== 'string' || !/^https?:\/\/[^\s"']+\.m3u8/i.test(hls)) return null;
  return { url: hls, duration: Number(data.duration) || 0, pageTitle: pageTitleOf(html) };
}

// Résout, identifie et sonde une liste de langues ['vf'|'vostfr'] ; `firstOnly`
// arrête à la première langue disponible (préférence VOSTFR : le VF n'est qu'un
// repli).
async function nexusEmbeds(ctx, langs, firstOnly, signal, startTime) {
  const out = [];
  for (const lang of langs) {
    if (out.length >= TARGET_STREAMS || isAborted(signal) || isBudgetExhausted(startTime, BUDGET_MS)) break;
    if (firstOnly && out.length > 0) break;
    const tag = lang === 'vostfr' ? 'VOSTFR' : 'VF';
    const hit = await nexusHls(ctx.kind, ctx.tmdbId, lang, ctx.season, ctx.episode, signal);
    if (!hit) {
      console.log(`[Webflix] Nexus ${tag} ${ctx.label}: indisponible`);
      continue;
    }
    const why = await nexusServesOther(ctx, hit, startTime);
    if (why) {
      console.log(`[Webflix] Nexus ${tag} ${ctx.label}: écarté, ${why}`);
      // Un épisode servi pour un film : l'autre langue mènerait au même flux.
      if (ctx.kind === 'movie' && EPISODE_MARKER.test(String(hit.pageTitle || ''))) break;
      continue;
    }
    const probe = await probeHls(hit.url, hlsHeaders(), signal);
    if (probe.verdict === 'dead') {
      console.log(`[Webflix] Nexus ${tag} ${ctx.label}: manifeste mort`);
      continue;
    }
    out.push(makeHls(hit.url, tag, probe.verdict === 'ok' ? qualityFromManifest(probe.body) : 'HD', ctx.label));
  }
  if (out.length > 0) console.log(`[Webflix] Nexus ${ctx.label}: ${out.map((s) => s.language).join(', ')}`);
  return out;
}

// Langues d'embed à chercher quand aucun fichier FastFlux n'est jouable.
function fallbackEmbedLangs(pref) {
  if (pref === 'vf') return { langs: ['vf'], firstOnly: false };
  if (pref === 'vostfr') return { langs: ['vostfr', 'vf'], firstOnly: true };
  return { langs: ['vf', 'vostfr'], firstOnly: false };
}

// Fichier FastFlux dispo : embed à AJOUTER. L'API FastFlux ne sert que du VF,
// le VOSTFR d'un animé (ou celui demandé explicitement) vient de l'embed.
function extraEmbedLangs(directUrl, pref) {
  if (pref === 'vf') return [];
  return (isAnimeUrl(directUrl) || pref === 'vostfr') ? ['vostfr'] : [];
}

// ─── API : search + fiches ─────────────────────────────────────────────────

const SEARCH_NOISE = new Set([
  'le', 'la', 'les', 'de', 'des', 'du', 'un', 'une', 'et', 'en', 'au', 'aux',
  'film', 'serie', 'saison', 'season', 'episode', 'streaming', 'complet', 'vf', 'vostfr',
  'the', 'of', 'a', 'an', 'and',
]);

export async function searchSlugs(query) {
  const data = await fetchJson(API.SEARCH(query), { timeout: TIMEOUTS.SEARCH });
  const list = data && Array.isArray(data.data) ? data.data : null;
  if (!list) return [];
  return list
    .filter((r) => r && r.s)
    .map((r) => ({
      slug: String(r.s),
      name: String(r.n || ''),
      type: r.t === 'series' ? 'tv' : String(r.t || ''),
      src: r.src || null,
    }));
}

export async function fetchMovieBySlug(slug) {
  const data = await fetchJson(API.MOVIE_BY_SLUG(slug), { timeout: TIMEOUTS.FICHE });
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  if (!data.player1 && !data.player2 && !data.player3 && !data.player4 && !data.player5 && !data.player6) return null;
  return data;
}

export async function fetchSeriesBySlug(slug) {
  const data = await fetchJson(API.SERIES_BY_SLUG(slug), { timeout: TIMEOUTS.FICHE });
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  if (!Array.isArray(data.seasons)) return null;
  return data;
}

// Mots inexpliqués ≥ 4 lettres dans le résultat → homonyme → rejet.
// Seuil ≥ 2 mots : un seul mot extra reste couvert par la pénalité scoreMatch
// (ex: "Spider-Man" → "Spider-Man No Way Home" légitime).
function hasUnexplainedWords(resultName, queryTitle) {
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9àâäéèêëîïôöùûüç\s]/gi, ' ').split(/\s+/).filter(Boolean);
  const qWords = new Set(norm(queryTitle));
  const extra = norm(resultName).filter(
    (w) => w.length >= 4 && !/^\d+$/.test(w) && !SEARCH_NOISE.has(w) && !qWords.has(w),
  );
  return extra.length >= 2;
}

function pickSlugs(candidates, titles, wantedType) {
  const ranked = [];
  for (const c of candidates) {
    if (!c.slug || (c.type && c.type !== wantedType)) continue;
    let best = 0;
    for (const t of titles) {
      const s = scoreMatch(c.name, t, SCORES);
      if (s > best) best = s;
    }
    if (best < SCORES.MIN_MATCH) continue;
    if (titles.some((t) => hasUnexplainedWords(c.name, t)) && best < SCORES.EXACT_MATCH) continue;
    ranked.push({ ...c, score: best });
  }
  ranked.sort((a, b) => b.score - a.score);
  const seen = new Set();
  return ranked.filter((c) => (seen.has(c.slug) ? false : (seen.add(c.slug), true)));
}

// ─── Dernier recours : fiches du site (recherche → slug → lecteurs) ────────

function resolvedStream(r, cand) {
  const origin = getUrlOrigin(r.url, SITE.BASE_URL);
  return {
    name: r.name || cand.name,
    title: r.title || cand.title,
    url: r.url,
    quality: r.quality || cand.quality || 'HD',
    language: r.language || cand.language,
    ...(r.size || cand.size ? { size: r.size || cand.size } : {}),
    ...(r.type ? { type: r.type } : {}),
    isDirect: true,
    headers: {
      ...(r.headers || {}),
      Referer: (r.headers && r.headers.Referer) || `${origin}/`,
      Origin: (r.headers && r.headers.Origin) || origin,
      'User-Agent': USER_AGENT,
    },
  };
}

// Résolution séquentielle early-exit : ne garde que les isDirect jouables
// et dont le lien répond (manifeste HLS valide / fichier non 404).
async function resolveEmbeds(candidates, prefs, signal, startTime) {
  const seen = new Set();
  const uniq = [];
  for (const c of candidates) {
    if (!c || typeof c.url !== 'string' || !c.url.startsWith('http')) continue;
    if (c.url.includes('[object')) continue;
    if (isDeadHost(c.url)) continue;
    if (isExcludedByUser(c.url, prefs.excludeHosts)) continue;
    if (seen.has(c.url)) continue;
    seen.add(c.url);
    uniq.push(c);
  }
  const pool = filterByLanguagePref(uniq, prefs.language);
  pool.sort(embedPriority);

  const playable = [];
  const seenPlayable = new Set();
  let attempts = 0;
  for (const cand of pool) {
    if (playable.length >= TARGET_STREAMS) break;
    if (attempts >= MAX_STREAMS) break;
    if (isAborted(signal) || isBudgetExhausted(startTime, BUDGET_MS)) break;
    // Un flux du lecteur fiable est en main : ne pas brûler les timeouts des
    // lecteurs non résolus à ce jour (multiup, vidzy) pour un simple doublon.
    if (playable.length > 0 && hostRank(cand.url) !== 0) break;
    attempts++;
    let r = null;
    try {
      r = await withTimeout(resolveStream({ ...cand }), TIMEOUTS.RESOLVE, 'webflix-resolve');
    } catch (err) {
      console.log(`[Webflix] resolve failed: ${String((err && err.message) || err).slice(0, 100)}`);
    }
    if (!r || !r.url || r.isDirect !== true) continue;
    if (!isPlayableUrl(r.url)) continue;
    if (seenPlayable.has(r.url)) continue;
    const stream = resolvedStream(r, cand);
    const verdict = /\.m3u8([?#]|$)/i.test(r.url)
      ? (await probeHls(r.url, stream.headers, signal)).verdict
      : await probeDirect(r.url, stream.headers, signal);
    if (verdict === 'dead') {
      console.log(`[Webflix] Flux résolu mort: ${r.url.slice(0, 80)}`);
      continue;
    }
    seenPlayable.add(r.url);
    playable.push(stream);
  }

  // Interleave VF/VOSTFR (round-robin, VF d'abord)
  const vf = [];
  const vostfr = [];
  for (const p of playable) {
    const t = `${p.language || ''} ${p.title || ''}`.toUpperCase();
    if (t.includes('VOSTFR')) vostfr.push(p);
    else vf.push(p);
  }
  const mixed = [];
  const n = Math.max(vf.length, vostfr.length);
  for (let i = 0; i < n; i++) {
    if (i < vf.length) mixed.push(vf[i]);
    if (i < vostfr.length) mixed.push(vostfr[i]);
  }
  return mixed;
}

// Recherche → fiche du site → joueur direct (revivé + sondé), sinon lecteurs
// de la fiche résolus. Les fiches n'exposent plus que uqload en état de marche
// (vidzy/multiup échouent, kakaflix/dsvplay/frembed morts) : dernier recours.
async function ficheStreams(ctx, prefs, signal, startTime) {
  const isMovie = ctx.kind === 'movie';
  const embedCandidates = [];
  let direct = null;
  try {
    const titles = await getTmdbTitles(ctx.tmdbId, isMovie ? 'movie' : 'tv');
    const queries = (Array.isArray(titles) ? titles : []).filter(Boolean).slice(0, 2);
    const all = [];
    for (const qRaw of queries) {
      if (isAborted(signal) || isBudgetExhausted(startTime, BUDGET_MS)) break;
      const q = sanitizeSearchQuery(qRaw);
      if (!q) continue;
      const found = await searchSlugs(q);
      for (const c of found) all.push(c);
    }
    const slugs = pickSlugs(all, queries, isMovie ? 'movie' : 'tv');
    const ficheDef = defaultLangForOriginal(titles && titles._metadata && titles._metadata.originalLanguage);
    for (const cand of slugs.slice(0, 2)) {
      if (isAborted(signal) || isBudgetExhausted(startTime, BUDGET_MS)) break;
      let players = null;
      let ficheLang;
      let size;
      let quality;
      if (isMovie) {
        const fiche = await fetchMovieBySlug(cand.slug);
        if (!fiche) continue;
        players = {};
        for (let i = 1; i <= 6; i++) players[`player${i}`] = fiche[`player${i}`];
        ficheLang = fiche.language;
        size = fiche.size;
        quality = fiche.quality;
      } else {
        const fiche = await fetchSeriesBySlug(cand.slug);
        if (!fiche) continue;
        // Anti-mismatch : vérifier le tmdb_id de la fiche quand présent
        if (fiche.tmdb_id != null && String(fiche.tmdb_id) !== String(ctx.tmdbId)) {
          console.log(`[Webflix] Fiche tmdb mismatch: ${fiche.tmdb_id} != ${ctx.tmdbId}, skip`);
          continue;
        }
        const seasonObj = (fiche.seasons || []).find((x) => Number(x && x.season_number) === ctx.season);
        if (!seasonObj) {
          console.log(`[Webflix] Saison ${ctx.season} absente de la fiche ${cand.slug}, abandon propre`);
          continue;
        }
        const epObj = (seasonObj.episodes || []).find((x) => Number(x && x.episode_number) === ctx.episode);
        if (!epObj) {
          console.log(`[Webflix] Épisode ${ctx.label} absent de la fiche ${cand.slug}, abandon propre`);
          continue;
        }
        players = (epObj.players && typeof epObj.players === 'object') ? epObj.players : {};
      }
      console.log(`[Webflix] Fiche ${cand.slug} pour ${ctx.label}`);
      const push = (url, source) => {
        if (!url || typeof url !== 'string' || url.includes('[object')) return;
        embedCandidates.push(makeEmbed(url, ficheLang, source, ficheDef, cand.slug));
      };
      const p5 = reviveDirect(players.player5);
      // Joueur direct d'abord (sondé après la boucle)
      if (p5 && isPlayableUrl(p5) && !isDeadHost(p5) && !isExcludedByUser(p5, prefs.excludeHosts)) {
        direct = makeDirect(p5, ficheLang, size, quality, ctx.label, ficheDef, cand.slug);
        break;
      } else if (p5) {
        push(p5, 'Player5');
      }
      if (isMovie) {
        push(players.player2, 'Uqload');
        push(players.player3, 'Player3');
        push(players.player4, 'Player4');
        push(players.player1, 'Vidzy'); // dépriorisé au tri (jamais exclu)
      } else {
        push(players.player2, 'Uqload');
        push(players.player3, 'Multiup');
        push(players.player4, 'Player4');
        push(players.player1, 'Vidzy'); // dépriorisé au tri (jamais exclu)
      }
      if (embedCandidates.length > 0) break;
    }
  } catch (err) {
    console.log(`[Webflix] Search/fiche error: ${err?.message}`);
  }
  if (direct) {
    const verdict = await probeDirect(direct.url, direct.headers, signal);
    if (verdict !== 'dead') return [direct];
    console.log(`[Webflix] Joueur direct de fiche mort (sonde HEAD): ${direct.url.slice(0, 80)}`);
  }
  return resolveEmbeds(embedCandidates, prefs, signal, startTime);
}

// ─── Extraction film / série ───────────────────────────────────────────────
// 1. Fichier direct FastFlux (MP4, qualité max) sondé en HEAD ; animé ou
//    préférence VOSTFR → embed VOSTFR ajouté à côté.
// 2. Embeds nexus VF + VOSTFR (HLS, manifeste vérifié).
// 3. Fiches du site (dernier recours).

async function extract(tmdbId, isMovie, season, episode, prefs, signal, startTime) {
  const s = Number(season) || 1;
  const e = Number(episode) || 1;
  const label = isMovie ? 'Film' : `S${s}E${e}`;
  const ctx = { kind: isMovie ? 'movie' : 'serie', tmdbId, season: s, episode: e, label };

  const ff = isMovie ? await fetchFastfluxMovie(tmdbId) : await fetchSeriesDirect(tmdbId, s, e);
  if (ff && ff.url) {
    console.log(`[Webflix] FastFlux ${label} direct: ${ff.url.slice(0, 80)} (${ff.size || '?'})`);
    const verdict = await probeDirect(ff.url, cdnHeaders(), signal);
    if (verdict !== 'dead') {
      let def = 'VF';
      if (!hasExplicitLangSignal(ff.language, ff.url)) {
        def = defaultLangForOriginal(await fetchOriginalLanguage(tmdbId, isMovie ? 'movie' : 'tv', null, startTime));
      }
      const direct = makeDirect(ff.url, ff.language, ff.size, ff.quality, label, def);
      const extra = extraEmbedLangs(ff.url, prefs.language);
      if (extra.length === 0) return [direct];
      const embeds = await nexusEmbeds(ctx, extra, false, signal, startTime);
      return [direct, ...embeds];
    }
    console.log(`[Webflix] FastFlux ${label}: fichier absent du CDN (sonde HEAD ${verdict}) → replis`);
  }
  if (isAborted(signal) || isBudgetExhausted(startTime, BUDGET_MS)) return [];

  const fallback = fallbackEmbedLangs(prefs.language);
  const embeds = await nexusEmbeds(ctx, fallback.langs, fallback.firstOnly, signal, startTime);
  if (embeds.length > 0) return embeds;

  return ficheStreams(ctx, prefs, signal, startTime);
}

function finalize(streams, prefs) {
  const seen = new Set();
  const out = [];
  for (const st of streams) {
    if (!st || typeof st.url !== 'string' || !st.url.startsWith('http')) continue;
    if (isExcludedByUser(st.url, prefs.excludeHosts)) continue;
    if (seen.has(st.url)) continue;
    seen.add(st.url);
    out.push(st);
  }
  return filterByLanguagePref(out, prefs.language).slice(0, MAX_STREAMS);
}

// ─── Point d'entrée ───────────────────────────────────────────────────────

export async function extractStreams(tmdbId, mediaType, season, episode, options = {}) {
  const signal = (options && options.signal) || null;
  if (isAborted(signal)) return [];
  setCurrentSignal(signal);
  const startTime = Date.now();

  if (!tmdbId) {
    console.log('[Webflix] Missing tmdbId');
    return [];
  }
  // Nuvio passe 'series' (jamais 'tv') → normaliser
  const isMovie = mediaType === 'movie';
  const prefs = getPrefs();

  // NuvioTV (anime videoIds) sends season=null + an ABSOLUTE episode:
  // reverse-map it to (season, episode) once, before any URL is built.
  if (!isMovie) {
    const se = await resolveSeasonEpisodeInputs(season, episode, tmdbId, { mediaType: 'tv' });
    season = se.season;
    episode = se.episode;
  }

  try {
    const streams = await extract(tmdbId, isMovie, season, episode, prefs, signal, startTime);
    return finalize(streams, prefs);
  } catch (e) {
    console.log(`[Webflix] extract error: ${e?.message}`);
    return [];
  }
}
