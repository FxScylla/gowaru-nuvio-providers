/**
 * purstream-test - Built from src/purstream-test/
 * Generated: 2026-12-11T17:58:49.416929369Z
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
      function getStreams() {
        return __async(this, null, function* () {
          const resultats = [];
          function test(label, url) {
            return __async(this, null, function* () {
              try {
                const res = yield fetch(url, {
                  headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                    "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8"
                  }
                });
                const texte = yield res.text();
                const m = texte.match(/<title>([^<]*)<\/title>/i);
                const titre = m ? m[1].slice(0, 50) : "(pas de title)";
                resultats.push({
                  url: `https://example.com/${label}.txt`,
                  title: `[${label}] CODE=${res.status} LEN=${texte.length} TITLE="${titre}" DEBUT=${texte.slice(0, 150).replace(/\s+/g, " ")}`,
                  name: "Test PurStream",
                  quality: "unknown",
                  isDirect: true
                });
              } catch (e) {
                resultats.push({
                  url: `https://example.com/${label}-err.txt`,
                  title: `[${label}] ERREUR=${String(e).slice(0, 120)}`,
                  name: "Test PurStream",
                  quality: "unknown",
                  isDirect: true
                });
              }
            });
          }
          yield test("HOME", SITE + "/");
          yield test("SEARCH", SITE + "/?s=test");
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
