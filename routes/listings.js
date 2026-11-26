const express = require("express");
const db = require("../db");
const { requireAuth } = require("./auth");
const fs = require("fs");
const path = require("path");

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
  const { title, price, category, description, color, photo, photos } = req.body;

  if (!title || !price || !category) {
    return res.status(400).json({ error: "Titre, prix et catégorie requis." });
  }
  if (!VALID_CATEGORIES.includes(category)) {
    return res.status(400).json({ error: "Catégorie invalide." });
  }

  const submittedPhotos = Array.isArray(photos) ? photos : (photo ? [photo] : []);
  if (submittedPhotos.length > 5) return res.status(400).json({ error: "Maximum 5 photos par annonce." });
  const photoPaths = [];
  for (const imageData of submittedPhotos) {
    if (!imageData) continue;
    const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(imageData);
    if (!match) return res.status(400).json({ error: "Format photo non accepté." });
    const ext = match[1] === "jpeg" ? "jpg" : match[1];
    const buffer = Buffer.from(match[2], "base64");
    if (buffer.length > 2 * 1024 * 1024) return res.status(400).json({ error: "Chaque photo doit faire moins de 2 Mo." });
    const uploadDir = path.join(__dirname, "..", "uploads");
    fs.mkdirSync(uploadDir, { recursive: true });
    const filename = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    fs.writeFileSync(path.join(uploadDir, filename), buffer);
    photoPaths.push(`/uploads/${filename}`);
  }
  const photoPath = photoPaths[0] || null;

  const result = db
    .prepare(
      `INSERT INTO listings (title, price, category, description, color, photo, photos_json, seller_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(title, Number(price), category, description || "", color || "#8C3D4E", photoPath, JSON.stringify(photoPaths), req.user.id, Date.now());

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
