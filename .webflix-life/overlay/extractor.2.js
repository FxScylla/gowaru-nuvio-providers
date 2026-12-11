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
