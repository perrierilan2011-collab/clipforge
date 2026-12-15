/* ClipForge — illustrated connection guides (French) */

const copyIcon = `
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="9" y="9" width="11" height="11" rx="2"></rect>
    <path d="M5 15V5a2 2 0 0 1 2-2h10"></path>
  </svg>`;

const warnIcon = `
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 3 2.8 20h18.4L12 3Z"></path>
    <path d="M12 9v5M12 17h.01"></path>
  </svg>`;

const externalIcon = `
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M14 4h6v6M20 4l-9 9"></path>
    <path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"></path>
  </svg>`;

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function copyBlock(text) {
  return `<div class="guide-code"><button type="button" class="copy-btn" data-copy="${encodeURIComponent(
    text,
  )}" aria-label="Copier">${copyIcon}</button>${escapeHtml(text)}</div>`;
}

function shot(url, body, caption) {
  return `<figure class="shot">
    <div class="shot-bar">
      <span class="shot-dots"><i></i><i></i><i></i></span>
      <span class="shot-url">${escapeHtml(url)}</span>
    </div>
    <div class="shot-body">${body}</div>
    <figcaption><b>Schéma</b> ${caption}</figcaption>
  </figure>`;
}

function side(items, active = 0) {
  return `<div class="mock-side"><b>${items[0]}</b>${items
    .slice(1)
    .map((item, index) => `<span class="${index === active ? 'is-active' : ''}">${item}</span>`)
    .join('')}</div>`;
}

function clipforgeShot(platform, fields) {
  return shot(
    'ClipForge → Réseaux sociaux → Comptes → Ajouter un compte',
    `<div class="mock-app">
      ${side(['ClipForge', 'Comptes', 'Dossiers', 'Publications', 'Réglages'])}
      <div class="mock-main">
        <div class="mock-title">Ajouter un compte <span class="mock-pill">${platform}</span></div>
        ${fields
          .map(
            (field, index) => `<div class="mock-field ${index === 0 ? 'is-focus' : ''}">
              <span>${field.label}</span>
              <b>${field.value}</b>
            </div>`,
          )
          .join('')}
        <div class="mock-actions">
          <span class="mock-btn">Annuler</span>
          <span class="mock-btn is-primary">Connecter le compte</span>
        </div>
      </div>
    </div>`,
    `Collez les valeurs dans les champs correspondants, puis cliquez sur <b>Connecter le compte</b> et sur <b>Tester</b>.`,
  );
}

function fieldsTable(rows) {
  return `<div class="guide-fields">
    <div class="guide-fields-head"><h3>Correspondance des champs</h3><span class="guide-badge">À copier dans ClipForge</span></div>
    <table>
      <thead><tr><th>Champ ClipForge</th><th>Où le trouver</th><th>Remarque</th></tr></thead>
      <tbody>
        ${rows
          .map(
            (row) =>
              `<tr><td>${row[0]}</td><td>${row[1]}</td><td>${row[2] ?? ''}</td></tr>`,
          )
          .join('')}
      </tbody>
    </table>
  </div>`;
}

function trouble(items) {
  return `<div class="guide-trouble">
    <h3>Si ça bloque</h3>
    ${items
      .map(
        (item) => `<details>
          <summary>${item.q}</summary>
          <p>${item.a}</p>
        </details>`,
      )
      .join('')}
  </div>`;
}

function tip(text, warning = false) {
  return `<div class="guide-tip ${warning ? 'warn' : ''}">${warnIcon}<span>${text}</span></div>`;
}

function aside(guide) {
  return `<aside class="guide-aside">
    <div class="guide-aside-card">
      <h4>Checklist rapide</h4>
      <ul class="guide-checklist">${guide.checklist.map((item) => `<li>${item}</li>`).join('')}</ul>
    </div>
    <div class="guide-aside-card ${guide.warning ? 'guide-warning' : ''}">
      <h4>${guide.warning ? 'À savoir' : 'Conseil'}</h4>
      <p>${guide.warning || 'Gardez vos jetons secrets. ClipForge les chiffre localement avec le coffre-fort Windows et ne les renvoie jamais à l’interface.'}</p>
    </div>
    <div class="guide-aside-card">
      <h4>Documentation officielle</h4>
      <p>Les libellés des portails évoluent. La documentation du réseau reste la référence.</p>
      <a class="guide-docs" href="${guide.docs.url}" target="_blank" rel="noreferrer">${guide.docs.label} ${externalIcon}</a>
    </div>
  </aside>`;
}

