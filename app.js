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

const COLORS = ["#8C3D4E", "#C9982E", "#5C6E5A", "#3D4E8C"];
const MAX_PHOTO_DIMENSION = 900; // px, après redimensionnement
const PHOTO_JPEG_QUALITY = 0.72;

let state = {
  listings: [],
  category: "tous",
  query: "",
  onlyMine: false,
  token: localStorage.getItem("kiki-token") || null,
  user: JSON.parse(localStorage.getItem("kiki-user") || "null"),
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
  if (!res.ok) throw new Error(data.error || "Une erreur est survenue.");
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
    btn.textContent = `${state.user.name} · déconnexion`;
    btn.onclick = logout;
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

function cardHTML(listing) {
  const bg = listing.photo
    ? "#eee"
    : `linear-gradient(135deg, ${listing.color}22, ${listing.color}55)`;
  return `
    <button class="card" data-id="${listing.id}">
      <div class="card-visual" style="background: ${bg}">
        ${visualHTML(listing)}
        <div class="seal" style="background: radial-gradient(circle at 35% 30%, #C9982E, #8a6a1f)">
          <span class="amount">${fcfa(listing.price).replace(" FCFA", "")}</span>
          <span class="fcfa">FCFA</span>
        </div>
      </div>
      <div class="card-body">
        <span class="badge">${CATEGORIES.find((c) => c.id === listing.category)?.label || ""}</span>
        <h3 class="card-title">${escapeHTML(listing.title)}</h3>
        <p class="card-meta">${escapeHTML(listing.seller_name)} · ${timeAgo(listing.created_at)}</p>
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

function renderGrid() {
  const grid = el("grid");
  const empty = el("empty-state");
  if (state.listings.length === 0) {
    grid.innerHTML = "";
    empty.hidden = false;
    empty.textContent = state.onlyMine ? "Tu n'as encore rien publié." : "Aucune annonce ici pour l'instant.";
  } else {
    empty.hidden = true;
    grid.innerHTML = state.listings.map(cardHTML).join("");
    grid.querySelectorAll(".card").forEach((card) => {
      card.onclick = () => openDetail(Number(card.dataset.id));
    });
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
          <div class="seal" style="background: radial-gradient(circle at 35% 30%, #C9982E, #8a6a1f)">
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
            <span>Vendu par ${escapeHTML(listing.seller_name)}</span>
            <span>${timeAgo(listing.created_at)}</span>
          </div>
          ${
            isOwner
              ? `<button class="btn-block btn-outline" id="delete-listing">Supprimer mon annonce</button>`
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
    } catch (err) {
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

            <p class="error-text" id="account-error" hidden></p>
            <button type="submit" class="btn-block btn-gold" style="color:#241c08">
              ${mode === "login" ? "Se connecter" : "Créer mon compte"}
            </button>
          </div>
        </form>
      </div>
    `;

    el("overlay").onclick = closeModal;
    el("close-account").onclick = closeModal;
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
      } catch (err) {
        errorEl.textContent = err.message;
        errorEl.hidden = false;
      }
    };
  }

  render();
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

renderCategories();
renderAccountArea();
loadListings();

el("deposit-btn").onclick = openNewListingModal;

let searchTimeout;
el("search-input").addEventListener("input", (e) => {
  clearTimeout(searchTimeout);
  state.query = e.target.value;
  searchTimeout = setTimeout(loadListings, 300);
});
