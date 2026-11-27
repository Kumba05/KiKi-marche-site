const CATEGORIES = [
  { id: "tous", label: "Tout" },
  { id: "parfums", label: "Parfums" },
  { id: "montres", label: "Montres" },
  { id: "accessoires", label: "Accessoires" },
  { id: "vetements", label: "Vêtements" },
  { id: "chaussures", label: "Chaussures" },
  { id: "beaute", label: "Beauté" },
  { id: "maison", label: "Maison" },
  { id: "autres", label: "Autres" },
];

const COLORS = ["#E0607E", "#E9AE3A", "#6DB89A", "#7B8CDE"];
const MAX_PHOTO_DIMENSION = 900; // px, après redimensionnement
const PHOTO_JPEG_QUALITY = 0.72;

let state = {
  listings: [],
  category: "tous",
  query: "",
  onlyMine: false,
  token: localStorage.getItem("kiki-token") || null,
  user: JSON.parse(localStorage.getItem("kiki-user") || "null"),
  config: { free_limit: 5, pro_price: 3000, pro_days: 30, boost_price: 1000, boost_pro_price: 500, boost_days: 7, payment_info: "", admin_whatsapp: "" },
};

const el = (id) => document.getElementById(id);
const modalRoot = el("modal-root");

function fcfa(n) {
  return new Intl.NumberFormat("fr-FR").format(n) + " FCFA";
}

function timeAgo(ts) {
  const hours = Math.floor((Date.now() - ts) / 3600000);
  if (hours < 1) return "à l'instant";
  if (hours < 24) return `il y a ${hours} h`;
  return `il y a ${Math.floor(hours / 24)} j`;
}

