# Mise à jour Webflix → webflix.life

Ce dossier contient la mise à jour du provider **Webflix** appliquée à ce dépôt :

- `source.patch` : modifications de `src/utils/metadata.js`, `manifest.json`, `README.md` et `AGENTS.md`.
- `overlay/` : nouvelles versions complètes de `src/webflix/config.js`, `http.js` et `extractor.js`.
- `NOTE-DE-TEST.md` : tests réalisés et limites constatées.
- `APPLIQUE` : date à laquelle le workflow `.github/workflows/webflix-life.yml` a appliqué le tout.

Le workflow a apporté l'arbre de référence du dépôt amont
(`Gowaru/gowaru-nuvio-providers`, commit `05c55af210a6a10749de9283a5de8b6dcdc25d29`, licence GPL-3.0),
a appliqué ces fichiers puis a reconstruit `providers/webflix.js` avec `node build.js --minify webflix`.
Le bundle obtenu a la même empreinte (bannière et identifiant de build exclus) que la version testée.

Pour reconstruire le bundle après une modification du code :

```bash
npm ci
node build.js --minify webflix
```
