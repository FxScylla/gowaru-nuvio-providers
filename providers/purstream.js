/**
 * purstream - Built from src/purstream/
 * Generated: 2026-12-11T18:42:11.369531315Z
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
      function getStreams() {
        return __async(this, null, function* () {
          var _a, _b, _c, _d, _e, _f;
          try {
            const res = yield fetch("https://api.purstream.eat/api/v1/search-bar/search/?q=Matrix", {
              headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" }
            });
            const json = yield res.json();
            const movies = ((_c = (_b = (_a = json.data) == null ? void 0 : _a.items) == null ? void 0 : _b.movies) == null ? void 0 : _c.items) || [];
            return [{
              url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8",
              title: `Trouv\xE9: ${movies.length} films. Premier ID: ${(_d = movies[0]) == null ? void 0 : _d.id} | Titre: ${((_e = movies[0]) == null ? void 0 : _e.title) || ((_f = movies[0]) == null ? void 0 : _f.name)}`,
              name: "Diag",
              quality: "auto",
              isDirect: true
            }];
          } catch (e) {
            return [{ url: "https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8", title: "Erreur: " + e, name: "Diag", quality: "auto", isDirect: true }];
          }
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
