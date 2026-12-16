const translations = {
  fr: {
    'a11y.skip': 'Aller au contenu',
    'nav.features': 'Fonctionnalités',
    'nav.changelog': 'Nouveautés 1.6',
    'nav.interactions': 'Interactions',
    'nav.workflow': 'Utilisation',
    'nav.fonts': 'Polices',
    'nav.install': 'Installation',
    'nav.resources': 'Ressources',
    'nav.download': 'Télécharger',
    'menu.guides': 'Guides de connexion',
    'menu.guidesDesc': '10 réseaux expliqués pas à pas',
    'menu.fonts': 'Catalogue de polices',
    'menu.fontsDesc': '2 014 familles Google Fonts',
    'menu.faq': 'Questions fréquentes',
    'menu.faqDesc': 'Tout savoir avant d’installer',
    'menu.releases': 'Versions & GitHub',
    'menu.releasesDesc': 'Notes de version et historique',
    'meta.title': 'ClipForge — Studio de clipping local pour Windows',
    'meta.description':
      'ClipForge 1.6 transforme vos longues vidéos en clips verticaux sous-titrés : style de sous-titres généré par IA, correction des sous-titres dans le Studio, passages compacts, montage professionnel, 2 000+ polices et installateur sur mesure — 100 % local sur Windows.',
    'hero.badge': 'Nouveau · ClipForge 1.6',
    'hero.title': 'Vos longues vidéos.<br><em>Des clips prêts à publier.</em>',
    'hero.lead':
      'ClipForge repère les meilleurs moments, écrit le hook qui accroche et construit un montage professionnel : rythme, coupes, transitions et split-screen vertical. Nouveau en 1.6 : un style de sous-titres généré par IA locale, la correction des sous-titres directement dans le Studio et des passages compacts à ouvrir en grand. Le tout 100 % local, sans musique imposée.',
    'hero.download': 'Télécharger pour Windows',
    'hero.how': 'Voir comment ça marche',
    'hero.meta': 'Version 1.6.0 · Installateur ≈ 120 Mo · Gratuit',
    'hero.point1': 'Style de sous-titres généré par IA locale',
    'hero.point2': 'Correction des sous-titres dans le Studio',
    'hero.point3': 'Montage IA, split-screen et installateur sur mesure',
    'hero.stat1': 'styles de sous-titres + IA sur mesure',
    'hero.stat2': 'polices Google Fonts installables',
    'hero.stat3': 'réseaux publiables automatiquement',
    'hero.stat4': 'local, privé, sans filigrane',
    'mock.tab.details': 'Détails',
    'mock.tab.subtitles': 'Sous-titres',
    'mock.tab.studio': 'Studio',
    'mock.tab.publish': 'Publier',
    'mock.passages': 'Passages sélectionnés',
    'mock.p1.title': 'Le hook qui change tout',
    'mock.p2.title': '3 erreurs à éviter',
    'mock.p3.title': 'La méthode complète',
    'mock.detailStrip': 'Clic sur une carte → grande modale de détail',
    'mock.cap1': 'Chaque',
    'mock.cap2': 'mot',
    'mock.cap3': 'compte.',
    'mock.aiBadge': 'IA locale',
    'mock.aiName': 'Néon Gaming',
    'mock.aiMeta': 'Anton · 72 px · contour 6 px',
    'mock.cue1': 'franchement cette astuce change tout',
    'mock.cue2': 'et personne n’en parle jamais',
    'mock.cue3': 'essaie ça dès aujourd’hui',
    'mock.rerender': 'Re-rendu du clip',
    'mock.saveCues': 'Enregistrer',
    'mock.publishTitle': 'Publication automatique',
    'mock.publishDesc': 'Dès qu’un clip est prêt',
    'mock.publishProgress': '2 clips planifiés · délai 15 min',
    'mock.settings': 'Réglages',
    'mock.aiStyle': 'Style IA',
    'mock.hook': 'Hook auto',
    'showcase.eyebrow': 'Nouveautés 1.6',
    'showcase.title': 'Pensé pour aller plus vite, jusqu’au dernier détail.',
    'showcase.lead':
      'Une mise à jour majeure : l’IA dessine vos sous-titres, le Studio permet de les corriger, les passages deviennent compacts et l’installateur porte enfin les couleurs de ClipForge.',
    'showcase.ai.tag': 'Nouveau',
    'showcase.ai.title': 'Sous-titres générés par IA',
    'showcase.ai.desc':
      'Ollama lit le ton de votre vidéo et compose un style sur mesure : police, taille, couleurs, contour, bandeau, rythme et animation. Un contrôle de contraste garantit la lisibilité, et un repli local déterministe prend le relais si l’IA est indisponible.',
    'showcase.ai.point1': 'Style unique par vidéo, enregistrable en preset',
    'showcase.ai.point2': 'Contraste et tailles vérifiés automatiquement',
    'showcase.ai.point3': 'Fonctionne même hors ligne grâce au repli local',
    'showcase.ai.chip1': '3 mots / ligne',
    'showcase.ai.chip2': 'Animation activée',
    'showcase.ai.chip3': 'Bas · 78 %',
    'showcase.captions.tag': 'Studio',
    'showcase.captions.title': 'Corrigez les sous-titres dans le Studio',
    'showcase.captions.desc':
      'Toutes les répliques du clip sont listées avec leurs timings. Corrigez un mot, ajustez une plage, prévisualisez une réplique puis enregistrez : le clip est re-rendu avec vos sous-titres et votre montage actuel est conservé.',
    'showcase.captions.edited': 'modifié',
    'showcase.captions.discard': 'Annuler',
    'showcase.captions.save': 'Enregistrer et re-rendre',
    'showcase.passages.tag': 'Projet',
    'showcase.passages.title': 'Passages compacts, détail en grand',
    'showcase.passages.desc':
      'La page projet affiche enfin les passages en cartes compactes : un coup d’œil suffit pour choisir. Un clic ouvre une grande modale avec l’extrait complet, la vidéo source, le hook, la description, les hashtags, les propositions IA et le plan de montage.',
    'showcase.installer.tag': 'Installateur',
    'showcase.installer.title': 'Un installateur à l’image de ClipForge',
    'showcase.installer.desc':
      'Page d’accueil obsidian & ember, logo transparent, panneau latéral retravaillé : l’installateur NSIS a été entièrement personnalisé. Choisissez votre profil et la qualité maximale, puis laissez l’assistant télécharger exactement ce qu’il faut.',
    'play.eyebrow': 'Micro-interactions',
    'play.title': 'Une interface qui répond au doigt et à l’œil.',
    'play.lead':
      'Les mêmes animations premium que dans l’application, à tester directement sur cette page : toggles élastiques, onglets en cascade, menus ancrés, skeletons, export progressif et suppression à maintenir.',
    'play.toggles.title': 'Toggles « splash & stretch »',
    'play.toggles.desc':
      'Le bouton s’étire sous le doigt et une onde de couleur se propage au changement d’état.',
    'play.toggles.label1': 'Sous-titres IA',
    'play.toggles.hint1': 'Style généré pour chaque vidéo',
    'play.toggles.label2': 'Publication auto',
    'play.toggles.hint2': 'Envoi sur les réseaux connectés',
    'play.toggles.label3': 'Mode cinéma',
    'play.toggles.hint3': 'Transitions fondues et grain léger',
    'play.tabs.title': 'Onglets en cascade',
    'play.tabs.desc':
      'Chaque onglet entre avec son propre décalage et le contenu se dépose ligne par ligne.',
    'play.tabs.one': 'Aperçu',
    'play.tabs.two': 'Sous-titres',
    'play.tabs.three': 'Studio',
    'play.tabs.p1': 'Le hook qui change tout',
    'play.tabs.p2': '3 erreurs à éviter',
    'play.tabs.p3': 'La méthode complète',
    'play.tabs.c1': 'franchement cette astuce change tout',
    'play.tabs.c2': 'et personne n’en parle jamais',
    'play.tabs.c3': 'essaie ça dès aujourd’hui',
    'play.tabs.edited': 'modifié',
    'play.tabs.s1': 'Split-screen vertical',
    'play.tabs.s1meta': 'Gauche en haut · droite en bas',
    'play.tabs.s2': 'Zoom progressif ×1.24',
    'play.tabs.s2meta': 'Coupe à 00:14.2',
    'play.tabs.s3': 'Étalonnage chaleureux',
    'play.tabs.s3meta': 'Température +12 %',
    'play.tabs.on': 'actif',
    'play.menu.title': 'Menus sortant du bouton',
    'play.menu.desc':
      'Le menu jaillit depuis le bouton cliqué, avec une origine calculée sur sa position exacte.',
    'play.menu.button': 'Choisir un style',
    'play.menu.opt1': 'Impact néon',
    'play.menu.opt1Desc': 'Gras, contrasté, animé',
    'play.menu.opt2': 'Podcast sobre',
    'play.menu.opt2Desc': 'Bandeau sombre, lisible',
    'play.menu.opt3': 'Karaoké dynamique',
    'play.menu.opt3Desc': 'Mot prononcé surligné',
    'play.menu.sample1': 'Chaque',
    'play.menu.sample2': 'mot',
    'play.menu.sample3': 'compte.',
    'play.export.title': 'Bouton → barre de pourcentage → bouton',
    'play.export.desc':
      'L’export se transforme en barre de progression, puis revient en bouton validé.',
    'play.export.file': 'clip-hook-final.mp4',
    'play.export.button': 'Exporter le clip',
    'play.skeleton.title': 'Skeletons de chargement',
    'play.skeleton.desc':
      'Le contenu laisse place à des blocs scintillants le temps du chargement, puis revient en fondu.',
    'play.skeleton.itemTitle': 'Le hook qui change tout',
    'play.skeleton.itemMeta': '29 s · 9:16 · sous-titres IA',
    'play.skeleton.ready': 'Prêt',
    'play.skeleton.reload': 'Recharger l’aperçu',
    'play.hold.title': 'Hold-to-delete',
    'play.hold.desc':
      'Pas de suppression accidentelle : maintenez le bouton enfoncé jusqu’à la fin de la jauge.',
    'play.hold.itemTitle': 'Clip · « Le hook qui change tout »',
    'play.hold.itemMeta': '29 s · prêt à publier',
    'play.hold.action': 'Maintenir',
    'play.hold.deleted': 'Clip supprimé',
    'play.hold.restore': 'Restaurer le clip',
    'download.done': 'Téléchargement lancé',
    'features.eyebrow': 'Fonctionnalités',
    'features.title': 'Tout ce qu’il faut pour publier plus vite',
    'features.lead':
      'Un seul outil, pensé pour les créateurs qui veulent des clips propres et publiés sans passer par cinq logiciels.',
    'feature.local.title': '100 % local et privé',
    'feature.local.desc':
      'Transcription, analyse et rendu tournent sur votre PC. Aucune vidéo n’est envoyée sur un serveur.',
    'feature.aisubs.title': 'Sous-titres générés par IA',
    'feature.aisubs.desc':
      'L’IA locale analyse le ton de la vidéo et compose un style unique : police, taille, couleurs, contour, bandeau, mots par ligne et animation. Le contraste est vérifié, et un repli local prend le relais si Ollama n’est pas disponible.',
    'feature.captions.title': 'Sous-titres éditables dans le Studio',
    'feature.captions.desc':
      'Toutes les répliques du clip sont listées avec leurs timings. Corrigez un mot, déplacez une plage, prévisualisez puis enregistrez : ClipForge re-rend le clip avec vos corrections et réapplique votre montage.',
    'feature.studio.title': 'Studio de montage complet',
    'feature.studio.desc':
      'Découpez, réordonnez, changez la vitesse, zoomez par segment, ajoutez transitions, températures, grain, barre de progression, textes animés et musique manuelle. Le rendu s’applique directement au clip, sans jamais modifier l’original.',
    'feature.fonts.title': '2 000+ polices installables',
    'feature.fonts.desc':
      'Parcourez le catalogue Google Fonts depuis le site, sélectionnez vos polices et installez-les en un clic dans ClipForge. Elles restent disponibles hors ligne pour vos sous-titres et vos titres.',
    'feature.subs.title': '18 styles de sous-titres + IA',
    'feature.subs.desc':
      'Minimaliste, TikTok, Gaming, Podcast, Netflix, Impact, Mono tech, Luxe, Brutal. Choisissez la police avec aperçu direct, créez vos propres presets en nombre illimité ou laissez l’IA générer un style sur mesure.',
    'feature.edit.title': 'Hooks IA, montage pro et passages compacts',
    'feature.edit.desc':
      'L’IA trouve d’abord les hooks qui accrochent, puis planifie le montage : rythme, coupes avec zoom progressif, transitions fondues ou flash, et split-screen vertical quand tout doit rester visible. Les passages s’affichent en cartes compactes et s’ouvrent dans une grande modale de détail.',
    'feature.installer.title': 'Installateur sur mesure',
    'feature.installer.desc':
      'Une page d’accueil obsidian & ember, un logo transparent et un panneau latéral retravaillé. Choisissez votre profil d’usage et la qualité maximale (720p, 1080p ou original) avec la taille que cela prend.',
    'feature.queue.title': 'File d’attente et arrière-plan',
    'feature.queue.desc':
      'Lancez plusieurs projets, mettez en pause, reprenez. ClipForge continue même fenêtre fermée et vous notifie.',
    'feature.social.title': 'Publication automatique multi-réseaux',
    'feature.social.desc':
      'YouTube, TikTok, Instagram, Facebook, X, Threads, LinkedIn, Discord, Telegram ou webhook universel. Chaque nouveau clip part sur les comptes choisis, avec le délai que vous définissez.',
    'feature.accounts.title': 'Comptes et dossiers illimités',
    'feature.accounts.desc':
      'Ajoutez autant de comptes et de dossiers que nécessaire. Un dossier relie des comptes à un projet : tous les clips terminés partent automatiquement sur ses réseaux.',
    'feature.organize.title': 'Projets nommés et organisés',
    'feature.organize.desc':
      'Choisissez le nom du projet dès la création, associez-lui un dossier de publication et retrouvez chaque clip au bon endroit, sans repasser par les réglages.',
    'feature.ai.title': 'Gestion IA simplifiée',
    'feature.ai.desc':
      'Supprimez n’importe quel modèle Whisper ou Ollama inutilisé en un clic, ou nettoyez d’un coup tous les modèles qui ne servent pas à vos réglages pour libérer de l’espace disque.',
    'feature.eta.title': 'Temps restant fiable',
    'feature.eta.desc':
      'Estimation avant rendu selon la source, le nombre de clips et votre matériel, puis temps restant ajusté en direct.',
    'feature.motion.title': 'Interface premium animée',
    'feature.motion.desc':
      'Toggles élastiques, onglets en cascade, menus ancrés au clic, skeletons, export progressif, suppression à maintenir et bulle réactive au défilement : chaque écran de l’app et du site respire la même fluidité.',
    'workflow.eyebrow': 'Utilisation',
    'workflow.title': 'De la vidéo au clip en quatre étapes',
    'workflow.lead': 'Comptez quelques minutes pour une vidéo de 20 minutes sur un PC récent.',
    'workflow.step1.title': 'Importez la source',
    'workflow.step1.desc':
      'Choisissez un fichier MP4, MOV, MKV, WebM ou AVI, ou collez un lien YouTube que vous êtes autorisé à utiliser.',
    'workflow.step2.title': 'Réglez la génération',
    'workflow.step2.desc':
      'Nombre de clips, durée, format 9:16 / 16:9 / 1:1, qualité, style de sous-titres (ou style IA) et suivi du visage.',
    'workflow.step3.title': 'Vérifiez, corrigez et montez',
    'workflow.step3.desc':
      'Ouvrez un passage compact pour ajuster hook, description, hashtags et montage IA. Dans le Studio, corrigez vos sous-titres et enregistrez le re-rendu, puis poussez le montage : coupes, vitesse, zooms, transitions, textes animés, étalonnage et grain.',
    'workflow.step4.title': 'Exportez et publiez',
    'workflow.step4.desc':
      'Les MP4 finaux et les miniatures sont prêts. Associez le projet à un dossier : ClipForge publie chaque clip sur les comptes connectés, avec un délai configurable entre deux envois.',
    'fontsPromo.eyebrow': 'Polices',
    'fontsPromo.title': '2 014 polices Google Fonts, installées en un clic',
    'fontsPromo.lead':
      'Parcourez le catalogue complet avec aperçu réel, filtrez par catégorie, sélectionnez les polices qui vous plaisent puis cliquez sur Installer : ClipForge s’ouvre et télécharge tout en arrière-plan. Les polices sont stockées localement et restent utilisables hors ligne, y compris pour les styles générés par IA.',
    'fontsPromo.cta': 'Explorer le catalogue de polices',
    'fontsPromo.groups': 'Installer un groupe entier',
    'fontsPromo.stat1': 'familles disponibles',
    'fontsPromo.stat2': 'catégories : Sans Serif, Serif, Display, Manuscrite, Monospace',
    'fontsPromo.stat3': 'pour le catalogue complet, à la carte sinon',
    'fontsPromo.stat4': 'hors ligne dans ClipForge, sous-titres et studio',
    'install.eyebrow': 'Installation',
    'install.title': 'Installer ClipForge sur Windows',
    'install.lead':
      'L’installateur 1.6 a été entièrement habillé aux couleurs de ClipForge : page d’accueil obsidian & ember, logo transparent et panneau latéral retravaillé. Il demande votre profil d’usage ainsi que la qualité maximale souhaitée, avec la taille que cela prend.',
    'install.step1.title': 'Téléchargez l’installateur',
    'install.step1.desc': 'Fichier ClipForge-Setup-1.6.0.exe, environ 120 Mo.',
    'install.step2.title': 'Choisissez votre usage et votre qualité',
    'install.step2.desc':
      'Dans l’installateur personnalisé, sélectionnez votre profil (équilibré, rapide, qualité maximale ou sans analyse IA) et la qualité maximale des clips : 720p, 1080p ou original, avec la taille que cela prend.',
    'install.step3.title': 'Laissez l’assistant installer les composants',
    'install.step3.desc':
      'Au premier lancement, l’assistant reprend vos choix et télécharge exactement les composants et modèles nécessaires : FFmpeg, yt-dlp, Python, faster-whisper et, selon votre profil, Ollama. Tout reste modifiable dans les paramètres.',
    'install.step4.title': 'Importez votre première vidéo',
    'install.step4.desc':
      'ClipForge est prêt. Vous pouvez fermer la fenêtre pendant un rendu : il continue en arrière-plan.',
    'install.preview.kicker': 'Bienvenue',
    'install.preview.title': 'Installons ClipForge ensemble.',
    'install.preview.desc':
      'Votre profil d’usage et la qualité maximale se choisissent ici, puis restent modifiables dans l’application.',
    'install.preview.opt1': 'Équilibré',
    'install.preview.opt1Desc': 'Whisper Small + Qwen 2.5 3B',
    'install.preview.opt2': 'Qualité maximale',
    'install.preview.opt2Desc': 'Whisper Large v3 + Mistral 7B',
    'install.preview.opt3': 'Rapide',
    'install.preview.opt3Desc': 'Whisper Base',
    'install.preview.next': 'Continuer',
    'install.card.title': 'ClipForge 1.6.0',
    'install.card.desc': 'Windows 10 ou 11 · 64 bits · environ 120 Mo · gratuit',
    'install.card.download': 'Télécharger le .exe',
    'install.card.fonts': 'Catalogue de polices',
    'install.card.smartscreen':
      'L’application n’est pas signée avec un certificat commercial. Windows peut afficher SmartScreen : cliquez sur « Informations complémentaires » puis « Exécuter quand même ».',
    'install.card.req1': 'Windows 10/11 64 bits',
    'install.card.req2': '8 Go de RAM recommandés',
    'install.card.req3': 'Connexion requise au premier lancement',
    'faq.eyebrow': 'FAQ',
    'faq.title': 'Questions fréquentes',
    'faq.q1': 'Est-ce que ClipForge est gratuit ?',
    'faq.a1':
      'Oui. L’application et ses fonctionnalités sont gratuites. Elle fonctionne avec des outils locaux et une IA locale ; aucun abonnement n’est requis.',
    'faq.q2': 'Mes vidéos sont-elles envoyées sur Internet ?',
    'faq.a2':
      'Le montage, la transcription et le rendu restent sur votre ordinateur. Une connexion sert à télécharger les composants, les polices ou une vidéo YouTube publique. Si vous activez la publication automatique, seuls les clips finis sont envoyés aux réseaux que vous avez connectés.',
    'faq.q3': 'Pourquoi Windows affiche-t-il un avertissement ?',
    'faq.a3':
      'L’installateur n’est pas signé par un certificat commercial. SmartScreen peut donc demander une confirmation. Téléchargez uniquement le fichier depuis cette page officielle.',
    'faq.q4': 'Ollama est-il obligatoire ?',
    'faq.a4':
      'Non. Sans Ollama, ClipForge utilise une analyse locale par heuristiques. Avec Ollama, la sélection des passages, la génération des hooks et le style de sous-titres IA sont plus fins. Vous pouvez supprimer un modèle inutilisé à tout moment depuis Réglages → IA.',
    'faq.q5': 'Comment fonctionne le studio de montage ?',
    'faq.a5':
      'Dans chaque clip, l’onglet Montage permet de couper, réordonner, changer la vitesse, zoomer chaque segment, ajouter des transitions (coupe, fondu, flash), des textes animés, des réglages d’image (température, grain, filtres, barre de progression), le tout en plein cadre ou en split-screen vertical. Le panneau Sous-titres liste chaque réplique pour corriger le texte ou les timings et re-rendre le clip en conservant votre montage. L’IA ne rajoute jamais de musique : vous seul pouvez en ajouter une manuellement dans le Studio.',
    'faq.q6': 'Comment installer des polices dans ClipForge ?',
    'faq.a6':
      'Ouvrez la page Polices du site, sélectionnez une ou plusieurs polices (ou un groupe entier comme le Top 100), puis cliquez sur Installer : ClipForge s’ouvre et télécharge les polices en arrière-plan. Vous pouvez aussi copier le lien et l’utiliser depuis Réglages → Polices → Importer depuis le presse-papiers.',
    'faq.q7': 'Puis-je supprimer les modèles IA que je n’utilise pas ?',
    'faq.a7':
      'Oui. Dans Réglages → IA, chaque modèle Whisper ou Ollama installé et non actif dispose d’une icône corbeille, et un bouton nettoie d’un coup tous les modèles inutilisés pour libérer de l’espace disque. Le modèle actif est protégé.',
    'faq.q8': 'Que choisir dans l’installateur : profil et qualité maximale ?',
    'faq.a8':
      'Le profil Équilibré (Whisper Small + Qwen 2.5 3B) convient à la plupart des PC récents. Choisissez Rapide pour une machine modeste, Qualité maximale (Whisper Large v3 + Mistral 7B) pour les grosses configurations, ou Sans analyse IA pour ne télécharger que Whisper Small. La qualité 1080p est recommandée ; 720p produit des fichiers plus légers et Original conserve la résolution de la source.',
    'faq.q9': 'Où sont enregistrés les clips ?',
    'faq.a9':
      'Par défaut dans %APPDATA%\\ClipForge\\clips. Le dossier est modifiable dans Paramètres → Stockage & export. Les projets restent dans %APPDATA%\\ClipForge.',
    'faq.q10': 'Existe-t-il une version macOS ou Linux ?',
    'faq.a10':
      'La version actuelle est conçue pour Windows. Aucun installateur macOS ou Linux n’est proposé pour le moment.',
    'faq.q11': 'Puis-je utiliser une vidéo YouTube ?',
    'faq.a11':
      'Uniquement si vous êtes l’auteur de la vidéo ou si vous disposez des droits nécessaires. ClipForge n’accède qu’aux contenus publics et ne contourne aucune protection.',
    'faq.q12': 'Comment fonctionne la publication automatique ?',
    'faq.a12':
      'Connectez vos comptes depuis l’onglet Réseaux sociaux, créez un dossier avec les comptes voulus, puis associez ce dossier à un projet. Chaque clip terminé est planifié vers les réseaux du dossier en respectant le délai configuré. Les identifiants sont chiffrés localement avec le coffre-fort Windows et ne sont jamais renvoyés à l’interface.',
    'faq.q13': 'Comment fonctionne le style de sous-titres généré par IA ?',
    'faq.a13':
      'Lorsque l’IA locale est active, ClipForge envoie le titre et un extrait de transcription à Ollama, qui propose une police, des couleurs, un contour, une position, un rythme et une animation. Le style est vérifié automatiquement pour garantir un contraste lisible. Si Ollama est désactivé ou indisponible, un style local adapté au ton de la vidéo est créé instantanément.',
    'faq.q14': 'Puis-je corriger les sous-titres d’un clip déjà rendu ?',
    'faq.a14':
      'Oui. Ouvrez le clip, onglet Studio → Sous-titres : chaque réplique est listée avec son texte et ses timings. Corrigez ce que vous voulez puis cliquez sur « Enregistrer et re-rendre ». Le clip est recalculé depuis la source avec vos sous-titres et votre montage en cours est réappliqué.',
    'band.eyebrow': 'Prêt à commencer ?',
    'band.title': 'Prêt à transformer votre prochaine vidéo ?',
    'band.desc': 'Installez ClipForge, importez une source et laissez le studio local faire le reste.',
    'band.download': 'Télécharger ClipForge',
    'footer.note': 'Studio de clipping local pour Windows. Vos vidéos restent chez vous.',
    'footer.fonts': 'Polices',
    'footer.guides': 'Guides de connexion',
    'footer.install': 'Installation',
  },
  en: {
    'a11y.skip': 'Skip to content',
    'nav.features': 'Features',
    'nav.changelog': 'What’s new in 1.6',
    'nav.interactions': 'Interactions',
    'nav.workflow': 'How it works',
    'nav.fonts': 'Fonts',
    'nav.install': 'Install',
    'nav.resources': 'Resources',
    'nav.download': 'Download',
    'menu.guides': 'Connection guides',
    'menu.guidesDesc': '10 networks explained step by step',
    'menu.fonts': 'Font catalog',
    'menu.fontsDesc': '2,014 Google Fonts families',
    'menu.faq': 'Frequently asked questions',
    'menu.faqDesc': 'Everything to know before installing',
    'menu.releases': 'Releases & GitHub',
    'menu.releasesDesc': 'Release notes and history',
    'meta.title': 'ClipForge — Local clipping studio for Windows',
    'meta.description':
      'ClipForge 1.6 turns long videos into subtitled vertical clips: AI-generated subtitle style, caption fixes in the Studio, compact passages, professional editing, 2,000+ fonts and a custom installer — 100% local on Windows.',
    'hero.badge': 'New · ClipForge 1.6',
    'hero.title': 'Long videos in.<br><em>Ready-to-post clips out.</em>',
    'hero.lead':
      'ClipForge finds the best moments, writes the hook that grabs attention and builds a professional edit: pacing, cuts, transitions and vertical split-screen. New in 1.6: a subtitle style generated by local AI, caption fixes right inside the Studio and compact passages that open large. 100% local, with no music forced on you.',
    'hero.download': 'Download for Windows',
    'hero.how': 'See how it works',
    'hero.meta': 'Version 1.6.0 · Installer ≈ 120 MB · Free',
    'hero.point1': 'Subtitle style generated by local AI',
    'hero.point2': 'Caption editing in the Studio',
    'hero.point3': 'AI editing, split-screen and custom installer',
    'hero.stat1': 'subtitle styles + tailored AI',
    'hero.stat2': 'installable Google Fonts',
    'hero.stat3': 'networks for auto publishing',
    'hero.stat4': 'local, private, no watermark',
    'mock.tab.details': 'Details',
    'mock.tab.subtitles': 'Subtitles',
    'mock.tab.studio': 'Studio',
    'mock.tab.publish': 'Publish',
    'mock.passages': 'Selected passages',
    'mock.p1.title': 'The hook that changes everything',
    'mock.p2.title': '3 mistakes to avoid',
    'mock.p3.title': 'The complete method',
    'mock.detailStrip': 'Click a card → large detail modal',
    'mock.cap1': 'Every',
    'mock.cap2': 'word',
    'mock.cap3': 'counts.',
    'mock.aiBadge': 'Local AI',
    'mock.aiName': 'Neon Gaming',
    'mock.aiMeta': 'Anton · 72 px · 6 px outline',
    'mock.cue1': 'honestly this tip changes everything',
    'mock.cue2': 'and nobody ever talks about it',
    'mock.cue3': 'try this today',
    'mock.rerender': 'Clip re-render',
    'mock.saveCues': 'Save',
    'mock.publishTitle': 'Auto publishing',
    'mock.publishDesc': 'As soon as a clip is ready',
    'mock.publishProgress': '2 clips scheduled · 15 min delay',
    'mock.settings': 'Settings',
    'mock.aiStyle': 'AI style',
    'mock.hook': 'Auto hook',
    'showcase.eyebrow': 'What’s new in 1.6',
    'showcase.title': 'Built to go faster, down to the last detail.',
    'showcase.lead':
      'A major update: AI designs your subtitles, the Studio lets you fix them, passages become compact and the installer finally wears ClipForge’s colours.',
    'showcase.ai.tag': 'New',
    'showcase.ai.title': 'AI-generated subtitles',
    'showcase.ai.desc':
      'Ollama reads the tone of your video and composes a tailored style: font, size, colours, outline, banner, pace and animation. A contrast check guarantees readability, and a deterministic local fallback takes over when AI is unavailable.',
    'showcase.ai.point1': 'A unique style per video, saveable as a preset',
    'showcase.ai.point2': 'Contrast and sizes checked automatically',
    'showcase.ai.point3': 'Works even offline thanks to the local fallback',
    'showcase.ai.chip1': '3 words / line',
    'showcase.ai.chip2': 'Animation on',
    'showcase.ai.chip3': 'Bottom · 78%',
    'showcase.captions.tag': 'Studio',
    'showcase.captions.title': 'Fix subtitles in the Studio',
    'showcase.captions.desc':
      'Every line of the clip is listed with its timings. Fix a word, adjust a range, preview a line then save: the clip is re-rendered with your subtitles and your current edit is preserved.',
    'showcase.captions.edited': 'edited',
    'showcase.captions.discard': 'Discard',
    'showcase.captions.save': 'Save and re-render',
    'showcase.passages.tag': 'Project',
    'showcase.passages.title': 'Compact passages, large details',
    'showcase.passages.desc':
      'The project page finally shows passages as compact cards: one glance is enough to choose. A click opens a large modal with the full excerpt, source video, hook, description, hashtags, AI suggestions and editing plan.',
    'showcase.installer.tag': 'Installer',
    'showcase.installer.title': 'An installer that looks like ClipForge',
    'showcase.installer.desc':
      'Obsidian & ember welcome page, transparent logo, reworked side panel: the NSIS installer has been fully customised. Pick your profile and maximum quality, then let the assistant download exactly what is needed.',
    'play.eyebrow': 'Micro-interactions',
    'play.title': 'An interface that responds to your finger and your eye.',
    'play.lead':
      'The same premium animations as in the app, to try right on this page: elastic toggles, cascading tabs, anchored menus, skeletons, progressive export and hold-to-delete.',
    'play.toggles.title': 'Splash & stretch toggles',
    'play.toggles.desc':
      'The button stretches under your finger and a colour ripple spreads when the state changes.',
    'play.toggles.label1': 'AI subtitles',
    'play.toggles.hint1': 'Style generated for every video',
    'play.toggles.label2': 'Auto publishing',
    'play.toggles.hint2': 'Sent to connected networks',
    'play.toggles.label3': 'Cinema mode',
    'play.toggles.hint3': 'Faded transitions and light grain',
    'play.tabs.title': 'Cascading tabs',
    'play.tabs.desc':
      'Each tab enters with its own offset and the content lands row by row.',
    'play.tabs.one': 'Preview',
    'play.tabs.two': 'Subtitles',
    'play.tabs.three': 'Studio',
    'play.tabs.p1': 'The hook that changes everything',
    'play.tabs.p2': '3 mistakes to avoid',
    'play.tabs.p3': 'The complete method',
    'play.tabs.c1': 'honestly this tip changes everything',
    'play.tabs.c2': 'and nobody ever talks about it',
    'play.tabs.c3': 'try this today',
    'play.tabs.edited': 'edited',
    'play.tabs.s1': 'Vertical split-screen',
    'play.tabs.s1meta': 'Left on top · right below',
    'play.tabs.s2': 'Progressive zoom ×1.24',
    'play.tabs.s2meta': 'Cut at 00:14.2',
    'play.tabs.s3': 'Warm colour grade',
    'play.tabs.s3meta': 'Temperature +12%',
    'play.tabs.on': 'on',
    'play.menu.title': 'Menus popping out of the button',
    'play.menu.desc':
      'The menu springs from the clicked button, with its origin computed from the exact position.',
    'play.menu.button': 'Pick a style',
    'play.menu.opt1': 'Neon impact',
    'play.menu.opt1Desc': 'Bold, contrasted, animated',
    'play.menu.opt2': 'Sober podcast',
    'play.menu.opt2Desc': 'Dark banner, readable',
    'play.menu.opt3': 'Dynamic karaoke',
    'play.menu.opt3Desc': 'Spoken word highlighted',
    'play.menu.sample1': 'Every',
    'play.menu.sample2': 'word',
    'play.menu.sample3': 'counts.',
    'play.export.title': 'Button → percentage bar → button',
    'play.export.desc':
      'The export turns into a progress bar, then comes back as a validated button.',
    'play.export.file': 'clip-hook-final.mp4',
    'play.export.button': 'Export clip',
    'play.skeleton.title': 'Loading skeletons',
    'play.skeleton.desc':
      'Content gives way to shimmering blocks while loading, then fades back in.',
    'play.skeleton.itemTitle': 'The hook that changes everything',
    'play.skeleton.itemMeta': '29 s · 9:16 · AI subtitles',
    'play.skeleton.ready': 'Ready',
    'play.skeleton.reload': 'Reload preview',
    'play.hold.title': 'Hold-to-delete',
    'play.hold.desc':
      'No accidental deletions: keep the button pressed until the gauge is full.',
    'play.hold.itemTitle': 'Clip · “The hook that changes everything”',
    'play.hold.itemMeta': '29 s · ready to publish',
    'play.hold.action': 'Hold',
    'play.hold.deleted': 'Clip deleted',
    'play.hold.restore': 'Restore clip',
    'download.done': 'Download started',
    'features.eyebrow': 'Features',
    'features.title': 'Everything you need to publish faster',
    'features.lead':
      'One tool for creators who want clean clips published without switching between five apps.',
    'feature.local.title': '100% local and private',
    'feature.local.desc':
      'Transcription, analysis and rendering run on your PC. No video is sent to a server.',
    'feature.aisubs.title': 'AI-generated subtitles',
    'feature.aisubs.desc':
      'Local AI analyses the tone of the video and composes a unique style: font, size, colours, outline, banner, words per line and animation. Contrast is checked, and a local fallback takes over when Ollama is unavailable.',
    'feature.captions.title': 'Editable subtitles in the Studio',
    'feature.captions.desc':
      'Every line of the clip is listed with its timings. Fix a word, move a range, preview then save: ClipForge re-renders the clip with your fixes and reapplies your edit.',
    'feature.studio.title': 'Full editing studio',
    'feature.studio.desc':
      'Trim, reorder, change speed, zoom each segment, add transitions, temperature, grain, progress bar, animated text and manual music. The render is applied straight to the clip without ever touching the original.',
    'feature.fonts.title': '2,000+ installable fonts',
    'feature.fonts.desc':
      'Browse the Google Fonts catalog from the website, pick your fonts and install them in one click into ClipForge. They stay available offline for subtitles and titles.',
    'feature.subs.title': '18 subtitle styles + AI',
    'feature.subs.desc':
      'Minimal, TikTok, Gaming, Podcast, Netflix, Impact, Mono tech, Luxury, Brutal. Pick a font with a live preview, create unlimited presets or let AI generate a tailored style.',
    'feature.edit.title': 'AI hooks, pro editing and compact passages',
    'feature.edit.desc':
      'AI finds the hooks that grab attention first, then plans the edit: pacing, progressive zoom cuts, fade or flash transitions, and vertical split-screen whenever everything must stay visible. Passages appear as compact cards and open in a large detail modal.',
    'feature.installer.title': 'Tailored installer',
    'feature.installer.desc':
      'An obsidian & ember welcome page, a transparent logo and a reworked side panel. Pick your usage profile and maximum quality (720p, 1080p or original) with the space it takes.',
    'feature.queue.title': 'Queue and background mode',
    'feature.queue.desc':
      'Run several projects, pause and resume. ClipForge keeps going with the window closed and notifies you.',
    'feature.social.title': 'Multi-network auto publishing',
    'feature.social.desc':
      'YouTube, TikTok, Instagram, Facebook, X, Threads, LinkedIn, Discord, Telegram or a universal webhook. Every new clip is sent to the selected accounts, with the delay you choose.',
    'feature.accounts.title': 'Unlimited accounts and folders',
    'feature.accounts.desc':
      'Add as many accounts and folders as you need. A folder links accounts to a project: every finished clip is automatically sent to its networks.',
    'feature.organize.title': 'Named, organised projects',
    'feature.organize.desc':
      'Name the project when you create it, link a publishing folder, and find every clip where it belongs without going through the settings again.',
    'feature.ai.title': 'Simplified AI management',
    'feature.ai.desc':
      'Remove any unused Whisper or Ollama model in one click, or clean up every model that your settings do not use to free up disk space.',
    'feature.eta.title': 'Reliable time estimates',
    'feature.eta.desc':
      'A pre-render estimate based on the source, clip count and your hardware, then a live remaining time.',
    'feature.motion.title': 'Animated premium interface',
    'feature.motion.desc':
      'Elastic toggles, cascading tabs, click-anchored menus, skeletons, progressive export, hold-to-delete and a scroll-reactive bubble: every screen of the app and site breathes the same fluidity.',
    'workflow.eyebrow': 'How it works',
    'workflow.title': 'From video to clip in four steps',
    'workflow.lead': 'Expect a few minutes for a 20-minute video on a recent PC.',
    'workflow.step1.title': 'Import the source',
    'workflow.step1.desc':
      'Pick an MP4, MOV, MKV, WebM or AVI file, or paste a YouTube link you are allowed to use.',
    'workflow.step2.title': 'Set up the generation',
    'workflow.step2.desc':
      'Clip count, duration, 9:16 / 16:9 / 1:1 format, quality, subtitle style (or AI style) and face tracking.',
    'workflow.step3.title': 'Review, fix and edit',
    'workflow.step3.desc':
      'Open a compact passage to adjust hook, description, hashtags and AI edit plan. In the Studio, fix your subtitles and save the re-render, then push the edit: cuts, speed, zooms, transitions, animated text, colour grading and grain.',
    'workflow.step4.title': 'Export and publish',
    'workflow.step4.desc':
      'Final MP4s and thumbnails are ready. Link the project to a folder and ClipForge publishes every clip to the connected accounts, with a configurable delay between uploads.',
    'fontsPromo.eyebrow': 'Fonts',
    'fontsPromo.title': '2,014 Google Fonts, installed in one click',
    'fontsPromo.lead':
      'Browse the full catalog with real previews, filter by category, select the fonts you like and click Install: ClipForge opens and downloads everything in the background. Fonts are stored locally and stay usable offline, including for AI-generated styles.',
    'fontsPromo.cta': 'Explore the font catalog',
    'fontsPromo.groups': 'Install a whole group',
    'fontsPromo.stat1': 'families available',
    'fontsPromo.stat2': 'categories: Sans Serif, Serif, Display, Handwriting, Monospace',
    'fontsPromo.stat3': 'for the full catalog, or only what you pick',
    'fontsPromo.stat4': 'offline in ClipForge, subtitles and studio',
    'install.eyebrow': 'Installation',
    'install.title': 'Install ClipForge on Windows',
    'install.lead':
      'The 1.6 installer has been fully dressed in ClipForge’s colours: obsidian & ember welcome page, transparent logo and reworked side panel. It asks for your usage profile and maximum quality with the space it takes.',
    'install.step1.title': 'Download the installer',
    'install.step1.desc': 'ClipForge-Setup-1.6.0.exe, around 120 MB.',
    'install.step2.title': 'Pick your usage and quality',
    'install.step2.desc':
      'In the custom installer, choose your profile (balanced, fast, maximum quality or no AI analysis) and the clip maximum quality: 720p, 1080p or original, with the space it takes.',
    'install.step3.title': 'Let the assistant install components',
    'install.step3.desc':
      'On first launch, the assistant applies your choices and downloads exactly the required components and models: FFmpeg, yt-dlp, Python, faster-whisper and, depending on your profile, Ollama. Everything stays editable in Settings.',
    'install.step4.title': 'Import your first video',
    'install.step4.desc':
      'ClipForge is ready. You can close the window during a render: it keeps running in the background.',
    'install.preview.kicker': 'Welcome',
    'install.preview.title': 'Let’s install ClipForge together.',
    'install.preview.desc':
      'Your usage profile and maximum quality are chosen here, then stay editable inside the app.',
    'install.preview.opt1': 'Balanced',
    'install.preview.opt1Desc': 'Whisper Small + Qwen 2.5 3B',
    'install.preview.opt2': 'Maximum quality',
    'install.preview.opt2Desc': 'Whisper Large v3 + Mistral 7B',
    'install.preview.opt3': 'Fast',
    'install.preview.opt3Desc': 'Whisper Base',
    'install.preview.next': 'Continue',
    'install.card.title': 'ClipForge 1.6.0',
    'install.card.desc': 'Windows 10 or 11 · 64-bit · around 120 MB · free',
    'install.card.download': 'Download the .exe',
    'install.card.fonts': 'Font catalog',
    'install.card.smartscreen':
      'The app is not signed with a commercial certificate. Windows may show SmartScreen: click “More info” then “Run anyway”.',
    'install.card.req1': 'Windows 10/11 64-bit',
    'install.card.req2': '8 GB RAM recommended',
    'install.card.req3': 'Internet required on first launch',
    'faq.eyebrow': 'FAQ',
    'faq.title': 'Frequently asked questions',
    'faq.q1': 'Is ClipForge free?',
    'faq.a1':
      'Yes. The app and its features are free. It runs on local tools and local AI; no subscription is required.',
    'faq.q2': 'Are my videos uploaded to the Internet?',
    'faq.a2':
      'Editing, transcription and rendering stay on your computer. A connection is used to download components, fonts or a public YouTube video. If you enable automatic publishing, only finished clips are sent to the networks you connected.',
    'faq.q3': 'Why does Windows show a warning?',
    'faq.a3':
      'The installer is not signed with a commercial certificate, so SmartScreen may ask for confirmation. Only download the file from this official page.',
    'faq.q4': 'Is Ollama required?',
    'faq.a4':
      'No. Without Ollama, ClipForge uses local heuristic analysis. With Ollama, passage selection, hook generation and AI subtitle styling are finer. You can remove an unused model anytime from Settings → AI.',
    'faq.q5': 'How does the editing studio work?',
    'faq.a5':
      'In every clip, the Edit tab lets you trim, reorder, change speed, zoom each segment, add transitions (cut, fade, flash), animated text and image adjustments (temperature, grain, filters, progress bar), in full frame or vertical split-screen. The Subtitles panel lists every line to fix text or timings and re-render the clip while keeping your edit. AI never adds music: only you can add a track manually in the Studio.',
    'faq.q6': 'How do I install fonts into ClipForge?',
    'faq.a6':
      'Open the Fonts page on the website, select one or more fonts (or a whole group such as the Top 100) and click Install: ClipForge opens and downloads the fonts in the background. You can also copy the link and use it from Settings → Fonts → Import from clipboard.',
    'faq.q7': 'Can I remove AI models I do not use?',
    'faq.a7':
      'Yes. In Settings → AI, every installed Whisper or Ollama model that is not active has a trash icon, and a button cleans up all unused models at once to free disk space. The active model is protected.',
    'faq.q8': 'What should I pick in the installer: profile and maximum quality?',
    'faq.a8':
      'The Balanced profile (Whisper Small + Qwen 2.5 3B) suits most recent PCs. Pick Fast for a modest machine, Maximum quality (Whisper Large v3 + Mistral 7B) for powerful setups, or No AI analysis to download only Whisper Small. 1080p is recommended; 720p produces lighter files and Original keeps the source resolution.',
    'faq.q9': 'Where are clips saved?',
    'faq.a9':
      'By default in %APPDATA%\\ClipForge\\clips. You can change the folder in Settings → Storage & export. Projects stay in %APPDATA%\\ClipForge.',
    'faq.q10': 'Is there a macOS or Linux version?',
    'faq.a10':
      'The current version targets Windows. No macOS or Linux installer is available yet.',
    'faq.q11': 'Can I use a YouTube video?',
    'faq.a11':
      'Only if you created the video or hold the necessary rights. ClipForge only accesses public content and never bypasses protections.',
    'faq.q12': 'How does automatic publishing work?',
    'faq.a12':
      'Connect your accounts from the Social media tab, create a folder with the accounts you want, then link that folder to a project. Every finished clip is scheduled to the folder networks using the configured delay. Credentials are encrypted locally with the Windows vault and never sent back to the interface.',
    'faq.q13': 'How does the AI-generated subtitle style work?',
    'faq.a13':
      'When local AI is enabled, ClipForge sends the title and a transcript excerpt to Ollama, which proposes a font, colours, outline, position, pace and animation. The style is checked automatically to guarantee readable contrast. If Ollama is disabled or unavailable, a local style adapted to the tone of the video is created instantly.',
    'faq.q14': 'Can I fix the subtitles of an already rendered clip?',
    'faq.a14':
      'Yes. Open the clip, Studio tab → Subtitles: every line is listed with its text and timings. Fix what you want then click “Save and re-render”. The clip is recalculated from the source with your subtitles and your current edit is reapplied.',
    'band.eyebrow': 'Ready to start?',
    'band.title': 'Ready to transform your next video?',
    'band.desc': 'Install ClipForge, import a source and let the local studio do the rest.',
    'band.download': 'Download ClipForge',
    'footer.note': 'Local clipping studio for Windows. Your videos stay with you.',
    'footer.fonts': 'Fonts',
    'footer.guides': 'Connection guides',
    'footer.install': 'Install',
  },
};

