const SITE = "https://purstream.eat";

async function getStreams() {
  const resultats = [];

  async function test(label, url) {
    try {
      const res = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
        },
      });
      const texte = await res.text();
      const m = texte.match(/<title>([^<]*)<\/title>/i);
      const titre = m ? m[1].slice(0, 50) : "(pas de title)";
      resultats.push({
        url: `https://example.com/${label}.txt`,
        title: `[${label}] CODE=${res.status} LEN=${texte.length} TITLE="${titre}" DEBUT=${texte.slice(0, 150).replace(/\s+/g, " ")}`,
        name: "Test PurStream",
        quality: "unknown",
        isDirect: true,
      });
    } catch (e) {
      resultats.push({
        url: `https://example.com/${label}-err.txt`,
        title: `[${label}] ERREUR=${String(e).slice(0, 120)}`,
        name: "Test PurStream",
        quality: "unknown",
        isDirect: true,
      });
    }
  }

  await test("HOME", SITE + "/");
  await test("SEARCH", SITE + "/?s=test");

  return resultats;
}

module.exports = { getStreams };
