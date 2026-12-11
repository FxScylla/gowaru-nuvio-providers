/**
 * purstream - Built from src/purstream/
 * Generated: 2026-12-11T19:05:11.312911259Z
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
            logs.push(`TMDB=${res.status} (Titre: ${title})`);
          } catch (e) {
            logs.push(`TMDB_ERR=${String(e).slice(0, 30)}`);
          }
          if (!title) {
            return [{ url: "https://example.com/err.m3u8", title: logs.join(" | "), name: "PurStream Diag", quality: "auto", isDirect: true }];
          }
          let mediaId = null;
          try {
            const url = `${API_BASE}/search-bar/search/?q=${encodeURIComponent(title)}`;
            const res = yield fetch(url, { headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" } });
            const json = yield res.json();
            const key = mediaType === "tv" ? "series" : "movies";
            const items = ((_c = (_b = (_a = json.data) == null ? void 0 : _a.items) == null ? void 0 : _b[key]) == null ? void 0 : _c.items) || [];
            const target = title.toLowerCase().replace(/[^a-z0-9]/g, "");
            const exactMatch = items.find((item) => {
              const itemTitle = (item.title || item.name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
              return itemTitle === target;
            });
            const bestMatch = exactMatch || items[0];
            if (bestMatch) {
              mediaId = bestMatch.id;
              logs.push(`SEARCH OK (ID: ${mediaId}, Titre: ${bestMatch.title || bestMatch.name})`);
            } else {
              logs.push(`SEARCH=0 items`);
            }
          } catch (e) {
            logs.push(`SEARCH_ERR=${String(e).slice(0, 30)}`);
          }
          if (!mediaId) {
            return [{ url: "https://example.com/err.m3u8", title: logs.join(" | "), name: "PurStream Diag", quality: "auto", isDirect: true }];
          }
          try {
            const url = `${API_BASE}/stream/${mediaId}`;
            const res = yield fetch(url, { headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/json" } });
            const json = yield res.json();
            const sources = ((_e = (_d = json.data) == null ? void 0 : _d.items) == null ? void 0 : _e.sources) || [];
            logs.push(`STREAM OK (${sources.length} sources)`);
            if (sources.length > 0) {
              return sources.map((source) => ({
                url: source.stream_url,
                title: source.source_name || "PurStream",
                // On affiche le vrai nom pour que tu voies le flux
                quality: source.source_name.includes("1080") ? "1080p" : "auto",
                name: "PurStream",
                isDirect: true,
                headers: { "Referer": SITE + "/", "Origin": SITE }
              }));
            }
          } catch (e) {
            logs.push(`STREAM_ERR=${String(e).slice(0, 30)}`);
          }
          return [{ url: "https://example.com/err.m3u8", title: logs.join(" | "), name: "PurStream Diag", quality: "auto", isDirect: true }];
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