const supported = ['fr', 'en'];
const params = new URLSearchParams(window.location.search);
let stored = null;
try {
  stored = window.localStorage.getItem('clipforge-lang');
} catch {
  stored = null;
}
const initial = supported.includes(params.get('lang'))
  ? params.get('lang')
  : supported.includes(stored)
    ? stored
    : navigator.language.toLowerCase().startsWith('fr')
      ? 'fr'
      : 'en';

function applyLanguage(lang) {
  const dict = translations[lang] ?? translations.fr;
  document.documentElement.lang = lang;
  document.title = dict['meta.title'];
  const description = document.querySelector('meta[name="description"]');
  if (description) description.setAttribute('content', dict['meta.description']);

  document.querySelectorAll('[data-i18n]').forEach((element) => {
    const key = element.getAttribute('data-i18n');
    const value = dict[key];
    if (!value) return;
    if (value.includes('<')) element.innerHTML = value;
    else element.textContent = value;
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((element) => {
    const key = element.getAttribute('data-i18n-placeholder');
    const value = dict[key];
    if (value) element.setAttribute('placeholder', value);
  });
  document.querySelectorAll('[data-i18n-aria]').forEach((element) => {
    const key = element.getAttribute('data-i18n-aria');
    const value = dict[key];
    if (value) element.setAttribute('aria-label', value);
  });

  document.querySelectorAll('[data-lang]').forEach((button) => {
    const active = button.getAttribute('data-lang') === lang;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });

  try {
    window.localStorage.setItem('clipforge-lang', lang);
  } catch {
    /* file:// or private mode: language still applies for this page */
  }
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('lang', lang);
    window.history.replaceState({}, '', url);
  } catch {
    /* ignore URL updates in restricted contexts */
  }
}

document.querySelectorAll('[data-lang]').forEach((button) => {
  button.addEventListener('click', () => applyLanguage(button.getAttribute('data-lang')));
});

applyLanguage(initial);

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ------------------------------------------------------------------ */
/* Scroll: header state, progress bar, scroll bubble                   */
/* ------------------------------------------------------------------ */

const header = document.getElementById('site-header');
const progressBar = document.getElementById('scroll-progress-bar');
const bubble = document.getElementById('scroll-bubble');
const bubbleBody = bubble ? bubble.querySelector('.scroll-bubble-body') : null;

let lastScrollY = window.scrollY;
let bubbleTilt = 0;
let bubbleX = 0;
let bubbleVel = 0;
let bubbleRaf = null;

function updateScrollUI() {
  const y = window.scrollY;
  const max = document.documentElement.scrollHeight - window.innerHeight;
  const ratio = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0;
  if (progressBar) progressBar.style.transform = `scaleX(${ratio})`;
  if (header) header.classList.toggle('is-scrolled', y > 12);

  const delta = y - lastScrollY;
  lastScrollY = y;
  if (!reduceMotion && delta !== 0) {
    bubbleVel += delta;
    const clamped = Math.max(-26, Math.min(26, bubbleVel * 0.55));
    bubbleTilt = clamped;
    bubbleX = Math.max(-10, Math.min(10, bubbleVel * 0.18));
    if (bubbleBody) {
      bubbleBody.style.setProperty('--bubble-tilt', `${bubbleTilt.toFixed(2)}deg`);
      bubbleBody.style.setProperty('--bubble-x', `${bubbleX.toFixed(2)}px`);
      bubbleBody.style.setProperty('--bubble-y', `${Math.max(-6, Math.min(6, -bubbleVel * 0.08)).toFixed(2)}px`);
    }
    if (!bubbleRaf) bubbleRaf = requestAnimationFrame(decayBubble);
  }
}

function decayBubble() {
  bubbleVel *= 0.86;
  bubbleTilt *= 0.88;
  bubbleX *= 0.88;
  if (bubbleBody) {
    bubbleBody.style.setProperty('--bubble-tilt', `${bubbleTilt.toFixed(2)}deg`);
    bubbleBody.style.setProperty('--bubble-x', `${bubbleX.toFixed(2)}px`);
    bubbleBody.style.setProperty('--bubble-y', '0px');
  }
  if (Math.abs(bubbleVel) > 0.25 || Math.abs(bubbleTilt) > 0.25) {
    bubbleRaf = requestAnimationFrame(decayBubble);
  } else {
    bubbleRaf = null;
  }
}

let scrollTicking = false;
window.addEventListener(
  'scroll',
  () => {
    if (scrollTicking) return;
    scrollTicking = true;
    requestAnimationFrame(() => {
      scrollTicking = false;
      updateScrollUI();
    });
  },
  { passive: true },
);
updateScrollUI();

/* ------------------------------------------------------------------ */
/* Reveal on scroll + counters                                         */
/* ------------------------------------------------------------------ */

const revealEls = document.querySelectorAll('.reveal');
if (reduceMotion || !('IntersectionObserver' in window)) {
  revealEls.forEach((el) => el.classList.add('is-visible'));
} else {
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        const delay = el.getAttribute('data-reveal-delay');
        if (delay) el.style.setProperty('--reveal-delay', `${delay}ms`);
        el.classList.add('is-visible');
        revealObserver.unobserve(el);
      });
    },
    { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
  );
  revealEls.forEach((el) => revealObserver.observe(el));
}

