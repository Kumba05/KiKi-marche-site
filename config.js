// Réglages de monétisation. Tout peut être changé depuis les variables
// d'environnement de Render, sans toucher au code (voir README.md).

function num(value, fallback) {
  if (value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
}

module.exports = {
  // Nombre d'annonces qu'un vendeur gratuit peut publier
  FREE_LISTING_LIMIT: num(process.env.FREE_LISTING_LIMIT, 5),

  // Abonnement « Boutique Pro »
  PRO_PRICE: num(process.env.PRO_PRICE, 3000), // FCFA
  PRO_DAYS: num(process.env.PRO_DAYS, 30),

  // Annonce « À la une »
  BOOST_PRICE: num(process.env.BOOST_PRICE, 1000), // FCFA
  BOOST_PRO_PRICE: num(process.env.BOOST_PRO_PRICE, 500), // tarif réduit pour les Pro
  BOOST_DAYS: num(process.env.BOOST_DAYS, 7),

  // Paiement manuel (Wave / Orange Money) : texte affiché aux clients
  PAYMENT_INFO: (process.env.PAYMENT_INFO || "").trim(),

  // Numéro WhatsApp de contact (chiffres uniquement, avec l'indicatif 221)
  ADMIN_WHATSAPP: (process.env.ADMIN_WHATSAPP || "").replace(/\D/g, ""),

  // Clé secrète pour ouvrir l'espace admin (validation des paiements)
  ADMIN_KEY: process.env.ADMIN_KEY || "",
};