const guides = [
  {
    id: 'youtube',
    name: 'YouTube',
    monogram: 'YT',
    color: '#FF3D3D',
    difficulty: 'Moyen',
    difficultyClass: 'medium',
    time: '15–20 min',
    tagline: 'Shorts et vidéos, connexion durable via OAuth 2.',
    intro:
      'ClipForge utilise un refresh token Google : une fois la connexion faite, vous n’avez plus à recoller de jeton à chaque publication. C’est la connexion la plus stable des dix réseaux.',
    needs: [
      'Un compte Google et une chaîne YouTube',
      'L’accès à Google Cloud Console',
      'Le scope youtube.upload',
      'Environ 15 minutes',
    ],
    steps: [
      {
        title: 'Créer un projet Google Cloud',
        body: `<p>Ouvrez <strong>console.cloud.google.com</strong>, créez un projet (ou sélectionnez-en un), puis allez dans <strong>APIs &amp; Services → Library</strong>. Recherchez <strong>YouTube Data API v3</strong> et cliquez sur <strong>Enable</strong>.</p>`,
        shot: shot(
          'console.cloud.google.com → APIs & Services → Library',
          `<div class="mock-app">
            ${side(['Google Cloud', 'APIs & Services', 'Credentials', 'OAuth consent', 'Enabled APIs'])}
            <div class="mock-main">
              <div class="mock-title">API Library <span class="mock-pill">Projet : clipforge</span></div>
              <div class="mock-card is-focus">
                <span class="mock-flag">1</span>
                <div><b>YouTube Data API v3</b><small>Upload videos, manage playlists and captions</small></div>
                <span class="mock-btn is-primary">Enable</span>
              </div>
              <div class="mock-card">
                <div><b>YouTube Analytics API</b><small>Optionnel — non requis par ClipForge</small></div>
                <span class="mock-btn">Enable</span>
              </div>
            </div>
          </div>`,
          'Activez YouTube Data API v3 dans le projet qui portera les identifiants OAuth.',
        ),
      },
      {
        title: 'Configurer l’écran de consentement OAuth',
        body: `<p>Dans <strong>APIs &amp; Services → OAuth consent screen</strong>, choisissez <strong>External</strong>, donnez un nom à l’application, puis ajoutez votre adresse Google dans <strong>Test users</strong>.</p>
          <p>Ajoutez les scopes <code>https://www.googleapis.com/auth/youtube.upload</code> et, pour que le bouton Tester puisse lire le nom de la chaîne, <code>https://www.googleapis.com/auth/youtube.readonly</code>.</p>`,
        shot: shot(
          'console.cloud.google.com → OAuth consent screen',
          `<div class="mock-app">
            ${side(['Google Cloud', 'APIs & Services', 'Credentials', 'OAuth consent', 'Test users'])}
            <div class="mock-main">
              <div class="mock-title">OAuth consent screen <span class="mock-pill">External</span></div>
              <div class="mock-card"><div><b>Publishing status</b><small>Testing — les jetons expirent après 7 jours</small></div><span class="mock-btn">Publish app</span></div>
              <div class="mock-card is-focus"><span class="mock-flag">1</span><div><b>Test users</b><small>votre.adresse@gmail.com</small></div><span class="mock-btn">+ Add users</span></div>
              <div class="mock-card"><div><b>Scopes</b><small>youtube.upload · youtube.readonly</small></div><span class="mock-btn">Edit</span></div>
            </div>
          </div>`,
          'En mode Testing, ajoutez votre compte comme testeur. Pour un jeton durable, publiez l’application.',
        ),
      },
      {
        title: 'Créer l’identifiant OAuth',
        body: `<p>Allez dans <strong>Credentials → Create credentials → OAuth client ID</strong>. Choisissez <strong>Web application</strong>, puis ajoutez <code>https://developers.google.com/oauthplayground</code> dans <strong>Authorized redirect URIs</strong>.</p>
          <p>Copiez le <strong>Client ID</strong> et le <strong>Client secret</strong> : ils iront dans ClipForge.</p>`,
        shot: shot(
          'console.cloud.google.com → Credentials → OAuth client ID',
          `<div class="mock-app">
            ${side(['Google Cloud', 'APIs & Services', 'Credentials', 'OAuth consent'])}
            <div class="mock-main">
              <div class="mock-title">Create OAuth client ID</div>
              <div class="mock-card"><div><b>Application type</b><small>Web application</small></div><span class="mock-btn">Modifier</span></div>
              <div class="mock-field is-focus"><span>Authorized redirect URI</span><b>https://developers.google.com/oauthplayground</b><span class="mock-flag">1</span></div>
              <div class="mock-split">
                <div class="mock-field"><span>Client ID</span><b>1234…apps.googleusercontent.com</b></div>
                <div class="mock-field"><span>Client secret</span><b>GOCSPX-••••••••</b></div>
              </div>
            </div>
          </div>`,
          'Le redirect URI du Playground doit être déclaré à l’identique, sans slash final.',
        ),
      },
      {
        title: 'Générer le refresh token avec OAuth 2.0 Playground',
        body: `<p>Ouvrez <strong>developers.google.com/oauthplayground</strong>. Cliquez sur la roue dentée, cochez <strong>Use your own OAuth credentials</strong> et collez votre Client ID et votre Client secret.</p>
          <p>Dans l’étape 1, saisissez le scope <code>https://www.googleapis.com/auth/youtube.upload</code>, cliquez sur <strong>Authorize APIs</strong>, connectez-vous, puis cliquez sur <strong>Exchange authorization code for tokens</strong>. Copiez la valeur <code>refresh_token</code>.</p>`,
        shot: shot(
          'developers.google.com/oauthplayground',
          `<div class="mock-app">
            ${side(['OAuth 2.0 Playground', 'Step 1', 'Step 2', 'Step 3'])}
            <div class="mock-main">
              <div class="mock-title">Step 2 — Exchange authorization code for tokens</div>
              <div class="mock-code">{
  <span class="hl">"access_token"</span>: "ya29.a0…",
  <span class="hl">"refresh_token"</span>: "1//0g…",
  "expires_in": 3599,
  "scope": "https://www.googleapis.com/auth/youtube.upload"
}</div>
              <div class="mock-row" style="margin-top:8px"><span class="mock-flag">1</span><span class="mock-badge">Copiez refresh_token, pas access_token</span></div>
            </div>
          </div>`,
          'Le refresh_token n’est affiché qu’une fois. Si vous le perdez, révoquez l’accès et recommencez.',
        ),
      },
      {
        title: 'Renseigner ClipForge',
        body: `<p>Dans ClipForge : <strong>Réseaux sociaux → Comptes → Ajouter un compte → YouTube</strong>. Collez les trois valeurs, choisissez la confidentialité et laissez la catégorie à <code>22</code> (People &amp; Blogs), puis cliquez sur <strong>Connecter le compte</strong>.</p>`,
        shot: clipforgeShot('YouTube', [
          { label: 'Nom du compte', value: 'Ma chaîne YouTube' },
          { label: 'Client ID Google', value: '1234…apps.googleusercontent.com' },
          { label: 'Client secret Google', value: 'GOCSPX-••••••••' },
          { label: 'Refresh token', value: '1//0g…' },
          { label: 'Confidentialité', value: 'Publique' },
        ]),
      },
    ],
    fields: fieldsTable([
      ['Client ID Google', 'OAuth client ID', 'Se termine par .apps.googleusercontent.com'],
      ['Client secret Google', 'OAuth client secret', 'Commence par GOCSPX-'],
      ['Refresh token', 'OAuth Playground, réponse de l’étape 2', 'Commence souvent par 1//'],
      ['Confidentialité', 'Choix ClipForge', 'Publique, non répertoriée ou privée'],
      ['Catégorie YouTube', 'ID numérique', '22 = People & Blogs, 24 = Entertainment, 28 = Science & Tech'],
    ]),
    trouble: trouble([
      {
        q: 'invalid_grant : Token has been expired or revoked',
        a: 'Le refresh token est expiré ou révoqué. En mode Testing, Google le limite à 7 jours. Repassez par OAuth Playground pour générer un nouveau refresh token, ou publiez l’application OAuth pour obtenir des jetons durables.',
      },
      {
        q: 'redirect_uri_mismatch dans OAuth Playground',
        a: 'Ajoutez exactement https://developers.google.com/oauthplayground dans les Authorized redirect URIs du client OAuth de type Web application. Vérifiez qu’il n’y a ni slash final ni espace.',
      },
      {
        q: 'access_denied : l’application n’a pas terminé la vérification',
        a: 'Ajoutez votre compte dans Test users de l’écran de consentement, ou publiez l’application. Un compte non testeur ne peut pas autoriser une app en mode Testing.',
      },
      {
        q: 'quotaExceeded',
        a: 'Le quota YouTube Data API est épuisé pour la journée. Un upload coûte environ 1600 unités sur un quota par défaut de 10 000. Attendez le reset quotidien ou demandez une augmentation de quota.',
      },
      {
        q: 'Le test dit « lecture de la chaîne non autorisée » mais la connexion semble valide',
        a: 'ClipForge considère le jeton comme valide : le scope youtube.upload suffit pour publier, mais pas pour lire le nom de la chaîne. Ajoutez youtube.readonly puis régénérez le refresh token si vous voulez voir le nom.',
      },
    ]),
    checklist: [
      'YouTube Data API v3 activée',
      'Client OAuth de type Web application',
      'Redirect URI du Playground déclaré',
      'refresh_token copié (pas access_token)',
      'Compte ajouté dans Test users',
    ],
    warning:
      'En mode Testing, Google expire les refresh tokens après 7 jours. Pour une connexion durable, publiez l’application OAuth (bouton Publish app). La vérification Google peut prendre plusieurs jours.',
    docs: {
      label: 'YouTube Data API — upload',
      url: 'https://developers.google.com/youtube/v3/guides/uploading_a_video',
    },
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    monogram: 'TT',
    color: '#25F4EE',
    difficulty: 'Avancé',
    difficultyClass: 'hard',
    time: '20–30 min',
    tagline: 'Content Posting API, jeton utilisateur et audit de l’application.',
    intro:
      'TikTok ne propose pas de « Se connecter avec TikTok » dans ClipForge. Il faut créer une application développeur, autoriser le compte TikTok, puis coller un access token et un open_id. C’est plus technique, mais cela permet une publication directe.',
    needs: [
      'Un compte TikTok qui publiera',
      'Un compte développeur TikTok',
      'Une application avec Content Posting API',
      'Une redirect URI HTTPS',
      '20 à 30 minutes',
    ],
    steps: [
      {
        title: 'Créer l’application TikTok',
        body: `<p>Connectez-vous sur <strong>developers.tiktok.com</strong> avec le compte TikTok qui doit publier. Ouvrez <strong>Manage apps → Connect an app</strong> (ou <strong>Create app</strong>).</p>
          <p>Ajoutez les produits <strong>Login Kit</strong> et <strong>Content Posting API</strong>. Dans les scopes, activez <code>user.info.basic</code> et <code>video.publish</code>.</p>`,
        shot: shot(
          'developers.tiktok.com → Manage apps',
          `<div class="mock-app">
            ${side(['TikTok Developers', 'Manage apps', 'Products', 'Scopes', 'Sandbox'])}
            <div class="mock-main">
              <div class="mock-title">Mon application <span class="mock-pill">In review</span></div>
              <div class="mock-card is-focus"><span class="mock-flag">1</span><div><b>Login Kit</b><small>Autorisation du compte TikTok</small></div><span class="mock-btn">Ajouté</span></div>
              <div class="mock-card is-focus"><span class="mock-flag">2</span><div><b>Content Posting API</b><small>Direct Post · FILE_UPLOAD</small></div><span class="mock-btn">Ajouté</span></div>
              <div class="mock-card"><div><b>Scopes</b><small>user.info.basic · video.publish</small></div><span class="mock-btn">Edit</span></div>
            </div>
          </div>`,
          'Les deux produits et les deux scopes sont nécessaires. Sans video.publish, la publication sera refusée.',
        ),
      },
      {
        title: 'Déclarer la redirect URI',
        body: `<p>Dans les réglages de l’application, ajoutez une <strong>Redirect URI</strong> en HTTPS. Elle doit être accessible et correspondre exactement à celle utilisée dans l’URL d’autorisation.</p>
          <p>Exemple : <code>https://mon-site.fr/tiktok-callback</code>. Une simple page statique suffit : TikTok ajoute <code>?code=...</code> à l’URL.</p>`,
        shot: shot(
          'developers.tiktok.com → App settings → Redirect URI',
          `<div class="mock-app">
            ${side(['TikTok Developers', 'Manage apps', 'App settings', 'Redirect URI'])}
            <div class="mock-main">
              <div class="mock-title">Login Kit settings</div>
              <div class="mock-field is-focus"><span>Redirect URI</span><b>https://mon-site.fr/tiktok-callback</b><span class="mock-flag">1</span></div>
              <div class="mock-row"><span class="mock-check">✓</span><span>HTTPS obligatoire</span></div>
              <div class="mock-row"><span class="mock-check">✓</span><span>Doit correspondre caractère pour caractère</span></div>
            </div>
          </div>`,
          'Pas de localhost ni d’URL avec un slash final différent. Utilisez une page HTTPS que vous contrôlez.',
        ),
      },
      {
        title: 'Autoriser le compte et récupérer le code',
        body: `<p>Ouvrez cette URL dans votre navigateur en remplaçant les valeurs :</p>
          ${copyBlock(
            'https://www.tiktok.com/v2/auth/authorize/?client_key=TON_CLIENT_KEY&scope=user.info.basic,video.publish&response_type=code&redirect_uri=TON_REDIRECT_URI&state=clipforge',
          )}
          <p>Connectez-vous avec le compte TikTok à publier, puis autorisez l’application. Vous êtes redirigé vers votre URL avec <code>?code=LE_CODE</code>.</p>`,
        shot: shot(
          'www.tiktok.com/v2/auth/authorize',
          `<div class="mock-app">
            ${side(['TikTok', 'Autorisation', 'Compte', 'Scopes'])}
            <div class="mock-main">
              <div class="mock-title">ClipForge demande l’accès à votre compte</div>
              <div class="mock-card"><div><b>Profil de base</b><small>user.info.basic</small></div><span class="mock-check">✓</span></div>
              <div class="mock-card"><div><b>Publier des vidéos</b><small>video.publish</small></div><span class="mock-check">✓</span></div>
              <div class="mock-actions"><span class="mock-btn">Annuler</span><span class="mock-btn is-primary">Autoriser</span></div>
            </div>
          </div>`,
          'Après l’autorisation, le code est visible dans la barre d’adresse de votre redirect URI.',
        ),
      },
      {
        title: 'Échanger le code contre un jeton',
        body: `<p>Échangez le code avec une requête POST. Vous pouvez utiliser PowerShell :</p>
          ${copyBlock(`$body = @{
  client_key    = 'TON_CLIENT_KEY'
  client_secret = 'TON_CLIENT_SECRET'
  code          = 'LE_CODE_RECU'
  grant_type    = 'authorization_code'
  redirect_uri  = 'TON_REDIRECT_URI'
}
Invoke-RestMethod -Method Post -Uri 'https://open.tiktokapis.com/v2/oauth/token/' -Body $body`)}
          <p>La réponse contient <code>access_token</code>, <code>open_id</code>, <code>expires_in</code> et <code>refresh_token</code>. Copiez <strong>access_token</strong> et <strong>open_id</strong>.</p>`,
        shot: shot(
          'open.tiktokapis.com/v2/oauth/token',
          `<div class="mock-main" style="padding:0">
            <div class="mock-code">{
  <span class="hl">"access_token"</span>: "act.example…",
  <span class="hl">"open_id"</span>: "user_open_id…",
  "expires_in": 86400,
  "refresh_token": "rft.example…",
  "scope": "user.info.basic,video.publish"
}</div>
            <div class="mock-row" style="margin-top:8px"><span class="mock-flag">1</span><span>access_token et open_id vont dans ClipForge</span></div>
          </div>`,
          'Le jeton expire après 24 h. ClipForge ne renouvelle pas encore automatiquement les jetons TikTok.',
        ),
      },
      {
        title: 'Renseigner ClipForge',
        body: `<p>Dans ClipForge : <strong>Réseaux sociaux → Comptes → Ajouter un compte → TikTok</strong>. Collez l’access token et l’open_id. Pour un premier test, choisissez <strong>Moi uniquement</strong> : c’est le seul niveau autorisé tant que l’application n’est pas auditée.</p>`,
        shot: clipforgeShot('TikTok', [
          { label: 'Nom du compte', value: 'TikTok perso' },
          { label: 'Access token', value: 'act.example…' },
          { label: 'Open ID', value: 'user_open_id…' },
          { label: 'Confidentialité', value: 'Moi uniquement' },
        ]),
      },
    ],
    fields: fieldsTable([
      ['Access token', 'Réponse OAuth, champ access_token', 'Expire après 24 h'],
      ['Open ID', 'Réponse OAuth, champ open_id', 'Identifie le compte autorisé'],
      ['Confidentialité', 'Choix ClipForge', 'SELF_ONLY tant que l’app n’est pas auditée'],
    ]),
    trouble: trouble([
      {
        q: 'access_token_invalid / token expired',
        a: 'Le jeton a plus de 24 heures. Régénérez-en un nouveau via l’URL d’autorisation et l’échange de code, puis modifiez le compte dans ClipForge.',
      },
      {
        q: 'scope_not_authorized',
        a: 'Le scope video.publish n’a pas été coché dans l’application ou n’a pas été demandé dans l’URL d’autorisation. Ajoutez-le aux deux endroits, puis recommencez l’autorisation.',
      },
      {
        q: 'privacy_level not allowed',
        a: 'Une application non auditée ne peut publier qu’en SELF_ONLY. Choisissez « Moi uniquement » ou soumettez l’application à l’audit TikTok pour débloquer le public.',
      },
      {
        q: 'redirect_uri mismatch',
        a: 'L’URL de redirection de l’échange de code doit être strictement identique à celle déclarée dans l’application et à celle de l’URL d’autorisation.',
      },
      {
        q: 'La publication reste bloquée en « processing »',
        a: 'TikTok traite la vidéo après l’upload. ClipForge interroge le statut toutes les 3 secondes pendant 90 secondes. Vérifiez le statut dans TikTok Studio ; un fichier trop lourd ou un format non supporté peut être refusé.',
      },
    ]),
    checklist: [
      'Application TikTok créée',
      'Login Kit + Content Posting API ajoutés',
      'Scopes user.info.basic et video.publish',
      'Redirect URI HTTPS déclarée',
      'access_token et open_id copiés',
    ],
    warning:
      'Le jeton TikTok expire après 24 h et ClipForge ne le renouvelle pas automatiquement pour le moment. Pour publier régulièrement, le plus simple est de passer par le compte Webhook / universel et un outil comme Make ou Zapier, qui gère l’OAuth TikTok à votre place.',
    docs: {
      label: 'TikTok Content Posting API',
      url: 'https://developers.tiktok.com/doc/content-posting-api-get-started',
    },
  },
  {
    id: 'instagram',
    name: 'Instagram',
    monogram: 'IG',
    color: '#E1306C',
    difficulty: 'Avancé',
    difficultyClass: 'hard',
    time: '25–35 min',
    tagline: 'Reels via l’API Graph, avec une URL publique obligatoire.',
    intro:
      'Instagram ne reçoit pas directement le fichier : l’API Graph télécharge la vidéo depuis une URL publique. ClipForge envoie donc l’URL du clip, pas le fichier. Il faut un compte professionnel, une page Facebook liée et un hébergement HTTPS public.',
    needs: [
      'Un compte Instagram Business ou Creator',
      'Une page Facebook liée au compte Instagram',
      'Une application Meta (type Business)',
      'Un hébergement HTTPS public pour les clips',
      '25 à 35 minutes',
    ],
    steps: [
      {
        title: 'Passer le compte en professionnel et le lier à une page',
        body: `<p>Dans l’application Instagram : <strong>Paramètres → Compte → Passer à un compte professionnel</strong>. Choisissez Business ou Creator, puis liez une page Facebook que vous administrez.</p>
          <p>Sans page Facebook liée, l’API Graph ne peut pas récupérer l’ID Instagram business.</p>`,
        shot: shot(
          'Instagram → Paramètres → Compte',
          `<div class="mock-app">
            ${side(['Instagram', 'Paramètres', 'Compte', 'Professionnel'])}
            <div class="mock-main">
              <div class="mock-title">Type de compte</div>
              <div class="mock-card is-focus"><span class="mock-flag">1</span><div><b>Compte professionnel</b><small>Business ou Creator</small></div><span class="mock-btn is-primary">Choisir</span></div>
              <div class="mock-card"><div><b>Page Facebook</b><small>Ma page de créateur</small></div><span class="mock-check">✓ Liée</span></div>
            </div>
          </div>`,
          'Le compte Instagram doit être professionnel et relié à une page Facebook.',
        ),
      },
      {
        title: 'Créer l’application Meta',
        body: `<p>Sur <strong>developers.facebook.com</strong>, créez une application de type <strong>Business</strong>. Ajoutez le produit <strong>Instagram</strong> (Instagram API with Facebook Login) et notez l’App ID et l’App secret.</p>
          <p>Dans <strong>App settings → Basic</strong>, ajoutez une plateforme de type Site web avec une URL HTTPS, puis renseignez une redirect URI valide dans <strong>Facebook Login → Settings</strong>.</p>`,
        shot: shot(
          'developers.facebook.com → My Apps',
          `<div class="mock-app">
            ${side(['Meta for Developers', 'My Apps', 'Produits', 'App settings', 'Graph API'])}
            <div class="mock-main">
              <div class="mock-title">Mon application <span class="mock-pill">Business</span></div>
              <div class="mock-card is-focus"><span class="mock-flag">1</span><div><b>Instagram</b><small>Instagram API with Facebook Login</small></div><span class="mock-btn">Configurer</span></div>
              <div class="mock-card"><div><b>Facebook Login</b><small>Redirect URI HTTPS</small></div><span class="mock-btn">Settings</span></div>
              <div class="mock-field"><span>App ID</span><b>123456789012345</b></div>
            </div>
          </div>`,
          'Ajoutez le produit Instagram, pas seulement Facebook Login.',
        ),
      },
      {
        title: 'Générer un jeton avec les bons scopes',
        body: `<p>Ouvrez <strong>Graph API Explorer</strong> (developers.facebook.com/tools/explorer), sélectionnez votre application, puis ajoutez les permissions : <code>instagram_basic</code>, <code>instagram_content_publish</code>, <code>pages_show_list</code>, <code>pages_read_engagement</code> et <code>business_management</code>.</p>
          <p>Cliquez sur <strong>Generate Access Token</strong>, connectez-vous et autorisez. Copiez le jeton utilisateur.</p>`,
        shot: shot(
          'developers.facebook.com/tools/explorer',
          `<div class="mock-app">
            ${side(['Graph API Explorer', 'Permissions', 'Access token', 'Query'])}
            <div class="mock-main">
              <div class="mock-title">Permissions <span class="mock-pill">User token</span></div>
              <div class="mock-row"><span class="mock-check">✓</span><span>instagram_basic</span></div>
              <div class="mock-row"><span class="mock-check">✓</span><span>instagram_content_publish</span></div>
              <div class="mock-row"><span class="mock-check">✓</span><span>pages_show_list · pages_read_engagement</span></div>
              <div class="mock-row"><span class="mock-check">✓</span><span>business_management</span></div>
              <div class="mock-actions"><span class="mock-btn is-primary">Generate Access Token</span></div>
            </div>
          </div>`,
          'Ces permissions sont demandées à l’utilisateur qui autorise l’application.',
        ),
      },
      {
        title: 'Trouver l’ID du compte Instagram',
        body: `<p>Dans Graph API Explorer, appelez <code>me/accounts</code> pour obtenir l’ID de votre page Facebook. Appelez ensuite <code>{page-id}?fields=instagram_business_account</code>.</p>
          <p>La réponse contient <code>instagram_business_account.id</code> : c’est l’ID à coller dans ClipForge.</p>`,
        shot: shot(
          'Graph API Explorer — GET /me/accounts',
          `<div class="mock-main" style="padding:0">
            <div class="mock-code">{
  "data": [
    {
      "name": "Ma page",
      "id": "1234567890",
      <span class="hl">"instagram_business_account": { "id": "17841400000000000" }</span>
    }
  ]
}</div>
            <div class="mock-row" style="margin-top:8px"><span class="mock-flag">1</span><span>L’ID Instagram commence souvent par 178414…</span></div>
          </div>`,
          'Ne confondez pas l’ID de la page Facebook et l’ID du compte Instagram.',
        ),
      },
      {
        title: 'Échanger le jeton contre un jeton longue durée',
        body: `<p>Le jeton généré dans l’explorateur est de courte durée. Échangez-le contre un jeton longue durée (environ 60 jours) :</p>
          ${copyBlock(
            'https://graph.facebook.com/v21.0/oauth/access_token?grant_type=fb_exchange_token&client_id=APP_ID&client_secret=APP_SECRET&fb_exchange_token=JETON_COURT',
          )}
          <p>Copiez l’<code>access_token</code> renvoyé. Pour un jeton de page durable, utilisez le jeton utilisateur longue durée dans Graph API Explorer.</p>`,
        shot: shot(
          'graph.facebook.com/v21.0/oauth/access_token',
          `<div class="mock-main" style="padding:0">
            <div class="mock-code">{
  <span class="hl">"access_token"</span>: "EAAG…",
  "token_type": "bearer",
  "expires_in": 5183944
}</div>
            <div class="mock-row" style="margin-top:8px"><span class="mock-flag">1</span><span>5183944 secondes ≈ 60 jours</span></div>
          </div>`,
          'Un jeton courte durée expire en quelques heures. Utilisez toujours la version longue durée.',
        ),
      },
      {
        title: 'Préparer une URL publique pour les clips',
        body: `<p>Instagram doit pouvoir télécharger le fichier. Hébergez le dossier des clips sur un espace HTTPS public (Cloudflare R2, Amazon S3, un serveur web, etc.).</p>
          <p>Dans ClipForge, indiquez l’URL de base, par exemple <code>https://cdn.mon-site.fr/clips/</code> ou <code>https://cdn.mon-site.fr/clips/{file}</code>. ClipForge remplace <code>{file}</code> par le nom du fichier.</p>`,
        shot: shot(
          'ClipForge → URL publique des clips',
          `<div class="mock-diagram">
            <div class="mock-node"><b>ClipForge</b>clip.mp4 local</div>
            <span class="mock-arrow">→</span>
            <div class="mock-node"><b>Hébergement HTTPS</b>https://cdn…/clips/clip.mp4</div>
            <span class="mock-arrow">→</span>
            <div class="mock-node"><b>Instagram</b>télécharge et publie</div>
          </div>
          <div class="mock-field is-focus" style="margin-top:9px"><span>URL publique des clips</span><b>https://cdn.mon-site.fr/clips/{file}</b><span class="mock-flag">1</span></div>`,
          'L’URL doit être accessible sans authentification. Testez-la dans un navigateur privé.',
        ),
      },
      {
        title: 'Renseigner ClipForge',
        body: `<p>Dans ClipForge : <strong>Réseaux sociaux → Comptes → Ajouter un compte → Instagram</strong>. Collez le jeton Graph, l’ID Instagram et l’URL publique, puis cliquez sur <strong>Connecter le compte</strong>.</p>`,
        shot: clipforgeShot('Instagram', [
          { label: 'Nom du compte', value: 'Instagram Reels' },
          { label: 'Jeton Graph', value: 'EAAG…' },
          { label: 'ID du compte Instagram', value: '17841400000000000' },
          { label: 'URL publique des clips', value: 'https://cdn.mon-site.fr/clips/{file}' },
        ]),
      },
    ],
    fields: fieldsTable([
      ['Jeton Graph', 'Graph API Explorer ou échange longue durée', 'Environ 60 jours'],
      ['ID du compte Instagram', 'instagram_business_account.id', 'Pas l’ID de la page Facebook'],
      ['URL publique des clips', 'Votre hébergement HTTPS', 'Utilisez {file} pour le nom du fichier'],
    ]),
    trouble: trouble([
      {
        q: 'Media download failed / The media could not be fetched',
        a: 'Instagram n’arrive pas à télécharger la vidéo. Vérifiez que l’URL est en HTTPS, accessible sans cookie, et que le fichier est un MP4 H.264 avec audio AAC. Testez l’URL dans une fenêtre de navigation privée.',
      },
      {
        q: '(#10) Application does not have permission for this action',
        a: 'Le jeton n’a pas le scope instagram_content_publish, ou l’application n’est pas en mode Live pour ce compte. En mode Development, seuls les administrateurs et testeurs de l’application peuvent publier.',
      },
      {
        q: 'Unsupported video format / aspect ratio',
        a: 'Les Reels acceptent le 9:16 (ou du 4:5 au 1.91:1 selon les cas), avec une durée limitée. Générez un clip 9:16 en MP4 et évitez les fichiers sans audio.',
      },
      {
        q: 'Le compte Instagram est introuvable',
        a: 'Le compte doit être professionnel et lié à une page Facebook. Vérifiez la permission pages_show_list et que vous êtes administrateur de la page.',
      },
      {
        q: 'Rate limit reached',
        a: 'Instagram limite le nombre de publications par compte. Espacez les envois dans ClipForge (délai entre publications) et réessayez plus tard.',
      },
    ]),
    checklist: [
      'Compte Instagram professionnel',
      'Page Facebook liée',
      'Application Meta de type Business',
      'Scopes Instagram + Pages',
      'Jeton longue durée',
      'URL publique HTTPS testée',
    ],
    warning:
      'L’API Instagram exige une URL publique. Si vos clips restent en local, utilisez plutôt le compte Webhook / universel vers Make, Zapier ou Buffer, qui se charge de l’hébergement et de l’upload.',
    docs: {
      label: 'Instagram Platform — content publishing',
      url: 'https://developers.facebook.com/docs/instagram-platform/content-publishing',
    },
  },
  {
    id: 'facebook',
    name: 'Facebook',
    monogram: 'FB',
    color: '#1877F2',
    difficulty: 'Moyen',
    difficultyClass: 'medium',
    time: '15–20 min',
    tagline: 'Vidéos et Reels sur une page, avec un jeton de page.',
    intro:
      'ClipForge envoie la vidéo directement à l’API Graph avec un jeton de page. Il faut une page Facebook, une application Meta et un jeton disposant des permissions de publication.',
    needs: [
      'Une page Facebook dont vous êtes administrateur',
      'Une application Meta',
      'Les permissions pages_manage_posts et publish_video',
      '15 à 20 minutes',
    ],
    steps: [
      {
        title: 'Créer l’application Meta',
        body: `<p>Sur <strong>developers.facebook.com</strong>, créez une application de type <strong>Business</strong>. Ajoutez <strong>Facebook Login</strong> et une plateforme Site web avec une URL HTTPS.</p>
          <p>Notez l’App ID et l’App secret : ils servent à obtenir un jeton longue durée.</p>`,
        shot: shot(
          'developers.facebook.com → My Apps',
          `<div class="mock-app">
            ${side(['Meta for Developers', 'My Apps', 'Produits', 'Facebook Login', 'Graph API'])}
            <div class="mock-main">
              <div class="mock-title">Mon application <span class="mock-pill">Business</span></div>
              <div class="mock-card is-focus"><span class="mock-flag">1</span><div><b>Facebook Login</b><small>Site web · redirect URI HTTPS</small></div><span class="mock-btn">Configurer</span></div>
              <div class="mock-field"><span>App ID</span><b>123456789012345</b></div>
              <div class="mock-field"><span>App secret</span><b>••••••••••••</b></div>
            </div>
          </div>`,
          'Une application Business suffit pour les pages dont vous êtes administrateur.',
        ),
      },
      {
        title: 'Générer un jeton avec les permissions de page',
        body: `<p>Dans <strong>Graph API Explorer</strong>, sélectionnez l’application et ajoutez les permissions <code>pages_show_list</code>, <code>pages_read_engagement</code>, <code>pages_manage_posts</code> et <code>publish_video</code>.</p>
          <p>Générez le jeton, autorisez la page, puis appelez <code>me/accounts</code>. La réponse contient l’ID de la page et un <code>access_token</code> de page.</p>`,
        shot: shot(
          'Graph API Explorer — GET /me/accounts',
          `<div class="mock-main" style="padding:0">
            <div class="mock-code">{
  "data": [
    {
      "name": "Ma page",
      <span class="hl">"id": "1234567890"</span>,
      <span class="hl">"access_token": "EAAG…"</span>
    }
  ]
}</div>
            <div class="mock-row" style="margin-top:8px"><span class="mock-flag">1</span><span>Copiez l’ID et le jeton de la page, pas le jeton utilisateur</span></div>
          </div>`,
          'Le jeton de page est celui qui doit être collé dans ClipForge.',
        ),
      },
      {
        title: 'Passer le jeton en longue durée',
        body: `<p>Échangez le jeton utilisateur courte durée contre un jeton longue durée, puis récupérez à nouveau le jeton de page via <code>me/accounts</code> :</p>
          ${copyBlock(
            'https://graph.facebook.com/v21.0/oauth/access_token?grant_type=fb_exchange_token&client_id=APP_ID&client_secret=APP_SECRET&fb_exchange_token=JETON_COURT',
          )}
          <p>Un jeton de page obtenu depuis un jeton utilisateur longue durée reste valide tant que l’utilisateur ne change pas son mot de passe et ne révoque pas l’application.</p>`,
      },
      {
        title: 'Renseigner ClipForge',
        body: `<p>Dans ClipForge : <strong>Réseaux sociaux → Comptes → Ajouter un compte → Facebook</strong>. Collez l’ID de la page et le jeton de page, puis testez la connexion.</p>`,
        shot: clipforgeShot('Facebook', [
          { label: 'Nom du compte', value: 'Page Facebook' },
          { label: 'ID de la page', value: '1234567890' },
          { label: 'Jeton de page', value: 'EAAG…' },
        ]),
      },
    ],
    fields: fieldsTable([
      ['ID de la page', 'Graph API Explorer → me/accounts → id', 'ID numérique de la page'],
      ['Jeton de page', 'me/accounts → access_token', 'Jeton de page, pas jeton utilisateur'],
    ]),
    trouble: trouble([
      {
        q: '(#200) Permissions error',
        a: 'Le jeton n’a pas les permissions pages_manage_posts et publish_video, ou vous n’êtes pas administrateur de la page. Régénérez le jeton avec les bons scopes.',
      },
      {
        q: 'Invalid OAuth access token',
        a: 'Le jeton a expiré ou a été révoqué. Générez un jeton longue durée et recollez-le dans ClipForge.',
      },
      {
        q: 'La vidéo reste en traitement',
        a: 'Facebook traite la vidéo après l’upload. ClipForge interroge le statut ; si le traitement échoue, vérifiez le format MP4 H.264/AAC et la durée.',
      },
    ]),
    checklist: [
      'Page Facebook administrée',
      'Application Meta Business',
      'Permissions pages_manage_posts + publish_video',
      'Jeton de page longue durée',
    ],
    warning:
      'En mode Development, seuls les administrateurs et testeurs de l’application peuvent publier. Pour les autres, l’application doit passer en mode Live et obtenir les autorisations Meta.',
    docs: {
      label: 'Facebook Video API — publishing',
      url: 'https://developers.facebook.com/docs/video-api/guides/publishing',
    },
  },
  {
    id: 'x',
    name: 'X (Twitter)',
    monogram: 'X',
    color: '#E7E9EA',
    difficulty: 'Avancé',
    difficultyClass: 'hard',
    time: '15–25 min',
    tagline: 'OAuth 1.0a, quatre clés et un palier API compatible vidéo.',
    intro:
      'ClipForge utilise l’API X v1.1 avec OAuth 1.0a pour envoyer la vidéo et le texte. Il faut créer une application avec un accès en écriture et vérifier que votre palier API autorise l’upload de médias.',
    needs: [
      'Un compte X',
      'Un compte développeur X',
      'Une application avec accès Read and write',
      'Un palier API autorisant l’upload vidéo',
      '15 à 25 minutes',
    ],
    steps: [
      {
        title: 'Créer le projet et l’application',
        body: `<p>Ouvrez <strong>developer.x.com</strong>, créez un projet puis une application. Dans <strong>User authentication settings</strong>, activez OAuth 1.0a, choisissez <strong>Read and write</strong> et renseignez une callback URL (même une URL de test).</p>`,
        shot: shot(
          'developer.x.com → Projects & Apps',
          `<div class="mock-app">
            ${side(['X Developer', 'Projects', 'Mon app', 'Keys and tokens', 'User auth'])}
            <div class="mock-main">
              <div class="mock-title">User authentication settings</div>
              <div class="mock-card"><div><b>OAuth 1.0a</b><small>Read and write</small></div><span class="mock-check">✓</span></div>
              <div class="mock-field is-focus"><span>Callback URL</span><b>https://mon-site.fr/x-callback</b><span class="mock-flag">1</span></div>
            </div>
          </div>`,
          'Les permissions Read and write sont indispensables : un jeton en lecture seule ne peut pas publier.',
        ),
      },
      {
        title: 'Générer les quatre clés',
        body: `<p>Dans <strong>Keys and tokens</strong>, copiez l’<strong>API key</strong> et l’<strong>API secret</strong>. Générez ensuite un <strong>Access token and secret</strong> en vérifiant que les permissions sont en écriture.</p>
          <p>ClipForge a besoin des quatre valeurs : API key, API secret, Access token et Access token secret.</p>`,
        shot: shot(
          'developer.x.com → Keys and tokens',
          `<div class="mock-app">
            ${side(['X Developer', 'Projects', 'Mon app', 'Keys and tokens'])}
            <div class="mock-main">
              <div class="mock-title">Keys and tokens</div>
              <div class="mock-field is-focus"><span>API key</span><b>abcd1234…</b><span class="mock-flag">1</span></div>
              <div class="mock-field"><span>API secret</span><b>••••••••••••</b></div>
              <div class="mock-field is-focus"><span>Access token</span><b>1234-abcd…</b><span class="mock-flag">2</span></div>
              <div class="mock-field"><span>Access token secret</span><b>••••••••••••</b></div>
            </div>
          </div>`,
          'Si vous régénérez les clés, les anciennes sont immédiatement révoquées.',
        ),
      },
      {
        title: 'Vérifier le palier API',
        body: `<p>L’upload de vidéos via l’API v1.1 peut être réservé aux paliers payants. Dans le portail développeur, vérifiez votre plan et les limites d’upload média. Un plan Free peut autoriser le texte mais refuser les vidéos.</p>`,
        tip: 'Si votre palier ne permet pas l’upload vidéo, utilisez le compte Webhook / universel vers Make, Zapier ou Buffer.',
      },
      {
        title: 'Renseigner ClipForge',
        body: `<p>Dans ClipForge : <strong>Réseaux sociaux → Comptes → Ajouter un compte → X (Twitter)</strong>. Collez les quatre clés et connectez le compte.</p>`,
        shot: clipforgeShot('X (Twitter)', [
          { label: 'Nom du compte', value: 'Mon compte X' },
          { label: 'API key', value: 'abcd1234…' },
          { label: 'API secret', value: '••••••••••••' },
          { label: 'Access token', value: '1234-abcd…' },
          { label: 'Access token secret', value: '••••••••••••' },
        ]),
      },
    ],
    fields: fieldsTable([
      ['API key', 'Keys and tokens → API key', 'Anciennement consumer key'],
      ['API secret', 'Keys and tokens → API secret', 'Anciennement consumer secret'],
      ['Access token', 'Keys and tokens → Access token', 'Doit être en Read and write'],
      ['Access token secret', 'Keys and tokens → Access token secret', 'Visible une seule fois'],
    ]),
    trouble: trouble([
      {
        q: '401 Unauthorized',
        a: 'Une des quatre clés est incorrecte ou a été régénérée. Vérifiez qu’il n’y a pas d’espace collé avec la valeur.',
      },
      {
        q: '403 Forbidden — Read-only application',
        a: 'Le jeton a été généré avant le passage en Read and write. Régénérez l’Access token après avoir changé les permissions.',
      },
      {
        q: 'Media upload not allowed / rate limit',
        a: 'Votre palier API ne permet pas l’upload vidéo ou la limite est atteinte. Vérifiez votre plan dans le portail développeur et espacez les publications.',
      },
    ]),
    checklist: [
      'Application X avec OAuth 1.0a',
      'Permissions Read and write',
      'Quatre clés copiées',
      'Palier API compatible vidéo',
    ],
    warning:
      'Les paliers et quotas X changent souvent. Si l’upload vidéo est refusé, le webhook vers un outil spécialisé reste la solution la plus stable.',
    docs: {
      label: 'X API — media upload',
      url: 'https://developer.x.com/en/docs/x-api/v1/media/upload-media/uploading-media',
    },
  },
  {
    id: 'threads',
    name: 'Threads',
    monogram: 'TH',
    color: '#D8D8D8',
    difficulty: 'Avancé',
    difficultyClass: 'hard',
    time: '20–30 min',
    tagline: 'Vidéos Threads via l’API Graph, avec URL publique.',
    intro:
      'Threads utilise sa propre API Graph. Comme Instagram, la vidéo doit être accessible à une URL publique : ClipForge envoie l’URL, pas le fichier.',
    needs: [
      'Un compte Threads',
      'Une application Meta avec le produit Threads API',
      'Les scopes threads_basic et threads_content_publish',
      'Un hébergement HTTPS public',
      '20 à 30 minutes',
    ],
    steps: [
      {
        title: 'Créer l’application Meta et ajouter Threads API',
        body: `<p>Sur <strong>developers.facebook.com</strong>, créez une application Business. Ajoutez le produit <strong>Threads API</strong>, puis notez l’App ID et l’App secret.</p>
          <p>Dans les réglages Threads, ajoutez une redirect URI HTTPS et les scopes <code>threads_basic</code> et <code>threads_content_publish</code>.</p>`,
        shot: shot(
          'developers.facebook.com → Threads API',
          `<div class="mock-app">
            ${side(['Meta for Developers', 'My Apps', 'Threads API', 'Permissions'])}
            <div class="mock-main">
              <div class="mock-title">Threads API <span class="mock-pill">Business</span></div>
              <div class="mock-card is-focus"><span class="mock-flag">1</span><div><b>Threads API</b><small>Publier des vidéos et des posts</small></div><span class="mock-btn">Configurer</span></div>
              <div class="mock-field"><span>Redirect URI</span><b>https://mon-site.fr/threads-callback</b></div>
            </div>
          </div>`,
          'Le produit Threads API est distinct d’Instagram, même si les deux passent par Meta.',
        ),
      },
      {
        title: 'Autoriser le compte et récupérer le jeton',
        body: `<p>Ouvrez l’URL d’autorisation Threads :</p>
          ${copyBlock(
            'https://threads.net/oauth/authorize?client_id=APP_ID&redirect_uri=REDIRECT_URI&scope=threads_basic,threads_content_publish&response_type=code',
          )}
          <p>Après autorisation, échangez le code :</p>
          ${copyBlock(`POST https://graph.threads.net/oauth/access_token
client_id=APP_ID
client_secret=APP_SECRET
grant_type=authorization_code
redirect_uri=REDIRECT_URI
code=LE_CODE`)}
          <p>La réponse contient <code>access_token</code> et <code>user_id</code>. Échangez ensuite le jeton courte durée contre un jeton longue durée avec <code>grant_type=th_exchange_token</code>.</p>`,
        shot: shot(
          'graph.threads.net/oauth/access_token',
          `<div class="mock-main" style="padding:0">
            <div class="mock-code">{
  <span class="hl">"access_token"</span>: "TH…",
  <span class="hl">"user_id"</span>: "1234567890",
  "expires_in": 3600
}</div>
            <div class="mock-row" style="margin-top:8px"><span class="mock-flag">1</span><span>Conservez access_token et user_id</span></div>
          </div>`,
          'Le jeton courte durée doit être échangé contre un jeton longue durée (60 jours).',
        ),
      },
      {
        title: 'Préparer l’URL publique',
        body: `<p>Hébergez les clips sur un espace HTTPS public, puis renseignez l’URL de base dans ClipForge. Exemple : <code>https://cdn.mon-site.fr/clips/{file}</code>.</p>`,
        shot: shot(
          'ClipForge → URL publique des clips',
          `<div class="mock-diagram">
            <div class="mock-node"><b>ClipForge</b>clip.mp4</div>
            <span class="mock-arrow">→</span>
            <div class="mock-node"><b>CDN HTTPS</b>clip.mp4 public</div>
            <span class="mock-arrow">→</span>
            <div class="mock-node"><b>Threads</b>télécharge et publie</div>
          </div>
          <div class="mock-field is-focus" style="margin-top:9px"><span>URL publique des clips</span><b>https://cdn.mon-site.fr/clips/{file}</b></div>`,
          'L’URL doit être accessible sans authentification.',
        ),
      },
      {
        title: 'Renseigner ClipForge',
        body: `<p>Dans ClipForge : <strong>Réseaux sociaux → Comptes → Ajouter un compte → Threads</strong>. Collez le jeton, l’ID utilisateur Threads et l’URL publique.</p>`,
        shot: clipforgeShot('Threads', [
          { label: 'Nom du compte', value: 'Threads' },
          { label: 'Jeton Threads', value: 'TH…' },
          { label: 'ID utilisateur Threads', value: '1234567890' },
          { label: 'URL publique des clips', value: 'https://cdn.mon-site.fr/clips/{file}' },
        ]),
      },
    ],
    fields: fieldsTable([
      ['Jeton Threads', 'Échange OAuth Threads', 'Jeton longue durée recommandé'],
      ['ID utilisateur Threads', 'Réponse OAuth, user_id', 'ID numérique'],
      ['URL publique des clips', 'Votre hébergement HTTPS', 'Utilisez {file}'],
    ]),
    trouble: trouble([
      {
        q: 'URL de vidéo inaccessible',
        a: 'Threads ne peut pas télécharger le fichier. Vérifiez HTTPS, l’absence d’authentification et le format MP4 H.264/AAC.',
      },
      {
        q: 'Invalid token / session expired',
        a: 'Le jeton courte durée a expiré. Échangez-le contre un jeton longue durée et recollez-le dans ClipForge.',
      },
      {
        q: 'Permissions missing',
        a: 'Ajoutez threads_content_publish au produit Threads API et à l’URL d’autorisation, puis recommencez l’autorisation.',
      },
    ]),
    checklist: [
      'Compte Threads',
      'Application Meta + Threads API',
      'Scopes threads_basic et threads_content_publish',
      'Jeton longue durée',
      'URL publique testée',
    ],
    warning:
      'Threads exige une URL publique, comme Instagram. Si vous ne voulez pas héberger les clips, passez par le webhook universel et un outil tiers.',
    docs: {
      label: 'Threads API',
      url: 'https://developers.facebook.com/docs/threads',
    },
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    monogram: 'IN',
    color: '#0A66C2',
    difficulty: 'Moyen',
    difficultyClass: 'medium',
    time: '20–30 min',
    tagline: 'Vidéos sur profil ou page, avec OAuth 2 et un URN auteur.',
    intro:
      'ClipForge publie une vidéo LinkedIn via l’API UGC. Il faut un jeton OAuth 2 avec le scope w_member_social et l’URN de l’auteur (profil ou organisation).',
    needs: [
      'Un compte LinkedIn',
      'Une application LinkedIn Developer',
      'Le scope w_member_social',
      'L’URN de l’auteur',
      '20 à 30 minutes',
    ],
    steps: [
      {
        title: 'Créer l’application LinkedIn',
        body: `<p>Ouvrez <strong>linkedin.com/developers</strong>, créez une application et associez-la à une page LinkedIn. Dans l’onglet <strong>Products</strong>, demandez l’accès à <strong>Share on LinkedIn</strong> (scope <code>w_member_social</code>).</p>
          <p>Pour publier sur une page d’entreprise, l’accès à la Community Management API est généralement nécessaire.</p>`,
        shot: shot(
          'linkedin.com/developers → My apps',
          `<div class="mock-app">
            ${side(['LinkedIn Developers', 'My apps', 'Products', 'Auth', 'Settings'])}
            <div class="mock-main">
              <div class="mock-title">Mon application</div>
              <div class="mock-card is-focus"><span class="mock-flag">1</span><div><b>Share on LinkedIn</b><small>w_member_social</small></div><span class="mock-btn">Request access</span></div>
              <div class="mock-card"><div><b>Sign In with LinkedIn</b><small>OpenID Connect</small></div><span class="mock-btn">Request access</span></div>
            </div>
          </div>`,
          'Le produit Share on LinkedIn donne le scope w_member_social, indispensable pour publier.',
        ),
      },
      {
        title: 'Récupérer le jeton OAuth',
        body: `<p>Dans l’onglet <strong>Auth</strong>, notez le Client ID et le Client secret, et ajoutez une redirect URI HTTPS. Ouvrez l’URL d’autorisation :</p>
          ${copyBlock(
            'https://www.linkedin.com/oauth/v2/authorization?response_type=code&client_id=CLIENT_ID&redirect_uri=REDIRECT_URI&scope=w_member_social',
          )}
          <p>Échangez le code contre un jeton :</p>
          ${copyBlock(`POST https://www.linkedin.com/oauth/v2/accessToken
grant_type=authorization_code
code=LE_CODE
redirect_uri=REDIRECT_URI
client_id=CLIENT_ID
client_secret=CLIENT_SECRET`)}`,
        shot: shot(
          'www.linkedin.com/oauth/v2/accessToken',
          `<div class="mock-main" style="padding:0">
            <div class="mock-code">{
  <span class="hl">"access_token"</span>: "AQV…",
  "expires_in": 5184000,
  "scope": "w_member_social"
}</div>
            <div class="mock-row" style="margin-top:8px"><span class="mock-flag">1</span><span>Le jeton dure environ 60 jours</span></div>
          </div>`,
          'Le scope doit contenir w_member_social. Un jeton sans ce scope ne peut pas publier.',
        ),
      },
      {
        title: 'Trouver l’URN de l’auteur',
        body: `<p>Appelez <code>https://api.linkedin.com/v2/userinfo</code> avec le jeton. Le champ <code>sub</code> donne l’identifiant du membre : l’URN est <code>urn:li:person:{sub}</code>.</p>
          <p>Pour une page d’entreprise, l’URN est <code>urn:li:organization:{id}</code> et l’accès à la Community Management API est requis.</p>`,
        shot: shot(
          'api.linkedin.com/v2/userinfo',
          `<div class="mock-main" style="padding:0">
            <div class="mock-code">{
  "sub": "abc123",
  "name": "Votre nom",
  "picture": "https://…"
}</div>
            <div class="mock-field is-focus" style="margin-top:8px"><span>URN auteur</span><b>urn:li:person:abc123</b><span class="mock-flag">1</span></div>
          </div>`,
          'L’URN doit correspondre au propriétaire du jeton, sinon LinkedIn refuse la publication.',
        ),
      },
      {
        title: 'Renseigner ClipForge',
        body: `<p>Dans ClipForge : <strong>Réseaux sociaux → Comptes → Ajouter un compte → LinkedIn</strong>. Collez le jeton, l’URN et choisissez la visibilité.</p>`,
        shot: clipforgeShot('LinkedIn', [
          { label: 'Nom du compte', value: 'LinkedIn perso' },
          { label: 'Access token', value: 'AQV…' },
          { label: 'Auteur (URN)', value: 'urn:li:person:abc123' },
          { label: 'Visibilité', value: 'Public' },
        ]),
      },
    ],
    fields: fieldsTable([
      ['Access token', 'Échange OAuth LinkedIn', 'Environ 60 jours'],
      ['Auteur (URN)', 'userinfo → sub', 'urn:li:person:{sub} ou urn:li:organization:{id}'],
      ['Visibilité', 'Choix ClipForge', 'PUBLIC ou CONNECTIONS'],
    ]),
    trouble: trouble([
      {
        q: '401 Invalid access token',
        a: 'Le jeton est expiré ou mal copié. Régénérez-le via OAuth et recollez-le.',
      },
      {
        q: '403 Not enough permissions',
        a: 'Le scope w_member_social est absent, ou l’URN ne correspond pas au propriétaire du jeton. Vérifiez les deux.',
      },
      {
        q: 'Organization access denied',
        a: 'La publication sur une page d’entreprise nécessite la Community Management API et un rôle administrateur sur la page.',
      },
    ]),
    checklist: [
      'Application LinkedIn',
      'Produit Share on LinkedIn',
      'Scope w_member_social',
      'Jeton OAuth valide',
      'URN auteur correct',
    ],
    warning:
      'LinkedIn limite les vidéos à certaines durées et tailles. Si l’upload échoue, vérifiez le format MP4 et la taille du fichier dans la documentation.',
    docs: {
      label: 'LinkedIn Videos API',
      url: 'https://learn.microsoft.com/en-us/linkedin/marketing/community-management/shares/videos-api',
    },
  },
  {
    id: 'discord',
    name: 'Discord',
    monogram: 'DC',
    color: '#5865F2',
    difficulty: 'Facile',
    difficultyClass: 'easy',
    time: '2 min',
    tagline: 'Un webhook de salon, aucune application à créer.',
    intro:
      'C’est la connexion la plus simple : un webhook Discord suffit. ClipForge envoie le fichier et la légende directement dans le salon choisi.',
    needs: [
      'Un serveur Discord',
      'La permission de gérer les webhooks',
      'Le salon qui recevra les clips',
      '2 minutes',
    ],
    steps: [
      {
        title: 'Créer le webhook dans Discord',
        body: `<p>Dans Discord, cliquez sur le salon cible → <strong>Modifier le salon → Intégrations → Webhooks → Nouveau webhook</strong>. Donnez-lui un nom, choisissez le salon, puis cliquez sur <strong>Copier l’URL du webhook</strong>.</p>`,
        shot: shot(
          'Discord → Modifier le salon → Intégrations → Webhooks',
          `<div class="mock-app">
            ${side(['Discord', 'Salon', 'Intégrations', 'Webhooks'])}
            <div class="mock-main">
              <div class="mock-title">Webhooks du salon</div>
              <div class="mock-card is-focus"><span class="mock-flag">1</span><div><b>ClipForge</b><small>Salon : #clips</small></div><span class="mock-btn">Copier l’URL</span></div>
              <div class="mock-card"><div><b>Nouveau webhook</b><small>Créer un webhook pour ce salon</small></div><span class="mock-btn is-primary">Nouveau webhook</span></div>
            </div>
          </div>`,
          'L’URL du webhook est un secret : toute personne qui l’a peut poster dans le salon.',
        ),
      },
      {
        title: 'Renseigner ClipForge',
        body: `<p>Dans ClipForge : <strong>Réseaux sociaux → Comptes → Ajouter un compte → Discord</strong>. Collez l’URL du webhook et cliquez sur <strong>Tester</strong> : ClipForge vérifie le webhook sans publier de message.</p>`,
        shot: clipforgeShot('Discord', [
          { label: 'Nom du compte', value: 'Discord #clips' },
          { label: 'URL du webhook', value: 'https://discord.com/api/webhooks/…' },
        ]),
      },
    ],
    fields: fieldsTable([
      ['URL du webhook', 'Discord → Intégrations → Webhooks', 'Commence par https://discord.com/api/webhooks/'],
    ]),
    trouble: trouble([
      {
        q: '401 Unauthorized / Unknown Webhook',
        a: 'Le webhook a été supprimé ou l’URL est incomplète. Recréez-le et recollez l’URL entière.',
      },
      {
        q: '413 Payload Too Large',
        a: 'Le fichier dépasse la limite du serveur Discord (souvent 10 Mo, jusqu’à 100 Mo avec les boosts). Réduisez la qualité ou la durée du clip, ou utilisez un autre réseau.',
      },
      {
        q: 'Missing Access',
        a: 'Le webhook n’existe plus ou le salon a été supprimé. Vérifiez le salon et recréez le webhook.',
      },
    ]),
    checklist: [
      'Webhook créé dans le bon salon',
      'URL complète copiée',
      'Taille du clip compatible avec la limite Discord',
    ],
    docs: {
      label: 'Discord — intro to webhooks',
      url: 'https://support.discord.com/hc/en-us/articles/228383668-Intro-to-Webhooks',
    },
  },
  {
    id: 'telegram',
    name: 'Telegram',
    monogram: 'TG',
    color: '#2AABEE',
    difficulty: 'Facile',
    difficultyClass: 'easy',
    time: '5 min',
    tagline: 'Un bot BotFather et un chat ID, sans compte développeur.',
    intro:
      'Telegram est très rapide à connecter : créez un bot avec BotFather, ajoutez-le à votre salon ou chaîne, puis récupérez le chat ID.',
    needs: [
      'Un compte Telegram',
      'Un bot créé avec @BotFather',
      'Le bot ajouté au salon ou à la chaîne',
      '5 minutes',
    ],
    steps: [
      {
        title: 'Créer le bot avec BotFather',
        body: `<p>Dans Telegram, cherchez <strong>@BotFather</strong>, ouvrez la conversation et envoyez <code>/newbot</code>. Choisissez un nom puis un username terminé par <code>bot</code>.</p>
          <p>BotFather renvoie un jeton de la forme <code>123456789:AAH…</code>. Copiez-le.</p>`,
        shot: shot(
          'Telegram → @BotFather',
          `<div class="mock-chat">
            <div class="mock-bubble">/newbot</div>
            <div class="mock-bubble">Alright, a new bot. How are we going to call it?</div>
            <div class="mock-bubble me">ClipForge Publisher</div>
            <div class="mock-bubble">Done! Your token is:<br><code>123456789:AAH…</code></div>
          </div>`,
          'Le jeton du bot est un secret : ne le partagez pas.',
        ),
      },
      {
        title: 'Ajouter le bot au salon ou à la chaîne',
        body: `<p>Ajoutez le bot comme membre du groupe, ou comme administrateur de la chaîne avec la permission de publier. Sans cela, Telegram répondra <code>chat not found</code>.</p>
          <p>Envoyez un message dans le salon, puis ouvrez <code>https://api.telegram.org/botVOTRE_TOKEN/getUpdates</code>. Cherchez <code>chat.id</code> dans la réponse.</p>`,
        shot: shot(
          'api.telegram.org/bot…/getUpdates',
          `<div class="mock-main" style="padding:0">
            <div class="mock-code">{
  "ok": true,
  "result": [
    {
      "message": {
        "chat": {
          <span class="hl">"id": -1001234567890</span>,
          "title": "Mes clips"
        },
        "text": "test"
      }
    }
  ]
}</div>
            <div class="mock-row" style="margin-top:8px"><span class="mock-flag">1</span><span>Un ID de chaîne privée commence par -100</span></div>
          </div>`,
          'Pour une chaîne publique, vous pouvez aussi utiliser @nom_de_la_chaine comme chat ID.',
        ),
      },
      {
        title: 'Renseigner ClipForge',
        body: `<p>Dans ClipForge : <strong>Réseaux sociaux → Comptes → Ajouter un compte → Telegram</strong>. Collez le jeton du bot et le chat ID. Le bouton Tester vérifie le bot avec getMe ; pour vérifier le salon, publiez un clip de test.</p>`,
        shot: clipforgeShot('Telegram', [
          { label: 'Nom du compte', value: 'Telegram clips' },
          { label: 'Jeton du bot', value: '123456789:AAH…' },
          { label: 'ID du salon', value: '-1001234567890' },
        ]),
      },
    ],
    fields: fieldsTable([
      ['Jeton du bot', 'BotFather → token', 'Format 123456789:AAH…'],
      ['ID du salon', 'getUpdates → chat.id', 'Ou @nom_de_la_chaine'],
    ]),
    trouble: trouble([
      {
        q: '401 Unauthorized',
        a: 'Le jeton du bot est incorrect. Copiez-le à nouveau depuis BotFather, sans espace.',
      },
      {
        q: '400 Bad Request: chat not found',
        a: 'Le bot n’est pas membre du salon, ou le chat ID est faux. Ajoutez le bot au salon et relisez getUpdates.',
      },
      {
        q: '413 Request Entity Too Large',
        a: 'Le fichier dépasse la limite de l’API Bot Telegram (50 Mo). Réduisez la taille du clip ou utilisez un autre réseau.',
      },
    ]),
    checklist: [
      'Bot créé avec BotFather',
      'Bot ajouté au salon/chaîne',
      'Chat ID récupéré',
      'Taille du clip sous la limite Telegram',
    ],
    warning:
      'L’API Bot Telegram limite l’envoi de vidéos à 50 Mo. Les clips longs en 1080p peuvent dépasser cette limite.',
    docs: {
      label: 'Telegram Bot API — sendVideo',
      url: 'https://core.telegram.org/bots/api#sendvideo',
    },
  },
  {
    id: 'webhook',
    name: 'Webhook / universel',
    monogram: 'WH',
    color: '#8B5CF6',
    difficulty: 'Facile',
    difficultyClass: 'easy',
    time: '5–10 min',
    tagline: 'La porte d’entrée vers Make, Zapier, n8n, Buffer ou votre API.',
    intro:
      'Le webhook universel envoie le clip en multipart/form-data à l’URL de votre choix. C’est la solution pour les réseaux non listés, les API maison et les outils qui gèrent eux-mêmes l’OAuth.',
    needs: [
      'Une URL HTTPS qui accepte un POST multipart',
      'Un outil comme Make, Zapier, n8n ou webhook.site',
      'Les noms des champs attendus',
      '5 à 10 minutes',
    ],
    steps: [
      {
        title: 'Créer un endpoint de test',
        body: `<p>Pour un premier essai, ouvrez <strong>webhook.site</strong> : une URL unique est générée. Chaque requête reçue apparaît avec ses en-têtes et ses fichiers.</p>
          <p>Pour un vrai scénario, créez un webhook dans Make, Zapier ou n8n, puis ajoutez l’action de publication du réseau (TikTok, Instagram, etc.).</p>`,
        shot: shot(
          'webhook.site',
          `<div class="mock-app">
            ${side(['webhook.site', 'Requests', 'Response', 'Settings'])}
            <div class="mock-main">
              <div class="mock-title">Your unique URL</div>
              <div class="mock-field is-focus"><span>URL</span><b>https://webhook.site/#!/abc-123</b><span class="mock-flag">1</span></div>
              <div class="mock-card"><div><b>POST /</b><small>multipart/form-data · file, caption</small></div><span class="mock-btn">Voir</span></div>
            </div>
          </div>`,
          'Copiez l’URL unique et collez-la dans ClipForge. Le test n’envoie pas de fichier.',
        ),
      },
      {
        title: 'Configurer le scénario de publication',
        body: `<p>Dans Make, Zapier ou n8n, le webhook déclenche le scénario. Récupérez le fichier binaire du champ <code>file</code>, puis passez-le à l’action du réseau cible.</p>
          <p>ClipForge envoie aussi <code>caption</code>, <code>title</code>, <code>clip_name</code>, <code>project_title</code> et <code>platform=clipforge</code>. Vous pouvez ajouter vos propres champs via le JSON supplémentaire.</p>`,
        shot: shot(
          'Make → Webhooks → Custom webhook → TikTok',
          `<div class="mock-diagram">
            <div class="mock-node"><b>ClipForge</b>POST multipart<br>file + caption</div>
            <span class="mock-arrow">→</span>
            <div class="mock-node"><b>Make</b>Webhook</div>
            <span class="mock-arrow">→</span>
            <div class="mock-node"><b>TikTok</b>Upload video</div>
          </div>
          <div class="mock-row" style="margin-top:9px"><span class="mock-check">✓</span><span>Le fichier est dans le champ file</span></div>
          <div class="mock-row"><span class="mock-check">✓</span><span>La légende est dans caption</span></div>`,
          'Un scénario Make/Zapier peut gérer l’OAuth TikTok ou Instagram à votre place.',
        ),
      },
      {
        title: 'Renseigner ClipForge',
        body: `<p>Dans ClipForge : <strong>Réseaux sociaux → Comptes → Ajouter un compte → Webhook / universel</strong>. Collez l’URL, puis ajustez si besoin l’en-tête d’authentification et les noms de champs.</p>`,
        shot: clipforgeShot('Webhook / universel', [
          { label: 'Nom du compte', value: 'Make → TikTok' },
          { label: 'URL du webhook', value: 'https://hook.make.com/…' },
          { label: 'En-tête d’authentification', value: 'Authorization: Bearer …' },
          { label: 'Champ fichier', value: 'file' },
          { label: 'Champ légende', value: 'caption' },
        ]),
      },
      {
        title: 'Tester avec un vrai clip',
        body: `<p>Le bouton <strong>Tester</strong> de ClipForge vérifie seulement que l’URL est valide. Pour un test complet, utilisez <strong>Publier maintenant</strong> sur un clip : le fichier part réellement vers le webhook.</p>
          <p>Si votre automatisation renvoie une URL de publication dans <code>url</code>, <code>remoteUrl</code>, <code>permalink</code> ou <code>postUrl</code>, ClipForge l’affiche dans la publication.</p>`,
      },
    ],
    fields: fieldsTable([
      ['URL du webhook', 'Make / Zapier / n8n / webhook.site', 'HTTPS recommandé'],
      ['En-tête d’authentification', 'Votre service', 'Format Authorization: Bearer …'],
      ['Champ fichier', 'Nom du champ binaire', 'file par défaut'],
      ['Champ légende', 'Nom du champ texte', 'caption par défaut'],
      ['Champs supplémentaires (JSON)', 'Vos métadonnées', 'Ex. {"network":"tiktok"}'],
    ]),
    trouble: trouble([
      {
        q: '404 / 405 sur l’URL',
        a: 'L’endpoint n’existe pas ou n’accepte pas POST. Vérifiez l’URL exacte et la méthode dans Make/Zapier/n8n.',
      },
      {
        q: '401 / 403',
        a: 'L’en-tête d’authentification est absent ou incorrect. Dans ClipForge, utilisez le format Authorization: Bearer VOTRE_CLE.',
      },
      {
        q: '415 Unsupported Media Type',
        a: 'Votre endpoint n’accepte pas multipart/form-data. Configurez-le pour recevoir un fichier binaire dans le champ file.',
      },
      {
        q: 'Le clip est trop lourd / timeout',
        a: 'Certains services limitent la taille ou le temps de requête. Réduisez la qualité du clip, ou envoyez un lien public au lieu du fichier.',
      },
    ]),
    checklist: [
      'URL HTTPS testée',
      'Endpoint accepte multipart/form-data',
      'Champs file et caption configurés',
      'Scénario Make/Zapier connecté au réseau',
    ],
    warning:
      'Le webhook est la solution la plus flexible, mais c’est vous qui hébergez l’automatisation. Vérifiez que le service accepte les fichiers vidéo volumineux.',
    docs: {
      label: 'ClipForge — publication sociale',
      url: 'https://perrierilan2011-collab.github.io/clipforge/#features',
    },
  },
];