function formatCount(value) {
  const rounded = Math.round(value);
  if (rounded >= 1000) return String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
  return String(rounded);
}

const counters = document.querySelectorAll('[data-count-to]');
function runCounter(el) {
  if (el.dataset.counted === '1') return;
  el.dataset.counted = '1';
  const target = Number(el.getAttribute('data-count-to')) || 0;
  const suffix = el.getAttribute('data-count-suffix') || '';
  if (reduceMotion) {
    el.textContent = `${formatCount(target)}${suffix}`;
    return;
  }
  const duration = 1100;
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = `${formatCount(target * eased)}${suffix}`;
    if (t < 1) requestAnimationFrame(step);
    else el.textContent = `${formatCount(target)}${suffix}`;
  };
  requestAnimationFrame(step);
}
if (reduceMotion || !('IntersectionObserver' in window)) {
  counters.forEach((el) => runCounter(el));
} else {
  const counterObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        runCounter(entry.target);
        counterObserver.unobserve(entry.target);
      });
    },
    { threshold: 0.5 },
  );
  counters.forEach((el) => counterObserver.observe(el));
}

/* ------------------------------------------------------------------ */
/* Toggles: splash & stretch                                           */
/* ------------------------------------------------------------------ */

document.querySelectorAll('[data-toggle]').forEach((toggle) => {
  toggle.addEventListener('click', () => {
    const on = !toggle.classList.contains('is-on');
    toggle.classList.toggle('is-on', on);
    toggle.setAttribute('aria-pressed', String(on));
    if (reduceMotion) return;
    toggle.classList.remove('is-splashing');
    // Force reflow so the animation can restart.
    void toggle.offsetWidth;
    toggle.classList.add('is-splashing');
    window.setTimeout(() => toggle.classList.remove('is-splashing'), 500);
  });
});

