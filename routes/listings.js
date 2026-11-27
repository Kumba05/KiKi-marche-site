const express = require("express");
const db = require("../db");
const { requireAuth } = require("./auth");
const config = require("../config");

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
router.get("/", async (req, res) => {
  try {
    const { category, q } = req.query;

    let sql = `
      SELECT listings.*, users.name AS seller_name, users.whatsapp AS seller_whatsapp,
             (users.pro_until > ?) AS seller_is_pro,
             (listings.featured_until > ?) AS is_featured
      FROM listings
      JOIN users ON users.id = listings.seller_id
      WHERE 1 = 1
    `;
    const now = Date.now();
    const args = [now, now];

    if (category && category !== "tous") {
      sql += " AND listings.category = ?";
      args.push(category);
    }
    if (q) {
      sql += " AND listings.title LIKE ?";
      args.push(`%${q}%`);
    }

    sql += " ORDER BY is_featured DESC, listings.created_at DESC";

    const rows = await db.all(sql, args);
    res.json(
      rows.map((r) => ({
        ...r,
        seller_is_pro: !!Number(r.seller_is_pro),
        is_featured: !!Number(r.is_featured),
      }))
    );
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Erreur serveur, réessaie dans un instant." });
  }
});

// POST /api/listings (auth requise)
router.post("/", requireAuth, async (req, res) => {
  try {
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

    // Limite d'annonces pour les vendeurs gratuits
    const seller = await db.get("SELECT pro_until FROM users WHERE id = ?", [req.user.id]);
    if (!seller) return res.status(401).json({ error: "Session invalide, reconnecte-toi." });
    const isPro = Number(seller.pro_until) > Date.now();
    if (!isPro) {
      const count = await db.get("SELECT COUNT(*) AS n FROM listings WHERE seller_id = ?", [req.user.id]);
      if (Number(count.n) >= config.FREE_LISTING_LIMIT) {
        return res.status(403).json({
          code: "limit",
          error: `Tu as atteint la limite de ${config.FREE_LISTING_LIMIT} annonces gratuites. Passe en Boutique Pro pour publier sans limite.`,
        });
      }
    }

    const result = await db.run(
      `INSERT INTO listings (title, price, category, description, color, photo, seller_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        title,
        Number(price),
        category,
        description || "",
        color || "#8C3D4E",
        photo || null,
        req.user.id,
        Date.now(),
      ]
    );

    const listing = await db.get(
      `SELECT listings.*, users.name AS seller_name, users.whatsapp AS seller_whatsapp
       FROM listings JOIN users ON users.id = listings.seller_id
       WHERE listings.id = ?`,
      [Number(result.lastInsertRowid)]
    );

    res.status(201).json({ ...listing, seller_is_pro: isPro, is_featured: false });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Erreur serveur, réessaie dans un instant." });
  }
});

// DELETE /api/listings/:id (auth requise, propriétaire uniquement)
// GET /api/listings/mine (auth requise) : mes annonces, sans les photos
router.get("/mine", requireAuth, async (req, res) => {
  try {
    const rows = await db.all(
      `SELECT id, title, price, category, color, created_at, featured_until
       FROM listings WHERE seller_id = ? ORDER BY created_at DESC`,
      [req.user.id]
    );
    const now = Date.now();
    res.json(rows.map((r) => ({ ...r, is_featured: Number(r.featured_until) > now })));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Erreur serveur, réessaie dans un instant." });
  }
});

router.delete("/:id", requireAuth, async (req, res) => {
  try {
    const listing = await db.get("SELECT * FROM listings WHERE id = ?", [req.params.id]);
    if (!listing) return res.status(404).json({ error: "Annonce introuvable." });
    if (Number(listing.seller_id) !== req.user.id) {
      return res.status(403).json({ error: "Tu ne peux supprimer que tes propres annonces." });
    }

    await db.run("DELETE FROM listings WHERE id = ?", [req.params.id]);
    res.json({ success: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Erreur serveur, réessaie dans un instant." });
  }
});

module.exports = router;
