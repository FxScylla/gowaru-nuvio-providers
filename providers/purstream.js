/**
 * purstream - Built from src/purstream/
 * Generated: 2026-12-11T18:30:21.045821026Z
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

  // src/purstream/index.js
  var require_index = __commonJS({
    "src/purstream/index.js"(exports, module) {
      var API_BASE = "https://api.purstream.eat/api/v1";
      function getStreams(tmdbId, mediaType) {
        return __async(this, null, function* () {
          const resultats = [];
          try {
            const urlSearch = `${API_BASE}/search-bar/search/?q=Matrix`;
            const res = yield fetch(urlSearch, {
              headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" }
            });
            const text = yield res.text();
            resultats.push({
              url: "https://example.com/search.txt",
              title: `[SEARCH] CODE=${res.status} LEN=${text.length} DEBUT=${text.slice(0, 150).replace(/\s+/g, " ")}`,
              name: "Diag",
              quality: "unknown",
              isDirect: true
            });
          } catch (e) {
            resultats.push({
              url: "https://example.com/search-err.txt",
              title: `[SEARCH] ERREUR=${String(e).slice(0, 80)}`,
              name: "Diag",
              quality: "unknown",
              isDirect: true
            });
          }
          try {
            const urlStream = `${API_BASE}/stream/2633`;
            const res = yield fetch(urlStream, {
              headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" }
            });
            const text = yield res.text();
            resultats.push({
              url: "https://example.com/stream.txt",
              title: `[STREAM] CODE=${res.status} LEN=${text.length} DEBUT=${text.slice(0, 150).replace(/\s+/g, " ")}`,
              name: "Diag",
              quality: "unknown",
              isDirect: true
            });
          } catch (e) {
            resultats.push({
              url: "https://example.com/stream-err.txt",
              title: `[STREAM] ERREUR=${String(e).slice(0, 80)}`,
              name: "Diag",
              quality: "unknown",
              isDirect: true
            });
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