/* ------------------------------------------------------------------ */
/* Preview mock tabs                                                   */
/* ------------------------------------------------------------------ */

document.querySelectorAll('.mock-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    const name = tab.getAttribute('data-mock-tab');
    document.querySelectorAll('.mock-tab').forEach((other) => {
      const active = other === tab;
      other.classList.toggle('is-active', active);
      other.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.mock-panel').forEach((panel) => {
      panel.classList.toggle('is-active', panel.getAttribute('data-mock-panel') === name);
    });
  });
});

/* ------------------------------------------------------------------ */
/* Playground: cascading tabs                                          */
/* ------------------------------------------------------------------ */

document.querySelectorAll('.play-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    const name = tab.getAttribute('data-play-tab');
    document.querySelectorAll('.play-tab').forEach((other) => {
      const active = other === tab;
      other.classList.toggle('is-active', active);
      other.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.play-panel').forEach((panel) => {
      panel.classList.toggle('is-active', panel.getAttribute('data-play-panel') === name);
    });
  });
});

/* ------------------------------------------------------------------ */
/* Anchored popover menus                                              */
/* ------------------------------------------------------------------ */

const openPopovers = new Map();

function closePopover(menu, immediate = false) {
  if (!menu || menu.hidden) return;
  const trigger = [...document.querySelectorAll('[data-popover-btn]')].find(
    (btn) => btn.getAttribute('data-popover-btn') === menu.id,
  );
  if (trigger) trigger.setAttribute('aria-expanded', 'false');
  openPopovers.delete(menu);
  if (immediate || reduceMotion) {
    menu.hidden = true;
    menu.classList.remove('is-closing');
    return;
  }
  menu.classList.add('is-closing');
  window.setTimeout(() => {
    menu.hidden = true;
    menu.classList.remove('is-closing');
  }, 150);
}

