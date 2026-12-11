/**
 * purstream-test - Built from src/purstream-test/
 * Generated: 2026-12-11T17:54:27.184667155Z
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
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8"
              }
            });
            const texte = yield res.text();
            const lower = texte.toLowerCase();
            const indices = [];
            if (lower.includes("cloudflare")) indices.push("CLOUDFLARE");
            if (lower.includes("just a moment")) indices.push("CHALLENGE");
            if (lower.includes("redirect")) indices.push("REDIRECT");
            if (lower.includes("location.href")) indices.push("JS_REDIRECT");
            if (lower.includes('http-equiv="refresh"')) indices.push("META_REFRESH");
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
