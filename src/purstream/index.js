const API_BASE = "https://api.purstream.eat/api/v1";
const SITE = "https://purstream.eat";
const TMDB_API_KEY = "439c478a771f35c5ea0e6d5598d7b60b"; // Clé publique souvent utilisée

async function getTitleFromTmdb(tmdbId, mediaType) {
  try {
    const url = `https://api.themoviedb.org/3/${mediaType}/${tmdbId}?api_key=${TMDB_API_KEY}&language=fr-FR`;
    const res = await fetch(url);
    const json = await res.json();
    // On prend le titre français, sinon le titre original
    return json.title || json.name || json.original_title || json.original_name;
  } catch (e) {
    return null;
  }
}

async function searchPurstream(query, mediaType) {
  try {
    // L'API de recherche attend le paramètre 'q'
    const url = `${API_BASE}/search-bar/search/?q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0",
        "Accept": "application/json"
      }
    });
    const json = await res.json();
    
    if (json.data && json.data.items) {
      // On cherche le premier résultat qui correspond au type (movie ou tv)
      const item = json.data.items.find(i => i.type === mediaType) || json.data.items[0];
      return item;
    }
  } catch (e) {
    console.log("Erreur search:", e);
  }
  return null;
}

async function getStreamUrl(mediaId) {
  try {
    const url = `${API_BASE}/stream/${mediaId}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0",
        "Accept": "application/json"
      }
    });
    const json = await res.json();
    if (json.data && json.data.items && json.data.items.sources) {
      return json.data.items.sources;
    }
  } catch (e) {
    console.log("Erreur stream:", e);
  }
  return [];
}

async function getStreams(tmdbId, mediaType, season, episode) {
  // 1. Récupérer le titre via TMDB
  const title = await getTitleFromTmdb(tmdbId, mediaType);
  if (!title) return [];

  // 2. Chercher sur PurStream
  const media = await searchPurstream(title, mediaType);
  if (!media || !media.id) return [];

  // 3. Récupérer les flux
  const sources = await getStreamUrl(media.id);

  // 4. Formater pour Nuvio
  return sources.map(source => ({
    url: source.stream_url,
    title: source.source_name || "PurStream",
    quality: source.source_name.includes("1080") ? "1080p" : "auto",
    language: "fr",
    name: "PurStream",
    isDirect: true,
    headers: {
      "Referer": SITE + "/"
    }
  }));
}

module.exports = { getStreams };
