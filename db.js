const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");

// En local : le fichier kiki.db est créé dans le dossier du projet.
// En production (Render/Railway), si tu as un disque persistant monté,
// définis la variable d'environnement DB_PATH pour pointer dessus
// (ex: DB_PATH=/data/kiki.db) — sinon les données repartent à zéro à
// chaque redéploiement (c'est le cas sur le plan Free de Render, qui
// ne supporte pas les disques persistants).
const dbPath = process.env.DB_PATH || path.join(__dirname, "kiki.db");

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
    seller_id INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (seller_id) REFERENCES users(id)
  );
`);

// Migration douce : si la base existait déjà sans la colonne "photo"
// (site mis à jour sans repartir d'une base vide), on l'ajoute.
const columns = db.prepare("PRAGMA table_info(listings)").all();
if (!columns.some((c) => c.name === "photo")) {
  db.exec("ALTER TABLE listings ADD COLUMN photo TEXT");
}

module.exports = db;
