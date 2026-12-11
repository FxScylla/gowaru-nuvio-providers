const API_BASE = "https://api.purstream.eat/api/v1";
const SITE = "https://purstream.eat";
const TMDB_API_KEY = "439c478a771f35c5ea0e6d5598d7b60b";

// 1. Récupérer le titre du film/série via TMDB
async function getTitleFromTmdb(tmdbId, mediaType) {
  try {
    const url = `https://api.themoviedb.org/3/${mediaType}/${tmdbId}?api_key=${TMDB_API_KEY}&language=fr-FR`;
    const res = await fetch(url);
    const json = await res.json();
    return json.title || json.name || json.original_title || json.original_name;
  } catch (e) {
    return null;
  }
}

// 2. Chercher sur PurStream
async function searchPurstream(query, mediaType) {
  try {
    const url = `${API_BASE}/search-bar/search/?q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" }
    });
    const json = await res.json();
    
    // L'API renvoie soit "movies", soit "series" (ou "tv")
    const key = mediaType === "tv" ? "series" : "movies";
    const items = json.data?.[key]?.items;

    if (items && items.length > 0) {
      // On prend le premier résultat (souvent le plus pertinent)
      return items[0].id;
    }
  } catch (e) {
    console.log("Erreur search:", e);
  }
  return null;
}

// 3. Récupérer les flux
async function getStreamUrl(mediaId) {
  try {
    const url = `${API_BASE}/stream/${mediaId}`;
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" }
    });
    const json = await res.json();
    return json.data?.items?.sources || [];
  } catch (e) {
    console.log("Erreur stream:", e);
  }
  return [];
}

// 4. Fonction principale
async function getStreams(tmdbId, mediaType, season, episode) {
  const title = await getTitleFromTmdb(tmdbId, mediaType);
  if (!title) return [];

  const mediaId = await searchPurstream(title, mediaType);
  if (!mediaId) return [];

  const sources = await getStreamUrl(mediaId);

  return sources.map(source => ({
    url: source.stream_url,
    title: source.source_name || "PurStream",
    quality: source.source_name.includes("1080") ? "1080p" : "auto",
    language: "fr",
    name: "PurStream",
    isDirect: true,
    headers: { "Referer": SITE + "/", "Origin": SITE }
  }));
}

module.exports = { getStreams };
