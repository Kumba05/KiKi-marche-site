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

function cardHTML(listing) {
  return `
    <button class="card" data-id="${listing.id}">
      <div class="card-visual" style="background: linear-gradient(135deg, ${listing.color}22, ${listing.color}55)">
        ${listing.photo ? `<img class="listing-photo" src="${listing.photo}" alt="${escapeHTML(listing.title)}">` : `<div class="dot" style="background:${listing.color}"></div>`}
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

  modalRoot.innerHTML = `
    <div class="overlay" id="overlay">
      <div class="sheet" onclick="event.stopPropagation()">
        <div class="sheet-visual" style="background: linear-gradient(135deg, ${listing.color}33, ${listing.color}66)">
          ${(listing.photos_json ? JSON.parse(listing.photos_json) : (listing.photo ? [listing.photo] : [])).length ? `<div class="detail-gallery">${(listing.photos_json ? JSON.parse(listing.photos_json) : [listing.photo]).map((src,i)=>`<img class="listing-photo detail-photo" src="${src}" alt="Photo ${i+1} de ${escapeHTML(listing.title)}">`).join("")}</div>` : `<div class="dot" style="background:${listing.color}"></div>`}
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

          <label>Photos de l'article (jusqu'à 5)</label>
          <div class="photo-actions"><label class="photo-btn" for="f-camera">📷 Prendre une photo</label><label class="photo-btn" for="f-gallery">🖼️ Choisir une photo</label></div>
          <input id="f-camera" type="file" accept="image/*" capture="environment" hidden />
          <input id="f-gallery" type="file" accept="image/*" multiple hidden />
          <div id="photo-preview" class="photo-preview" hidden></div>

          <label>Description</label>
          <textarea id="f-description" rows="3" placeholder="État, détails, raison de la vente..."></textarea>

          <label>Couleur du visuel</label>
          <div class="color-swatches" id="color-swatches">
            ${COLORS.map(
              (c, i) => `<button type="button" class="swatch${i === 0 ? " selected" : ""}" data-color="${c}" style="background:${c}"></button>`
            ).join("")}
          </div>

          <p class="error-text" id="form-error" hidden></p>
          <button type="submit" class="btn-block btn-dark">Publier l'annonce</button>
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

  let photoData = [];
  const cameraInput = el("f-camera"), galleryInput = el("f-gallery"), preview = el("photo-preview");
  async function selectPhotos(files) {
    if (!files || !files.length) return;
    for (const file of files) {
      if (!file.type.startsWith("image/")) { alert("Choisis uniquement des images."); continue; }
      if (file.size > 2 * 1024 * 1024) { alert("Chaque photo doit faire moins de 2 Mo."); continue; }
      if (photoData.length >= 5) { alert("Tu peux ajouter au maximum 5 photos."); break; }
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(file);
      });
      photoData.push(data);
    }
    renderPreview();
    cameraInput.value = galleryInput.value = "";
  }
  function renderPreview() {
    preview.innerHTML = photoData.map((src,i)=>`<div class="photo-thumb"><img src="${src}" alt="Aperçu ${i+1}"><button type="button" class="photo-remove" data-remove="${i}">×</button></div>`).join("");
    preview.hidden = photoData.length === 0;
    preview.querySelectorAll("[data-remove]").forEach(btn => btn.onclick = () => { photoData.splice(Number(btn.dataset.remove),1); renderPreview(); });
  }
  cameraInput.onchange = () => selectPhotos(cameraInput.files);
  galleryInput.onchange = () => selectPhotos(galleryInput.files);

  el("listing-form").onsubmit = async (e) => {
    e.preventDefault();
    const title = el("f-title").value.trim();
    const price = el("f-price").value.trim();
    const category = el("f-category").value;
    const description = el("f-description").value.trim();
    const errorEl = el("form-error");

    if (!title || !price) {
      errorEl.textContent = "Merci de remplir le titre et le prix.";
      errorEl.hidden = false;
      return;
    }

    try {
      await api("/listings", {
        method: "POST",
        body: JSON.stringify({ title, price, category, description, color: selectedColor, photos: photoData }),
      });
      closeModal();
      loadListings();
    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.hidden = false;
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

// Présentation des offres de visibilité (les paiements réels nécessitent une intégration).
function openPlansModal() {
  modalRoot.innerHTML = `
    <div class="overlay" id="overlay"><div class="sheet" onclick="event.stopPropagation()">
      <div class="modal-header"><h2>Les offres Kiki Marché ✨</h2><button class="close-btn" id="close-plans" style="position:static">✕</button></div>
      <div class="sheet-body"><p class="desc">Choisissez une formule pour vendre plus, gagner en visibilité et développer votre boutique.</p>
        <div class="plan-card"><h3>🌱 Gratuit</h3><div class="plan-price">0 FCFA / mois</div><p>Publiez des annonces, ajoutez jusqu'à 5 photos par annonce, contactez les acheteurs et gérez vos annonces.</p><button class="btn-block btn-outline plan-interest" data-plan="Gratuit">Choisir la formule gratuite</button></div>
        <div class="plan-card"><h3>🚀 Boost à la carte</h3><div class="plan-price">500 FCFA / 3 jours</div><p>Annonce mise en avant, badge Boost et meilleure visibilité. Idéal pour vendre rapidement.</p><button class="btn-block btn-outline plan-interest" data-plan="Boost 500 FCFA / 3 jours">Demander un boost</button></div>
        <div class="plan-card featured"><h3>🌟 Kiki Plus</h3><div class="plan-price">2 500 FCFA / mois</div><p>Badge Plus, jusqu'à 5 boosts par mois, vitrine vendeur, statistiques de vues et accès aux promotions.</p><button class="btn-block btn-dark plan-interest" data-plan="Kiki Plus 2 500 FCFA / mois">Choisir Kiki Plus</button></div>
        <div class="plan-card"><h3>🏪 Boutique Pro</h3><div class="plan-price">5 000 FCFA / mois</div><p>Vitrine personnalisée, annonces en volume, badge Pro, 10 boosts mensuels, statistiques et outils promotionnels.</p><button class="btn-block btn-outline plan-interest" data-plan="Boutique Pro 5 000 FCFA / mois">Choisir Boutique Pro</button></div>
        <div class="plan-card"><h3>📣 Publicité partenaire</h3><div class="plan-price">Tarif sur devis</div><p>Espaces publicitaires pour commerçants, marques et partenaires locaux.</p><button class="btn-block btn-outline plan-interest" data-plan="Publicité partenaire">Demander les tarifs</button></div>
        <div class="plan-card"><h3>🎁 Parrainage</h3><div class="plan-price">Récompenses à définir</div><p>Invitez des amis et commerçants. Des récompenses pourront être proposées lorsque le programme sera activé.</p></div>
        <p class="desc"><strong>À savoir :</strong> ces tarifs sont des propositions. Les boutons de choix enregistrent uniquement votre intérêt et n'effectuent aucun paiement. Le paiement Mobile Money et l'activation automatique des avantages doivent encore être intégrés.</p>
        <button class="btn-block btn-dark" id="plans-close-bottom">Fermer</button>
      </div></div></div>`;
  el("overlay").onclick = closeModal;
  el("close-plans").onclick = closeModal;
  el("plans-close-bottom").onclick = closeModal;
  modalRoot.querySelectorAll(".plan-interest").forEach(btn => btn.onclick = () => {
    const plan = btn.dataset.plan;
    const info = modalRoot.querySelector(".desc:last-of-type");
    info.innerHTML = `<strong>Votre choix : ${escapeHTML(plan)}.</strong> La demande n'est pas envoyée automatiquement. Contactez l'administrateur de Kiki Marché pour confirmer cette formule et les modalités de paiement.`;
    btn.textContent = "Choix affiché";
  });
}

el("banner-deposit").onclick = openNewListingModal;
el("plans-btn").onclick = openPlansModal;
