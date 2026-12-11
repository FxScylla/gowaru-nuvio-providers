const API_BASE = "https://api.purstream.eat/api/v1";

async function getStreams(tmdbId, mediaType) {
  const resultats = [];

  // Test 1 : la recherche par mot-clé (ce que ton navigateur fait)
  try {
    const urlSearch = `${API_BASE}/search-bar/search/?q=Matrix`;
    const res = await fetch(urlSearch, {
      headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" }
    });
    const text = await res.text();
    resultats.push({
      url: "https://example.com/search.txt",
      title: `[SEARCH] CODE=${res.status} LEN=${text.length} DEBUT=${text.slice(0, 150).replace(/\s+/g, " ")}`,
      name: "Diag", quality: "unknown", isDirect: true
    });
  } catch (e) {
    resultats.push({
      url: "https://example.com/search-err.txt",
      title: `[SEARCH] ERREUR=${String(e).slice(0, 80)}`,
      name: "Diag", quality: "unknown", isDirect: true
    });
  }

  // Test 2 : l'appel direct à l'ID (2633) pour voir si ça renvoie le flux
  try {
    const urlStream = `${API_BASE}/stream/2633`;
    const res = await fetch(urlStream, {
      headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" }
    });
    const text = await res.text();
    resultats.push({
      url: "https://example.com/stream.txt",
      title: `[STREAM] CODE=${res.status} LEN=${text.length} DEBUT=${text.slice(0, 150).replace(/\s+/g, " ")}`,
      name: "Diag", quality: "unknown", isDirect: true
    });
  } catch (e) {
    resultats.push({
      url: "https://example.com/stream-err.txt",
      title: `[STREAM] ERREUR=${String(e).slice(0, 80)}`,
      name: "Diag", quality: "unknown", isDirect: true
    });
  }

  return resultats;
}

module.exports = { getStreams };