function openPopover(trigger, menu) {
  document.querySelectorAll('[data-popover]').forEach((other) => {
    if (other !== menu) closePopover(other, true);
  });
  menu.hidden = false;
  menu.classList.remove('is-closing');
  openPopovers.set(menu, trigger);
  trigger.setAttribute('aria-expanded', 'true');

  // Anchor the transform-origin on the clicked trigger.
  const triggerRect = trigger.getBoundingClientRect();
  const menuRect = menu.getBoundingClientRect();
  const originX = triggerRect.left + triggerRect.width / 2 - menuRect.left;
  const originY = triggerRect.top + triggerRect.height / 2 - menuRect.top;
  const clampedX = Math.max(0, Math.min(menuRect.width, originX));
  const clampedY = Math.max(0, Math.min(menuRect.height, originY));
  menu.style.transformOrigin = `${clampedX.toFixed(1)}px ${clampedY.toFixed(1)}px`;
}

document.querySelectorAll('[data-popover-btn]').forEach((trigger) => {
  const menu = document.getElementById(trigger.getAttribute('data-popover-btn'));
  if (!menu) return;
  trigger.addEventListener('click', (event) => {
    event.stopPropagation();
    if (menu.hidden) openPopover(trigger, menu);
    else closePopover(menu);
  });
  menu.addEventListener('click', (event) => {
    event.stopPropagation();
    const option = event.target.closest('[data-style-option]');
    if (option) {
      const style = option.getAttribute('data-style-option');
      document.querySelectorAll('[data-style-demo]').forEach((stage) => {
        stage.classList.remove('is-impact', 'is-podcast', 'is-karaoke');
        stage.classList.add(`is-${style}`);
      });
      menu.querySelectorAll('[data-style-option]').forEach((item) => {
        item.classList.toggle('is-picked', item === option);
      });
      trigger.classList.add('is-picked');
      closePopover(menu);
      return;
    }
    if (event.target.closest('a')) closePopover(menu, true);
  });
});

