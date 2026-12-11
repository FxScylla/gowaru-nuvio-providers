/**
 * purstream - Built from src/purstream/
 * Generated: 2026-12-11T19:21:25.395885362Z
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
      var SITE = "https://purstream.eat";
      var TMDB_API_KEY = "178dcc27f86bbec820533ed654e8ad24";
      function cleanTitle(str) {
        return String(str || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^(the|le|la|les|un|une|l')\s+/i, "").replace(/[^a-z0-9]/g, "");
      }
      function getStreams(tmdbId, mediaType) {
        return __async(this, null, function* () {
          var _a, _b, _c, _d, _e;
          let logs = [];
          let title = null;
          try {
            const url = `https://api.themoviedb.org/3/${mediaType}/${tmdbId}?api_key=${TMDB_API_KEY}&language=fr-FR`;
            const res = yield fetch(url);
            const json = yield res.json();
            title = json.title || json.name || json.original_title || json.original_name;
          } catch (e) {
            return [];
          }
          if (!title) return [];
          let mediaId = null;
          try {
            const url = `${API_BASE}/search-bar/search/?q=${encodeURIComponent(title)}`;
            const res = yield fetch(url, { headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" } });
            const json = yield res.json();
            const key = mediaType === "tv" ? "series" : "movies";
            const items = ((_c = (_b = (_a = json.data) == null ? void 0 : _a.items) == null ? void 0 : _b[key]) == null ? void 0 : _c.items) || [];
            const cleanSearchTitle = cleanTitle(title);
            let bestMatch = items.find((item) => cleanTitle(item.title || item.name) === cleanSearchTitle);
            if (!bestMatch) {
              bestMatch = items.find((item) => {
                const itemTitle = cleanTitle(item.title || item.name);
                return itemTitle.includes(cleanSearchTitle) || cleanSearchTitle.includes(itemTitle);
              });
            }
            if (!bestMatch && items.length > 0) {
              const firstItemTitle = cleanTitle(items[0].title || items[0].name);
              if (firstItemTitle.startsWith(cleanSearchTitle.substring(0, 4))) {
                bestMatch = items[0];
              }
            }
            if (bestMatch) {
              mediaId = bestMatch.id;
              logs.push(`Trouv\xE9: ${bestMatch.title || bestMatch.name}`);
            }
          } catch (e) {
          }
          if (!mediaId) {
            return [{
              url: "https://example.com/err.m3u8",
              title: `Rien trouv\xE9 pour "${title}" sur PurStream`,
              name: "Diagnostic",
              quality: "auto",
              isDirect: true
            }];
          }
          try {
            const url = `${API_BASE}/stream/${mediaId}`;
            const res = yield fetch(url, { headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" } });
            const json = yield res.json();
            const sources = ((_e = (_d = json.data) == null ? void 0 : _d.items) == null ? void 0 : _e.sources) || [];
            if (sources.length === 0) {
              return [{
                url: "https://example.com/err.m3u8",
                title: `Fiche trouv\xE9e (${logs.join(", ")}) mais 0 flux disponible`,
                name: "Diagnostic",
                quality: "auto",
                isDirect: true
              }];
            }
            return sources.map((source) => ({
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
