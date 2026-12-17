# ClipForge

**ClipForge** est un studio de clipping automatique 100 % local pour Windows. Il transforme une vidéo autorisée (fichier local ou lien YouTube public) en clips courts prêts à publier, avec sous-titres animés, recadrage intelligent et métadonnées générées par une IA locale.

Tout le traitement s'effectue sur la machine : aucune API payante, aucun envoi de vidéo vers un service tiers. Seule la publication automatique, si vous l'activez, envoie les clips finis aux réseaux que vous avez connectés.

---

## Fonctionnalités

- **Sources** : import d'un fichier local (MP4, MOV, MKV, WebM, AVI…) ou d'un lien YouTube public, avec validation des métadonnées et confirmation des droits.
- **Transcription locale** : faster-whisper, horodatage mot par mot et découpage en phrases.
- **Analyse IA locale** : Ollama cherche d’abord le hook le plus fort des 2 premières secondes, puis construit chaque passage autour (début, fin, score, raison, titre, accroche, description, hashtags) et planifie un montage professionnel : cadrage plein cadre ou split-screen vertical (moitié gauche en haut, moitié droite en bas quand toute l’image doit rester visible), rythme (posé / équilibré / énergique), coupes avec zooms progressifs, transition (coupe franche / fondu / flash). Aucune musique n’est jamais ajoutée par l’IA : le son d’origine reste seul. Repli heuristique intégré si Ollama est indisponible.
- **Passages éditables** : hook mis en avant, ajustement des bornes, titre, description, hashtags, propositions alternatives cliquables et plan de montage (plein cadre ou split-screen vertical) avec aperçu rendu.
- **Studio de montage** : segments avec coupe, vitesse, volume, zoom et cadrage par segment, transitions coupe/fondu/flash, split-screen vertical, overlays texte avec rotation et animations (fondu, pop, glissement), étalonnage (filtres, luminosité, contraste, saturation, température), grain, vignette, barre de progression animée et musique ajoutée uniquement manuellement.
- **Sous-titres** : 18 styles prédéfinis (Minimaliste, TikTok, Gaming, Podcast, Cinématique, Professionnel, Karaoké, Néon, Bulle, Vlog, Netflix, Impact, Rose, Mono tech, Éditorial, Luxe, Comic, Brutal), sélecteur de police avec aperçu direct, presets personnalisés illimités, personnalisation complète (taille, couleurs, contour, ombre, position, bandeau, animation), mise en évidence du mot prononcé, césure de lignes partagée entre l’aperçu et le rendu ASS.
- **Publication automatique** : comptes et dossiers illimités, YouTube, TikTok, Instagram, Facebook, X, Threads, LinkedIn, Discord, Telegram et webhook universel. Un dossier relie des comptes à un projet ; chaque clip terminé est planifié avec délai, variation aléatoire, limite quotidienne, modèles de titre/légende, nouvelles tentatives et notification. Les identifiants sont chiffrés avec le coffre-fort Windows.
- **Hooks plus pertinents** : consignes hook-first, filtrage des formules creuses et classement des accroches par concrétude, sans déduplication entre passages, plus un style de clips dédié « Hook ».
- **Rendu MP4** : coupe précise, recadrage 9:16 / 16:9 / 1:1, split-screen vertical, suivi de visage (YuNet/Haar) avec repli centré, incrustation ASS via libass, effets zoom/fondu/vignette, coupes IA et transitions flash.
- **Estimations** : temps estimé avant rendu (source, nombre de clips, qualité, matériel) et temps restant recalculé en direct pendant le traitement.
- **Encodage matériel** : NVENC, AMD AMF ou Intel QSV détecté automatiquement, avec repli automatique sur libx264.
- **Bibliothèque de clips** : lecture, dossier, renommage, suppression (corbeille), régénération, édition des sous-titres avec réexport, export vers un fichier, publication manuelle sur les comptes connectés.
- **Projets organisés** : nom personnalisé dès la création, renommage ultérieur, association à un dossier de publication, sélecteurs personnalisés dans toute l’interface.
- **File d'attente** : plusieurs projets, traitement séquentiel ou parallèle, pause/reprise/annulation, progression en 8 étapes.
- **Arrière-plan** : fermeture de la fenêtre = réduction dans la zone de notification, traitement continu, notifications Windows, sauvegarde de l'état et reprise après interruption.
- **Interface FR / EN** : interface sombre simplifiée, navigation latérale épurée, assistant d'installation bilingue avec choix de la langue au premier lancement, réparation des composants.
- **Site bilingue** : page de téléchargement et d’installation FR/EN dans `site/`, guides de connexion illustrés par réseau (`site/guides.html`) et déploiement GitHub Pages automatique.

