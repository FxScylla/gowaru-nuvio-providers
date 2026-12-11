const SITE = "https://purstream.eat";

async function getStreams() {
  let resultat = "pas de reponse";

  try {
    const res = await fetch(SITE, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
      },
    });
    const texte = await res.text();

    // Indices utiles
    const lower = texte.toLowerCase();
    const indices = [];
    if (lower.includes("cloudflare")) indices.push("CLOUDFLARE");
    if (lower.includes("just a moment")) indices.push("CHALLENGE");
    if (lower.includes("redirect")) indices.push("REDIRECT");
    if (lower.includes("location.href")) indices.push("JS_REDIRECT");
    if (lower.includes("http-equiv=\"refresh\"")) indices.push("META_REFRESH");
    if (lower.includes("purstream")) indices.push("PURSTREAM_OK");
    if (lower.includes("<title>")) {
      const m = texte.match(/<title>([^<]*)<\/title>/i);
      if (m) indices.push("TITLE=" + m[1].slice(0, 40));
    }

    resultat = `CODE=${res.status} | LEN=${texte.length} | INDICES=${indices.join(",") || "aucun"} | DEBUT=${texte.slice(0, 200).replace(/\s+/g, " ")}`;
  } catch (e) {
    resultat = `ERREUR=${String(e).slice(0, 150)}`;
  }

  return [{
    url: "https://example.com/test.txt",
    title: resultat,
    name: "Test PurStream",
    quality: "unknown",
    isDirect: true,
  }];
}

module.exports = { getStreams };
