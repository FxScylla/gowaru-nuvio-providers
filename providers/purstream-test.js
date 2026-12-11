/**
 * purstream-test - Built from src/purstream-test/
 * Generated: 2026-12-11T18:01:09.120069082Z
 */
var __provider = (() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __commonJS = (cb, mod) => function __require() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };
  var __async = (__this, __arguments, generator) => {
    return new Promise((resolve, reject) => {
      var fulfilled = (value) => {
        try {
          step(generator.next(value));
        } catch (e) {
          reject(e);
        }
      };
      var rejected = (value) => {
        try {
          step(generator.throw(value));
        } catch (e) {
          reject(e);
        }
      };
      var step = (x) => x.done ? resolve(x.value) : Promise.resolve(x.value).then(fulfilled, rejected);
      step((generator = generator.apply(__this, __arguments)).next());
    });
  };

  // src/purstream-test/index.js
  var require_index = __commonJS({
    "src/purstream-test/index.js"(exports, module) {
      var SITE = "https://purstream.eat";
      function getStreams(tmdbId, mediaType) {
        return __async(this, null, function* () {
          const resultats = [];
          const urlsATester = [
            { label: "API_SEARCH_1", url: `${SITE}/api/search?q=matrix` },
            { label: "API_SEARCH_2", url: `${SITE}/api/movies/search?q=matrix` },
            { label: "API_TMDB", url: `${SITE}/api/tmdb/${tmdbId || 603}?type=${mediaType || "movie"}` },
            { label: "SEARCH_HTML", url: `${SITE}/search?q=matrix` },
            { label: "SEARCH_HTML_2", url: `${SITE}/?s=matrix` }
          ];
          for (const item of urlsATester) {
            try {
              const res = yield fetch(item.url, {
                headers: {
                  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                  "Accept": "application/json, text/html, */*",
                  "Referer": SITE + "/"
                }
              });
              const texte = yield res.text();
              let type = "INCONNU";
              if (texte.trim().startsWith("{")) type = "JSON";
              else if (texte.trim().startsWith("<")) type = "HTML";
              const extrait = texte.slice(0, 150).replace(/\s+/g, " ");
              resultats.push({
                url: `https://example.com/${item.label}.txt`,
                title: `[${item.label}] CODE=${res.status} | TYPE=${type} | LEN=${texte.length} | DEBUT=${extrait}`,
                name: "Test PurStream",
                quality: "unknown",
                isDirect: true
              });
            } catch (e) {
              resultats.push({
                url: `https://example.com/${item.label}-err.txt`,
                title: `[${item.label}] ERREUR=${String(e).slice(0, 100)}`,
                name: "Test PurStream",
                quality: "unknown",
                isDirect: true
              });
            }
          }
          return resultats;
        });
      }
      module.exports = { getStreams };
    }
  });
  return require_index();
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = __provider;
}
if (__provider && __provider.getStreams) {
    if (typeof globalThis !== 'undefined') {
        globalThis.getStreams = __provider.getStreams;
    }
    if (typeof global !== 'undefined') {
        global.getStreams = __provider.getStreams;
    }
    if (typeof self !== 'undefined') {
        self.getStreams = __provider.getStreams;
    }
}
