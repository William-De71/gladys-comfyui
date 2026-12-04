# Gladys ComfyUI

[English](README.md) · **Français** · [Deutsch](README.de.md) · [Español](README.es.md)

[![Licence : Apache-2.0](https://img.shields.io/badge/licence-Apache--2.0-blue.svg)](LICENSE)
[![Dernière version](https://img.shields.io/github/v/release/William-De71/gladys-comfyui?sort=semver)](https://github.com/William-De71/gladys-comfyui/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-comfyui/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-comfyui/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![ComfyUI pour Gladys Assistant](cover.jpg)

Intégration externe [Gladys Assistant](https://gladysassistant.com) pour **ComfyUI**, l'outil libre de génération d'images que vous faites tourner sur votre propre ordinateur : Gladys lui demande des images depuis les scènes et le tableau de bord, et les affiche comme une caméra. Tout reste sur votre réseau : ni cloud, ni compte, ni clé d'API.

Documentation utilisateur : [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

Non affiliée à Comfy Org. Testée contre un ComfyUI 0.47.0 réel (sur le processeur, avec un workflow sans modèle) ; pas encore avec une carte graphique et un vrai checkpoint.

## Fonctionnalités

- **Générer une image** depuis une scène ou un formulaire du tableau de bord : un workflow texte vers image intégré pour les checkpoints Stable Diffusion 1.5 et SDXL, ou jusqu'à **trois de vos propres workflows** (Flux, LoRA, agrandissement…) exportés avec « Exporter (API) ».
- Votre texte va là où le workflow indique `{{prompt}}` (et `{{negative_prompt}}`), sinon dans les encodeurs de texte reliés au sampler ; chaque sampler reçoit la graine de la génération (aléatoire, ou celle que vous donnez).
- **Un appareil** : la dernière image comme image de caméra (prête pour « Envoyer une image de caméra »), l'état, la file d'attente et la durée de la dernière génération.
- **2 déclencheurs de scène**, **3 actions de scène** et **3 widgets** (ci-dessous), un bouton **Tester la connexion** qui liste les checkpoints et vérifie vos workflows.
- En direct : le WebSocket de ComfyUI dit quand une image est prête et où en est la génération ; reconnexion progressive quand l'ordinateur se met en veille.
- Quatre langues partout : anglais, français, allemand, espagnol.

## Fonctionnement

![Architecture : le conteneur de l'intégration dialogue avec Gladys et, sur le réseau local, avec le serveur ComfyUI de votre ordinateur (illustration)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[(Gladys)] -- "REST /api/integration/v1/* + WebSocket" --> I[conteneur gladys-comfyui]
  I -- "appareil, image de caméra, événements de scène, widgets" --> G
  I -- "POST /prompt, GET /history, /queue, /view?preview=jpeg" --> C[serveur ComfyUI :8188]
  C -- "WebSocket /ws : status, progress, execution" --> I
  S[(/data : state.json, images/)] -- "générations déjà traitées, 12 dernières images" --> I
```

D'une scène à une image :

```mermaid
sequenceDiagram
  participant U as Utilisateur
  participant G as Gladys
  participant I as Intégration
  participant C as ComfyUI
  U->>G: Découverte, ajout de « ComfyUI »
  G->>I: action de scène generate_image (« notre maison sous la neige »)
  I->>C: POST /prompt (workflow + texte + graine + branche d'aperçu)
  C-->>I: WebSocket : execution_start, progress 10/25…
  C-->>I: WebSocket : status, file vide
  I->>C: GET /history, GET /view?preview=jpeg
  I->>G: image de caméra de l'appareil ComfyUI
  I-->>G: sorties de l'action : done, graine, durée, adresse de l'image
  G->>G: la scène envoie l'image de caméra sur Telegram
```

### Transport

`transports: ["local"]` : l'intégration ne parle qu'au serveur ComfyUI dont vous donnez l'adresse, en HTTP et WebSocket sur votre réseau. Vos textes et vos images ne sortent jamais de chez vous. `/data` garde les générations déjà traitées (un redémarrage ne déclenche jamais deux fois), les 12 dernières générations et leur petit JPEG.

## Appareils et fonctionnalités

| Fonctionnalité                  | Catégorie / type             | Unité | Notes                                       |
| ------------------------------- | ---------------------------- | ----- | ------------------------------------------- |
| Dernière image                  | `camera` / `image`           | —     | JPEG ≤ 110 Ko, depuis un aperçu de 0,25 Mpx |
| État                            | `text` / `text`              | —     | Au repos, Génération en cours, Hors ligne…  |
| File d'attente                  | `counter-sensor` / `integer` | —     | générations en cours et en attente          |
| Durée de la dernière génération | `duration` / `decimal`       | s     | de la dernière génération terminée          |

Un appareil par intégration (le serveur de la configuration). Toutes les fonctionnalités sont en lecture seule.

## Déclencheurs, actions de scène et widgets

![Illustration générée des trois widgets : l'image générée avec ses boutons « Générer » et « Variante », les dernières images, et le serveur ComfyUI — pas une capture d'écran](docs/assets/widgets.fr.png)

Widgets :

- **Image générée** : la dernière image, son texte, l'état (avec le pourcentage de la génération en cours), **Générer** (un formulaire : texte, workflow, graine) et **Variante** (même texte, nouvelle graine).
- **Dernières images** : les 12 dernières images en grille, un badge (durée, échec, arrêtée), le détail au toucher (texte, workflow, graine, durée, erreur, fichier).
- **Serveur ComfyUI** : file d'attente, VRAM et RAM libres, dernière durée, version et carte graphique, **Arrêter**, **Vider la file**, **Libérer la mémoire**.

Déclencheurs : **Une image est prête**, **Une génération échoue** — pour les images demandées depuis le tableau de bord ou faites dans ComfyUI (filtres : demandée par, workflow). Une image demandée par une scène ne les déclenche jamais : la scène a déjà le résultat dans les sorties de son action, et une scène reliée à « une image est prête » qui génère une image tournerait en boucle.

Actions : **Générer une image** (texte, prompt négatif, workflow, graine, attente jusqu'à 105 s ; sorties : statut, identifiant, graine, durée, adresse de l'image complète), **Arrêter la génération** (et vider la file), **Libérer la mémoire de ComfyUI** (décharger les modèles).

Exemples :

- Chaque matin à 7 h → générer « notre maison sous {{la météo}}, aquarelle », puis l'afficher sur le tableau de bord.
- Quand on sonne à Noël → générer une carte de Noël et envoyer l'image de caméra sur Telegram.
- Quand le PC de jeu démarre → libérer la mémoire de ComfyUI.

## Prérequis

- Gladys Assistant **5.3.0** ou plus récent (les instances plus anciennes ne peuvent pas l'installer).
- Un serveur ComfyUI joignable depuis Gladys : lancé avec `--listen` (par exemple `python main.py --listen 0.0.0.0`), port 8188 par défaut.
- Pour le workflow intégré : un checkpoint Stable Diffusion 1.5 ou SDXL dans `models/checkpoints`. Pour le reste : votre propre workflow.

## Installation

- **Depuis le store** : Intégrations → ComfyUI → Installer.
- **Depuis l'URL du dépôt** : Intégrations → intégration externe → `https://github.com/William-De71/gladys-comfyui`.
- **Mode développeur** : lancez `npm start` avec les variables fournies par Gladys (voir Développement).

## Configuration

| Champ ou bouton                     | Défaut      | Rôle                                                        |
| ----------------------------------- | ----------- | ----------------------------------------------------------- |
| Adresse du serveur ComfyUI          | —           | Obligatoire, `http://192.168.1.20:8188`                     |
| Jeton d'accès (facultatif)          | —           | Jeton Bearer d'un proxy inverse, secret                     |
| Checkpoint                          | le premier  | Workflow intégré : fichier de `models/checkpoints`          |
| Largeur, hauteur                    | 1024        | Workflow intégré, 64 à 2048 px                              |
| Étapes, échelle CFG                 | 25, 7       | Workflow intégré                                            |
| Sampler, planificateur              | euler       | Workflow intégré                                            |
| Prompt négatif                      | blurry…     | Sauf si une scène dit autre chose                           |
| Workflow 1 à 3, et leur nom         | —           | Le JSON de « Exporter (API) »                               |
| Suivre toutes les images de ComfyUI | oui         | Afficher aussi les images faites dans ComfyUI, déclencheurs |
| Langue des textes de l'appareil     | automatique | Noms des fonctionnalités et état                            |
| Tester la connexion                 | —           | Version, checkpoints, état de vos workflows                 |

## Utilisation

1. Saisissez l'adresse du serveur, puis cliquez sur **Tester la connexion** (Intégrations → ComfyUI → Configuration).
2. **Découverte**, puis ajoutez l'appareil **ComfyUI**.
3. Ajoutez les widgets **Image générée**, **Dernières images** et **Serveur ComfyUI** à un tableau de bord.
4. Créez des scènes avec les actions et les déclencheurs ; « Envoyer une image de caméra » envoie la dernière image de l'appareil ComfyUI.

## Développement

```bash
npm install
npm test                       # node --test, sans jamais toucher au réseau
npm run lint                   # ESLint
npm run format:check           # Prettier
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg depuis docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<langue>.png
```

En local, le SDK lit `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` et `GLADYS_INTEGRATION_SELECTOR` (fournis par Gladys en mode développeur), et l'intégration lit `TZ` (première estimation de la langue). `DEBUG=gladys-integration-sdk` affiche les journaux du SDK. Un ComfyUI de test tourne sur le processeur : `python main.py --cpu --listen` ; un workflow `EmptyImage → SaveImage` avec `{{prompt}}` dans le préfixe du fichier n'a besoin d'aucun modèle.

Les tests couvrent le client (routes, jeton, aperçu de `/view`, erreurs), les workflows (graphe intégré, workflows collés et leurs erreurs, marqueurs, encodeurs de texte à travers le guidage Flux, graines, branche d'aperçu, entrées d'historique), l'appareil (champs exigés par la Découverte, couples catégorie / type), les événements de scène, les widgets (`validateWidgetContent`, `validateWidgetImage`), le manifeste, les quatre langues, le script de release, et toute l'intégration contre le faux Gladys du SDK, un faux client et un faux WebSocket (génération depuis les scènes et les widgets, déclencheurs, absence de boucle, qualité JPEG, hors ligne, jeton refusé, reconnexion, redémarrage). `test/structure.test.js` fige chaque clé stockée chez les utilisateurs.

## Processus de release

![Pipeline de release (illustration)](docs/assets/release-pipeline.svg)

Chaque fusion sur `main` lance la CI, puis calcule la version à partir des [Conventional Commits](https://www.conventionalcommits.org/fr/) depuis le dernier tag : `feat` → mineure, `fix` / `perf` → correctif, `!` ou `BREAKING CHANGE` → majeure (une mineure avant 1.0.0) ; `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` seuls ne publient rien. La section du changelog est générée, le tag poussé, l'image multi-architecture construite, puis `main` reçoit le commit de release, la GitHub Release est créée et un dernier job vérifie l'image publique, le validateur du store et le topic.

- Le titre de la pull request devient le commit squash, puis la ligne du changelog : écrivez-le en anglais, pour l'utilisateur (`pr-title.yml` le vérifie). Ne modifiez jamais `CHANGELOG.md` à la main.
- La 1.0.0 est une décision : Actions → Release → Run workflow avec `release-as: 1.0.0`. `dry-run` affiche la version et les notes sans rien publier.
- **Branche protégée** : des rulesets imposent une pull request sur `main` et verrouillent les tags `v*` ; seuls le mainteneur et les deploy keys passent. La release pousse avec la deploy key de l'environnement `release` (secret `RELEASE_DEPLOY_KEY`, `main` seulement) : un run lancé depuis une autre branche ne l'obtient jamais. `build.yml` et `github-release.yml` ne démarrent pas sur un tag : la release les appelle, ou lancez-les à la main (Actions → Run workflow, avec `version` pour l'image) pour terminer une release.
- Après la première release, rendez le package `ghcr.io` public (Package settings → Change visibility), sinon Gladys ne peut pas le télécharger.

## Dépannage

Voir [docs/fr.md](docs/fr.md#dépannage). Signalez un problème avec les versions de Gladys, de l'intégration et de ComfyUI, votre carte graphique, le résultat de « Tester la connexion » et les journaux de l'intégration. Ne collez jamais votre jeton d'accès.

## Contribuer

Les issues et pull requests sont les bienvenues. Lancez `npm run format:check && npm run lint && npm test` avant d'ouvrir une pull request, et gardez inchangés chaque identifiant externe et chaque clé stockée (voir [CLAUDE.md](CLAUDE.md)).

## Sécurité

Voir [SECURITY.md](SECURITY.md) : signalez les vulnérabilités en privé. ComfyUI n'a aucune authentification : toute personne de votre réseau qui atteint le port 8188 peut l'utiliser, avec ou sans Gladys. Gardez-le sur votre réseau local (ne l'ouvrez jamais sur Internet), ou placez-le derrière un proxy inverse qui demande un jeton et donnez ce jeton à l'intégration (un champ `secret` : jamais journalisé, jamais écrit dans `/data`).

## Captures à venir

Les images ci-dessus sont des illustrations, pas des captures d'écran. Les vraies captures iront dans `docs/assets/screenshots/` (PNG, 1280 × 800) : `configuration.png` (adresse et « Tester la connexion »), `discovery.png`, `device.png` (la caméra de l'appareil ComfyUI), `scene.png` (l'action « Générer une image »).

## Licence

[Licence Apache 2.0](LICENSE) — voir aussi [NOTICE](NOTICE). ComfyUI est un projet de Comfy Org (GPL-3.0) ; ses routes viennent de son code source et de son `openapi.yaml`, aucun code n'a été copié. Merci à la documentation et au SDK de Gladys.
