var DB_NAME = 'MonAtelierCoutureDB';
var DB_VERSION = 3;
var STORE_TISSUS = 'tissus';
var STORE_MERCERIE = 'mercerie';
var STORE_PATRONS = 'patrons';
var STORE_TENDANCES = 'tendances';

var db = null;
var allFabrics = [];
var allMercerie = [];
var allPatrons = [];
var allTendances = [];

var currentView = 'view-home';
var currentTab = 'tissus';
var currentStudioTab = 'gen';
var inventoryReturnView = 'view-home';
var currentDetailId = null;
var currentMercerieId = null;
var currentPatronId = null;

var activeFilter = 'Tout';
var activePatronFilter = 'Tous';
var formPhotos = [];
var formVideo = null;
var merceriePhoto = null;
var patronPhoto = null;
var studioPhoto = null;
var selectedStudioFabricIds = [];
var selectedStudioPatronIds = [];
var activeCutAllocId = null;
var pendingDeleteKind = 'tissu';
var pendingDeleteTrendId = null;
var activeObjectUrls = [];
var toastTimeout = null;

var metrageFmt = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
var qtyFmt = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
var dateFmt = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });

function round2(n) { return Math.round(Number(n) * 100) / 100; }

function genId(p) {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return p + '-' + Date.now() + '-' + Math.floor(Math.random() * 10000);
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function showToast(msg) {
  var t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(function() { t.hidden = true; }, 2800);
}

function revokeActiveUrls() {
  for (var i = 0; i < activeObjectUrls.length; i++) {
    try { URL.revokeObjectURL(activeObjectUrls[i]); } catch (e) {}
  }
  activeObjectUrls = [];
}

function createTrackedUrl(blob) {
  var u = URL.createObjectURL(blob);
  activeObjectUrls.push(u);
  return u;
}

function findById(arr, id) {
  for (var i = 0; i < arr.length; i++) {
    if (arr[i].id === id) return arr[i];
  }
  return null;
}

function showView(viewId, pushHistory) {
  if (pushHistory === undefined) pushHistory = true;
  revokeActiveUrls();
  var views = document.querySelectorAll('.view');
  for (var i = 0; i < views.length; i++) {
    views[i].classList.toggle('active', views[i].id === viewId);
  }
  currentView = viewId;
  try { window.scrollTo(0, 0); } catch (e) {}
  if (pushHistory) {
    try {
      history.pushState({
        view: viewId, detailId: currentDetailId, mercerieId: currentMercerieId,
        patronId: currentPatronId, tab: currentTab, studioTab: currentStudioTab
      }, '');
    } catch (e) {}
  }
  if (viewId === 'view-list') renderCurrentList();
  if (viewId === 'view-inventory' && typeof renderInventoryList === 'function') renderInventoryList();
  if (viewId === 'view-patrons' && typeof renderPatronList === 'function') renderPatronList();
  if (viewId === 'view-studio-looks' && typeof renderStudioView === 'function') renderStudioView();
}

function ouvrirTissutheque() { showView('view-list', true); }
function ouvrirInventaire(fromView) { inventoryReturnView = fromView || 'view-home'; showView('view-inventory', true); }
function closeInventory() { showView(inventoryReturnView || 'view-home', true); }
function ouvrirPatrontheque() { showView('view-patrons', true); }
function ouvrirStudioLooks() { showView('view-studio-looks', true); }

window.addEventListener('popstate', function(e) {
  var st = e.state;
  if (!st || !st.view) { showView('view-home', false); return; }
  if (st.tab) currentTab = st.tab;
  if (st.studioTab) currentStudioTab = st.studioTab;
  if (st.view === 'view-detail' && st.detailId) openDetailView(st.detailId, false);
  else if (st.view === 'view-mercerie-detail' && st.mercerieId && typeof openMercerieDetail === 'function') openMercerieDetail(st.mercerieId, false);
  else if (st.view === 'view-patron-detail' && st.patronId && typeof openPatronDetail === 'function') openPatronDetail(st.patronId, false);
  else showView(st.view, false);
});

function openDatabase() {
  return new Promise(function(resolve, reject) {
    if (!('indexedDB' in window)) return reject(new Error('IndexedDB indisponible'));
    var req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = function(e) {
      var d = e.target.result;
      if (!d.objectStoreNames.contains(STORE_TISSUS)) d.createObjectStore(STORE_TISSUS, { keyPath: 'id' });
      if (!d.objectStoreNames.contains(STORE_MERCERIE)) d.createObjectStore(STORE_MERCERIE, { keyPath: 'id' });
      if (!d.objectStoreNames.contains(STORE_PATRONS)) d.createObjectStore(STORE_PATRONS, { keyPath: 'id' });
      if (!d.objectStoreNames.contains(STORE_TENDANCES)) d.createObjectStore(STORE_TENDANCES, { keyPath: 'id' });
    };
    req.onsuccess = function() { resolve(req.result); };
    req.onerror = function() { reject(req.error); };
  });
}

function ensureDatabase() {
  if (db) return Promise.resolve(db);
  return openDatabase().then(function(database) { db = database; return db; });
}

function dbGetAll(storeName) {
  return ensureDatabase().then(function(d) {
    return new Promise(function(resolve, reject) {
      var req = d.transaction(storeName, 'readonly').objectStore(storeName).getAll();
      req.onsuccess = function() {
        var res = req.result || [];
        res.sort(function(a, b) { return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0); });
        resolve(res);
      };
      req.onerror = function() { reject(req.error); };
    });
  });
}