async function api(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(`/api${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || "Une erreur est survenue.");
    err.code = data.code;
    throw err;
  }
  return data;
}

// Lit un fichier image choisi par l'utilisateur, le redimensionne sur un
// <canvas> (pour limiter le poids envoyé au serveur) et renvoie une
// chaîne base64 (data URL) prête à être stockée.
function resizeImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Lecture du fichier impossible."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Image invalide."));
      img.onload = () => {
        let { width, height } = img;
        if (width > height && width > MAX_PHOTO_DIMENSION) {
          height = Math.round((height * MAX_PHOTO_DIMENSION) / width);
          width = MAX_PHOTO_DIMENSION;
        } else if (height > MAX_PHOTO_DIMENSION) {
          width = Math.round((width * MAX_PHOTO_DIMENSION) / height);
          height = MAX_PHOTO_DIMENSION;
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", PHOTO_JPEG_QUALITY));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function renderCategories() {
  const container = el("categories");
  container.innerHTML = "";
  CATEGORIES.forEach((c) => {
    const btn = document.createElement("button");
    btn.className = "cat-btn" + (state.category === c.id ? " active" : "");
    btn.textContent = c.label;
    btn.onclick = () => {
      state.category = c.id;
      loadListings();
      renderCategories();
    };
    container.appendChild(btn);
  });
}

function renderAccountArea() {
  const btn = el("account-btn");
  if (state.user) {
    btn.textContent = `${state.user.name}${state.user.is_pro ? " ✓" : ""}`;
    btn.onclick = openDashboard;
  } else {
    btn.textContent = "Se connecter";
    btn.onclick = () => openAccountModal();
  }

  const mineToggle = el("mine-toggle");
  if (state.user) {
    mineToggle.hidden = false;
    mineToggle.className = "mine-toggle" + (state.onlyMine ? " active" : "");
    mineToggle.textContent = state.onlyMine ? "← Voir toutes les annonces" : "Voir seulement mes annonces";
    mineToggle.onclick = () => {
      state.onlyMine = !state.onlyMine;
      loadListings();
      renderAccountArea();
    };
  } else {
    mineToggle.hidden = true;
  }
}

function visualHTML(listing) {
  if (listing.photo) {
    return `<img src="${listing.photo}" alt="${escapeHTML(listing.title)}" />`;
  }
  return `<div class="dot" style="background:${listing.color}"></div>`;
}

function proTag(listing) {
  return listing.seller_is_pro ? `<span class="pro-tag">Pro ✓</span>` : "";
}

function cardHTML(listing) {
  const bg = listing.photo
    ? "#f5ebe6"
    : `linear-gradient(135deg, ${listing.color}33, ${listing.color}77)`;
  return `
    <button class="card${listing.is_featured ? " is-featured" : ""}" data-id="${listing.id}">
      <div class="card-visual" style="background: ${bg}">
        ${visualHTML(listing)}
        ${listing.is_featured ? `<span class="flag-featured">★ À la une</span>` : ""}
        <div class="seal">
          <span class="amount">${fcfa(listing.price).replace(" FCFA", "")}</span>
          <span class="fcfa">FCFA</span>
        </div>
      </div>
      <div class="card-body">
        <span class="badge">${CATEGORIES.find((c) => c.id === listing.category)?.label || ""}</span>
        <h3 class="card-title">${escapeHTML(listing.title)}</h3>
        <p class="card-meta">${escapeHTML(listing.seller_name)}${proTag(listing)} · ${timeAgo(listing.created_at)}</p>
      </div>
    </button>
  `;
}

function escapeHTML(str = "") {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

async function loadListings() {
  const params = new URLSearchParams();
  if (state.category !== "tous") params.set("category", state.category);
  if (state.query) params.set("q", state.query);

  try {
    let data = await api(`/listings?${params.toString()}`);
    if (state.onlyMine && state.user) {
      data = data.filter((l) => l.seller_id === state.user.id);
    }
    state.listings = data;
    renderGrid();
  } catch (e) {
    console.error(e);
  }
}

function bindCards(container) {
  container.querySelectorAll(".card").forEach((card) => {
    card.onclick = () => openDetail(Number(card.dataset.id));
  });
}

function renderGrid() {
  const grid = el("grid");
  const empty = el("empty-state");
  const featuredSection = el("featured-section");
  const featured = state.listings.filter((l) => l.is_featured);
  const others = state.listings.filter((l) => !l.is_featured);

  featuredSection.hidden = featured.length === 0;
  el("featured-grid").innerHTML = featured.map(cardHTML).join("");
  bindCards(el("featured-grid"));

  if (state.listings.length === 0) {
    grid.innerHTML = "";
    empty.hidden = false;
    empty.textContent = state.onlyMine ? "Tu n'as encore rien publié." : "Aucune annonce ici pour l'instant.";
  } else {
    empty.hidden = true;
    grid.innerHTML = others.map(cardHTML).join("");
    bindCards(grid);
  }
}

function closeModal() {
  modalRoot.innerHTML = "";
}

function openDetail(id) {
  const listing = state.listings.find((l) => l.id === id);
  if (!listing) return;

  const isOwner = state.user && state.user.id === listing.seller_id;
  const waLink = `https://wa.me/${listing.seller_whatsapp}?text=${encodeURIComponent(
    `Bonjour, votre annonce "${listing.title}" sur Kiki Marché m'intéresse.`
  )}`;
  const bg = listing.photo
    ? "#eee"
    : `linear-gradient(135deg, ${listing.color}33, ${listing.color}66)`;

  modalRoot.innerHTML = `
    <div class="overlay" id="overlay">
      <div class="sheet" onclick="event.stopPropagation()">
        <div class="sheet-visual" style="background: ${bg}">
          ${visualHTML(listing)}
          <div class="seal">
            <span class="amount">${fcfa(listing.price).replace(" FCFA", "")}</span>
            <span class="fcfa">FCFA</span>
          </div>
          <button class="close-btn" id="close-detail">✕</button>
        </div>
        <div class="sheet-body">
          <span class="badge">${CATEGORIES.find((c) => c.id === listing.category)?.label || ""}</span>
          <h2>${escapeHTML(listing.title)}</h2>
          <p class="price-line">${fcfa(listing.price)}</p>
          <p class="desc">${escapeHTML(listing.description || "")}</p>
          <div class="meta-row">
            <span>Vendu par ${escapeHTML(listing.seller_name)}${proTag(listing)}</span>
            <span>${timeAgo(listing.created_at)}</span>
          </div>
          ${
            isOwner
              ? `${listing.is_featured ? "" : `<button class="btn-block btn-gold" id="boost-listing">★ Mettre à la une</button>`}<button class="btn-block btn-outline" id="delete-listing">Supprimer mon annonce</button>`
              : `<a class="btn-block btn-primary" href="${waLink}" target="_blank" rel="noopener noreferrer">Contacter sur WhatsApp</a>`
          }
        </div>
      </div>
    </div>
  `;
  el("overlay").onclick = closeModal;
  el("close-detail").onclick = closeModal;
  if (isOwner) {
    el("delete-listing").onclick = () => deleteListing(listing.id);
    const boostBtn = el("boost-listing");
    if (boostBtn) boostBtn.onclick = () => openPaymentModal({ type: "boost", listing });
  }
}

async function deleteListing(id) {
  try {
    await api(`/listings/${id}`, { method: "DELETE" });
    closeModal();
    loadListings();
  } catch (e) {
    alert(e.message);
  }
}

function openNewListingModal() {
  if (!state.user) {
    openAccountModal();
    return;
  }

  let selectedColor = COLORS[0];
  let photoDataUrl = null;

  modalRoot.innerHTML = `
    <div class="overlay" id="overlay">
      <form class="sheet" id="listing-form" onclick="event.stopPropagation()">
        <div class="modal-header">
          <h2>Déposer une annonce</h2>
          <button type="button" class="close-btn" id="close-form" style="position:static">✕</button>
        </div>
        <div class="sheet-body">
          <label>Titre de l'article *</label>
          <input id="f-title" placeholder="Ex: Montre femme dorée" />

          <div class="form-row">
            <div>
              <label>Prix (FCFA) *</label>
              <input id="f-price" inputmode="numeric" placeholder="15000" />
            </div>
            <div>
              <label>Catégorie</label>
              <select id="f-category">
                ${CATEGORIES.filter((c) => c.id !== "tous")
                  .map((c) => `<option value="${c.id}">${c.label}</option>`)
                  .join("")}
              </select>
            </div>
          </div>

          <label>Description</label>
          <textarea id="f-description" rows="3" placeholder="État, détails, raison de la vente..."></textarea>

          <label>Photo de l'article</label>
          <div class="photo-upload">
            <div class="photo-upload-zone">
              <img class="photo-preview" id="photo-preview" alt="Aperçu" />
              <span class="photo-upload-text" id="photo-upload-text">Prends une photo ou choisis-en une sur ton appareil (facultatif)</span>
              <button type="button" class="photo-remove" id="photo-remove">Retirer</button>
            </div>
            <input type="file" id="f-photo" accept="image/*" capture="environment" style="margin-top:8px;" />
          </div>

          <label>Couleur du visuel (si pas de photo)</label>
          <div class="color-swatches" id="color-swatches">
            ${COLORS.map(
              (c, i) => `<button type="button" class="swatch${i === 0 ? " selected" : ""}" data-color="${c}" style="background:${c}"></button>`
            ).join("")}
          </div>

          <p class="error-text" id="form-error" hidden></p>
          <button type="submit" class="btn-block btn-dark" id="submit-listing">Publier l'annonce</button>
        </div>
      </form>
    </div>
  `;

  el("overlay").onclick = closeModal;
  el("close-form").onclick = closeModal;

  el("color-swatches").querySelectorAll(".swatch").forEach((sw) => {
    sw.onclick = () => {
      selectedColor = sw.dataset.color;
      el("color-swatches").querySelectorAll(".swatch").forEach((s) => s.classList.remove("selected"));
      sw.classList.add("selected");
    };
  });

  const photoInput = el("f-photo");
  const photoPreview = el("photo-preview");
  const photoText = el("photo-upload-text");
  const photoRemoveBtn = el("photo-remove");

  photoInput.onchange = async () => {
    const file = photoInput.files[0];
    if (!file) return;
    photoText.textContent = "Traitement de la photo...";
    try {
      photoDataUrl = await resizeImageFile(file);
      photoPreview.src = photoDataUrl;
      photoPreview.classList.add("visible");
      photoRemoveBtn.classList.add("visible");
      photoText.textContent = "Photo ajoutée ✓";
    } catch (err) {
      photoText.textContent = "Impossible de lire cette image, réessaie.";
      photoDataUrl = null;
    }
  };

  photoRemoveBtn.onclick = () => {
    photoDataUrl = null;
    photoInput.value = "";
    photoPreview.classList.remove("visible");
    photoRemoveBtn.classList.remove("visible");
    photoText.textContent = "Prends une photo ou choisis-en une sur ton appareil (facultatif)";
  };

  el("listing-form").onsubmit = async (e) => {
    e.preventDefault();
    const title = el("f-title").value.trim();
    const price = el("f-price").value.trim();
    const category = el("f-category").value;
    const description = el("f-description").value.trim();
    const errorEl = el("form-error");
    const submitBtn = el("submit-listing");

    if (!title || !price) {
      errorEl.textContent = "Merci de remplir le titre et le prix.";
      errorEl.hidden = false;
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "Publication...";

    try {
      await api("/listings", {
        method: "POST",
        body: JSON.stringify({
          title,
          price,
          category,
          description,
          color: selectedColor,
          photo: photoDataUrl,
        }),
      });
      closeModal();
      loadListings();
      refreshMe();
    } catch (err) {
      if (err.code === "limit") {
        openPaymentModal({ type: "pro", limitMessage: err.message });
        return;
      }
      errorEl.textContent = err.message;
      errorEl.hidden = false;
      submitBtn.disabled = false;
      submitBtn.textContent = "Publier l'annonce";
    }
  };
}

function openAccountModal() {
  let mode = "login";

  function render() {
    modalRoot.innerHTML = `
      <div class="overlay" id="overlay">
        <form class="sheet" id="account-form" onclick="event.stopPropagation()">
          <div class="modal-header">
            <h2>${mode === "login" ? "Se connecter" : "Créer un compte vendeur"}</h2>
            <button type="button" class="close-btn" id="close-account" style="position:static">✕</button>
          </div>
          <div class="sheet-body">
            <div class="tabs">
              <button type="button" class="tab-btn${mode === "login" ? " active" : ""}" id="tab-login">Connexion</button>
              <button type="button" class="tab-btn${mode === "signup" ? " active" : ""}" id="tab-signup">Créer un compte</button>
            </div>

            ${mode === "signup" ? `<label>Nom / nom de boutique *</label><input id="a-name" placeholder="Ex: Kiki Collection" />` : ""}

            <label>Numéro WhatsApp *</label>
            <input id="a-whatsapp" inputmode="numeric" placeholder="221771234567" />

            <label>Mot de passe *</label>
            <input id="a-password" type="password" placeholder="6 caractères minimum" />

            ${mode === "login" ? `<button type="button" class="link-btn" id="forgot-btn">Mot de passe oublié ?</button>` : ""}
            <p class="error-text" id="account-error" hidden></p>
            <button type="submit" class="btn-block btn-dark">
              ${mode === "login" ? "Se connecter" : "Créer mon compte"}
            </button>
          </div>
        </form>
      </div>
    `;

    el("overlay").onclick = closeModal;
    el("close-account").onclick = closeModal;
    if (mode === "login") el("forgot-btn").onclick = openResetModal;
    el("tab-login").onclick = () => { mode = "login"; render(); };
    el("tab-signup").onclick = () => { mode = "signup"; render(); };

    el("account-form").onsubmit = async (e) => {
      e.preventDefault();
      const whatsapp = el("a-whatsapp").value.trim();
      const password = el("a-password").value;
      const name = mode === "signup" ? el("a-name").value.trim() : undefined;
      const errorEl = el("account-error");

      try {
        const data = await api(`/auth/${mode}`, {
          method: "POST",
          body: JSON.stringify(mode === "signup" ? { name, whatsapp, password } : { whatsapp, password }),
        });
        state.token = data.token;
        state.user = data.user;
        localStorage.setItem("kiki-token", data.token);
        localStorage.setItem("kiki-user", JSON.stringify(data.user));
        closeModal();
        renderAccountArea();
        loadListings();
        refreshMe();
      } catch (err) {
        errorEl.textContent = err.message;
        errorEl.hidden = false;
      }
    };
  }

  render();
}

function openResetModal() {
  const c = state.config;
  const wa = c.admin_whatsapp
    ? `<a class="btn-block btn-primary" target="_blank" rel="noopener noreferrer" href="https://wa.me/${c.admin_whatsapp}?text=${encodeURIComponent("Bonjour, j'ai oublié mon mot de passe Kiki Marché. Pouvez-vous me donner un code ?")}">1. Demander un code sur WhatsApp</a>`
    : `<p class="desc">Contacte Kiki Marché pour recevoir un code.</p>`;
  modalRoot.innerHTML = `
    <div class="overlay" id="overlay">
      <form class="sheet" id="reset-form" onclick="event.stopPropagation()">
        <div class="modal-header"><h2>Mot de passe oublié</h2>
          <button type="button" class="close-btn" id="close-reset" style="position:static">✕</button></div>
        <div class="sheet-body">
          <p class="desc" style="margin-top:0">Écris-nous depuis le numéro WhatsApp de ton compte : tu recevras un code valable 1 heure.</p>
          ${wa}
          <label>2. Ton numéro WhatsApp</label><input id="r-whatsapp" inputmode="numeric" placeholder="221771234567" />
          <label>Code reçu</label><input id="r-code" inputmode="numeric" placeholder="6 chiffres" />
          <label>Nouveau mot de passe</label><input id="r-password" type="password" placeholder="6 caractères minimum" />
          <p class="error-text" id="reset-error" hidden></p>
          <button type="submit" class="btn-block btn-dark">Changer mon mot de passe</button>
        </div>
      </form>
    </div>`;
  el("overlay").onclick = closeModal;
  el("close-reset").onclick = closeModal;
  el("reset-form").onsubmit = async (e) => {
    e.preventDefault();
    try {
      const data = await api("/auth/reset", {
        method: "POST",
        body: JSON.stringify({ whatsapp: el("r-whatsapp").value, code: el("r-code").value, password: el("r-password").value }),
      });
      state.token = data.token;
      state.user = data.user;
      localStorage.setItem("kiki-token", data.token);
      localStorage.setItem("kiki-user", JSON.stringify(data.user));
      closeModal();
      renderAccountArea();
      loadListings();
      refreshMe();
    } catch (err) {
      el("reset-error").textContent = err.message;
      el("reset-error").hidden = false;
    }
  };
}

