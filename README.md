# Kiki Marché

Marketplace multi-vendeurs (façon Vinted) pour Kiki Collection.

## Architecture

- **Backend** : Node.js + Express, API REST sous `/api`
- **Base de données** : SQLite/libSQL via [Turso](https://turso.tech) — permanente, même sur un hébergement gratuit sans disque persistant
- **Authentification** : mots de passe hashés (bcrypt) + JWT
- **Frontend** : HTML/CSS/JS vanille, servi directement par le serveur (`public/`)

Un seul service à déployer : le serveur Express sert à la fois l'API et le site.

## Lancer en local

Aucune base à configurer pour tester : par défaut, les données sont stockées dans un fichier `kiki.db` à côté du projet (via le mode local de libSQL, le même moteur que Turso).

```bash
npm install
cp .env.example .env      # puis modifie JWT_SECRET dans .env
npm start
```

Le site est disponible sur `http://localhost:3000`.

## Créer la base de données permanente (Turso, gratuit)

Pour que les annonces et comptes ne disparaissent jamais, même quand Render redéploie le service :

1. Va sur [turso.tech](https://turso.tech) et crée un compte gratuit (tu peux t'inscrire avec GitHub).
2. Une fois sur le tableau de bord, crée une base de données (bouton **Create Database**), donne-lui un nom (ex: `kiki-marche`), choisis une région proche de toi.
3. Une fois créée, récupère deux informations :
   - l'**URL de connexion** (commence par `libsql://...`)
   - un **jeton d'authentification** (Create Token, ou "Auth Token")
4. Tu en auras besoin pour les variables d'environnement ci-dessous, en local comme sur Render.

## Déployer en ligne (gratuit) — Render.com

**Important : choisis "Web Service", pas "Static Site"** — ce projet a un vrai serveur (API + base de données), pas seulement du HTML/CSS statique.

1. Mets ce dossier sur GitHub (crée un repo, `git init`, `git add .`, `git commit`, `git push`).
2. Va sur [render.com](https://render.com), crée un compte, puis **New + → Web Service**.
3. Connecte ton dépôt GitHub.
4. Configure :
   - **Build Command** : `npm install`
   - **Start Command** : `npm start`
   - **Instance Type** : Free
5. Dans **Environment Variables**, ajoute :
   - `JWT_SECRET` → une longue phrase secrète aléatoire
   - `TURSO_DATABASE_URL` → l'URL récupérée sur Turso (commence par `libsql://`)
   - `TURSO_AUTH_TOKEN` → le jeton récupéré sur Turso
6. Clique **Create Web Service**. Au bout de quelques minutes, le site est en ligne sur une adresse `.onrender.com`.

Avec Turso configuré, tu peux redéployer le site autant de fois que tu veux (nouvelle fonctionnalité, correction...) : les annonces et comptes restent toujours là.

## Variables d'environnement

| Variable | Description |
|---|---|
| `PORT` | Port du serveur (Render le définit automatiquement) |
| `JWT_SECRET` | Clé secrète pour signer les sessions — obligatoire en production |
| `TURSO_DATABASE_URL` | URL de la base Turso (ex: `libsql://kiki-marche-xxx.turso.io`) — si absente, utilise un fichier local |
| `TURSO_AUTH_TOKEN` | Jeton d'authentification Turso — requis avec `TURSO_DATABASE_URL` |

## Gagner de l'argent avec le site

Le site propose trois sources de revenus, sans API de paiement : le vendeur paie par Wave / Orange Money, envoie sa demande depuis le site, et tu la valides à la main.

- **Boutique Pro** (3 000 FCFA / 30 jours) : annonces illimitées + badge « Pro ✓ ».
- **Annonce À la une** (1 000 FCFA / 7 jours, 500 pour les Pro) : l'annonce passe en haut avec un badge ★.
- **Limite gratuite** : 5 annonces par vendeur, ce qui pousse vers l'abonnement.

**Valider les paiements** : ouvre ton site avec `#admin` à la fin de l'adresse (ex: `https://ton-site.onrender.com/#admin`), entre ta clé `ADMIN_KEY`, puis clique Valider ou Refuser. Tu y vois aussi l'argent encaissé.

Variables à ajouter sur Render (Environment) :

| Variable | Rôle |
|---|---|
| `ADMIN_KEY` | Ta clé secrète admin (obligatoire pour valider) |
| `PAYMENT_INFO` | Texte affiché aux clients, ex: « Envoie par Wave au 77 123 45 67 (Coumba) » |
| `ADMIN_WHATSAPP` | Ton numéro WhatsApp avec 221 |
| `FREE_LISTING_LIMIT`, `PRO_PRICE`, `PRO_DAYS`, `BOOST_PRICE`, `BOOST_PRO_PRICE`, `BOOST_DAYS` | Optionnel : change les limites et les prix |

## Mot de passe oublié

Pas d'e-mail ni de SMS : le vendeur t'écrit sur WhatsApp depuis son numéro, tu ouvres `/#admin`, tu entres son numéro dans « Mot de passe oublié d'un vendeur » et tu cliques « Générer un code ». Tu lui envoies le code (valable 1 h, 5 essais maximum), et il choisit un nouveau mot de passe via « Mot de passe oublié ? » sur la page de connexion.

## Sécurité

Mots de passe hashés (bcrypt), requêtes SQL paramétrées, en-têtes de sécurité (helmet), blocage après trop d'essais (connexion, code, clé admin) et clé admin comparée en temps constant. Active la double vérification sur GitHub, Render et Turso.

## Photos des annonces

Au dépôt d'une annonce, le vendeur peut prendre une photo (ou en choisir une sur son appareil). Elle est redimensionnée et compressée directement dans le navigateur avant l'envoi, puis stockée dans la base de données en base64 — pas de service de stockage externe à configurer. Si aucune photo n'est ajoutée, l'annonce garde la pastille de couleur comme avant.

## Évolutions possibles

- Réinitialisation de mot de passe
- Panel de modération des annonces
- Stockage des photos dans un service dédié (ex: Cloudinary) si la base grossit beaucoup