document.addEventListener('click', () => {
  document.querySelectorAll('[data-popover]').forEach((menu) => closePopover(menu));
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    document.querySelectorAll('[data-popover]').forEach((menu) => closePopover(menu, true));
  }
});
window.addEventListener('resize', () => {
  document.querySelectorAll('[data-popover]').forEach((menu) => closePopover(menu, true));
});

/* ------------------------------------------------------------------ */
/* Download morph buttons                                              */
/* ------------------------------------------------------------------ */

document.querySelectorAll('[data-download-morph]').forEach((button) => {
  let raf = null;
  let busy = false;

  button.addEventListener('click', (event) => {
    if (busy) {
      event.preventDefault();
      return;
    }
    // Once done, let the real link open.
    if (button.classList.contains('is-done')) return;
    event.preventDefault();
    busy = true;
    button.classList.add('is-running');
    button.classList.remove('is-done');
    const fill = button.querySelector('.download-fill');
    const pct = button.querySelector('.download-pct');
    const duration = reduceMotion ? 250 : 1900;
    const start = performance.now();

    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      // Ease with a couple of small pauses, like a real network download.
      const eased = Math.min(1, 1 - Math.pow(1 - t, 2.2));
      const value = Math.round(eased * 100);
      if (fill) fill.style.setProperty('--p', String(eased));
      if (pct) pct.textContent = `${value} %`;
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        if (fill) fill.style.setProperty('--p', '1');
        if (pct) pct.textContent = '100 %';
        window.setTimeout(() => {
          button.classList.remove('is-running');
          button.classList.add('is-done');
          busy = false;
          window.setTimeout(() => {
            if (!button.isConnected) return;
            button.classList.remove('is-done');
            if (fill) fill.style.setProperty('--p', '0');
            if (pct) pct.textContent = '0 %';
          }, 2600);
        }, 180);
      }
    };
    raf = requestAnimationFrame(tick);
  });
});