function logout() {
  state.token = null;
  state.user = null;
  state.onlyMine = false;
  localStorage.removeItem("kiki-token");
  localStorage.removeItem("kiki-user");
  renderAccountArea();
  loadListings();
}


// ---------- Monétisation ----------
const fmtDate = (ts) => new Date(ts).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });

async function loadConfig() {
  try {
    state.config = await api("/config");
    const c = state.config;
    el("free-limit").textContent = c.free_limit;
    el("pro-price").textContent = new Intl.NumberFormat("fr-FR").format(c.pro_price);
    el("boost-price").textContent = new Intl.NumberFormat("fr-FR").format(c.boost_price);
    el("boost-pro-price").textContent = new Intl.NumberFormat("fr-FR").format(c.boost_pro_price);
    el("boost-days").textContent = c.boost_days;
  } catch (e) {
    console.error(e);
  }
}

// Met à jour les infos du compte (abonnement Pro, etc.)
async function refreshMe() {
  if (!state.token) return null;
  try {
    const me = await api("/auth/me");
    state.user = { ...state.user, ...me };
    localStorage.setItem("kiki-user", JSON.stringify(state.user));
    renderAccountArea();
    return me;
  } catch (e) {
    if (/Session invalide|Connexion requise/.test(e.message)) logout();
    return null;
  }
}

