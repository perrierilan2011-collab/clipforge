const translations = {
  fr: {
    'a11y.skip': 'Aller au contenu',
    'nav.features': 'Fonctionnalités',
    'nav.workflow': 'Utilisation',
    'nav.install': 'Installation',
    'nav.faq': 'FAQ',
    'nav.github': 'GitHub',
    'meta.title': 'ClipForge — Studio de clipping local pour Windows',
    'meta.description':
      'ClipForge transforme vos longues vidéos en clips verticaux sous-titrés, 100 % en local sur Windows. Téléchargement gratuit.',
    'hero.eyebrow': '100 % local · Windows 10/11',
    'hero.title': 'Vos longues vidéos.<br>Des clips prêts à publier.',
    'hero.lead':
      'ClipForge repère les meilleurs moments, les découpe, les recadre et incruste des sous-titres animés. Tout se passe sur votre ordinateur, sans envoyer vos vidéos dans le cloud.',
    'hero.download': 'Télécharger pour Windows',
    'hero.how': 'Voir comment ça marche',
    'hero.meta': 'Version 1.1.0 · Installateur ≈ 120 Mo · Gratuit',
    'hero.point1': 'Analyse IA locale avec Ollama',
    'hero.point2': '10 styles de sous-titres',
    'hero.point3': 'Montage, découpe et recadrage intégrés',
    'features.eyebrow': 'Fonctionnalités',
    'features.title': 'Tout ce qu’il faut pour publier plus vite',
    'features.lead':
      'Un seul outil, pensé pour les créateurs qui veulent des clips propres sans passer par cinq logiciels.',
    'feature.local.title': '100 % local et privé',
    'feature.local.desc':
      'Transcription, analyse et rendu tournent sur votre PC. Aucune vidéo n’est envoyée sur un serveur.',
    'feature.hooks.title': 'Des hooks vraiment pertinents',
    'feature.hooks.desc':
      'L’IA locale cherche l’idée forte, le chiffre réel ou la tension du passage. Pas de promesses inventées.',
    'feature.subs.title': '10 styles de sous-titres',
    'feature.subs.desc':
      'Minimaliste, TikTok, Gaming, Podcast, Cinématique, Karaoké, Néon… puis personnalisez chaque détail.',
    'feature.edit.title': 'Montage direct dans le projet',
    'feature.edit.desc':
      'Découpez au dixième de seconde, choisissez le cadrage, zoomez et déplacez l’image sans quitter ClipForge.',
    'feature.queue.title': 'File d’attente et arrière-plan',
    'feature.queue.desc':
      'Lancez plusieurs projets, mettez en pause, reprenez. ClipForge continue même fenêtre fermée et vous notifie.',
    'feature.eta.title': 'Temps restant fiable',
    'feature.eta.desc':
      'Estimation avant rendu selon la source, le nombre de clips et votre matériel, puis temps restant ajusté en direct.',
    'workflow.eyebrow': 'Utilisation',
    'workflow.title': 'De la vidéo au clip en quatre étapes',
    'workflow.lead': 'Comptez quelques minutes pour une vidéo de 20 minutes sur un PC récent.',
    'workflow.step1.title': 'Importez la source',
    'workflow.step1.desc':
      'Choisissez un fichier MP4, MOV, MKV, WebM ou AVI, ou collez un lien YouTube que vous êtes autorisé à utiliser.',
    'workflow.step2.title': 'Réglez la génération',
    'workflow.step2.desc':
      'Nombre de clips, durée, format 9:16 / 16:9 / 1:1, qualité, style de sous-titres et suivi du visage.',
    'workflow.step3.title': 'Vérifiez les passages',
    'workflow.step3.desc':
      'Activez le rendu après validation, ajustez les hooks, les titres et le cadrage, puis prévisualisez chaque extrait.',
    'workflow.step4.title': 'Exportez et publiez',
    'workflow.step4.desc':
      'Les MP4 finaux, miniatures et métadonnées sont prêts. Renommez, exportez ou régénérez un clip en un clic.',
    'install.eyebrow': 'Installation',
    'install.title': 'Installer ClipForge sur Windows',
    'install.lead':
      'L’installateur inclut l’interface et les outils nécessaires. Les composants lourds sont téléchargés au premier lancement.',
    'install.step1.title': 'Téléchargez l’installateur',
    'install.step1.desc': 'Fichier ClipForge-Setup-1.1.0.exe, environ 120 Mo.',
    'install.step2.title': 'Choisissez la langue',
    'install.step2.desc':
      'L’installateur propose français et anglais, puis l’assistant reprend le choix.',
    'install.step3.title': 'Laissez l’assistant installer les composants',
    'install.step3.desc':
      'FFmpeg, yt-dlp, Python et faster-whisper sont récupérés depuis leurs sources officielles. Ollama reste optionnel.',
    'install.step4.title': 'Importez votre première vidéo',
    'install.step4.desc':
      'ClipForge est prêt. Vous pouvez fermer la fenêtre pendant un rendu : il continue en arrière-plan.',
    'install.card.title': 'ClipForge 1.1.0',
    'install.card.desc': 'Windows 10 ou 11 · 64 bits · environ 120 Mo · gratuit',
    'install.card.download': 'Télécharger le .exe',
    'install.card.releases': 'Toutes les versions',
    'install.card.smartscreen':
      'L’application n’est pas signée avec un certificat commercial. Windows peut afficher SmartScreen : cliquez sur « Informations complémentaires » puis « Exécuter quand même ».',
    'install.card.req1': 'Windows 10/11 64 bits',
    'install.card.req2': '8 Go de RAM recommandés',
    'install.card.req3': 'Connexion requise au premier lancement',
    'faq.eyebrow': 'FAQ',
    'faq.title': 'Questions fréquentes',
    'faq.q1': 'Est-ce que ClipForge est gratuit ?',
    'faq.a1':
      'Oui. L’application et ses fonctionnalités sont gratuites. Elle utilise des outils open source et une IA locale ; aucun abonnement n’est requis.',
    'faq.q2': 'Mes vidéos sont-elles envoyées sur Internet ?',
    'faq.a2':
      'Non. La vidéo, la transcription et le rendu restent sur votre ordinateur. Une connexion sert uniquement à télécharger les composants, le modèle de transcription ou une vidéo YouTube publique.',
    'faq.q3': 'Pourquoi Windows affiche-t-il un avertissement ?',
    'faq.a3':
      'L’installateur n’est pas signé par un certificat commercial. SmartScreen peut donc demander une confirmation. Téléchargez uniquement le fichier depuis cette page ou depuis la page GitHub Releases du projet.',
    'faq.q4': 'Ollama est-il obligatoire ?',
    'faq.a4':
      'Non. Sans Ollama, ClipForge utilise une analyse locale par heuristiques. Avec Ollama, la sélection des passages et la génération des hooks sont plus fines.',
    'faq.q5': 'Où sont enregistrés les clips ?',
    'faq.a5':
      'Par défaut dans %APPDATA%\\ClipForge\\clips. Le dossier est modifiable dans Paramètres → Stockage & export. Les projets restent dans %APPDATA%\\ClipForge.',
    'faq.q6': 'Existe-t-il une version macOS ou Linux ?',
    'faq.a6':
      'La version actuelle est conçue pour Windows. La pile technique est portable, mais aucun installateur macOS ou Linux n’est proposé pour le moment.',
    'faq.q7': 'Puis-je utiliser une vidéo YouTube ?',
    'faq.a7':
      'Uniquement si vous êtes l’auteur de la vidéo ou si vous disposez des droits nécessaires. ClipForge n’accède qu’aux contenus publics et ne contourne aucune protection.',
    'band.title': 'Prêt à transformer votre prochaine vidéo ?',
    'band.desc': 'Installez ClipForge, importez une source et laissez le studio local faire le reste.',
    'band.download': 'Télécharger ClipForge',
    'footer.note': 'Studio de clipping local pour Windows. Vos vidéos restent chez vous.',
    'footer.releases': 'Versions',
    'footer.install': 'Installation',
  },
  en: {
    'a11y.skip': 'Skip to content',
    'nav.features': 'Features',
    'nav.workflow': 'How it works',
    'nav.install': 'Install',
    'nav.faq': 'FAQ',
    'nav.github': 'GitHub',
    'meta.title': 'ClipForge — Local clipping studio for Windows',
    'meta.description':
      'ClipForge turns long videos into subtitled vertical clips, fully locally on Windows. Free download.',
    'hero.eyebrow': '100% local · Windows 10/11',
    'hero.title': 'Long videos in.<br>Ready-to-post clips out.',
    'hero.lead':
      'ClipForge finds the best moments, cuts them, reframes them and burns in animated subtitles. Everything runs on your computer, with no video uploaded to the cloud.',
    'hero.download': 'Download for Windows',
    'hero.how': 'See how it works',
    'hero.meta': 'Version 1.1.0 · Installer ≈ 120 MB · Free',
    'hero.point1': 'Local AI analysis with Ollama',
    'hero.point2': '10 subtitle styles',
    'hero.point3': 'Built-in trim, crop and framing',
    'features.eyebrow': 'Features',
    'features.title': 'Everything you need to publish faster',
    'features.lead':
      'One tool for creators who want clean clips without switching between five apps.',
    'feature.local.title': '100% local and private',
    'feature.local.desc':
      'Transcription, analysis and rendering run on your PC. No video is sent to a server.',
    'feature.hooks.title': 'Hooks that actually fit',
    'feature.hooks.desc':
      'Local AI looks for the strong idea, the real number or the tension in the passage. No invented promises.',
    'feature.subs.title': '10 subtitle styles',
    'feature.subs.desc':
      'Minimal, TikTok, Gaming, Podcast, Cinematic, Karaoke, Neon… then fine-tune every detail.',
    'feature.edit.title': 'Edit inside the project',
    'feature.edit.desc':
      'Trim to the tenth of a second, choose the framing, zoom and move the image without leaving ClipForge.',
    'feature.queue.title': 'Queue and background mode',
    'feature.queue.desc':
      'Run several projects, pause and resume. ClipForge keeps going with the window closed and notifies you.',
    'feature.eta.title': 'Reliable time estimates',
    'feature.eta.desc':
      'A pre-render estimate based on the source, clip count and your hardware, then a live remaining time.',
    'workflow.eyebrow': 'How it works',
    'workflow.title': 'From video to clip in four steps',
    'workflow.lead': 'Expect a few minutes for a 20-minute video on a recent PC.',
    'workflow.step1.title': 'Import the source',
    'workflow.step1.desc':
      'Pick an MP4, MOV, MKV, WebM or AVI file, or paste a YouTube link you are allowed to use.',
    'workflow.step2.title': 'Set up the generation',
    'workflow.step2.desc':
      'Clip count, duration, 9:16 / 16:9 / 1:1 format, quality, subtitle style and face tracking.',
    'workflow.step3.title': 'Review the passages',
    'workflow.step3.desc':
      'Render after approval, adjust hooks, titles and framing, then preview each excerpt.',
    'workflow.step4.title': 'Export and publish',
    'workflow.step4.desc':
      'Final MP4s, thumbnails and metadata are ready. Rename, export or regenerate a clip in one click.',
    'install.eyebrow': 'Installation',
    'install.title': 'Install ClipForge on Windows',
    'install.lead':
      'The installer includes the interface and required tools. Larger components are downloaded on first launch.',
    'install.step1.title': 'Download the installer',
    'install.step1.desc': 'ClipForge-Setup-1.1.0.exe, around 120 MB.',
    'install.step2.title': 'Choose your language',
    'install.step2.desc': 'The installer offers French and English, then the setup assistant keeps your choice.',
    'install.step3.title': 'Let the assistant install components',
    'install.step3.desc':
      'FFmpeg, yt-dlp, Python and faster-whisper come from their official sources. Ollama remains optional.',
    'install.step4.title': 'Import your first video',
    'install.step4.desc':
      'ClipForge is ready. You can close the window during a render: it keeps running in the background.',
    'install.card.title': 'ClipForge 1.1.0',
    'install.card.desc': 'Windows 10 or 11 · 64-bit · around 120 MB · free',
    'install.card.download': 'Download the .exe',
    'install.card.releases': 'All versions',
    'install.card.smartscreen':
      'The app is not signed with a commercial certificate. Windows may show SmartScreen: click “More info” then “Run anyway”.',
    'install.card.req1': 'Windows 10/11 64-bit',
    'install.card.req2': '8 GB RAM recommended',
    'install.card.req3': 'Internet required on first launch',
    'faq.eyebrow': 'FAQ',
    'faq.title': 'Frequently asked questions',
    'faq.q1': 'Is ClipForge free?',
    'faq.a1':
      'Yes. The app and its features are free. It relies on open-source tools and local AI; no subscription is required.',
    'faq.q2': 'Are my videos uploaded to the Internet?',
    'faq.a2':
      'No. Video, transcription and rendering stay on your computer. A connection is only used to download components, the transcription model or a public YouTube video.',
    'faq.q3': 'Why does Windows show a warning?',
    'faq.a3':
      'The installer is not signed with a commercial certificate, so SmartScreen may ask for confirmation. Only download the file from this page or the project’s GitHub Releases page.',
    'faq.q4': 'Is Ollama required?',
    'faq.a4':
      'No. Without Ollama, ClipForge uses local heuristic analysis. With Ollama, passage selection and hook generation are more precise.',
    'faq.q5': 'Where are clips saved?',
    'faq.a5':
      'By default in %APPDATA%\\ClipForge\\clips. You can change the folder in Settings → Storage & export. Projects stay in %APPDATA%\\ClipForge.',
    'faq.q6': 'Is there a macOS or Linux version?',
    'faq.a6':
      'The current version targets Windows. The technical stack is portable, but no macOS or Linux installer is available yet.',
    'faq.q7': 'Can I use a YouTube video?',
    'faq.a7':
      'Only if you created the video or hold the necessary rights. ClipForge only accesses public content and never bypasses protections.',
    'band.title': 'Ready to transform your next video?',
    'band.desc': 'Install ClipForge, import a source and let the local studio do the rest.',
    'band.download': 'Download ClipForge',
    'footer.note': 'Local clipping studio for Windows. Your videos stay with you.',
    'footer.releases': 'Releases',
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
