const API_BASE = "https://api.purstream.eat/api/v1";
const SITE = "https://purstream.eat";

// ⚠️ REMPLACE PAR TA CLÉ API TMDB ICI
const TMDB_API_KEY = "178dcc27f86bbec820533ed654e8ad24"; 

// Fonction pour nettoyer les titres et comparer (enlève les articles, la ponctuation, etc.)
function cleanTitle(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "") // Enlève les accents
    .replace(/^(the|le|la|les|un|une|l')\s+/i, "") // Enlève les articles au début
    .replace(/[^a-z0-9]/g, ""); // Enlève tout le reste
}

async function getStreams(tmdbId, mediaType) {
  let logs = [];

  // 1. Récupérer le titre via TMDB avec ta clé
  let title = null;
  try {
    const url = `https://api.themoviedb.org/3/${mediaType}/${tmdbId}?api_key=${TMDB_API_KEY}&language=fr-FR`;
    const res = await fetch(url);
    const json = await res.json();
    title = json.title || json.name || json.original_title || json.original_name;
    logs.push(`Titre TMDB: ${title}`);
  } catch (e) {
    logs.push(`TMDB_ERR`);
    return [{ url: "https://example.com/err.m3u8", title: logs.join(" | "), name: "Diag", quality: "auto", isDirect: true }];
  }

  if (!title) return [];

  // 2. Chercher sur PurStream
  let mediaId = null;
  try {
    const url = `${API_BASE}/search-bar/search/?q=${encodeURIComponent(title)}`;
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" } });
    const json = await res.json();
    
    // On ne prend QUE le bon type (movie ou series)
    const key = mediaType === "tv" ? "series" : "movies";
    const items = json.data?.items?.[key]?.items || [];
    
    const cleanSearchTitle = cleanTitle(title);
    
    // On cherche le résultat qui correspond EXACTEMENT au titre
    const exactMatch = items.find(item => {
      const itemTitle = cleanTitle(item.title || item.name);
      return itemTitle === cleanSearchTitle;
    });
    
    if (exactMatch) {
      mediaId = exactMatch.id;
      logs.push(`Trouvé exact: ${exactMatch.title}`);
    } else if (items.length > 0) {
      // Si pas de match exact, on ne prend PAS le premier au hasard.
      // On vérifie si le titre cherché est contenu dans le titre du résultat
      const partialMatch = items.find(item => {
        const itemTitle = cleanTitle(item.title || item.name);
        return itemTitle.includes(cleanSearchTitle) || cleanSearchTitle.includes(itemTitle);
      });
      
      if (partialMatch) {
         mediaId = partialMatch.id;
         logs.push(`Trouvé partiel: ${partialMatch.title}`);
      }
    }
  } catch (e) {
    logs.push(`SEARCH_ERR`);
  }

  if (!mediaId) {
    return [{ url: "https://example.com/err.m3u8", title: `Rien trouvé pour "${title}" | ${logs.join(" | ")}`, name: "Diag", quality: "auto", isDirect: true }];
  }

  // 3. Récupérer les flux
  try {
    const url = `${API_BASE}/stream/${mediaId}`;
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" } });
    const json = await res.json();
    const sources = json.data?.items?.sources || [];
    
    if (sources.length === 0) {
       return [{ url: "https://example.com/err.m3u8", title: `Flux vide pour ID ${mediaId} | ${logs.join(" | ")}`, name: "Diag", quality: "auto", isDirect: true }];
    }

    return sources.map(source => ({
      url: source.stream_url,
      title: source.source_name || "PurStream",
      quality: source.source_name.includes("1080") ? "1080p" : "auto",
      name: "PurStream",
      isDirect: true,
      headers: { "Referer": SITE + "/", "Origin": SITE }
    }));
  } catch (e) {
    return [];
  }
}

module.exports = { getStreams };