function paymentInstructions() {
  const c = state.config;
  const info = c.payment_info
    ? escapeHTML(c.payment_info)
    : "Contacte-nous sur WhatsApp pour recevoir les coordonnées de paiement (Wave / Orange Money).";
  const wa = c.admin_whatsapp
    ? `<a href="https://wa.me/${c.admin_whatsapp}" target="_blank" rel="noopener noreferrer">Écrire sur WhatsApp</a>`
    : "";
  return `<div class="pay-box"><b>Comment payer</b><br>${info}<br>${wa}</div>`;
}

// type "pro" : abonnement Boutique Pro — type "boost" : annonce à la une
async function openPaymentModal({ type, listing, limitMessage }) {
  if (!state.user) return openAccountModal();
  const c = state.config;
  const me = (await refreshMe()) || state.user;
  const isBoost = type === "boost";
  const amount = isBoost ? (me.is_pro ? c.boost_pro_price : c.boost_price) : c.pro_price;
  const title = isBoost ? "Mettre à la une" : "Boutique Pro";
  const detail = isBoost
    ? `« ${escapeHTML(listing.title)} » sera en haut de la page pendant ${c.boost_days} jours.`
    : `Annonces illimitées + badge Pro ✓ pendant ${c.pro_days} jours.`;

  modalRoot.innerHTML = `
    <div class="overlay" id="overlay">
      <form class="sheet" id="pay-form" onclick="event.stopPropagation()">
        <div class="modal-header">
          <h2>${title}</h2>
          <button type="button" class="close-btn" id="close-pay" style="position:static">✕</button>
        </div>
        <div class="sheet-body">
          ${limitMessage ? `<p class="error-text" style="margin-top:0">${escapeHTML(limitMessage)}</p>` : ""}
          <p class="desc">${detail}</p>
          <div class="big-amount">${fcfa(amount)}</div>
          ${paymentInstructions()}
          <label>Référence ou numéro de la transaction</label>
          <input id="p-ref" placeholder="Ex : numéro Wave / Orange Money utilisé" />
          <p class="error-text" id="pay-error" hidden></p>
          <p class="ok-text" id="pay-ok" hidden></p>
          <button type="submit" class="btn-block btn-dark" id="pay-submit">J'ai payé, envoyer ma demande</button>
          <p class="desc" style="font-size:12.5px;margin-top:10px">Ta demande est validée à la main, en général en quelques heures.</p>
        </div>
      </form>
    </div>`;
  el("overlay").onclick = closeModal;
  el("close-pay").onclick = closeModal;
  el("pay-form").onsubmit = async (e) => {
    e.preventDefault();
    const btn = el("pay-submit");
    btn.disabled = true;
    try {
      await api("/payments", {
        method: "POST",
        body: JSON.stringify({ type, listing_id: listing ? listing.id : undefined, reference: el("p-ref").value }),
      });
      el("pay-error").hidden = true;
      el("pay-ok").textContent = "Demande envoyée ✓ Tu seras activé dès que le paiement est vérifié.";
      el("pay-ok").hidden = false;
      btn.textContent = "Envoyée";
    } catch (err) {
      el("pay-error").textContent = err.message;
      el("pay-error").hidden = false;
      btn.disabled = false;
    }
  };
}

