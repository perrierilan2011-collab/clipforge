# Comptes ClipForge, extension Chrome et connexion aux réseaux

Ce document liste **tout ce qu'il faut fournir** pour activer les comptes
ClipForge (Supabase), l'extension Chrome et la connexion automatique des
réseaux. Le code est déjà en place : il ne reste qu'à renseigner les clés
ci-dessous, exécuter le schéma SQL et publier l'extension.

## 1. Vue d'ensemble

```
┌────────────────┐   connexion e-mail / Google   ┌──────────────────────┐
│ Site ClipForge │ ◄────────────────────────────►│ Supabase Auth        │
│ comptes.html   │                               │ (comptes utilisateurs)│
└───────┬────────┘                               └──────────┬───────────┘
        │ session poussée à l'extension                     │ RLS
        ▼                                                   ▼
┌────────────────┐   table social_connections   ┌──────────────────────┐
│ Extension      │ ────────────────────────────►│ Supabase Postgres    │
│ Chrome         │   (1 ligne par réseau)        └──────────┬───────────┘
└───────┬────────┘                                          │ GET /rest/v1
        │ ouvre le réseau + détecte la session              ▼
        │ (ou OAuth officiel si app développeur)   ┌──────────────────────┐
        ▼                                          │ App ClipForge        │
   YouTube, TikTok, Instagram…                     │ Paramètres → Compte  │
                                                   │ → Synchroniser       │
                                                   └──────────────────────┘
```

