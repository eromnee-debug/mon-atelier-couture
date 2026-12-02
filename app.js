(() => {
  'use strict';

  const DB_NAME = 'MonAtelierCoutureDB';
  const DB_VERSION = 1;
  const STORE_TISSUS = 'tissus';

  let db = null;
  let allFabrics = [];
  let activeFilter = 'Tout';
  let currentView = 'view-home';
  let currentDetailId = null;

  // État temporaire du formulaire
  let formPhotos = []; // Blob[]
  let formVideo = null; // Blob | null
  let activeObjectUrls = [];

  const metrageFormatter = new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

  // ==================== INITIALISATION SÉCURISÉE ====================
  async function initApp() {
    registerServiceWorker();
    bindEvents();

    try {
      history.replaceState({ view: 'view-home' }, '');
    } catch (e) {
      // Ignore si l'historique est restreint
    }

    try {
      await ensureDatabase();
      await refreshFabrics();
    } catch (err) {
      console.error('Erreur IndexedDB:', err);
      showToast('Impossible d’ouvrir le stockage local.');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }

  function registerServiceWorker() {
    try {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js').catch((err) => {
          console.warn('Service Worker non enregistré:', err);
        });
      }
    } catch (e) {
      console.warn('Service Worker indisponible:', e);
    }
  }

  // ==================== INDEXEDDB ====================
  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) {
        reject(new Error('IndexedDB non supporté'));
        return;
      }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = (event) => {
        const database = event.target.result;
        if (!database.objectStoreNames.contains(STORE_TISSUS)) {
          database.createObjectStore(STORE_TISSUS, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function ensureDatabase() {
    if (!db) {
      db = await openDatabase();
    }
    return db;
  }

  async function dbGetAllFabrics() {
    const database = await ensureDatabase();
    return new Promise((resolve, reject) => {
      const tx = database.transaction(STORE_TISSUS, 'readonly');
      const store = tx.objectStore(STORE_TISSUS);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = req.result || [];
        items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function dbSaveFabric(fabric) {
    const database = await ensureDatabase();
    return new Promise((resolve, reject) => {
      const tx = database.transaction(STORE_TISSUS, 'readwrite');
      const store = tx.objectStore(STORE_TISSUS);
      const req = store.put(fabric);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async function dbDeleteFabric(id) {
    const database = await ensureDatabase();
    return new Promise((resolve, reject) => {
      const tx = database.transaction(STORE_TISSUS, 'readwrite');
      const store = tx.objectStore(STORE_TISSUS);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  }

  async function refreshFabrics() {
    allFabrics = await dbGetAllFabrics();
    updateHomeCount();
    if (currentView === 'view-list') {
      renderFabricList();
    }
  }

  function updateHomeCount() {
    const el = document.getElementById('home-tissu-count');
    if (!el) return;
    if (allFabrics.length === 0) {
      el.textContent = 'Gérer mon stock de tissus';
    } else if (allFabrics.length === 1) {
      el.textContent = '1 tissu enregistré';
    } else {
      el.textContent = `${allFabrics.length} tissus enregistrés`;
    }
  }

  // ==================== NAVIGATION & MÉMOIRE ====================
  function revokeActiveUrls() {
    for (const url of activeObjectUrls) {
      try {
        URL.revokeObjectURL(url);
      } catch (e) {
        // Ignore
      }
    }
    activeObjectUrls = [];
  }

  function createTrackedUrl(blob) {
    const url = URL.createObjectURL(blob);
    activeObjectUrls.push(url);
    return url;
  }

  function showView(viewId, pushHistory = true) {
    revokeActiveUrls();

    document.querySelectorAll('.view').forEach((v) => {
      v.hidden = v.id !== viewId;
      v.classList.toggle('active', v.id === viewId);
    });

    currentView = viewId;
    try {
      window.scrollTo(0, 0);
    } catch (e) {
      // Ignore
    }

    if (pushHistory) {
      try {
        history.pushState({ view: viewId, detailId: currentDetailId }, '');
      } catch (e) {
        // Ignore
      }
    }

    if (viewId === 'view-list') {
      renderFabricList();
    }
  }

  window.addEventListener('popstate', (event) => {
    const state = event.state;
    if (!state || !state.view) {
      showView('view-home', false);
      return;
    }
    if (state.view === 'view-detail' && state.detailId) {
      openDetailView(state.detailId, false);
    } else {
      showView(state.view, false);
    }
  });

  // ==================== ÉVÉNEMENTS ====================
  function onEvent(id, eventName, handler) {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener(eventName, handler);
    }
  }

  function bindEvents() {
    // Accueil : clic sur toute la carte TISSUTHÈQUE
    onEvent('btn-open-tissutheque', 'click', () => {
      showView('view-list');
    });

    document.querySelectorAll('.module-locked').forEach((btn) => {
      btn.addEventListener('click', () => {
        showToast(btn.dataset.lot || 'Bientôt disponible');
      });
    });

    // Liste
    onEvent('btn-list-home', 'click', () => {
      showView('view-home');
    });

    document.querySelectorAll('.filter-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        setActiveFilter(chip.dataset.filter);
      });
    });

    onEvent('btn-add-fabric', 'click', () => {
      openFormView(null);
    });

    // Formulaire
    onEvent('btn-form-cancel', 'click', cancelForm);
    onEvent('btn-form-cancel-bottom', 'click', cancelForm);

    document.querySelectorAll('.matiere-option').forEach((opt) => {
      opt.addEventListener('click', () => {
        selectMatiere(opt.dataset.value);
      });
    });

    onEvent('input-photo-camera', 'change', handlePhotosSelected);
    onEvent('input-photo-gallery', 'change', handlePhotosSelected);
    onEvent('input-video-camera', 'change', handleVideoSelected);
    onEvent('input-video-gallery', 'change', handleVideoSelected);

    onEvent('btn-remove-video', 'click', () => {
      formVideo = null;
      renderFormVideo();
    });

    onEvent('fabric-form', 'submit', handleFormSubmit);

    // Détail
    onEvent('btn-detail-back', 'click', () => {
      const video = document.getElementById('detail-video-player');
      if (video) video.pause();
      showView('view-list');
    });

    onEvent('btn-detail-edit', 'click', () => {
      const fabric = allFabrics.find((f) => f.id === currentDetailId);
      if (fabric) openFormView(fabric);
    });

    onEvent('btn-detail-delete', 'click', () => {
      const modal = document.getElementById('confirm-modal');
      if (modal) modal.hidden = false;
    });

    onEvent('btn-modal-cancel', 'click', () => {
      const modal = document.getElementById('confirm-modal');
      if (modal) modal.hidden = true;
    });

    onEvent('btn-modal-confirm', 'click', async () => {
      const modal = document.getElementById('confirm-modal');
      if (modal) modal.hidden = true;
      if (!currentDetailId) return;
      try {
        await dbDeleteFabric(currentDetailId);
        currentDetailId = null;
        await refreshFabrics();
        showToast('Tissu supprimé');
        showView('view-list');
      } catch (err) {
        console.error(err);
        showToast('Erreur lors de la suppression');
      }
    });
  }

  function setActiveFilter(filterValue) {
    activeFilter = filterValue || 'Tout';
    document.querySelectorAll('.filter-chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.filter === activeFilter);
    });
    if (currentView === 'view-list') {
      renderFabricList();
    }
  }

  function cancelForm() {
    if (currentDetailId) {
      openDetailView(currentDetailId);
    } else {
      showView('view-list');
    }
  }

  // ==================== RENDU LISTE ====================
  function renderFabricList() {
    revokeActiveUrls();
    const container = document.getElementById('fabric-list');
    const emptyState = document.getElementById('empty-state');
    if (!container || !emptyState) return;

    container.innerHTML = '';

    const filtered = activeFilter === 'Tout'
      ? allFabrics
      : allFabrics.filter((f) => f.matiere === activeFilter);

    if (filtered.length === 0) {
      emptyState.hidden = false;
      return;
    }

    emptyState.hidden = true;

    for (const fabric of filtered) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'fabric-card';
      card.addEventListener('click', () => openDetailView(fabric.id));

      const thumb = document.createElement('div');
      thumb.className = 'fabric-thumb';
      if (fabric.photos && fabric.photos.length > 0) {
        const img = document.createElement('img');
        img.src = createTrackedUrl(fabric.photos[0]);
        img.alt = fabric.nom;
        img.loading = 'lazy';
        thumb.appendChild(img);
      } else {
        thumb.classList.add('fabric-thumb-placeholder');
        thumb.innerHTML = `
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
            <rect x="3" y="3" width="18" height="18" rx="2"/>
            <circle cx="8.5" cy="8.5" r="1.5"/>
            <polyline points="21 15 16 10 5 21"/>
          </svg>
        `;
      }

      const metrageValue = Number(fabric.metrageNonCoupe ?? fabric.metrageInitial ?? 0);

      const info = document.createElement('div');
      info.className = 'fabric-card-info';
      info.innerHTML = `
        <div class="fabric-card-top">
          <h2 class="fabric-name">${escapeHtml(fabric.nom)}</h2>
          <div class="fabric-meta-row">
            <span class="badge-matiere">${escapeHtml(fabric.matiere)}</span>
            <span class="fabric-fournisseur">${escapeHtml(fabric.fournisseur)}</span>
          </div>
        </div>
        <div class="fabric-metrage-block">
          <span class="fabric-metrage-label">Métrage non coupé</span>
          <span class="fabric-metrage-value">${metrageFormatter.format(metrageValue)} m</span>
        </div>
      `;

      card.appendChild(thumb);
      card.appendChild(info);
      container.appendChild(card);
    }
  }

  // ==================== FORMULAIRE AJOUT / ÉDITION ====================
  function openFormView(fabric) {
    const isEdit = Boolean(fabric);
    currentDetailId = isEdit ? fabric.id : null;

    document.getElementById('form-title').textContent = isEdit ? 'Modifier le tissu' : 'Nouveau tissu';
    document.getElementById('label-metrage').innerHTML = isEdit
      ? 'Métrage non coupé (m) <span class="req">*</span>'
      : 'Métrage initial (m) <span class="req">*</span>';

    document.getElementById('field-id').value = isEdit ? fabric.id : '';
    document.getElementById('field-nom').value = isEdit ? fabric.nom : '';
    document.getElementById('field-fournisseur').value = isEdit ? fabric.fournisseur : '';
    document.getElementById('field-poids').value = (isEdit && fabric.poids) ? fabric.poids : '';
    document.getElementById('field-metrage').value = isEdit
      ? (fabric.metrageNonCoupe ?? fabric.metrageInitial)
      : '';

    selectMatiere(isEdit ? fabric.matiere : '');

    formPhotos = isEdit && Array.isArray(fabric.photos) ? [...fabric.photos] : [];
    formVideo = isEdit && fabric.videoDrape ? fabric.videoDrape : null;

    showView('view-form');
    renderFormPhotos();
    renderFormVideo();
  }

  function selectMatiere(value) {
    document.getElementById('field-matiere').value = value;
    document.querySelectorAll('.matiere-option').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.value === value);
    });
  }

  async function handlePhotosSelected(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    if (files.length === 0) return;

    showToast('Préparation des photos...');
    for (const file of files) {
      const compressed = await compressImageIfPossible(file);
      formPhotos.push(compressed);
    }
    renderFormPhotos();
  }

  function compressImageIfPossible(file) {
    return new Promise((resolve) => {
      let tempUrl = '';
      try {
        const img = new Image();
        tempUrl = URL.createObjectURL(file);

        img.onload = () => {
          URL.revokeObjectURL(tempUrl);
          try {
            const MAX_DIM = 1400;
            let { width, height } = img;

            if (width > MAX_DIM || height > MAX_DIM) {
              if (width > height) {
                height = Math.round((height * MAX_DIM) / width);
                width = MAX_DIM;
              } else {
                width = Math.round((width * MAX_DIM) / height);
                height = MAX_DIM;
              }
            }

            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);

            canvas.toBlob(
              (blob) => resolve(blob || file),
              'image/jpeg',
              0.84
            );
          } catch (err) {
            resolve(file);
          }
        };

        img.onerror = () => {
          if (tempUrl) URL.revokeObjectURL(tempUrl);
          resolve(file);
        };

        img.src = tempUrl;
      } catch (e) {
        if (tempUrl) URL.revokeObjectURL(tempUrl);
        resolve(file);
      }
    });
  }

  function renderFormPhotos() {
    const grid = document.getElementById('photo-preview-grid');
    grid.innerHTML = '';

    formPhotos.forEach((blob, index) => {
      const item = document.createElement('div');
      item.className = 'photo-preview-item';

      const img = document.createElement('img');
      img.src = createTrackedUrl(blob);
      img.alt = `Photo ${index + 1}`;
      item.appendChild(img);

      if (index === 0) {
        const tag = document.createElement('span');
        tag.className = 'photo-main-tag';
        tag.textContent = 'Principale';
        item.appendChild(tag);
      }

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'btn-remove-photo';
      removeBtn.setAttribute('aria-label', 'Supprimer cette photo');
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', () => {
        formPhotos.splice(index, 1);
        renderFormPhotos();
      });

      item.appendChild(removeBtn);
      grid.appendChild(item);
    });
  }

  function handleVideoSelected(event) {
    const file = (event.target.files || [])[0];
    event.target.value = '';
    if (!file) return;

    formVideo = file;
    renderFormVideo();
  }

  function renderFormVideo() {
    const box = document.getElementById('video-preview-box');
    const player = document.getElementById('form-video-player');

    if (formVideo) {
      box.hidden = false;
      player.src = createTrackedUrl(formVideo);
    } else {
      box.hidden = true;
      player.removeAttribute('src');
      player.load();
    }
  }

  async function handleFormSubmit(event) {
    event.preventDefault();

    const id = document.getElementById('field-id').value;
    const nom = document.getElementById('field-nom').value.trim();
    const matiere = document.getElementById('field-matiere').value;
    const fournisseur = document.getElementById('field-fournisseur').value.trim();
    const poidsRaw = document.getElementById('field-poids').value.trim();
    const metrageRaw = document.getElementById('field-metrage').value.replace(',', '.').trim();

    if (!nom) {
      showToast('Veuillez saisir le nom du tissu.');
      document.getElementById('field-nom').focus();
      return;
    }
    if (!matiere) {
      showToast('Veuillez choisir une matière.');
      return;
    }
    if (!fournisseur) {
      showToast('Veuillez indiquer le fournisseur.');
      document.getElementById('field-fournisseur').focus();
      return;
    }

    const metrage = parseFloat(metrageRaw);
    if (isNaN(metrage) || metrage <= 0) {
      showToast('Veuillez indiquer un métrage valide en mètres.');
      document.getElementById('field-metrage').focus();
      return;
    }

    const poids = poidsRaw ? parseInt(poidsRaw, 10) : null;
    if (poidsRaw && (isNaN(poids) || poids <= 0)) {
      showToast('Le poids en g/m² doit être un nombre positif.');
      return;
    }

    const submitBtn = document.getElementById('btn-form-submit');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Enregistrement...';

    try {
      const existing = id ? allFabrics.find((f) => f.id === id) : null;
      const now = Date.now();
      const fabricId = id || (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `tissu-${now}`);

      const record = {
        id: fabricId,
        nom,
        matiere,
        fournisseur,
        poids,
        metrageInitial: existing ? existing.metrageInitial : metrage,
        metrageNonCoupe: metrage,
        photos: formPhotos,
        videoDrape: formVideo,
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now
      };

      await dbSaveFabric(record);
      await refreshFabrics();

      if (id) {
        showToast('Fiche mise à jour');
        openDetailView(fabricId);
      } else {
        showToast('Tissu enregistré');
        setActiveFilter('Tout');
        showView('view-list');
      }
    } catch (err) {
      console.error(err);
      if (err && err.name === 'QuotaExceededError') {
        showToast('Espace de stockage insuffisant sur le téléphone.');
      } else {
        showToast('Erreur lors de l’enregistrement.');
      }
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Enregistrer';
    }
  }

  // ==================== FICHE DÉTAIL ====================
  function openDetailView(id, pushHistory = true) {
    const fabric = allFabrics.find((f) => f.id === id);
    if (!fabric) {
      showView('view-list');
      return;
    }

    currentDetailId = id;
    showView('view-detail', pushHistory);

    document.getElementById('detail-nom').textContent = fabric.nom;
    document.getElementById('detail-matiere').textContent = fabric.matiere;

    const metrage = Number(fabric.metrageNonCoupe ?? fabric.metrageInitial ?? 0);
    document.getElementById('detail-metrage').textContent = `${metrageFormatter.format(metrage)} m`;
    document.getElementById('detail-fournisseur').textContent = fabric.fournisseur;
    document.getElementById('detail-poids').textContent = fabric.poids
      ? `${fabric.poids} g/m²`
      : 'Non renseigné';

    // Galerie photos
    const mainPhotoBox = document.getElementById('detail-main-photo');
    const thumbsBox = document.getElementById('detail-thumbs');
    mainPhotoBox.innerHTML = '';
    thumbsBox.innerHTML = '';

    const photos = Array.isArray(fabric.photos) ? fabric.photos : [];
    if (photos.length === 0) {
      thumbsBox.hidden = true;
      mainPhotoBox.innerHTML = '<span>Aucune photo</span>';
    } else {
      const photoUrls = photos.map((
