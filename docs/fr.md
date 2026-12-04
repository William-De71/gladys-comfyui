# ComfyUI

## Présentation

Cette intégration relie Gladys à **ComfyUI**, l'outil libre de génération d'images que vous faites tourner sur votre propre ordinateur. Gladys lui demande des images depuis vos scènes et le tableau de bord, et affiche la dernière comme une caméra : sur un tableau de bord, dans une notification, sur Telegram avec « Envoyer une image de caméra ».

Tout reste sur votre réseau : Gladys parle à votre serveur ComfyUI en HTTP et WebSocket, sans cloud, sans compte et sans clé d'API.

Ce que vous obtenez :

- l'appareil **ComfyUI** : la dernière image (caméra), l'état, la file d'attente, la durée de la dernière génération ;
- trois widgets : l'**Image générée** (avec un formulaire « Générer »), les **Dernières images** en grille, le **Serveur ComfyUI** (file, mémoire libre, arrêt) ;
- deux déclencheurs de scène : **Une image est prête**, **Une génération échoue** ;
- trois actions de scène : **Générer une image**, **Arrêter la génération**, **Libérer la mémoire de ComfyUI**.

## Prérequis

- Gladys Assistant 5.3.0 ou plus récent.
- ComfyUI installé sur un ordinateur de votre réseau, idéalement avec une carte graphique (NVIDIA, AMD ou Apple Silicon). Lancez-le avec `--listen` pour que Gladys l'atteigne, par exemple `python main.py --listen 0.0.0.0` (port 8188 par défaut).
- Pour le workflow intégré, un checkpoint Stable Diffusion 1.5 ou SDXL dans le dossier `models/checkpoints` de ComfyUI. Flux, la vidéo et les autres modèles fonctionnent avec vos propres workflows.

ComfyUI n'a pas de mot de passe : toute personne de votre réseau peut l'utiliser. N'ouvrez jamais son port sur Internet.

## Configuration

1. **Adresse du serveur ComfyUI** : l'adresse IP de l'ordinateur et le port, par exemple `http://192.168.1.20:8188`.
2. **Jeton d'accès** : laissez-le vide, sauf si votre ComfyUI est derrière un proxy inverse qui demande un jeton `Authorization: Bearer`.
3. **Workflow intégré** : le checkpoint (vide : le premier du serveur), la taille, les étapes, l'échelle CFG, le sampler, le planificateur et le prompt négatif. Les valeurs par défaut conviennent à SDXL.
4. **Vos propres workflows** (jusqu'à trois) : dans ComfyUI, ouvrez le workflow, puis **Workflow → Exporter (API)**. Ouvrez le fichier enregistré avec un éditeur de texte, copiez tout et collez-le dans le champ, puis donnez un nom au workflow. Gladys met votre texte là où le workflow indique `{{prompt}}` (tapez-le dans la zone de texte de votre workflow avant l'export), sinon dans le nœud de texte relié au sampler ; le prompt négatif va dans `{{negative_prompt}}` ou le nœud de texte négatif ; chaque sampler reçoit la graine.
5. **Suivre toutes les images de ComfyUI** : afficher aussi les images que vous faites depuis ComfyUI, et déclencher « Une image est prête » pour elles.
6. Cliquez sur **Tester la connexion** : la version, la carte graphique, les checkpoints et l'état de chacun de vos workflows s'affichent.

## Utilisation

### Appareils

Ouvrez **Découverte**, puis ajoutez l'appareil **ComfyUI**. Ses fonctionnalités :

- **Dernière image** : une caméra, mise à jour à chaque nouvelle image (un petit JPEG d'environ 512 × 512 px ; l'image complète reste dans le dossier `output` de ComfyUI) ;
- **État** : Au repos, Génération en cours, Hors ligne, Accès refusé ;
- **File d'attente** : les images en cours de génération et en attente ;
- **Durée de la dernière génération**, en secondes.

### Widgets du tableau de bord