- **Application** : `Paramètres → Compte`. Connexion e-mail/mot de passe ou
  « Se connecter via le navigateur » (le site renvoie la session à
  l'application par `http://127.0.0.1:<port>/callback`). Bouton
  « Synchroniser l'extension » + synchronisation automatique toutes les 90 s.
- **Site** : page `comptes.html` (création de compte, connexion, tableau de
  bord, lien vers l'extension). Si l'URL contient `?app=1&port=…&state=…`,
  le site renvoie la session à l'application après connexion.
- **Extension Chrome** (`extension/`, packagée dans
  `site/downloads/clipforge-extension-v1.0.0.zip`) : compte ClipForge, grille
  des 9 réseaux. Un clic :
  1. si une application développeur est configurée pour ce réseau → parcours
     OAuth officiel (PKCE) et remplissage automatique des jetons ;
  2. sinon → ouvre le réseau, attend la connexion de l'utilisateur et détecte
     automatiquement la session (cookies + page), puis enregistre la connexion
     dans `social_connections`.
- **Application** : les connexions dont **tous les champs requis** sont
  présents deviennent automatiquement des comptes de publication ; les autres
  sont listées « en attente de champs » avec les libellés exacts manquants.

## 2. Supabase — éléments à fournir

| Élément | Où le trouver | Où le coller |
| --- | --- | --- |
| `Project URL` | Supabase → Project Settings → API → Project URL | `src/shared/account-config.ts`, `site/config.js`, `extension/config.js` |
| `anon public key` | Supabase → Project Settings → API → anon public | mêmes 3 fichiers |
| `service_role key` | **jamais** dans le code : uniquement côté serveur | nulle part |

> Les 3 fichiers de configuration doivent rester identiques. En développement,
> l'application accepte aussi les variables d'environnement
> `CLIPFORGE_SUPABASE_URL` et `CLIPFORGE_SUPABASE_ANON_KEY` (prioritaires).

### Schéma SQL

Coller le contenu de [`supabase/schema.sql`](../supabase/schema.sql) dans
Supabase → SQL Editor → Run. Il crée `public.social_connections`, active les
RLS (chaque utilisateur ne lit/écrit que ses lignes) et le trigger
`updated_at`.

### Authentification (Auth → Providers)

1. **Email** : activé. Si « Confirm email » est activé, l'utilisateur reçoit un
   lien de confirmation puis se connecte dans l'application ou l'extension.
2. **Google** (facultatif, pour « Continuer avec Google ») : sans cette
   activation, le bouton Google est automatiquement masqué sur le site et dans
   l'extension et seule la connexion e-mail / mot de passe est proposée.
   - **Google Cloud Console** (console.cloud.google.com) → créer ou choisir un
     projet → **APIs & Services → OAuth consent screen** : type **External**,
     nom de l'application, e-mail support, e-mail développeur → **Save**.
     En mode « Testing », ajoutez votre adresse Gmail dans **Test users**
     (ou cliquez sur **Publish app** pour ouvrir à tous).
   - **APIs & Services → Credentials → Create credentials → OAuth client ID**
     → type **Web application** → dans **Authorized redirect URIs**, ajoutez :
     `https://yqbccobogfsrsqdpwfgr.supabase.co/auth/v1/callback` → **Create**.
   - Copier **Client ID** + **Client secret** dans **Supabase → Authentication
     → Providers → Google** → activer le fournisseur → **Save**.
   - Recharger `comptes.html` (ou rouvrir le popup de l'extension) : le bouton
     « Continuer avec Google » apparaît automatiquement et fonctionne.
3. **URL Configuration** (Supabase → Auth → URL Configuration) :
   - **Site URL** : `https://perrierilan2011-collab.github.io/clipforge/`
   - **Redirect URLs** (ajouter chacune) :
     - `https://perrierilan2011-collab.github.io/clipforge/comptes.html`
     - `https://perrierilan2011-collab.github.io/clipforge/comptes.html?*` (retour OAuth avec paramètres)
     - `http://localhost:5173/comptes.html*` (dev site éventuel)
     - `https://jkfjebemdobabjodaaiigfpmkdibamjk.chromiumapp.org/*` (connexion Google depuis l'extension — voir § 4)
4. **Email templates** (facultatif) : personnaliser l'objet et le texte en
   français aux couleurs de ClipForge.

## 3. Site — éléments à fournir

Dans `site/config.js` :

| Clé | Valeur |
| --- | --- |
| `supabaseUrl` / `supabaseAnonKey` | mêmes valeurs que Supabase |
| `extensionId` | `jkfjebemdobabjodaaiigfpmkdibamjk` (ID fixe dérivé de la clé publique `key` de `extension/manifest.json`) — permet à `comptes.html` de pousser la session à l'extension via `chrome.runtime.sendMessage` |
| `siteUrl` | `https://perrierilan2011-collab.github.io/clipforge` |
| `latestVersion` / `installerFile` | `1.6.1` / `ClipForge-Setup-1.6.1.exe` |

Renseigné : `extensionId: 'jkfjebemdobabjodaaiigfpmkdibamjk'`. Cet ID est **fixe**
car `extension/manifest.json` contient une clé publique `key` : l'extension
chargée non empaquetée dans n'importe quel dossier Chrome reçoit toujours cet
ID. Après mise à jour, recharger l'extension dans `chrome://extensions` (↻) et
vérifier que l'ID affiché est bien `jkfjebemdobabjodaaiigfpmkdibamjk`.
En cas de publication Chrome Web Store, si la fiche attribue un autre ID,
reporter cet ID dans `site/config.js` (`extensionId`) et dans les redirect URLs.

## 4. Extension Chrome — éléments à fournir

1. **ID d'extension** : fixe (`jkfjebemdobabjodaaiigfpmkdibamjk`) tant que le
   manifest contient la clé `key` (c'est le cas). Test local : charger
   `extension/` non empaquetée dans `chrome://extensions` (mode développeur →
   « Charger l'extension non empaquetée »). Publication : Chrome Web Store
   Developer Dashboard (compte développeur **5 $ US une fois**), nouvelle
   fiche, uploader le ZIP généré par `npm run pack:extension`.
2. **Google OAuth depuis l'extension** (facultatif) : ajouter dans Supabase →
   Auth → URL Configuration la redirect URL
   `https://jkfjebemdobabjodaaiigfpmkdibamjk.chromiumapp.org/*` (affichée aussi
   par `chrome.identity.getRedirectURL('clipforge')`).
3. **Permissions** demandées par `extension/manifest.json` (à justifier dans
   la fiche Chrome Web Store) :
   - `storage` : session et connexions locales ;
   - `tabs` : ouvrir le réseau et attendre la fin du chargement ;
   - `cookies` : détecter la session ouverte **sans lire ni transmettre de
     jeton** (seule la présence des cookies de connexion et l'identifiant
     public `ds_user_id` / `c_user` sont utilisés) ;
   - `scripting` : injecter `detect.js` dans un onglet réseau déjà ouvert ;
   - `identity` : connexion Google via `launchWebAuthFlow` ;
   - hôtes : `*.supabase.co`, site ClipForge, et les 9 sites réseaux.
4. **Applications développeur des réseaux** (facultatif — sans elles, la
   détection automatique fonctionne mais les jetons d'API restent à compléter
   dans l'application) :

| Réseau | Console développeur | Produit / API | Redirect URI à déclarer | Champs remplis par l'extension |
| --- | --- | --- | --- | --- |
| YouTube | console.cloud.google.com | YouTube Data API v3 (OAuth Web) | `https://jkfjebemdobabjodaaiigfpmkdibamjk.chromiumapp.org/net-youtube` | `clientId`, `clientSecret`, `refreshToken` |
| TikTok | developers.tiktok.com | Content Posting API + Login Kit | `https://jkfjebemdobabjodaaiigfpmkdibamjk.chromiumapp.org/net-tiktok` (et l'URL de `https://jkfjebemdobabjodaaiigfpmkdibamjk.chromiumapp.org/`) | `accessToken`, `openId` |
| Instagram | developers.facebook.com | Instagram Graph API + Facebook Login | `https://jkfjebemdobabjodaaiigfpmkdibamjk.chromiumapp.org/net-instagram` | `accessToken` (`igUserId` et `publicBaseUrl` à compléter) |
| Threads | developers.facebook.com | Threads API | `https://jkfjebemdobabjodaaiigfpmkdibamjk.chromiumapp.org/net-threads` | `accessToken`, `threadsUserId` (`publicBaseUrl` à compléter) |
| LinkedIn | developer.linkedin.com | Sign In with LinkedIn + Share on LinkedIn | `https://jkfjebemdobabjodaaiigfpmkdibamjk.chromiumapp.org/net-linkedin` | `accessToken`, `authorUrn` |
| X (Twitter) | developer.x.com | API v1.1 media/upload (OAuth 1.0a) | — (OAuth 1.0a non géré par l'extension) | détection seulement |
| Facebook | developers.facebook.com | Graph API (page token) | — | détection seulement |
| Discord | discord.com/developers | Webhook de salon | — | détection seulement (webhook à coller) |
| Telegram | @BotFather | Bot API | — | détection seulement (`botToken` + `chatId` à coller) |

Renseigner `clientId` / `clientSecret` dans `extension/config.js` → `oauth.<réseau>`
(uploader ensuite une nouvelle version). Sans `clientId`, la ligne reste à
« détection automatique ».

## 5. Parcours de test complet

1. `npm run typecheck`, `npm run build`, `npm run pack:extension`.
2. Charger `extension/` dans Chrome, cliquer sur l'icône ClipForge.
3. Créer un compte / se connecter (ou se connecter sur `comptes.html` puis
   rouvrir l'extension : la session est poussée automatiquement).
4. Cliquer sur Instagram : l'onglet s'ouvre ; se connecter ; l'extension
   détecte `ds_user_id` + le pseudo et affiche « Connecté » (badge ✓).
5. Dans l'application : `Paramètres → Compte → Se connecter` (même compte) puis
   « Synchroniser l'extension ». La connexion apparaît dans
   « Connexions en attente de champs » (`Jeton Graph`, `URL publique des clips`)
   ou directement dans `Réseaux sociaux → Comptes` si tous les champs sont là.
6. Cliquer à nouveau sur le réseau dans l'extension → « Déconnecter » retire
   la connexion du compte.
7. Connexion depuis l'application via navigateur : bouton
   « Se connecter via le navigateur » → `comptes.html?app=1&port=…&state=…`
   → après connexion, retour sur la page locale « Connexion réussie » et
   l'application affiche le compte.

## 6. Fichiers concernés

- `src/shared/account-config.ts` — configuration de l'application.
- `src/main/account.ts` — session chiffrée (safeStorage), connexion navigateur
  (serveur loopback), synchronisation `social_connections` → comptes locaux.
- `src/renderer/components/AccountPanel.tsx` — onglet `Paramètres → Compte`.
- `site/config.js`, `site/comptes.html`, `site/account.js` — compte côté site.
- `extension/` — extension Chrome MV3 (`manifest.json`, `config.js`,
  `networks.js`, `supabase.js`, `background.js`, `detect.js`, `popup.*`, `icons/`).
- `site/downloads/clipforge-extension-v1.0.0.zip` — paquet généré par
  `scripts/pack-extension.mjs`.
- `supabase/schema.sql` — table + RLS.
