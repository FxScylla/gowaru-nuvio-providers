const SITE = "https://purstream.eat";

async function getStreams() {
  let resultat = "pas de reponse";

  try {
    const res = await fetch(SITE, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
      },
    });
    const texte = await res.text();
    resultat = `CODE=${res.status} | LONGUEUR=${texte.length} | DEBUT=${texte.slice(0, 100).replace(/\s+/g, " ")}`;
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