![Illustration générée des trois widgets : l'image générée avec ses boutons « Générer » et « Variante », les dernières images en grille, et le serveur ComfyUI — pas une capture d'écran](https://raw.githubusercontent.com/William-De71/gladys-comfyui/main/docs/assets/widgets.fr.png)

- **Image générée** : la dernière image et son texte, l'avancement de l'image en cours, **Générer** (tapez un texte, choisissez un workflow, éventuellement une graine) et **Variante** (le même texte avec une nouvelle graine).
- **Dernières images** : les 12 dernières images ; touchez-en une pour voir son texte, son workflow, sa graine, sa durée et son nom de fichier.
- **Serveur ComfyUI** : file d'attente, mémoire libre de la carte graphique et de l'ordinateur, dernière durée, version, et les boutons **Arrêter**, **Vider la file** et **Libérer la mémoire**.

### Scènes

Action **Générer une image** : le texte (les variables de scène fonctionnent), le prompt négatif (vide : celui de la configuration), le workflow, la graine (vide : une nouvelle image à chaque fois) et « Attendre l'image ». L'action attend jusqu'à 105 secondes, puis donne le statut (`done` ou `queued`), l'identifiant, la graine, la durée et l'adresse de l'image complète. Au-delà de 105 secondes la scène continue, et l'image arrive sur la caméra quand elle est prête. Pour l'envoyer, ajoutez « Envoyer une image de caméra » avec l'appareil ComfyUI après l'action.

Action **Arrêter la génération** : arrête l'image en cours, et vide la file d'attente si vous le demandez.

Action **Libérer la mémoire de ComfyUI** : décharge les modèles de la carte graphique, avant un jeu par exemple.

Déclencheurs **Une image est prête** et **Une génération échoue** : pour les images demandées depuis le tableau de bord ou faites dans ComfyUI (filtres : demandée par, workflow). Une image demandée par une scène ne les déclenche jamais, pour qu'une scène ne puisse pas s'appeler elle-même en boucle : cette scène a déjà le résultat dans les sorties de son action.

Exemples :

- Chaque matin à 7 h → générer « notre maison sous la neige, aquarelle » avec le workflow intégré → afficher le widget Image générée sur la tablette de la cuisine.
- Quand on sonne à Noël → générer une carte de Noël → envoyer l'image de caméra de ComfyUI sur Telegram.
- Quand l'ordinateur de jeu démarre → libérer la mémoire de ComfyUI.

### Transport

En local uniquement : Gladys parle à l'adresse que vous avez donnée, en HTTP et WebSocket. Vos textes et vos images ne sortent jamais de chez vous. L'intégration garde les 12 dernières images (petit JPEG) et les générations déjà traitées dans son propre dossier `/data`.

## Dépannage

- **« ComfyUI ne répond pas »** : vérifiez l'adresse et le port, que ComfyUI tourne, et qu'il a été lancé avec `--listen` (sans lui, il ne répond que sur l'ordinateur lui-même). Un pare-feu sur l'ordinateur peut aussi bloquer le port 8188.
- **« Aucun checkpoint dans models/checkpoints »** : placez un checkpoint dans ce dossier et redémarrez ComfyUI, ou utilisez votre propre workflow.
- **« Value not in list » à la génération** : le checkpoint ou un modèle nommé dans un workflow n'est pas sur le serveur ; « Tester la connexion » liste les checkpoints.
- **« enregistré au format de l'interface »** : le workflow a été enregistré avec « Enregistrer » ou « Exporter » ; utilisez **Exporter (API)**.
- **« aucune place pour le texte »** : tapez `{{prompt}}` dans la zone de texte de votre workflow, exportez-le à nouveau avec Exporter (API) et collez-le à nouveau.
- **L'action répond « queued »** : l'image a pris plus de 105 secondes ; elle apparaîtra sur la caméra une fois prête. Réduisez la taille ou les étapes pour une image plus rapide.
- **Pas d'image sur la caméra** : une très grande image faite dans ComfyUI même peut rester trop lourde, même en JPEG de faible qualité ; les images demandées par Gladys passent toujours (elle ajoute un petit aperçu au workflow).
- **« Accès refusé »** : le proxy inverse a refusé le jeton ; vérifiez-le dans la configuration.
