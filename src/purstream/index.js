const API_BASE = "https://api.purstream.eat/api/v1";
const SITE = "https://purstream.eat";

// ⚠️ REMPLACE PAR TA CLÉ API TMDB ICI
const TMDB_API_KEY = "178dcc27f86bbec820533ed654e8ad24"; 

// Fonction pour nettoyer les titres
function cleanTitle(str) {
  return String(str || "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "") 
    .replace(/^(the|le|la|les|un|une|l')\s+/i, "") 
    .replace(/[^a-z0-9]/g, ""); 
}

async function getStreams(tmdbId, mediaType) {
  let logs = [];

  // 1. Récupérer le titre via TMDB
  let title = null;
  try {
    const url = `https://api.themoviedb.org/3/${mediaType}/${tmdbId}?api_key=${TMDB_API_KEY}&language=fr-FR`;
    const res = await fetch(url);
    const json = await res.json();
    title = json.title || json.name || json.original_title || json.original_name;
  } catch (e) {
    return [];
  }

  if (!title) return [];

  // 2. Chercher sur PurStream
  let mediaId = null;
  try {
    const url = `${API_BASE}/search-bar/search/?q=${encodeURIComponent(title)}`;
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" } });
    const json = await res.json();
    
    const key = mediaType === "tv" ? "series" : "movies";
    const items = json.data?.items?.[key]?.items || [];
    
    const cleanSearchTitle = cleanTitle(title);
    
    // On cherche d'abord une correspondance EXACTE
    let bestMatch = items.find(item => cleanTitle(item.title || item.name) === cleanSearchTitle);
    
    // Si pas de correspondance exacte, on cherche si le titre est contenu dedans
    if (!bestMatch) {
      bestMatch = items.find(item => {
        const itemTitle = cleanTitle(item.title || item.name);
        return itemTitle.includes(cleanSearchTitle) || cleanSearchTitle.includes(itemTitle);
      });
    }
    
    // Si toujours rien, on prend le premier SEULEMENT si son titre commence par notre recherche
    // (ça évite de prendre "Silo" quand on cherche "Matrix")
    if (!bestMatch && items.length > 0) {
      const firstItemTitle = cleanTitle(items[0].title || items[0].name);
      if (firstItemTitle.startsWith(cleanSearchTitle.substring(0, 4))) {
        bestMatch = items[0];
      }
    }
    
    if (bestMatch) {
      mediaId = bestMatch.id;
      logs.push(`Trouvé: ${bestMatch.title || bestMatch.name}`);
    }
  } catch (e) {
    // Erreur silencieuse
  }

  // Si on n'a rien trouvé du tout
  if (!mediaId) {
    return [{ 
      url: "https://example.com/err.m3u8", 
      title: `Rien trouvé pour "${title}" sur PurStream`, 
      name: "Diagnostic", 
      quality: "auto", 
      isDirect: true 
    }];
  }

  // 3. Récupérer les flux
  try {
    const url = `${API_BASE}/stream/${mediaId}`;
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" } });
    const json = await res.json();
    const sources = json.data?.items?.sources || [];
    
    if (sources.length === 0) {
       return [{ 
         url: "https://example.com/err.m3u8", 
         title: `Fiche trouvée (${logs.join(", ")}) mais 0 flux disponible`, 
         name: "Diagnostic", 
         quality: "auto", 
         isDirect: true 
       }];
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