const PAY_LABELS = { pending: "En attente", approved: "Validé", rejected: "Refusé" };

async function openDashboard() {
  const me = (await refreshMe()) || state.user;
  let mine = [];
  let payments = [];
  try {
    [mine, payments] = await Promise.all([api("/listings/mine"), api("/payments/mine")]);
  } catch (e) {
    console.error(e);
  }
  const c = state.config;
  const limit = me.free_limit || c.free_limit;
  const count = me.listing_count ?? mine.length;
  const pct = Math.min(100, Math.round((count / Math.max(1, limit)) * 100));

  const planBox = me.is_pro
    ? `<div class="plan-box is-pro"><b>Boutique Pro ✓</b><p>Annonces illimitées · actif jusqu'au ${fmtDate(me.pro_until)}</p></div>`
    : `<div class="plan-box"><b>Compte gratuit</b><p>${count} / ${limit} annonces utilisées</p><div class="meter"><i style="width:${pct}%"></i></div></div>`;

  modalRoot.innerHTML = `
    <div class="overlay" id="overlay">
      <div class="sheet" onclick="event.stopPropagation()">
        <div class="modal-header">
          <h2>Mon espace</h2>
          <button type="button" class="close-btn" id="close-dash" style="position:static">✕</button>
        </div>
        <div class="sheet-body">
          <p class="desc" style="margin-top:0">Bonjour ${escapeHTML(me.name)} 👋</p>
          ${planBox}
          <button class="btn-block btn-gold" id="dash-pro" style="margin-top:10px">${me.is_pro ? "Prolonger Boutique Pro" : "Passer en Boutique Pro"} · ${fcfa(c.pro_price)}</button>

          <h3 class="sub-title">Mes annonces</h3>
          ${
            mine.length
              ? mine
                  .map(
                    (l) => `<div class="row-item"><div>${escapeHTML(l.title)}<small>${fcfa(l.price)}${l.is_featured ? " · ★ à la une jusqu'au " + fmtDate(l.featured_until) : ""}</small></div>
                      <button class="mini-btn" data-boost="${l.id}">★ ${l.is_featured ? "Prolonger" : "Mettre à la une"}</button></div>`
                  )
                  .join("")
              : `<p class="desc">Tu n'as pas encore d'annonce.</p>`
          }

          ${
            payments.length
              ? `<h3 class="sub-title">Mes demandes</h3>` +
                payments
                  .map(
                    (p) => `<div class="row-item"><div>${p.type === "pro" ? "Boutique Pro" : "À la une : " + escapeHTML(p.listing_title || "")}<small>${fcfa(p.amount)} · ${fmtDate(p.created_at)}</small></div>
                      <span class="status ${p.status}">${PAY_LABELS[p.status] || p.status}</span></div>`
                  )
                  .join("")
              : ""
          }

          <button class="btn-block btn-outline" id="dash-logout">Se déconnecter</button>
        </div>
      </div>
    </div>`;
  el("overlay").onclick = closeModal;
  el("close-dash").onclick = closeModal;
  el("dash-pro").onclick = () => openPaymentModal({ type: "pro" });
  el("dash-logout").onclick = () => { closeModal(); logout(); };
  modalRoot.querySelectorAll("[data-boost]").forEach((b) => {
    b.onclick = () => openPaymentModal({ type: "boost", listing: mine.find((l) => l.id === Number(b.dataset.boost)) });
  });
}

