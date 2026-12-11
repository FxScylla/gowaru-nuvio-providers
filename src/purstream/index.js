const API_BASE = "https://api.purstream.eat/api/v1";
const SITE = "https://purstream.eat";

// ⚠️ REMPLACE PAR TA CLÉ API TMDB ICI
const TMDB_API_KEY = "178dcc27f86bbec820533ed654e8ad24"; 

async function getStreams(tmdbId, mediaType) {
  let logs = [];

  // 1. Récupérer le titre via TMDB avec ta clé
  let title = null;
  try {
    const url = `https://api.themoviedb.org/3/${mediaType}/${tmdbId}?api_key=${TMDB_API_KEY}&language=fr-FR`;
    const res = await fetch(url);
    const json = await res.json();
    title = json.title || json.name || json.original_title || json.original_name;
    logs.push(`TMDB=${res.status} (Titre: ${title})`);
  } catch (e) {
    logs.push(`TMDB_ERR=${String(e).slice(0, 30)}`);
  }

  if (!title) {
    return [{ url: "https://example.com/err.m3u8", title: logs.join(" | "), name: "PurStream Diag", quality: "auto", isDirect: true }];
  }

  // 2. Chercher sur PurStream
  let mediaId = null;
  try {
    const url = `${API_BASE}/search-bar/search/?q=${encodeURIComponent(title)}`;
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" } });
    const json = await res.json();
    
    const key = mediaType === "tv" ? "series" : "movies";
    const items = json.data?.items?.[key]?.items || [];
    
    // On filtre pour trouver une correspondance exacte (ou on prend le premier)
    const target = title.toLowerCase().replace(/[^a-z0-9]/g, "");
    const exactMatch = items.find(item => {
      const itemTitle = (item.title || item.name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      return itemTitle === target;
    });
    
    const bestMatch = exactMatch || items[0];
    
    if (bestMatch) {
      mediaId = bestMatch.id;
      logs.push(`SEARCH OK (ID: ${mediaId}, Titre: ${bestMatch.title || bestMatch.name})`);
    } else {
      logs.push(`SEARCH=0 items`);
    }
  } catch (e) {
    logs.push(`SEARCH_ERR=${String(e).slice(0, 30)}`);
  }

  if (!mediaId) {
    return [{ url: "https://example.com/err.m3u8", title: logs.join(" | "), name: "PurStream Diag", quality: "auto", isDirect: true }];
  }

  // 3. Récupérer les flux
  try {
    const url = `${API_BASE}/stream/${mediaId}`;
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" } });
    const json = await res.json();
    const sources = json.data?.items?.sources || [];
    logs.push(`STREAM OK (${sources.length} sources)`);

    if (sources.length > 0) {
      return sources.map(source => ({
        url: source.stream_url,
        title: source.source_name || "PurStream", // On affiche le vrai nom pour que tu voies le flux
        quality: source.source_name.includes("1080") ? "1080p" : "auto",
        name: "PurStream",
        isDirect: true,
        headers: { "Referer": SITE + "/", "Origin": SITE }
      }));
    }
  } catch (e) {
    logs.push(`STREAM_ERR=${String(e).slice(0, 30)}`);
  }

  return [{ url: "https://example.com/err.m3u8", title: logs.join(" | "), name: "PurStream Diag", quality: "auto", isDirect: true }];
}

module.exports = { getStreams };
