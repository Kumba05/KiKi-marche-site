const { createClient } = require("@libsql/client");
const path = require("path");

// En local (rien à configurer) : la base vit dans un fichier kiki.db
// à côté du projet, via le mode "file:" de libSQL.
//
// En production : définis TURSO_DATABASE_URL et TURSO_AUTH_TOKEN
// (fournis par ton compte Turso, voir README.md) pour que les données
// soient stockées sur une vraie base distante et permanente, qui ne
// disparaît jamais, même quand Render redéploie le service.
const url = process.env.TURSO_DATABASE_URL || `file:${path.join(__dirname, "kiki.db")}`;
const authToken = process.env.TURSO_AUTH_TOKEN;

const client = createClient(authToken ? { url, authToken } : { url });

async function run(sql, args = []) {
  return client.execute({ sql, args });
}

async function get(sql, args = []) {
  const result = await client.execute({ sql, args });
  return result.rows[0];
}

async function all(sql, args = []) {
  const result = await client.execute({ sql, args });
  return result.rows;
}

// Ajoute une colonne si elle n'existe pas encore (mise à jour douce d'une
// base créée par une ancienne version du site, sans perdre les données).
async function addColumnIfMissing(table, column, definition) {
  const info = await client.execute(`PRAGMA table_info(${table})`);
  if (!info.rows.some((c) => c.name === column)) {
    await client.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

async function init() {
  await client.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      whatsapp TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL
    )
  `);

  await client.execute(`
    CREATE TABLE IF NOT EXISTS listings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      price INTEGER NOT NULL,
      category TEXT NOT NULL,
      description TEXT,
      color TEXT NOT NULL,
      seller_id INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      FOREIGN KEY (seller_id) REFERENCES users(id)
    )
  `);

  // Demandes de paiement (Wave / Orange Money validés à la main)
  await client.execute(`
    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      listing_id INTEGER,
      amount INTEGER NOT NULL,
      reference TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL,
      decided_at INTEGER,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )
  `);

  // Codes à usage unique pour réinitialiser un mot de passe
  await client.execute(`
    CREATE TABLE IF NOT EXISTS password_resets (
      user_id INTEGER PRIMARY KEY,
      code_hash TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0
    )
  `);

  await addColumnIfMissing("listings", "photo", "TEXT");
  await addColumnIfMissing("listings", "featured_until", "INTEGER NOT NULL DEFAULT 0");
  await addColumnIfMissing("users", "pro_until", "INTEGER NOT NULL DEFAULT 0");

  await client.execute("CREATE INDEX IF NOT EXISTS idx_listings_seller ON listings(seller_id)");
  await client.execute("CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status)");
}

module.exports = { client, run, get, all, init };