---

## Installation (utilisateur final)

1. Télécharger `ClipForge-Setup-1.5.0.exe` depuis le dossier `release/` ou depuis la page GitHub Releases.
2. Lancer l'installateur personnalisé : il reprend la langue de Windows (français / anglais), propose le dossier d'installation et crée les raccourcis.
3. Au premier démarrage, l'**assistant d'installation** propose de télécharger les composants officiels :
   - FFmpeg (avec libass)
   - yt-dlp
   - Python 3.12
   - faster-whisper + OpenCV
   - Ollama (optionnel) et les modèles Whisper / Ollama sélectionnés
4. Cliquer sur **Démarrer les services** sur la page d'accueil.
5. Créer un nouveau projet, choisir les paramètres, puis générer les clips.

Les composants sont installés dans `%APPDATA%\ClipForge\runtime` et les modèles dans `%APPDATA%\ClipForge\models`.

### Mise à jour et désinstallation

- L'installateur NSIS met à jour l'application sans supprimer les projets, la base ni les clips.
- La désinstallation retire l'application et les raccourcis, mais **conserve** `%APPDATA%\ClipForge` (projets, clips, réglages).
- Pour supprimer complètement les données, effacer manuellement `%APPDATA%\ClipForge` après désinstallation.

---

## Développement

### Prérequis

- Windows 10/11 x64
- Node.js 20 ou supérieur
- npm

### Commandes

```bash
npm install          # installe les dépendances et reconstruit better-sqlite3
npm run dev          # Vite + Electron en mode développement
npm run typecheck    # vérification TypeScript
npm run build        # build renderer + main + preload dans dist/
npm run dist         # build + installateur NSIS dans release/
npm run dist:dir     # build + version non empaquetée dans release/win-unpacked/
```

L'installateur est généré ici :

```
release/ClipForge-Setup-1.3.1.exe
```

### Site web

Le site statique bilingue se trouve dans `site/`. Ouvrir `site/index.html` ou lancer un petit serveur local :

```bash
npx serve site
```

Le fichier `vercel.json` à la racine est déjà configuré pour que l’import du dépôt sur Vercel déploie directement `site/` : framework **Other**, aucune installation ni build, dossier de sortie `site`.

### Déploiement Vercel

