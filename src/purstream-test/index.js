const API_BASE = "https://api.purstream.eat";
const SITE = "https://purstream.eat";

async function getStreams(tmdbId, mediaType) {
  const resultats = [];
  
  // On teste les endpoints probables sur le sous-domaine api.
  const urlsATester = [
    { label: "API_CONFIG", url: `${API_BASE}/api/v1/config/informational-message` },
    { label: "API_SEARCH", url: `${API_BASE}/api/v1/search?q=matrix` },
    { label: "API_MOVIE", url: `${API_BASE}/api/v1/movie/${tmdbId || 603}` },
    { label: "API_TMDB", url: `${API_BASE}/api/v1/tmdb/${tmdbId || 603}?type=${mediaType || 'movie'}` },
    { label: "API_ROOT", url: `${API_BASE}/` }
  ];

  for (const item of urlsATester) {
    try {
      const res = await fetch(item.url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Accept": "application/json, text/plain, */*",
          "Origin": SITE,
          "Referer": SITE + "/"
        },
      });
      const texte = await res.text();
      
      let type = "INCONNU";
      if (texte.trim().startsWith("{")) type = "JSON";
      else if (texte.trim().startsWith("<")) type = "HTML";

      // Si c'est du JSON, c'est gagné
      const extrait = texte.slice(0, 120).replace(/\s+/g, " ");

      resultats.push({
        url: `https://example.com/${item.label}.txt`,
        title: `[${item.label}] CODE=${res.status} | TYPE=${type} | LEN=${texte.length} | DEBUT=${extrait}`,
        name: "Test PurStream API",
        quality: "unknown",
        isDirect: true,
      });
    } catch (e) {
      resultats.push({
        url: `https://example.com/${item.label}-err.txt`,
        title: `[${item.label}] ERREUR=${String(e).slice(0, 80)}`,
        name: "Test PurStream API",
        quality: "unknown",
        isDirect: true,
      });
    }
  }

  return resultats;
}

module.exports = { getStreams };
