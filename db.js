const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

// En local : le fichier kiki.db est créé dans le dossier du projet.
// En production (Render/Railway) : définis la variable d'environnement
// DB_PATH pour pointer vers le disque persistant que tu as monté,
// par exemple DB_PATH=/data/kiki.db — sinon les données disparaissent
// à chaque redéploiement.
const dbPath = process.env.DB_PATH || path.join(__dirname, "kiki.db");

// S'assure que le dossier de destination existe (utile pour /data)
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const db = new Database(dbPath);

db.pragma("journal_mode = WAL");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    whatsapp TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS listings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    price INTEGER NOT NULL,
    category TEXT NOT NULL,
    description TEXT,
    color TEXT NOT NULL,
    photo TEXT,
    photos_json TEXT,
    seller_id INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (seller_id) REFERENCES users(id)
  );
`);

// Migration douce pour les bases existantes.
try { db.exec("ALTER TABLE listings ADD COLUMN photo TEXT"); } catch (e) { if (!String(e.message).includes("duplicate column")) throw e; }
try { db.exec("ALTER TABLE listings ADD COLUMN photos_json TEXT"); } catch (e) { if (!String(e.message).includes("duplicate column")) throw e; }
module.exports = db;