1. Ouvrir [vercel.com/new](https://vercel.com/new) et importer le dépôt GitHub `perrierilan2011-collab/clipforge`.
2. Laisser le **Root Directory** vide : `vercel.json` indique déjà `site/` comme dossier de sortie.
3. Cliquer sur **Deploy**. Chaque push sur `main` redéploie automatiquement le site.
4. Vercel affiche l’URL publique du site (par exemple `clipforge.vercel.app`) ; elle peut être ajoutée comme domaine personnalisé.

Aucune variable d’environnement n’est nécessaire. Le site reste aussi publié sur GitHub Pages à l’adresse **https://perrierilan2011-collab.github.io/clipforge/** ; cette publication peut être désactivée après la mise en ligne sur Vercel.

Le workflow `.github/workflows/release.yml` construit et publie l’installateur lorsqu’un tag `v*` est poussé.

### Autopush du dépôt

Le script `autopush.ps1` surveille le dépôt et pousse chaque modification sur `origin/main` :

```powershell
powershell -ExecutionPolicy Bypass -File .\autopush.ps1
```

### Structure du projet

```
src/
  main/                 processus principal Electron
    pipeline/           transcription, analyse, sous-titres, rendu
    deps.ts             installation des composants et modèles
    queue.ts            file d'attente, reprise, notifications
    project-service.ts  création / suppression de projets
    clip-service.ts     bibliothèque de clips, export, régénération
    services.ts         état FFmpeg / Whisper / Ollama / yt-dlp
    social/             comptes, dossiers, file et adaptateurs de publication
  preload/              pont IPC sécurisé
  renderer/             interface React (pages, composants, styles)
  shared/               types, catalogue, i18n FR/EN
resources/
  fonts/                polices embarquées pour les sous-titres
  icons/                icônes de l'application et de la zone de notification
  python/               scripts transcribe.py et detect_faces.py
scripts/
  dev.mjs               lancement développement
  build.mjs             build production
  icons.mjs             génération des icônes
build/
  installer.nsi             installateur / désinstalleur NSIS 100 % custom
  make-installer-ui-assets.ps1  visuels de l'installateur (héros, halo, icônes)
  make-brand-assets.cjs      icônes et assets de marque
electron-builder.yml    configuration NSIS
```

### Données locales

| Élément | Emplacement |
| --- | --- |
| Base SQLite | `%APPDATA%\ClipForge\clipforge.db` |
| Projets / workspace | `%APPDATA%\ClipForge\workspace` |
| Clips (par défaut) | `%APPDATA%\ClipForge\clips` |
| Composants | `%APPDATA%\ClipForge\runtime` |
| Modèles | `%APPDATA%\ClipForge\models` |
| Polices de sous-titres | `%APPDATA%\ClipForge\fonts` |
| Journaux | `%APPDATA%\ClipForge\logs\clipforge.log` |
| Comptes et publications | table `social_*` de `clipforge.db`, secrets chiffrés par le coffre-fort Windows |

Le dossier de destination des clips est configurable dans **Paramètres → Stockage & export**. Les fichiers sources ne sont jamais supprimés sans action de l'utilisateur.

---

## Dépannage

- **Services en erreur** : ouvrir **Paramètres → Composants**, cliquer sur **Réparer l'installation** ou réinstaller le composant concerné. Le journal `%APPDATA%\ClipForge\logs\clipforge.log` contient les détails.
- **Transcription en échec** : vérifier que le modèle Whisper est installé et que Python répond. La réparation réinstalle faster-whisper et son environnement audio.
- **Ollama indisponible** : ClipForge bascule automatiquement sur son analyseur heuristique local ; les clips restent générables. Ollama est optionnel.
- **Rendu lent** : vérifier l'encodage matériel dans **Paramètres → Performance**, puis relancer la détection. En cas d'échec du GPU, le rendu repasse seul sur libx264.
- **Fenêtre fermée mais traitement en cours** : ClipForge continue dans la zone de notification. Cliquer sur l'icône pour rouvrir, ou utiliser le menu pour quitter proprement (les tâches sont mises en pause et reprises au prochain lancement).
- **Espace disque** : **Paramètres → Stockage & export** affiche l'espace utilisé et permet de nettoyer les fichiers temporaires.
- **Publication en échec** : vérifier les identifiants du compte via **Réseaux sociaux → Tester**, puis consulter le message d'erreur dans la file. Instagram et Threads exigent une URL publique servant les fichiers de clips. Les publications échouées peuvent être relancées sans toucher aux clips.

---

## Cadre légal

ClipForge est prévu pour des vidéos dont vous êtes l'auteur ou dont vous disposez des droits nécessaires. L'application :

- n'accède qu'à des contenus publics ;
- ne contourne aucune protection technique (DRM, verrouillage, accès privé) ;
- ne télécharge pas de vidéos privées ou réservées à un compte ;
- demande une confirmation explicite des droits avant tout traitement.

Vous restez responsable du respect des droits d'auteur, des conditions d'utilisation des plateformes et des règles de publication des contenus générés.

---

## Licence

Projet privé — tous droits réservés. Voir `package.json` (`UNLICENSED`).