/* ------------------------------------------------------------------ */
/* Export morph demo (playground)                                      */
/* ------------------------------------------------------------------ */

document.querySelectorAll('[data-export-demo]').forEach((button) => {
  let busy = false;
  button.addEventListener('click', () => {
    if (busy || button.classList.contains('is-done')) return;
    busy = true;
    button.classList.remove('is-done');
    button.classList.add('is-running');
    const fill = button.querySelector('.download-fill');
    const pct = button.querySelector('.download-pct');
    const duration = reduceMotion ? 250 : 1700;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 2);
      if (fill) fill.style.setProperty('--p', String(eased));
      if (pct) pct.textContent = `${Math.round(eased * 100)} %`;
      if (t < 1) {
        requestAnimationFrame(tick);
      } else {
        if (pct) pct.textContent = '100 %';
        window.setTimeout(() => {
          button.classList.remove('is-running');
          button.classList.add('is-done');
          busy = false;
          window.setTimeout(() => {
            button.classList.remove('is-done');
            if (fill) fill.style.setProperty('--p', '0');
            if (pct) pct.textContent = '0 %';
          }, 2200);
        }, 160);
      }
    };
    requestAnimationFrame(tick);
  });
});

/* ------------------------------------------------------------------ */
/* Skeleton demo                                                       */
/* ------------------------------------------------------------------ */

