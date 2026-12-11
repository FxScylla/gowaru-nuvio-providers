/**
 * purstream-test - Built from src/purstream-test/
 * Generated: 2026-12-11T17:43:15.373995329Z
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
          let resultat = "pas de reponse";
          try {
            const res = yield fetch(SITE, {
              headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
              }
            });
            const texte = yield res.text();
            resultat = `CODE=${res.status} | LONGUEUR=${texte.length} | DEBUT=${texte.slice(0, 100).replace(/\s+/g, " ")}`;
          } catch (e) {
            resultat = `ERREUR=${String(e).slice(0, 150)}`;
          }
          return [{
            url: "https://example.com/test.txt",
            title: resultat,
            name: "Test PurStream",
            quality: "unknown",
            isDirect: true
          }];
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