function dbPut(storeName, item) {
  return ensureDatabase().then(function(d) {
    return new Promise(function(resolve, reject) {
      var req = d.transaction(storeName, 'readwrite').objectStore(storeName).put(item);
      req.onsuccess = function() { resolve(); };
      req.onerror = function() { reject(req.error); };
    });
  });
}

function dbDelete(storeName, id) {
  return ensureDatabase().then(function(d) {
    return new Promise(function(resolve, reject) {
      var req = d.transaction(storeName, 'readwrite').objectStore(storeName).delete(id);
      req.onsuccess = function() { resolve(); };
      req.onerror = function() { reject(req.error); };
    });
  });
}

function refreshAllData() {
  return Promise.all([
    dbGetAll(STORE_TISSUS), dbGetAll(STORE_MERCERIE),
    dbGetAll(STORE_PATRONS), dbGetAll(STORE_TENDANCES)
  ]).then(function(res) {
    allFabrics = res[0]; allMercerie = res[1]; allPatrons = res[2]; allTendances = res[3];
    var elT = document.getElementById('home-tissu-count');
    if (elT) elT.textContent = allFabrics.length + ' tissu(s) · ' + allMercerie.length + ' mercerie(s)';
    var elP = document.getElementById('home-patron-count');
    if (elP) elP.textContent = allPatrons.length ? allPatrons.length + ' patron(s)' : 'Gérer mes patrons';
    var elS = document.getElementById('home-studio-count');
    if (elS) elS.textContent = allTendances.length ? allTendances.length + ' look(s) enregistré(s)' : 'Silhouettes & Cahier de tendances';
    if (currentView === 'view-list') renderCurrentList();
    if (currentView === 'view-inventory' && typeof renderInventoryList === 'function') renderInventoryList();
    if (currentView === 'view-patrons' && typeof renderPatronList === 'function') renderPatronList();
    if (currentView === 'view-studio-looks' && typeof renderStudioView === 'function') renderStudioView();
  });
}

function compressImage(file) {
  return new Promise(function(resolve) {
    var u = '';
    try {
      var img = new Image();
      u = URL.createObjectURL(file);
      img.onload = function() {
        URL.revokeObjectURL(u);
        try {
          var MAX = 1400, w = img.width, h = img.height;
          if (w > MAX || h > MAX) {
            if (w > h) { h = Math.round((h * MAX) / w); w = MAX; }
            else { w = Math.round((w * MAX) / h); h = MAX; }
          }
          var c = document.createElement('canvas'); c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          c.toBlob(function(b) { resolve(b || file); }, 'image/jpeg', 0.84);
        } catch (err) { resolve(file); }
      };
      img.onerror = function() { if (u) URL.revokeObjectURL(u); resolve(file); };
      img.src = u;
    } catch (err) { if (u) URL.revokeObjectURL(u); resolve(file); }
  });
}

function getFabricMetrage(f) { return Number(f.metrageNonCoupe != null ? f.metrageNonCoupe : (f.metrageInitial || 0)); }

function getFabricReservedTotal(f) {
  var list = Array.isArray(f.allocations) ? f.allocations : [], sum = 0;
  for (var i = 0; i < list.length; i++) if (list[i].status === 'reserved') sum += Number(list[i].metragePrevu || 0);
  return round2(sum);
}

