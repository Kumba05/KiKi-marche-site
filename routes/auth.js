const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("../db");
const config = require("../config");
const crypto = require("crypto");

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || "change-moi-en-production";

function makeToken(user) {
  return jwt.sign({ id: Number(user.id), name: user.name }, JWT_SECRET, { expiresIn: "30d" });
}

function publicUser(user) {
  const proUntil = Number(user.pro_until) || 0;
  return {
    id: Number(user.id),
    name: user.name,
    whatsapp: user.whatsapp,
    is_pro: proUntil > Date.now(),
    pro_until: proUntil,
  };
}

// Garde uniquement les chiffres. Un numéro sénégalais à 9 chiffres (77…, 78…)
// reçoit l'indicatif 221 pour que le lien WhatsApp fonctionne.
function normalizePhone(input) {
  let digits = String(input || "").replace(/\D/g, "");
  if (digits.length === 9 && digits.startsWith("7")) digits = "221" + digits;
  return digits;
}

function rawDigits(input) {
  return String(input || "").replace(/\D/g, "");
}

router.post("/signup", async (req, res) => {
  try {
    const name = String(req.body.name || "").trim();
    const phone = normalizePhone(req.body.whatsapp);
    const password = String(req.body.password || "");

    if (!name || !phone || !password) {
      return res.status(400).json({ error: "Nom, WhatsApp et mot de passe requis." });
    }
    if (name.length < 2 || name.length > 60) {
      return res.status(400).json({ error: "Le nom doit faire entre 2 et 60 caractères." });
    }
    if (phone.length < 8 || phone.length > 15) {
      return res.status(400).json({ error: "Numéro WhatsApp invalide (exemple : 221771234567)." });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: "Le mot de passe doit faire au moins 6 caractères." });
    }

    const existing = await db.get("SELECT id FROM users WHERE whatsapp IN (?, ?)", [
      phone,
      rawDigits(req.body.whatsapp),
    ]);
    if (existing) {
      return res.status(409).json({ error: "Ce numéro WhatsApp a déjà un compte." });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const result = await db.run(
      "INSERT INTO users (name, whatsapp, password_hash, created_at) VALUES (?, ?, ?, ?)",
      [name, phone, passwordHash, Date.now()]
    );

    const user = await db.get("SELECT * FROM users WHERE id = ?", [Number(result.lastInsertRowid)]);
    res.status(201).json({ token: makeToken(user), user: publicUser(user) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Erreur serveur, réessaie dans un instant." });
  }
});

router.post("/login", async (req, res) => {
  try {
    const password = String(req.body.password || "");
    if (!req.body.whatsapp || !password) {
      return res.status(400).json({ error: "WhatsApp et mot de passe requis." });
    }

    const user = await db.get("SELECT * FROM users WHERE whatsapp IN (?, ?)", [
      normalizePhone(req.body.whatsapp),
      rawDigits(req.body.whatsapp),
    ]);
    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      return res.status(401).json({ error: "Numéro ou mot de passe incorrect." });
    }

    res.json({ token: makeToken(user), user: publicUser(user) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Erreur serveur, réessaie dans un instant." });
  }
});

function hashCode(code) {
  return crypto.createHash("sha256").update(String(code)).digest("hex");
}

// Réinitialisation : le vendeur entre le code reçu par WhatsApp (généré par l'admin)
router.post("/reset", async (req, res) => {
  try {
    const password = String(req.body.password || "");
    const code = String(req.body.code || "").trim();
    if (!req.body.whatsapp || !code || !password) {
      return res.status(400).json({ error: "Numéro, code et nouveau mot de passe requis." });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: "Le mot de passe doit faire au moins 6 caractères." });
    }

    const user = await db.get("SELECT * FROM users WHERE whatsapp IN (?, ?)", [
      normalizePhone(req.body.whatsapp),
      rawDigits(req.body.whatsapp),
    ]);
    const bad = { error: "Code invalide ou expiré. Demande un nouveau code." };
    if (!user) return res.status(400).json(bad);

    const reset = await db.get("SELECT * FROM password_resets WHERE user_id = ?", [user.id]);
    if (!reset || Number(reset.expires_at) < Date.now() || Number(reset.attempts) >= 5) {
      return res.status(400).json(bad);
    }
    if (hashCode(code) !== reset.code_hash) {
      await db.run("UPDATE password_resets SET attempts = attempts + 1 WHERE user_id = ?", [user.id]);
      return res.status(400).json(bad);
    }

    await db.run("UPDATE users SET password_hash = ? WHERE id = ?", [bcrypt.hashSync(password, 10), user.id]);
    await db.run("DELETE FROM password_resets WHERE user_id = ?", [user.id]);
    const fresh = await db.get("SELECT * FROM users WHERE id = ?", [user.id]);
    res.json({ token: makeToken(fresh), user: publicUser(fresh) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Erreur serveur, réessaie dans un instant." });
  }
});

function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Connexion requise." });

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (e) {
    res.status(401).json({ error: "Session invalide, reconnecte-toi." });
  }
}

// Infos du compte connecté : abonnement Pro, nombre d'annonces, limite gratuite
router.get("/me", requireAuth, async (req, res) => {
  try {
    const user = await db.get("SELECT * FROM users WHERE id = ?", [req.user.id]);
    if (!user) return res.status(401).json({ error: "Session invalide, reconnecte-toi." });

    const count = await db.get("SELECT COUNT(*) AS n FROM listings WHERE seller_id = ?", [user.id]);
    res.json({
      ...publicUser(user),
      listing_count: Number(count.n),
      free_limit: config.FREE_LISTING_LIMIT,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Erreur serveur, réessaie dans un instant." });
  }
});

module.exports = { router, requireAuth, normalizePhone, rawDigits, hashCode };
