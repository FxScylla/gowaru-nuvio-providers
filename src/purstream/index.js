const API_BASE = "https://api.purstream.eat/api/v1";
const SITE = "https://purstream.eat";

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Accept": "application/json, text/plain, */*",
  "Origin": SITE,
  "Referer": SITE + "/",
};

// 1. Recherche du film/série via l'API
async function searchMedia(query, mediaType) {
  try {
    // On utilise l'endpoint de recherche que tu as trouvé
    const url = `${API_BASE}/search-bar/search/?q=${encodeURIComponent(query)}`;
    const res = await fetch(url, { headers: HEADERS });
    const json = await res.json();

    // L'API renvoie une liste d'items. On prend le premier qui correspond au type (movie/tv)
    if (json.data && json.data.items && json.data.items.length > 0) {
      // On filtre pour trouver le bon type si possible
      const item = json.data.items.find(i => 
        (mediaType === 'movie' && i.type === 'movie') || 
        (mediaType === 'tv' && i.type === 'tv')
      ) || json.data.items[0]; 
      
      return item; // Retourne l'objet contenant l'ID
    }
  } catch (e) {
    console.log("Erreur recherche:", e);
  }
  return null;
}

// 2. Récupération du flux vidéo via l'ID
async function getStreamUrl(mediaId) {
  try {
    const url = `${API_BASE}/stream/${mediaId}`;
    const res = await fetch(url, { headers: HEADERS });
    const json = await res.json();

    if (json.data && json.data.items && json.data.items.sources) {
      return json.data.items.sources;
    }
  } catch (e) {
    console.log("Erreur flux:", e);
  }
  return [];
}

// 3. Fonction principale appelée par Nuvio
async function getStreams(tmdbId, mediaType, season, episode) {
  // Attention : l'API a besoin d'un titre, pas juste d'un ID TMDB. 
  // Nuvio fournit souvent le titre via le contexte, mais ici on va devoir le simuler ou utiliser TMDB.
  // Pour l'exemple, on va supposer que le provider reçoit le titre via un autre moyen, 
  // ou on utilise un fallback. Idéalement, il faut mapper le TMDB ID au titre.
  
  // ⚠️ NOTE IMPORTANTE : 
  // Pour que ça marche vraiment, il faut le TITRE du film. 
  // Si ton plugin Nuvio a accès à une API TMDB, utilise-la ici pour récupérer le titre.
  // En attendant, voici une version qui utilise l'ID TMDB directement comme query (ce qui ne marchera pas toujours)
  // Ou on peut utiliser le titre passé en paramètre si dispo (Nuvio le fait parfois).
  
  // Pour ce test, on va utiliser une astuce : on va chercher par TMDB ID si possible, sinon on ne peut rien faire.
  // Dis-moi si tu as une variable "title" dans les paramètres de getStreams.
  
  // --- VERSION TEMPORAIRE : on utilise le titre "Matrix" pour tester ---
  // REMPLACE "Matrix" par la vraie récupération du titre depuis l'ID TMDB
  const query = "Matrix"; 
  
  const media = await searchMedia(query, mediaType);
  if (!media) return [];

  const sources = await getStreamUrl(media.id);
  
  return sources.map(source => ({
    url: source.stream_url,
    title: source.source_name || "PurStream",
    quality: source.source_name.includes("1080") ? "1080p" : 
             source.source_name.includes("720") ? "720p" : "auto",
    language: "fr",
    name: "PurStream",
    isDirect: true,
    headers: {
      "Referer": SITE + "/",
      "Origin": SITE
    }
  }));
}

module.exports = { getStreams };