// ---------- Espace admin : ouvre le site avec #admin à la fin de l'adresse ----------
async function openAdmin() {
  let key = sessionStorage.getItem("kiki-admin") || "";

  async function load() {
    try {
      const data = await fetch("/api/admin/payments", { headers: { "x-admin-key": key } });
      const body = await data.json();
      if (!data.ok) throw new Error(body.error);
      sessionStorage.setItem("kiki-admin", key);
      renderList(body);
    } catch (e) {
      sessionStorage.removeItem("kiki-admin");
      renderLogin(e.message);
    }
  }

  function renderLogin(err) {
    modalRoot.innerHTML = `
      <div class="overlay" id="overlay"><form class="sheet" id="admin-form" onclick="event.stopPropagation()">
        <div class="modal-header"><h2>Espace admin</h2><button type="button" class="close-btn" id="x" style="position:static">✕</button></div>
        <div class="sheet-body">
          <label>Clé admin</label><input id="adm-key" type="password" />
          ${err ? `<p class="error-text">${escapeHTML(err)}</p>` : ""}
          <button class="btn-block btn-dark">Entrer</button>
        </div></form></div>`;
    el("x").onclick = closeModal;
    el("admin-form").onsubmit = (e) => { e.preventDefault(); key = el("adm-key").value; load(); };
  }

  function renderList({ payments, stats }) {
    modalRoot.innerHTML = `
      <div class="overlay" id="overlay"><div class="sheet" onclick="event.stopPropagation()">
        <div class="modal-header"><h2>Paiements à valider</h2><button type="button" class="close-btn" id="x" style="position:static">✕</button></div>
        <div class="sheet-body">
          <div class="stat-grid">
            <div class="stat"><b>${fcfa(stats.revenue)}</b><span>Encaissé</span></div>
            <div class="stat"><b>${stats.approved}</b><span>Paiements validés</span></div>
            <div class="stat"><b>${stats.users}</b><span>Vendeurs</span></div>
            <div class="stat"><b>${stats.listings}</b><span>Annonces</span></div>
          </div>
          <div class="pay-box" style="margin:0 0 12px">
            <b>Mot de passe oublié d'un vendeur</b>
            <input id="rc-phone" inputmode="numeric" placeholder="Numéro WhatsApp du vendeur" style="margin-top:8px" />
            <button type="button" class="mini-btn green" id="rc-btn" style="margin-top:8px">Générer un code</button>
            <p id="rc-result" class="desc" style="margin:8px 0 0"></p>
          </div>
          ${
            payments.length
              ? payments.map((p) => `<div class="row-item"><div><b>${escapeHTML(p.user_name)}</b> · ${fcfa(p.amount)}
                  <small>${p.type === "pro" ? "Boutique Pro" : "À la une : " + escapeHTML(p.listing_title || "?")} · réf. ${escapeHTML(p.reference || "—")} · ${escapeHTML(p.user_whatsapp)}</small></div>
                  <div><button class="mini-btn green" data-act="approve" data-id="${p.id}">Valider</button> <button class="mini-btn red" data-act="reject" data-id="${p.id}">Refuser</button></div></div>`).join("")
              : `<p class="desc">Aucune demande en attente.</p>`
          }
        </div></div></div>`;
    el("x").onclick = closeModal;
    el("overlay").onclick = closeModal;
    el("rc-btn").onclick = async () => {
      const out = el("rc-result");
      const res = await fetch("/api/admin/reset-code", {
        method: "POST",
        headers: { "x-admin-key": key, "Content-Type": "application/json" },
        body: JSON.stringify({ whatsapp: el("rc-phone").value }),
      });
      const body = await res.json();
      out.innerHTML = res.ok
        ? `Code pour <b>${escapeHTML(body.name)}</b> : <b style="font-size:22px;letter-spacing:3px">${body.code}</b><br>Envoie-le-lui sur WhatsApp (valable 1 h). <a target="_blank" rel="noopener noreferrer" href="https://wa.me/${body.whatsapp}?text=${encodeURIComponent("Ton code Kiki Marché : " + body.code + " (valable 1 heure)")}">Ouvrir WhatsApp</a>`
        : escapeHTML(body.error);
    };
    modalRoot.querySelectorAll("[data-act]").forEach((b) => {
      b.onclick = async () => {
        const res = await fetch(`/api/admin/payments/${b.dataset.id}/${b.dataset.act}`, { method: "POST", headers: { "x-admin-key": key } });
        if (!res.ok) alert((await res.json()).error);
        load();
        loadListings();
      };
    });
  }

  if (key) load(); else renderLogin();
}

renderCategories();
renderAccountArea();
loadConfig();
loadListings();
refreshMe();

el("deposit-btn").onclick = openNewListingModal;
el("hero-sell").onclick = openNewListingModal;
el("hero-pro").onclick = () => el("pricing").scrollIntoView({ behavior: "smooth" });
el("plan-pro-btn").onclick = () => openPaymentModal({ type: "pro" });
el("plan-boost-btn").onclick = () => {
  if (!state.user) return openAccountModal();
  openDashboard();
};

if (location.hash === "#admin") openAdmin();
window.addEventListener("hashchange", () => { if (location.hash === "#admin") openAdmin(); });

let searchTimeout;
el("search-input").addEventListener("input", (e) => {
  clearTimeout(searchTimeout);
  state.query = e.target.value;
  searchTimeout = setTimeout(loadListings, 300);
});
