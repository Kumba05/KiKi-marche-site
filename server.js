require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const db = require("./db");
const { router: authRouter } = require("./routes/auth");
const listingsRouter = require("./routes/listings");
const { configRouter, paymentsRouter, adminRouter } = require("./routes/payments");

const app = express();
const PORT = process.env.PORT || 3000;

// Render place le site derrière un proxy : nécessaire pour voir la vraie adresse IP
app.set("trust proxy", 1);
// En-têtes de sécurité (la politique CSP est désactivée car le site utilise des scripts intégrés)
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(cors());
// Limite relevée pour accepter les photos envoyées en base64 depuis le
// formulaire de dépôt d'annonce (le frontend les redimensionne avant envoi).
app.use(express.json({ limit: "6mb" }));

// Limites contre les tentatives répétées (devinettes de mot de passe, de code ou de clé admin)
const tooMany = { error: "Trop de tentatives. Réessaie dans quelques minutes." };
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: tooMany });
const adminLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15, skipSuccessfulRequests: true, standardHeaders: true, legacyHeaders: false, message: tooMany });
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/signup", authLimiter);
app.use("/api/auth/reset", authLimiter);
app.use("/api/admin", adminLimiter);

app.use("/api/auth", authRouter);
app.use("/api/listings", listingsRouter);
app.use("/api/config", configRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/admin", adminRouter);

app.use(express.static(path.join(__dirname, "public")));
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

db.init()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Kiki Marché lancé sur http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Impossible d'initialiser la base de données :", err);
    process.exit(1);
  });