function getFabricAverageUsage(f) {
  var list = Array.isArray(f.allocations) ? f.allocations : [];
  if (!list.length) return null;
  var sum = 0;
  for (var i = 0; i < list.length; i++) sum += (list[i].status === 'cut' ? Number(list[i].metrageReel || 0) : Number(list[i].metragePrevu || 0));
  return round2(sum / list.length);
}

function switchTissuthequeTab(tab) { currentTab = tab === 'mercerie' ? 'mercerie' : 'tissus'; renderCurrentList(); }
function handleMainFabClick() { if (currentTab === 'tissus') openFormView(null); else if (typeof openMercerieForm === 'function') openMercerieForm(null); }

function renderCurrentList() {
  document.getElementById('tab-tissus').classList.toggle('active', currentTab === 'tissus');
  document.getElementById('tab-mercerie').classList.toggle('active', currentTab === 'mercerie');
  document.getElementById('tissus-filter-bar').hidden = (currentTab !== 'tissus');
  document.getElementById('btn-fab-main').textContent = (currentTab === 'tissus') ? '+ Tissu' : '+ Mercerie';
  if (currentTab === 'tissus') renderFabricList();
  else if (typeof renderMercerieList === 'function') renderMercerieList();
}

function setActiveFilter(val) {
  activeFilter = val || 'Tout';
  var chips = document.querySelectorAll('#tissus-filter-bar .filter-chip');
  for (var i = 0; i < chips.length; i++) chips[i].classList.toggle('active', chips[i].dataset.filter === activeFilter);
  if (currentView === 'view-list' && currentTab === 'tissus') renderFabricList();
}

function renderFabricList() {
  revokeActiveUrls();
  var container = document.getElementById('fabric-list'), empty = document.getElementById('empty-state');
  container.innerHTML = '';
  var filtered = activeFilter === 'Tout' ? allFabrics : allFabrics.filter(function(f) { return f.matiere === activeFilter; });
  if (!filtered.length) {
    document.getElementById('empty-title').textContent = 'Aucun tissu dans cette catégorie';
    document.getElementById('empty-sub').innerHTML = 'Appuyez sur <strong>+ Tissu</strong> en bas pour ajouter votre premier coupon.';
    empty.hidden = false; return;
  }
  empty.hidden = true;
  filtered.forEach(function(fabric) {
    var card = document.createElement('button'); card.type = 'button'; card.className = 'fabric-card';
    card.onclick = function() { openDetailView(fabric.id, true); };
    var thumb = document.createElement('div'); thumb.className = 'fabric-thumb';
    if (fabric.photos && fabric.photos.length) { var img = document.createElement('img'); img.src = createTrackedUrl(fabric.photos[0]); thumb.appendChild(img); }
    else thumb.innerHTML = '<span>Photo</span>';
    var m = getFabricMetrage(fabric), res = getFabricReservedTotal(fabric);
    var resHtml = res > 0 ? '<span class="badge-reserved">' + metrageFmt.format(res) + ' m réservé</span>' : '';
    var info = document.createElement('div'); info.className = 'fabric-card-info';
    info.innerHTML = '<div><h2 class="fabric-name">' + escapeHtml(fabric.nom) + '</h2>' +
      '<div class="fabric-meta-row"><span class="badge-matiere">' + escapeHtml(fabric.matiere) + '</span>' +
      '<span class="fabric-fournisseur">' + escapeHtml(fabric.fournisseur) + '</span>' + resHtml + '</div></div>' +
      '<div class="fabric-metrage-block"><span class="fabric-metrage-label">Métrage réellement<br>non coupé</span>' +
      '<span class="fabric-metrage-value">' + metrageFmt.format(m) + ' m</span></div>';
    card.appendChild(thumb); card.appendChild(info); container.appendChild(card);
  });
}

function openFormView(fabric) {
  var isEdit = Boolean(fabric); currentDetailId = isEdit ? fabric.id : null;
  document.getElementById('form-title').textContent = isEdit ? 'Modifier le tissu' : 'Nouveau tissu';
  document.getElementById('label-metrage').innerHTML = isEdit ? 'Métrage réellement non coupé (m) <span class="req">*</span>' : 'Métrage initial (m) <span class="req">*</span>';
  document.getElementById('field-id').value = isEdit ? fabric.id : '';
  document.getElementById('field-nom').value = isEdit ? fabric.nom : '';
  document.getElementById('field-fournisseur').value = isEdit ? fabric.fournisseur : '';
  document.getElementById('field-poids').value = (isEdit && fabric.poids) ? fabric.poids : '';
  document.getElementById('field-metrage').value = isEdit ? getFabricMetrage(fabric) : '';
  selectMatiere(isEdit ? fabric.matiere : '');
  formPhotos = isEdit && Array.isArray(fabric.photos) ? fabric.photos.slice() : [];
  formVideo = isEdit && fabric.videoDrape ? fabric.videoDrape : null;
  showView('view-form', true); renderFormPhotos(); renderFormVideo();
}

