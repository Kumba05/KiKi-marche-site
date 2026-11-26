require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");

const { router: authRouter } = require("./routes/auth");
const listingsRouter = require("./routes/listings");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: "16mb" }));
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

app.use("/api/auth", authRouter);
app.use("/api/listings", listingsRouter);

app.use(express.static(path.join(__dirname, "public")));
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`Kiki Marché lancé sur http://localhost:${PORT}`);
});
