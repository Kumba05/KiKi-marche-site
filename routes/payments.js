const express = require("express");
const crypto = require("crypto");
const db = require("../db");
const config = require("../config");
const { requireAuth, normalizePhone, rawDigits, hashCode } = require("./auth");

const DAY = 24 * 60 * 60 * 1000;

// ---------- Public : réglages affichés sur le site ----------
const configRouter = express.Router();
configRouter.get("/", (req, res) => {
  res.json({
    free_limit: config.FREE_LISTING_LIMIT,
    pro_price: config.PRO_PRICE,
    pro_days: config.PRO_DAYS,
    boost_price: config.BOOST_PRICE,
    boost_pro_price: config.BOOST_PRO_PRICE,
    boost_days: config.BOOST_DAYS,
    payment_info: config.PAYMENT_INFO,
    admin_whatsapp: config.ADMIN_WHATSAPP,
  });
});

// ---------- Vendeur : demandes de paiement ----------
const paymentsRouter = express.Router();

paymentsRouter.post("/", requireAuth, async (req, res) => {
  try {
    const type = req.body.type;
    const reference = String(req.body.reference || "").trim().slice(0, 80);
    if (!["pro", "boost"].includes(type)) {
      return res.status(400).json({ error: "Type de paiement invalide." });
    }

    const user = await db.get("SELECT pro_until FROM users WHERE id = ?", [req.user.id]);
    if (!user) return res.status(401).json({ error: "Session invalide, reconnecte-toi." });
    const isPro = Number(user.pro_until) > Date.now();

    let amount = config.PRO_PRICE;
    let listingId = null;

    if (type === "boost") {
      listingId = Number(req.body.listing_id);
      const listing = await db.get("SELECT id, seller_id FROM listings WHERE id = ?", [listingId]);
      if (!listing || Number(listing.seller_id) !== req.user.id) {
        return res.status(404).json({ error: "Annonce introuvable." });
      }
      amount = isPro ? config.BOOST_PRO_PRICE : config.BOOST_PRICE;
    }

    const dup = await db.get(
      `SELECT id FROM payments WHERE user_id = ? AND type = ? AND status = 'pending'
       AND COALESCE(listing_id, 0) = ?`,
      [req.user.id, type, listingId || 0]
    );
    if (dup) {
      return res.status(409).json({ error: "Tu as déjà une demande en attente pour cela." });
    }

    const result = await db.run(
      `INSERT INTO payments (user_id, type, listing_id, amount, reference, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
      [req.user.id, type, listingId, amount, reference, Date.now()]
    );
    res.status(201).json({ id: Number(result.lastInsertRowid), amount, status: "pending" });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Erreur serveur, réessaie dans un instant." });
  }
});

paymentsRouter.get("/mine", requireAuth, async (req, res) => {
  try {
    const rows = await db.all(
      `SELECT payments.id, type, listing_id, amount, status, payments.created_at, listings.title AS listing_title
       FROM payments LEFT JOIN listings ON listings.id = payments.listing_id
       WHERE payments.user_id = ? ORDER BY payments.created_at DESC LIMIT 20`,
      [req.user.id]
    );
    res.json(rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Erreur serveur, réessaie dans un instant." });
  }
});

// ---------- Admin : validation des paiements (clé secrète) ----------
const adminRouter = express.Router();

function requireAdmin(req, res, next) {
  if (!config.ADMIN_KEY) {
    return res.status(503).json({ error: "Espace admin désactivé : définis ADMIN_KEY sur Render." });
  }
  const given = Buffer.from(String(req.headers["x-admin-key"] || ""));
  const expected = Buffer.from(config.ADMIN_KEY);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    return res.status(401).json({ error: "Clé admin incorrecte." });
  }
  next();
}

// Génère un code à usage unique (valable 1 h) pour un vendeur qui a oublié son mot de passe
adminRouter.post("/reset-code", requireAdmin, async (req, res) => {
  try {
    const user = await db.get("SELECT id, name, whatsapp FROM users WHERE whatsapp IN (?, ?)", [
      normalizePhone(req.body.whatsapp),
      rawDigits(req.body.whatsapp),
    ]);
    if (!user) return res.status(404).json({ error: "Aucun compte avec ce numéro." });

    const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
    await db.run(
      `INSERT INTO password_resets (user_id, code_hash, expires_at, attempts) VALUES (?, ?, ?, 0)
       ON CONFLICT(user_id) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0`,
      [user.id, hashCode(code), Date.now() + 60 * 60 * 1000]
    );
    res.json({ code, name: user.name, whatsapp: user.whatsapp });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Erreur serveur, réessaie dans un instant." });
  }
});

adminRouter.get("/payments", requireAdmin, async (req, res) => {
  try {
    const status = ["pending", "approved", "rejected"].includes(req.query.status) ? req.query.status : "pending";
    const rows = await db.all(
      `SELECT payments.id, payments.type, payments.amount, payments.reference, payments.status,
              payments.created_at, users.name AS user_name, users.whatsapp AS user_whatsapp,
              listings.title AS listing_title
       FROM payments
       JOIN users ON users.id = payments.user_id
       LEFT JOIN listings ON listings.id = payments.listing_id
       WHERE payments.status = ? ORDER BY payments.created_at DESC LIMIT 100`,
      [status]
    );
    const stats = await db.get(
      `SELECT COALESCE(SUM(amount), 0) AS revenue, COUNT(*) AS n FROM payments WHERE status = 'approved'`
    );
    const users = await db.get("SELECT COUNT(*) AS n FROM users");
    const listings = await db.get("SELECT COUNT(*) AS n FROM listings");
    res.json({
      payments: rows,
      stats: {
        revenue: Number(stats.revenue),
        approved: Number(stats.n),
        users: Number(users.n),
        listings: Number(listings.n),
      },
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Erreur serveur, réessaie dans un instant." });
  }
});

adminRouter.post("/payments/:id/:action", requireAdmin, async (req, res) => {
  try {
    const { action } = req.params;
    if (!["approve", "reject"].includes(action)) return res.status(400).json({ error: "Action invalide." });

    const p = await db.get("SELECT * FROM payments WHERE id = ?", [req.params.id]);
    if (!p) return res.status(404).json({ error: "Demande introuvable." });
    if (p.status !== "pending") return res.status(409).json({ error: "Demande déjà traitée." });

    const now = Date.now();
    if (action === "reject") {
      await db.run("UPDATE payments SET status = 'rejected', decided_at = ? WHERE id = ?", [now, p.id]);
      return res.json({ success: true });
    }

    if (p.type === "pro") {
      const u = await db.get("SELECT pro_until FROM users WHERE id = ?", [p.user_id]);
      const start = Math.max(now, Number(u.pro_until) || 0);
      await db.run("UPDATE users SET pro_until = ? WHERE id = ?", [start + config.PRO_DAYS * DAY, p.user_id]);
    } else {
      const l = await db.get("SELECT featured_until FROM listings WHERE id = ?", [p.listing_id]);
      if (l) {
        const start = Math.max(now, Number(l.featured_until) || 0);
        await db.run("UPDATE listings SET featured_until = ? WHERE id = ?", [start + config.BOOST_DAYS * DAY, p.listing_id]);
      }
    }
    await db.run("UPDATE payments SET status = 'approved', decided_at = ? WHERE id = ?", [now, p.id]);
    res.json({ success: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Erreur serveur, réessaie dans un instant." });
  }
});

module.exports = { configRouter, paymentsRouter, adminRouter };