function renderNav() {
  const nav = document.getElementById('guides-nav');
  if (!nav) return;
  nav.insertAdjacentHTML(
    'beforeend',
    guides
      .map(
        (guide) =>
          `<a href="#${guide.id}" style="--brand:${guide.color}">
            <span class="nav-dot"></span>${guide.name}
            <small>${guide.difficulty}</small>
          </a>`,
      )
      .join(''),
  );
}

function renderGuide(guide) {
  return `<section class="guide" id="${guide.id}" style="--brand:${guide.color}">
    <div class="guide-head">
      <div class="guide-monogram">${guide.monogram}</div>
      <div>
        <h2>${guide.name}</h2>
        <p>${guide.intro}</p>
        <div class="guide-meta">
          <span class="guide-badge ${guide.difficultyClass}">${guide.difficulty}</span>
          <span class="guide-badge">${guide.time}</span>
          <span class="guide-badge">${guide.tagline}</span>
        </div>
      </div>
    </div>
    <div class="guide-grid">
      <div class="guide-main">
        <div class="guide-needs">
          <h3>Ce qu’il vous faut</h3>
          <ul>${guide.needs.map((need) => `<li>${need}</li>`).join('')}</ul>
        </div>
        ${guide.steps
          .map(
            (step, index) => `<div class="guide-step" data-step="${index + 1}">
              <h3>${step.title}</h3>
              ${step.body}
              ${step.shot ?? ''}
              ${step.tip ? tip(step.tip) : ''}
            </div>`,
          )
          .join('')}
        ${guide.fields}
        ${guide.trouble}
      </div>
      ${aside(guide)}
    </div>
  </section>`;
}

