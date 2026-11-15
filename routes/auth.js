const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("../db");

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || "change-moi-en-production";

function makeToken(user) {
  return jwt.sign({ id: user.id, name: user.name }, JWT_SECRET, { expiresIn: "30d" });
}

function publicUser(user) {
  return { id: user.id, name: user.name, whatsapp: user.whatsapp };
}

// POST /api/auth/signup
router.post("/signup", (req, res) => {
  const { name, whatsapp, password } = req.body;
  if (!name || !whatsapp || !password) {
    return res.status(400).json({ error: "Nom, WhatsApp et mot de passe requis." });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: "Le mot de passe doit faire au moins 6 caractères." });
  }

  const existing = db.prepare("SELECT id FROM users WHERE whatsapp = ?").get(whatsapp);
  if (existing) {
    return res.status(409).json({ error: "Ce numéro WhatsApp a déjà un compte." });
  }

  const passwordHash = bcrypt.hashSync(password, 10);
  const result = db
    .prepare("INSERT INTO users (name, whatsapp, password_hash, created_at) VALUES (?, ?, ?, ?)")
    .run(name, whatsapp, passwordHash, Date.now());

  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(result.lastInsertRowid);
  const token = makeToken(user);
  res.status(201).json({ token, user: publicUser(user) });
});

// POST /api/auth/login
router.post("/login", (req, res) => {
  const { whatsapp, password } = req.body;
  if (!whatsapp || !password) {
    return res.status(400).json({ error: "WhatsApp et mot de passe requis." });
  }

  const user = db.prepare("SELECT * FROM users WHERE whatsapp = ?").get(whatsapp);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: "Numéro ou mot de passe incorrect." });
  }

  const token = makeToken(user);
  res.json({ token, user: publicUser(user) });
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

module.exports = { router, requireAuth };
