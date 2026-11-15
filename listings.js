const express = require("express");
const db = require("../db");
const { requireAuth } = require("./auth");

const router = express.Router();

const VALID_CATEGORIES = [
  "parfums",
  "montres",
  "accessoires",
  "vetements",
  "chaussures",
  "beaute",
  "maison",
  "autres",
];

// Limite de sécurité sur la taille de la photo (en base64). Le frontend
// redimensionne déjà l'image avant envoi, donc on ne devrait presque
// jamais toucher cette limite.
const MAX_PHOTO_LENGTH = 4 * 1024 * 1024; // ~4 Mo de texte base64

// GET /api/listings?category=parfums&q=montre
router.get("/", (req, res) => {
  const { category, q } = req.query;

  let sql = `
    SELECT listings.*, users.name AS seller_name, users.whatsapp AS seller_whatsapp
    FROM listings
    JOIN users ON users.id = listings.seller_id
    WHERE 1 = 1
  `;
  const params = [];

  if (category && category !== "tous") {
    sql += " AND listings.category = ?";
    params.push(category);
  }
  if (q) {
    sql += " AND listings.title LIKE ?";
    params.push(`%${q}%`);
  }

  sql += " ORDER BY listings.created_at DESC";

  const rows = db.prepare(sql).all(...params);
  res.json(rows);
});

// POST /api/listings (auth requise)
router.post("/", requireAuth, (req, res) => {
  const { title, price, category, description, color, photo } = req.body;

  if (!title || !price || !category) {
    return res.status(400).json({ error: "Titre, prix et catégorie requis." });
  }
  if (!VALID_CATEGORIES.includes(category)) {
    return res.status(400).json({ error: "Catégorie invalide." });
  }
  if (photo && (typeof photo !== "string" || photo.length > MAX_PHOTO_LENGTH)) {
    return res.status(400).json({ error: "Photo trop volumineuse." });
  }
  if (photo && !photo.startsWith("data:image/")) {
    return res.status(400).json({ error: "Format de photo invalide." });
  }

  const result = db
    .prepare(
      `INSERT INTO listings (title, price, category, description, color, photo, seller_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      title,
      Number(price),
      category,
      description || "",
      color || "#8C3D4E",
      photo || null,
      req.user.id,
      Date.now()
    );

  const listing = db
    .prepare(
      `SELECT listings.*, users.name AS seller_name, users.whatsapp AS seller_whatsapp
       FROM listings JOIN users ON users.id = listings.seller_id
       WHERE listings.id = ?`
    )
    .get(result.lastInsertRowid);

  res.status(201).json(listing);
});

// DELETE /api/listings/:id (auth requise, propriétaire uniquement)
router.delete("/:id", requireAuth, (req, res) => {
  const listing = db.prepare("SELECT * FROM listings WHERE id = ?").get(req.params.id);
  if (!listing) return res.status(404).json({ error: "Annonce introuvable." });
  if (listing.seller_id !== req.user.id) {
    return res.status(403).json({ error: "Tu ne peux supprimer que tes propres annonces." });
  }

  db.prepare("DELETE FROM listings WHERE id = ?").run(req.params.id);
  res.json({ success: true });
});

module.exports = router;