function cancelForm() { if (currentDetailId) openDetailView(currentDetailId, true); else showView('view-list', true); }
function selectMatiere(val) {
  document.getElementById('field-matiere').value = val;
  var opts = document.querySelectorAll('#view-form .matiere-option');
  for (var i = 0; i < opts.length; i++) opts[i].classList.toggle('selected', opts[i].dataset.value === val);
}
function handlePhotosSelected(e) {
  var files = Array.prototype.slice.call(e.target.files || []); e.target.value = ''; if (!files.length) return;
  showToast('Préparation des photos...'); var chain = Promise.resolve();
  files.forEach(function(f) { chain = chain.then(function() { return compressImage(f); }).then(function(b) { formPhotos.push(b); }); });
  chain.then(renderFormPhotos);
}
function renderFormPhotos() {
  var grid = document.getElementById('photo-preview-grid'); grid.innerHTML = '';
  formPhotos.forEach(function(blob, idx) {
    var item = document.createElement('div'); item.className = 'photo-preview-item';
    var img = document.createElement('img'); img.src = createTrackedUrl(blob); item.appendChild(img);
    if (idx === 0) { var tag = document.createElement('span'); tag.className = 'photo-main-tag'; tag.textContent = 'Principale'; item.appendChild(tag); }
    var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'btn-remove-photo'; rm.textContent = '×';
    rm.onclick = function() { formPhotos.splice(idx, 1); renderFormPhotos(); };
    item.appendChild(rm); grid.appendChild(item);
  });
}
function handleVideoSelected(e) { var f = (e.target.files || [])[0]; e.target.value = ''; if (f) { formVideo = f; renderFormVideo(); } }
function removeFormVideo() { formVideo = null; renderFormVideo(); }
function renderFormVideo() {
  var box = document.getElementById('video-preview-box'), player = document.getElementById('form-video-player');
  if (formVideo) { box.hidden = false; player.src = createTrackedUrl(formVideo); }
  else { box.hidden = true; player.removeAttribute('src'); player.load(); }
}

function handleFormSubmit(e) {
  e.preventDefault();
  var id = document.getElementById('field-id').value, nom = document.getElementById('field-nom').value.trim();
  var matiere = document.getElementById('field-matiere').value, fournisseur = document.getElementById('field-fournisseur').value.trim();
  var poidsRaw = document.getElementById('field-poids').value.trim(), metrageRaw = document.getElementById('field-metrage').value.replace(',', '.').trim();
  if (!nom) return showToast('Veuillez saisir le nom du tissu.');
  if (!matiere) return showToast('Veuillez choisir une matière.');
  if (!fournisseur) return showToast('Veuillez indiquer le fournisseur.');
  var metrage = parseFloat(metrageRaw);
  if (isNaN(metrage) || metrage < 0 || (!id && metrage <= 0)) return showToast('Métrage invalide.');
  metrage = round2(metrage); var poids = poidsRaw ? parseInt(poidsRaw, 10) : null;
  var btn = document.getElementById('btn-form-submit'); btn.disabled = true; btn.textContent = 'Enregistrement...';
  var existing = id ? findById(allFabrics, id) : null, now = Date.now(), fabricId = id || genId('tissu');
  dbPut(STORE_TISSUS, {
    id: fabricId, nom: nom, matiere: matiere, fournisseur: fournisseur, poids: poids,
    metrageInitial: existing ? existing.metrageInitial : metrage, metrageNonCoupe: metrage,
    photos: formPhotos, videoDrape: formVideo,
    allocations: existing && Array.isArray(existing.allocations) ? existing.allocations : [],
    lastInventoryAt: existing ? (existing.lastInventoryAt || null) : null,
    createdAt: existing ? existing.createdAt : now, updatedAt: now
  }).then(refreshAllData).then(function() {
    if (id) { showToast('Fiche mise à jour'); openDetailView(fabricId, true); }
    else { showToast('Tissu enregistré'); setActiveFilter('Tout'); showView('view-list', true); }
  }).catch(function(err) {
    showToast(err && err.name === 'QuotaExceededError' ? 'Stockage téléphone plein.' : 'Erreur lors de l’enregistrement.');
  }).finally(function() { btn.disabled = false; btn.textContent = 'Enregistrer'; });
}

