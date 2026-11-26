# Kiki Marché

Marketplace multi-vendeurs (façon Vinted) pour Kiki Collection.

## Architecture

- **Backend** : Node.js + Express, API REST sous `/api`
- **Base de données** : SQLite (fichier `kiki.db`, créé automatiquement)
- **Authentification** : mots de passe hashés (bcrypt) + JWT
- **Frontend** : HTML/CSS/JS vanille, servi directement par le serveur (`public/`)

Un seul service à déployer : le serveur Express sert à la fois l'API et le site.

## Lancer en local

```bash
npm install
cp .env.example .env      # puis modifie JWT_SECRET dans .env
npm start
```

Le site est disponible sur `http://localhost:3000`.

## Déployer en ligne (gratuit) — Render.com

**Important : choisis "Web Service", pas "Static Site"** — ce projet a un vrai serveur (API + base de données), pas seulement du HTML/CSS statique.

1. Mets ce dossier sur GitHub (crée un repo, `git init`, `git add .`, `git commit`, `git push`).
2. Va sur [render.com](https://render.com), crée un compte, puis **New + → Web Service**.
3. Connecte ton dépôt GitHub.
4. Configure :
   - **Build Command** : `npm install`
   - **Start Command** : `npm start`
   - **Instance Type** : Free
5. Dans **Environment**, ajoute la variable `JWT_SECRET` avec une longue phrase secrète aléatoire.
6. **Pour ne pas perdre les données à chaque redéploiement** :
   - Onglet **Disks** → **Add Disk** → mount path `/data`.
   - Ajoute la variable d'environnement `DB_PATH=/data/kiki.db`.
   - `db.js` utilise déjà cette variable automatiquement — rien d'autre à modifier.
7. Clique **Create Web Service**. Au bout de quelques minutes, le site est en ligne sur une adresse `.onrender.com`.

Alternative équivalente : **Railway.app** (même principe, avec un "Volume" à attacher et la même variable `DB_PATH`).

## Variables d'environnement

| Variable | Description |
|---|---|
| `PORT` | Port du serveur (Render/Railway le définissent automatiquement) |
| `JWT_SECRET` | Clé secrète pour signer les sessions — obligatoire en production |
| `DB_PATH` | Chemin du fichier de base de données — à définir en production si tu utilises un disque persistant (ex: `/data/kiki.db`) |

## Évolutions possibles

- Upload de vraies photos (actuellement : couleur de visuel à la place d'une image)
- Réinitialisation de mot de passe
- Passage à PostgreSQL si le trafic grandit (Render/Railway proposent une base gratuite à part)
- Panel de modération des annonces
