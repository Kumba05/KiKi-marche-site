require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");

const db = require("./db");
const { router: authRouter } = require("./routes/auth");
const listingsRouter = require("./routes/listings");
const { configRouter, paymentsRouter, adminRouter } = require("./routes/payments");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
// Limite relevée pour accepter les photos envoyées en base64 depuis le
// formulaire de dépôt d'annonce (le frontend les redimensionne avant envoi).
app.use(express.json({ limit: "6mb" }));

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