function openDetailView(id, pushHistory) {
  if (pushHistory === undefined) pushHistory = true;
  var fabric = findById(allFabrics, id); if (!fabric) return showView('view-list', true);
  currentDetailId = id; showView('view-detail', pushHistory);
  document.getElementById('detail-nom').textContent = fabric.nom;
  document.getElementById('detail-matiere').textContent = fabric.matiere;
  document.getElementById('detail-metrage').textContent = metrageFmt.format(getFabricMetrage(fabric)) + ' m';
  var res = getFabricReservedTotal(fabric), resBadge = document.getElementById('detail-reserved-badge');
  if (res > 0) { resBadge.textContent = metrageFmt.format(res) + ' m réservé'; resBadge.hidden = false; } else resBadge.hidden = true;
  document.getElementById('detail-fournisseur').textContent = fabric.fournisseur;
  document.getElementById('detail-poids').textContent = fabric.poids ? fabric.poids + ' g/m²' : 'Non renseigné';
  var avg = getFabricAverageUsage(fabric);
  document.getElementById('detail-avg-usage').textContent = avg !== null ? metrageFmt.format(avg) + ' m' : 'Aucune donnée';
  var invRow = document.getElementById('detail-inv-row');
  if (fabric.lastInventoryAt) { invRow.hidden = false; document.getElementById('detail-inv-date').textContent = 'Vérifié le ' + dateFmt.format(new Date(fabric.lastInventoryAt)); }
  else invRow.hidden = true;
  renderAllocations(fabric);

  var mainBox = document.getElementById('detail-main-photo'), thumbs = document.getElementById('detail-thumbs');
  mainBox.innerHTML = ''; thumbs.innerHTML = '';
  var photos = Array.isArray(fabric.photos) ? fabric.photos : [];
  if (!photos.length) { thumbs.hidden = true; mainBox.innerHTML = '<span>Aucune photo</span>'; }
  else {
    var urls = photos.map(createTrackedUrl), mainImg = document.createElement('img'); mainImg.src = urls[0]; mainBox.appendChild(mainImg);
    if (urls.length > 1) {
      thumbs.hidden = false;
      urls.forEach(function(u, idx) {
        var b = document.createElement('button'); b.type = 'button'; b.className = 'detail-thumb-btn' + (idx === 0 ? ' active' : '');
        b.innerHTML = '<img src="' + u + '" alt="">';
        b.onclick = function() {
          mainImg.src = u; var allB = thumbs.querySelectorAll('.detail-thumb-btn');
          for (var j = 0; j < allB.length; j++) allB[j].classList.remove('active');
          b.classList.add('active');
        };
        thumbs.appendChild(b);
      });
    } else thumbs.hidden = true;
  }
  var vCard = document.getElementById('detail-video-card'), vPlayer = document.getElementById('detail-video-player');
  if (fabric.videoDrape) { vCard.hidden = false; vPlayer.src = createTrackedUrl(fabric.videoDrape); }
  else { vCard.hidden = true; vPlayer.removeAttribute('src'); vPlayer.load(); }
}

