# Webflix → webflix.life — note de test (2026-12-11)

## Ce qui change

- **Domaine** : le provider `Webflix` cible maintenant `https://webflix.life/` (API, `Referer`/`Origin`). Plus aucune référence à `webflix.art` ne reste dans le code ni dans le bundle compilé.
- **Source de flux 1 (chemin rapide)** : fichier MP4 direct « FastFlux » (1 requête API + 1 sonde HEAD), avec le `Referer: https://webflix.life/` exigé par le CDN.
- **Source de flux 2** : embeds HLS publics VF / VOSTFR (« nexus », sans cookie ni captcha), manifeste vérifié avant retour.
- **Source de flux 3 (dernier recours)** : fiches du site (recherche par titre → fiche → lien direct ou lecteur uqload).
- **Garde d'identité (nouveauté)** : pour un film absent de son catalogue, l'amont peut servir l'épisode S1E1 d'une **série de même numéro TMDB** (constaté sur 3 films de l'échantillon, ex. *Shoppen* → « Les Sauvages S1E1 », 20 min). Le titre réel de la page lecteur et la durée annoncée sont confrontés à la demande, et le flux est écarté si c'est un autre contenu.
- Fichiers modifiés : `src/webflix/{config,http,extractor,index}.js`, `src/utils/metadata.js` (durée du film exposée, +1 champ), `manifest.json` (description, logo `https://webflix.life/Webflix.png`, version 0.2.0), `README.md`, `AGENTS.md` (note de diagnostic), `providers/webflix.js` (compilé).

## Tests réalisés (bundle compilé, harnais Node, chaque flux re-sondé)

| Lot | Cas | Avec ≥ 1 flux | Flux validés (200/206 + magic MP4/`#EXTM3U`) | Durée médiane / max |
|---|---|---|---|---|
| Films (30 id fixes : classiques, films d'animation japonaise, cas douteux) | 31 | 28 (90 %) | 28 / 28 | 1,0 s / 21,1 s |
| Séries et animes | 18 | 15 (83 %) | 32 / 32 | 3,1 s / 28,6 s |
| Réglage `language=vostfr` (seul) | 2 | 2 | 4 / 4 (VOSTFR uniquement) | 4,5 s / 4,8 s |
| Réglage `excludeHosts=uqload` (seul) | 1 | 1 | 1 / 1 (flux uqload écartés) | 4,4 s |
| Réglage `language=vf` | 3 | 2 (voir limite nexus) | 2 / 2 | — |

Aucun cas au-delà de 45 s (budget interne 40 s, timeout provider 45 s).

**Cas à 0 flux attendus** : films 1736, 899, 1420 (épisode d'une autre série écarté par la garde, aucune autre source sur le site) ; *Breaking Bad* S6E1 (saison absente), *Dal Ja's Spring* S1E1 (aucune source), *One Piece* S22E1089 (épisode non disponible).

**Vérifié à part** : FastFlux sert le bon film pour de vrais id TMDB (96/96 titres concordants), 0 fichier mort sur 34 ; les id du site sont bien des id TMDB pour les films comme pour les séries.

## Limites constatées

- **Nexus est sensible à la charge** : avec 4 processus de test en parallèle, la voie nexus répond « indisponible » partout (23–31 s par cas) ; seul, tout revient (One Piece S1E1 → 5 flux, Demon Slayer S1E1 → 4). La disponibilité VF de cette voie varie aussi d'un passage à l'autre (deux films servis en VOSTFR seul).
- **Films d'animation japonaise** : fichier VF seul par défaut (24/24 fichiers sont rangés sous `/movies/`) ; le VOSTFR de l'embed n'est ajouté que si la préférence est VOSTFR.
- Les lecteurs tiers gated ou morts ne sont pas utilisés (Zenix : Turnstile ; frembed, dsvplay, kakaflix : morts) — par choix, aucun contournement de captcha n'est écrit.
- Certains flux HLS nexus sont d'anciennes sources limitées à 360p/480p.

## Non terminé

- **Vague « catalogue » (59 films du catalogue du site)** : pas terminée dans le temps imparti ; l'échantillon lancé sous 4 processus parallèles a subi la limite nexus ci-dessus et n'est pas concluant.
- **Pas de test sur appareil** (NuvioTV / NuvioMobile) : les durées et l'enchaînement séquentiel des requêtes sur TV sont déduits du code des apps, pas mesurés.

## Pour appliquer

```bash
cd gowaru-nuvio-providers
git apply webflix-webflix-life.patch      # ou copier directement download/webflix.js dans providers/
node build.js --minify webflix             # contrôle : le bundle reconstruit doit être identique
```