document.querySelectorAll('[data-skeleton-demo]').forEach((demo) => {
  const button = document.querySelector('[data-skeleton-load]');
  if (!button) return;
  let timer = null;
  button.addEventListener('click', () => {
    demo.classList.add('is-loading');
    window.clearTimeout(timer);
    timer = window.setTimeout(() => demo.classList.remove('is-loading'), 1400);
  });
});

/* ------------------------------------------------------------------ */
/* Hold-to-delete demo                                                 */
/* ------------------------------------------------------------------ */

document.querySelectorAll('[data-hold-demo]').forEach((demo) => {
  const item = demo.querySelector('[data-hold-item]');
  const button = demo.querySelector('[data-hold-delete]');
  const deleted = demo.querySelector('[data-hold-deleted]');
  const restore = demo.querySelector('[data-hold-restore]');
  if (!item || !button || !deleted) return;

  const holdMs = Number(button.getAttribute('data-hold-ms')) || 900;
  let raf = null;
  let start = 0;
  let completed = false;

  const setProgress = (value) => {
    button.style.setProperty('--hold-p', String(Math.max(0, Math.min(1, value))));
  };

  const stop = (completedNow) => {
    if (raf) cancelAnimationFrame(raf);
    raf = null;
    button.classList.remove('is-holding');
    if (completedNow) {
      completed = true;
      setProgress(1);
      item.classList.add('is-removing');
      window.setTimeout(() => {
        item.hidden = true;
        deleted.hidden = false;
      }, reduceMotion ? 0 : 280);
    } else {
      setProgress(0);
      if (completed) return;
    }
  };

  const begin = (event) => {
    if (completed) return;
    if (event.type === 'pointerdown') {
      event.preventDefault();
      try {
        button.setPointerCapture(event.pointerId);
      } catch {
        /* ignore */
      }
    }
    if (raf) return;
    start = performance.now();
    button.classList.add('is-holding');
    const tick = (now) => {
      const t = Math.min(1, (now - start) / (reduceMotion ? 250 : holdMs));
      setProgress(t);
      if (t >= 1) {
        stop(true);
      } else {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
  };

  button.addEventListener('pointerdown', begin);
  button.addEventListener('pointerup', () => stop(false));
  button.addEventListener('pointerleave', () => stop(false));
  button.addEventListener('pointercancel', () => stop(false));
  button.addEventListener('contextmenu', (event) => event.preventDefault());
  button.addEventListener('keydown', (event) => {
    if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) {
      event.preventDefault();
      begin(event);
    }
  });
  button.addEventListener('keyup', (event) => {
    if (event.key === 'Enter' || event.key === ' ') stop(false);
  });

  if (restore) {
    restore.addEventListener('click', () => {
      completed = false;
      deleted.hidden = true;
      item.hidden = false;
      item.classList.remove('is-removing');
      setProgress(0);
    });
  }
});