function render() {
  renderNav();
  const root = document.getElementById('guides-root');
  if (root) root.innerHTML = guides.map(renderGuide).join('');
}

function setupCopyButtons() {
  document.addEventListener('click', async (event) => {
    const button = event.target.closest('.copy-btn');
    if (!button) return;
    try {
      await navigator.clipboard.writeText(decodeURIComponent(button.dataset.copy || ''));
      const previous = button.innerHTML;
      button.innerHTML = '✓';
      button.disabled = true;
      setTimeout(() => {
        button.innerHTML = previous;
        button.disabled = false;
      }, 1200);
    } catch {
      // Clipboard may be blocked; the text remains selectable.
    }
  });
}

function setupNavigation() {
  const links = Array.from(document.querySelectorAll('.guides-nav a'));
  const sections = Array.from(document.querySelectorAll('.guide'));
  if (!links.length || !sections.length) return;

  const setActive = (id) => {
    for (const link of links) {
      link.classList.toggle('is-active', link.getAttribute('href') === `#${id}`);
    }
  };

  const observer = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (visible) setActive(visible.target.id);
    },
    { rootMargin: '-20% 0px -65% 0px', threshold: [0, 0.2, 0.5] },
  );
  sections.forEach((section) => observer.observe(section));

  const scrollToHash = () => {
    const id = window.location.hash.replace('#', '');
    if (!id) return;
    const target = document.getElementById(id);
    if (target) {
      requestAnimationFrame(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      setActive(id);
    }
  };

  window.addEventListener('hashchange', scrollToHash);
  scrollToHash();
}

render();
setupCopyButtons();
setupNavigation();