function renderAllocations(fabric) {
  var listEl = document.getElementById('alloc-list'), emptyEl = document.getElementById('alloc-empty');
  listEl.innerHTML = '';
  var allocs = Array.isArray(fabric.allocations) ? fabric.allocations.slice() : [];
  if (!allocs.length) { emptyEl.hidden = false; return; }
  emptyEl.hidden = true;
  allocs.sort(function(a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  allocs.forEach(function(a) {
    var item = document.createElement('div'); item.className = 'alloc-item';
    if (a.status === 'cut') {
      var cutTxt = metrageFmt.format(Number(a.metrageReel || 0)) + ' m coupé';
      if (a.metragePrevu && round2(a.metragePrevu) !== round2(a.metrageReel)) cutTxt += ' (prévu ' + metrageFmt.format(Number(a.metragePrevu)) + ' m)';
      if (a.cutAt) cutTxt += ' · ' + dateFmt.format(new Date(a.cutAt));
      item.innerHTML = '<div class="alloc-top"><span class="alloc-project">' + escapeHtml(a.projet) + '</span><span class="badge-cut-valid">Coupé (Validé)</span></div><div class="alloc-details" style="margin-bottom:0">' + cutTxt + '</div>';
    } else {
      item.innerHTML = '<div class="alloc-top"><span class="alloc-project">' + escapeHtml(a.projet) + '</span><span class="badge-reserved">Réservé</span></div><div class="alloc-details">Métrage prévu : <strong>' + metrageFmt.format(Number(a.metragePrevu || 0)) + ' m</strong></div>';
      var actions = document.createElement('div'); actions.className = 'alloc-actions';
      var btnCut = document.createElement('button'); btnCut.type = 'button'; btnCut.className = 'btn-validate-cut'; btnCut.textContent = 'Valider coupe';
      btnCut.onclick = function() { openCutModal(a.id); };
      var btnCancel = document.createElement('button'); btnCancel.type = 'button'; btnCancel.className = 'btn-cancel-alloc'; btnCancel.textContent = 'Annuler';
      btnCancel.onclick = function() { cancelReservation(a.id); };
      actions.appendChild(btnCut); actions.appendChild(btnCancel); item.appendChild(actions);
    }
    listEl.appendChild(item);
  });
}

function openReserveModal() { document.getElementById('res-project').value = ''; document.getElementById('res-meters').value = ''; document.getElementById('modal-reserve').hidden = false; }
function closeReserveModal() { document.getElementById('modal-reserve').hidden = true; }
function confirmReserve() {
  var fabric = findById(allFabrics, currentDetailId); if (!fabric) return;
  var projet = document.getElementById('res-project').value.trim(), m = parseFloat(document.getElementById('res-meters').value.replace(',', '.').trim());
  if (!projet) return showToast('Indiquez un libellé de projet.');
  if (isNaN(m) || m <= 0) return showToast('Indiquez un métrage prévu valide.');
  var allocs = Array.isArray(fabric.allocations) ? fabric.allocations.slice() : [];
  allocs.push({ id: genId('alloc'), projet: projet, metragePrevu: round2(m), metrageReel: null, status: 'reserved', createdAt: Date.now(), cutAt: null });
  fabric.allocations = allocs; fabric.updatedAt = Date.now();
  dbPut(STORE_TISSUS, fabric).then(refreshAllData).then(function() { closeReserveModal(); showToast('Réservation enregistrée'); openDetailView(fabric.id, false); });
}
function cancelReservation(allocId) {
  var fabric = findById(allFabrics, currentDetailId); if (!fabric) return;
  fabric.allocations = (fabric.allocations || []).filter(function(a) { return a.id !== allocId; }); fabric.updatedAt = Date.now();
  dbPut(STORE_TISSUS, fabric).then(refreshAllData).then(function() { showToast('Réservation annulée'); openDetailView(fabric.id, false); });
}
function openCutModal(allocId) {
  var fabric = findById(allFabrics, currentDetailId); if (!fabric) return;
  var target = findById(fabric.allocations || [], allocId); if (!target) return;
  activeCutAllocId = allocId; document.getElementById('cut-project-label').textContent = 'Projet : ' + target.projet;
  document.getElementById('cut-meters').value = target.metragePrevu; document.getElementById('modal-cut').hidden = false;
}
function closeCutModal() { activeCutAllocId = null; document.getElementById('modal-cut').hidden = true; }
function confirmCut() {
  var fabric = findById(allFabrics, currentDetailId); if (!fabric || !activeCutAllocId) return;
  var reel = parseFloat(document.getElementById('cut-meters').value.replace(',', '.').trim());
  if (isNaN(reel) || reel <= 0) return showToast('Saisissez un métrage coupé valide.');
  reel = round2(reel); var allocs = (fabric.allocations || []).slice();
  for (var i = 0; i < allocs.length; i++) if (allocs[i].id === activeCutAllocId) { allocs[i].status = 'cut'; allocs[i].metrageReel = reel; allocs[i].cutAt = Date.now(); break; }
  fabric.allocations = allocs; fabric.metrageNonCoupe = round2(Math.max(0, getFabricMetrage(fabric) - reel)); fabric.updatedAt = Date.now();
  dbPut(STORE_TISSUS, fabric).then(refreshAllData).then(function() { closeCutModal(); showToast('Coupe validée · Stock mis à jour'); openDetailView(fabric.id, false); });
}
function closeDetail() { var v = document.getElementById('detail-video-player'); if (v) v.pause(); showView('view-list', true); }
function editCurrentFabric() { var f = findById(allFabrics, currentDetailId); if (f) openFormView(f); }