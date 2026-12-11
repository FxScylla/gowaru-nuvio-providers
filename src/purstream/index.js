async function getStreams() {
  try {
    const res = await fetch("https://api.purstream.eat/api/v1/search-bar/search/?q=Matrix", {
      headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" }
    });
    const json = await res.json();
    const movies = json.data?.items?.movies?.items || [];
    
    return [{
      url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
      title: `Trouvé: ${movies.length} films. Premier ID: ${movies[0]?.id} | Titre: ${movies[0]?.title || movies[0]?.name}`,
      name: "Diag", quality: "auto", isDirect: true
    }];
  } catch(e) {
    return [{ url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8", title: "Erreur: " + e, name: "Diag", quality: "auto", isDirect: true }];
  }
}
module.exports = { getStreams };
