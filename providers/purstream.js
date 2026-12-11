/**
 * purstream - Built from src/purstream/
 * Generated: 2026-12-11T18:21:28.018287993Z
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
      var TMDB_API_KEY = "439c478a771f35c5ea0e6d5598d7b60b";
      function getTitleFromTmdb(tmdbId, mediaType) {
        return __async(this, null, function* () {
          try {
            const url = `https://api.themoviedb.org/3/${mediaType}/${tmdbId}?api_key=${TMDB_API_KEY}&language=fr-FR`;
            const res = yield fetch(url);
            const json = yield res.json();
            return json.title || json.name || json.original_title || json.original_name;
          } catch (e) {
            return null;
          }
        });
      }
      function searchPurstream(query, mediaType) {
        return __async(this, null, function* () {
          try {
            const url = `${API_BASE}/search-bar/search/?q=${encodeURIComponent(query)}`;
            const res = yield fetch(url, {
              headers: {
                "User-Agent": "Mozilla/5.0",
                "Accept": "application/json"
              }
            });
            const json = yield res.json();
            if (json.data && json.data.items) {
              const item = json.data.items.find((i) => i.type === mediaType) || json.data.items[0];
              return item;
            }
          } catch (e) {
            console.log("Erreur search:", e);
          }
          return null;
        });
      }
      function getStreamUrl(mediaId) {
        return __async(this, null, function* () {
          try {
            const url = `${API_BASE}/stream/${mediaId}`;
            const res = yield fetch(url, {
              headers: {
                "User-Agent": "Mozilla/5.0",
                "Accept": "application/json"
              }
            });
            const json = yield res.json();
            if (json.data && json.data.items && json.data.items.sources) {
              return json.data.items.sources;
            }
          } catch (e) {
            console.log("Erreur stream:", e);
          }
          return [];
        });
      }
      function getStreams(tmdbId, mediaType, season, episode) {
        return __async(this, null, function* () {
          const title = yield getTitleFromTmdb(tmdbId, mediaType);
          if (!title) return [];
          const media = yield searchPurstream(title, mediaType);
          if (!media || !media.id) return [];
          const sources = yield getStreamUrl(media.id);
          return sources.map((source) => ({
            url: source.stream_url,
            title: source.source_name || "PurStream",
            quality: source.source_name.includes("1080") ? "1080p" : "auto",
            language: "fr",
            name: "PurStream",
            isDirect: true,
            headers: {
              "Referer": SITE + "/"
            }
          }));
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
