const SITE = "https://purstream.eat";

async function getStreams(tmdbId, mediaType) {
  const resultats = [];
  // On teste plusieurs endpoints d'API classiques
  const urlsATester = [
    { label: "API_SEARCH_1", url: `${SITE}/api/search?q=matrix` },
    { label: "API_SEARCH_2", url: `${SITE}/api/movies/search?q=matrix` },
    { label: "API_TMDB", url: `${SITE}/api/tmdb/${tmdbId || 603}?type=${mediaType || 'movie'}` },
    { label: "SEARCH_HTML", url: `${SITE}/search?q=matrix` },
    { label: "SEARCH_HTML_2", url: `${SITE}/?s=matrix` }
  ];

  for (const item of urlsATester) {
    try {
      const res = await fetch(item.url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Accept": "application/json, text/html, */*",
          "Referer": SITE + "/"
        },
      });
      const texte = await res.text();
      
      // On regarde si c'est du JSON ou du HTML
      let type = "INCONNU";
      if (texte.trim().startsWith("{")) type = "JSON";
      else if (texte.trim().startsWith("<")) type = "HTML";

      // On extrait un petit bout du début pour voir la structure
      const extrait = texte.slice(0, 150).replace(/\s+/g, " ");

      resultats.push({
        url: `https://example.com/${item.label}.txt`,
        title: `[${item.label}] CODE=${res.status} | TYPE=${type} | LEN=${texte.length} | DEBUT=${extrait}`,
        name: "Test PurStream",
        quality: "unknown",
        isDirect: true,
      });
    } catch (e) {
      resultats.push({
        url: `https://example.com/${item.label}-err.txt`,
        title: `[${item.label}] ERREUR=${String(e).slice(0, 100)}`,
        name: "Test PurStream",
        quality: "unknown",
        isDirect: true,
      });
    }
  }

  return resultats;
}

module.exports = { getStreams };
