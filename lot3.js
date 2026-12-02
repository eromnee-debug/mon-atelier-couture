// ==================== INVENTAIRE ====================
function renderInventoryList() {
  var listEl = document.getElementById('inventory-list');
  var emptyEl = document.getElementById('inventory-empty');
  listEl.innerHTML = '';
  if (!allFabrics.length) { emptyEl.hidden = false; return; }
  emptyEl.hidden = true;

  allFabrics.forEach(function(fabric) {
    var card = document.createElement('div');
    card.className = 'inv-card';
    var m = getFabricMetrage(fabric);
    var dateHtml = fabric.lastInventoryAt
      ? '<div class="inv-date">Vérifié le ' + dateFmt.format(new Date(fabric.lastInventoryAt)) + '</div>'
      : '<div class="inv-date-none">Pas encore vérifié</div>';

    card.innerHTML = '<div class="inv-head"><h2 class="inv-title">' + escapeHtml(fabric.nom) + '</h2>' +
      '<span class="badge-matiere">' + escapeHtml(fabric.matiere) + '</span></div>' +
      '<div class="inv-theory">Métrage théorique non coupé : <strong>' + metrageFmt.format(m) + ' m</strong></div>' + dateHtml;

    var controls = document.createElement('div');
    controls.className = 'inv-controls';
    var iw = document.createElement('div');
    var lbl = document.createElement('label');
    lbl.textContent = 'Métrage constaté (m)';
    var inp = document.createElement('input');
    inp.type = 'number'; inp.step = '0.01'; inp.min = '0'; inp.inputMode = 'decimal'; inp.value = m;
    iw.appendChild(lbl); iw.appendChild(inp);

    var btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'btn-sage'; btn.textContent = 'Valider le recalage';
    btn.onclick = function() {
      var val = parseFloat(String(inp.value).replace(',', '.').trim());
      if (isNaN(val) || val < 0) return showToast('Métrage constaté invalide.');
      fabric.metrageNonCoupe = round2(val);
      fabric.lastInventoryAt = Date.now();
      fabric.updatedAt = Date.now();
      dbPut(STORE_TISSUS, fabric).then(refreshAllData).then(function() {
        showToast('Stock recalé (' + metrageFmt.format(fabric.metrageNonCoupe) + ' m)');
      });
    };

    controls.appendChild(iw); controls.appendChild(btn);
    card.appendChild(controls); listEl.appendChild(card);
  });
}

// ==================== MERCERIE ====================
function formatMercerieQty(q, u) {
  return u === 'mètres' ? metrageFmt.format(Number(q || 0)) + ' mètres' : qtyFmt.format(Number(q || 0)) + ' pièces';
}

function renderMercerieList() {
  revokeActiveUrls();
  var container = document.getElementById('fabric-list');
  var empty = document.getElementById('empty-state');
  container.innerHTML = '';
  if (!allMercerie.length) {
    document.getElementById('empty-title').textContent = 'Aucune mercerie enregistrée';
    document.getElementById('empty-sub').innerHTML = 'Appuyez sur <strong>+ Mercerie</strong> en bas pour ajouter boutons, zips, biais...';
    empty.hidden = false; return;
  }
  empty.hidden = true;

  allMercerie.forEach(function(item) {
    var card = document.createElement('button');
    card.type = 'button'; card.className = 'fabric-card';
    card.onclick = function() { openMercerieDetail(item.id, true); };

    var thumb = document.createElement('div');
    thumb.className = 'fabric-thumb';
    if (item.photo) { var img = document.createElement('img'); img.src = createTrackedUrl(item.photo); thumb.appendChild(img); }
    else thumb.innerHTML = '<span>Photo</span>';

    var title = item.nom || item.type;
    var noteHtml = item.note ? '<div style="font-size:.8rem;color:var(--text-sec);margin-top:4px">' + escapeHtml(item.note) + '</div>' : '';
    var info = document.createElement('div');
    info.className = 'fabric-card-info';
    info.innerHTML = '<div><h2 class="fabric-name">' + escapeHtml(title) + '</h2>' +
      '<div class="fabric-meta-row"><span class="badge-matiere">' + escapeHtml(item.type) + '</span>' +
      '<span class="fabric-fournisseur">' + escapeHtml(item.couleur) + '</span></div>' + noteHtml + '</div>' +
      '<div class="fabric-metrage-block"><span class="fabric-metrage-label">Quantité restante</span>' +
      '<span class="fabric-metrage-value">' + formatMercerieQty(item.quantite, item.unite) + '</span></div>';

    card.appendChild(thumb); card.appendChild(info); container.appendChild(card);
  });
}

function openMercerieForm(item) {
  var isEdit = Boolean(item);
  currentMercerieId = isEdit ? item.id : null;
  document.getElementById('mform-title').textContent = isEdit ? 'Modifier la mercerie' : 'Nouvelle mercerie';
  document.getElementById('mfield-id').value = isEdit ? item.id : '';
  document.getElementById('mfield-nom').value = isEdit ? (item.nom || '') : '';
  document.getElementById('mfield-couleur').value = isEdit ? item.couleur : '';
  document.getElementById('mfield-qty').value = isEdit ? item.quantite : '';
  document.getElementById('mfield-note').value = isEdit ? (item.note || '') : '';
  selectMercerieType(isEdit ? item.type : '');
  selectMercerieUnit(isEdit ? item.unite : 'pièces');
  merceriePhoto = isEdit && item.photo ? item.photo : null;
  showView('view-mercerie-form', true);
  renderMerceriePhotoPreview();
}

function cancelMercerieForm() {
  if (currentMercerieId) openMercerieDetail(currentMercerieId, true);
  else showView('view-list', true);
}

function selectMercerieType(v) {
  document.getElementById('mfield-type').value = v;
  var o = document.querySelectorAll('.mtype-opt');
  for (var i = 0; i < o.length; i++) o[i].classList.toggle('selected', o[i].dataset.value === v);
}

function selectMercerieUnit(v) {
  document.getElementById('mfield-unit').value = v;
  var o = document.querySelectorAll('.munit-opt');
  for (var i = 0; i < o.length; i++) o[i].classList.toggle('selected', o[i].dataset.value === v);
}

function handleMerceriePhotoSelected(e) {
  var f = (e.target.files || [])[0]; e.target.value = '';
  if (f) compressImage(f).then(function(b) { merceriePhoto = b; renderMerceriePhotoPreview(); });
}

function renderMerceriePhotoPreview() {
  var g = document.getElementById('mphoto-preview'); g.innerHTML = '';
  if (!merceriePhoto) return;
  var item = document.createElement('div'); item.className = 'photo-preview-item';
  var img = document.createElement('img'); img.src = createTrackedUrl(merceriePhoto);
  var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'btn-remove-photo'; rm.textContent = '×';
  rm.onclick = function() { merceriePhoto = null; renderMerceriePhotoPreview(); };
  item.appendChild(img); item.appendChild(rm); g.appendChild(item);
}

function handleMercerieSubmit(e) {
  e.preventDefault();
  var id = document.getElementById('mfield-id').value, type = document.getElementById('mfield-type').value;
  var nom = document.getElementById('mfield-nom').value.trim(), couleur = document.getElementById('mfield-couleur').value.trim();
  var qty = parseFloat(document.getElementById('mfield-qty').value.replace(',', '.').trim());
  var unite = document.getElementById('mfield-unit').value, note = document.getElementById('mfield-note').value.trim();
  if (!type) return showToast('Choisissez un type de mercerie.');
  if (!couleur) return showToast('Indiquez la couleur ou le détail.');
  if (isNaN(qty) || qty < 0) return showToast('Quantité invalide.');

  var btn = document.getElementById('btn-mform-submit'); btn.disabled = true; btn.textContent = 'Enregistrement...';
  var existing = id ? findById(allMercerie, id) : null, now = Date.now(), itemId = id || genId('merc');
  dbPut(STORE_MERCERIE, {
    id: itemId, type: type, nom: nom, couleur: couleur, quantite: round2(qty), unite: unite, note: note, photo: merceriePhoto,
    createdAt: existing ? existing.createdAt : now, updatedAt: now
  }).then(refreshAllData).then(function() {
    currentTab = 'mercerie';
    if (id) { showToast('Mercerie mise à jour'); openMercerieDetail(itemId, true); }
    else { showToast('Mercerie enregistrée'); showView('view-list', true); }
  }).finally(function() { btn.disabled = false; btn.textContent = 'Enregistrer'; });
}

function openMercerieDetail(id, pushHistory) {
  if (pushHistory === undefined) pushHistory = true;
  var item = findById(allMercerie, id); if (!item) return showView('view-list', true);
  currentMercerieId = id; showView('view-mercerie-detail', pushHistory);
  document.getElementById('mdetail-nom').textContent = item.nom || item.type;
  document.getElementById('mdetail-type').textContent = item.type;
  document.getElementById('mdetail-qty').textContent = formatMercerieQty(item.quantite, item.unite);
  document.getElementById('mdetail-couleur').textContent = item.couleur;
  document.getElementById('mdetail-note').textContent = item.note || 'Aucune note';
  var pb = document.getElementById('mdetail-photo'); pb.innerHTML = '';
  if (item.photo) { var img = document.createElement('img'); img.src = createTrackedUrl(item.photo); pb.appendChild(img); }
  else pb.innerHTML = '<span>Aucune photo</span>';
}

function editCurrentMercerie() { var i = findById(allMercerie, currentMercerieId); if (i) openMercerieForm(i); }

// ==================== PATRONTHÈQUE ====================
function setPatronFilter(val) {
  activePatronFilter = val || 'Tous';
  var chips = document.querySelectorAll('#patron-filter-bar .filter-chip');
  for (var i = 0; i < chips.length; i++) chips[i].classList.toggle('active', chips[i].dataset.pfilter === activePatronFilter);
  if (currentView === 'view-patrons') renderPatronList();
}

function renderPatronList() {
  revokeActiveUrls();
  var container = document.getElementById('patron-list'), empty = document.getElementById('patron-empty');
  container.innerHTML = '';
  var filtered = activePatronFilter === 'Tous' ? allPatrons : allPatrons.filter(function(p) { return p.categorie === activePatronFilter; });
  if (!filtered.length) { empty.hidden = false; return; }
  empty.hidden = true;

  filtered.forEach(function(patron) {
    var card = document.createElement('button'); card.type = 'button'; card.className = 'fabric-card';
    card.onclick = function() { openPatronDetail(patron.id, true); };
    var thumb = document.createElement('div'); thumb.className = 'fabric-thumb';
    if (patron.photo) { var img = document.createElement('img'); img.src = createTrackedUrl(patron.photo); thumb.appendChild(img); }
    else thumb.innerHTML = '<span>Patron</span>';

    var metrageTxt = patron.metrage ? metrageFmt.format(Number(patron.metrage)) + ' m' : 'Non précisé';
    var info = document.createElement('div'); info.className = 'fabric-card-info';
    info.innerHTML = '<div><h2 class="fabric-name">' + escapeHtml(patron.nom) + '</h2>' +
      '<div class="fabric-meta-row"><span class="badge-matiere">' + escapeHtml(patron.categorie) + '</span>' +
      '<span class="badge-format">' + escapeHtml(patron.format || 'PDF') + '</span>' +
      '<span class="fabric-fournisseur">' + escapeHtml(patron.marque) + '</span></div></div>' +
      '<div class="fabric-metrage-block"><span class="fabric-metrage-label">Métrage indicatif</span>' +
      '<span class="fabric-metrage-value" style="font-size:1.15rem">' + metrageTxt + '</span></div>';
    card.appendChild(thumb); card.appendChild(info); container.appendChild(card);
  });
}

function openPatronForm(patron) {
  var isEdit = Boolean(patron); currentPatronId = isEdit ? patron.id : null;
  document.getElementById('pform-title').textContent = isEdit ? 'Modifier le patron' : 'Nouveau patron';
  document.getElementById('pfield-id').value = isEdit ? patron.id : '';
  document.getElementById('pfield-nom').value = isEdit ? patron.nom : '';
  document.getElementById('pfield-marque').value = isEdit ? patron.marque : '';
  document.getElementById('pfield-metrage').value = (isEdit && patron.metrage) ? patron.metrage : '';
  document.getElementById('pfield-matieres').value = isEdit ? (patron.matieres || '') : '';
  document.getElementById('pfield-notes').value = isEdit ? (patron.notes || '') : '';
  selectPatronCat(isEdit ? patron.categorie : '');
  selectPatronFmt(isEdit ? (patron.format || 'PDF') : 'PDF');
  patronPhoto = isEdit && patron.photo ? patron.photo : null;
  showView('view-patron-form', true); renderPatronPhotoPreview();
}

function cancelPatronForm() { if (currentPatronId) openPatronDetail(currentPatronId, true); else showView('view-patrons', true); }
function selectPatronCat(v) { document.getElementById('pfield-cat').value = v; var o = document.querySelectorAll('.pcat-opt'); for (var i = 0; i < o.length; i++) o[i].classList.toggle('selected', o[i].dataset.value === v); }
function selectPatronFmt(v) { document.getElementById('pfield-fmt').value = v; var o = document.querySelectorAll('.pfmt-opt'); for (var i = 0; i < o.length; i++) o[i].classList.toggle('selected', o[i].dataset.value === v); }
function handlePatronPhotoSelected(e) { var f = (e.target.files || [])[0]; e.target.value = ''; if (f) { showToast('Préparation de la photo...'); compressImage(f).then(function(b) { patronPhoto = b; renderPatronPhotoPreview(); }); } }
function renderPatronPhotoPreview() {
  var g = document.getElementById('pphoto-preview'); g.innerHTML = ''; if (!patronPhoto) return;
  var item = document.createElement('div'); item.className = 'photo-preview-item';
  var img = document.createElement('img'); img.src = createTrackedUrl(patronPhoto);
  var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'btn-remove-photo'; rm.textContent = '×';
  rm.onclick = function() { patronPhoto = null; renderPatronPhotoPreview(); };
  item.appendChild(img); item.appendChild(rm); g.appendChild(item);
}

function handlePatronSubmit(e) {
  e.preventDefault();
  var id = document.getElementById('pfield-id').value, nom = document.getElementById('pfield-nom').value.trim();
  var marque = document.getElementById('pfield-marque').value.trim(), cat = document.getElementById('pfield-cat').value;
  var fmt = document.getElementById('pfield-fmt').value || 'PDF', metrageRaw = document.getElementById('pfield-metrage').value.replace(',', '.').trim();
  var matieres = document.getElementById('pfield-matieres').value.trim(), notes = document.getElementById('pfield-notes').value.trim();
  if (!nom) return showToast('Veuillez saisir le nom du patron.');
  if (!marque) return showToast('Veuillez saisir la marque ou le créateur.');
  if (!cat) return showToast('Veuillez choisir une catégorie.');
  var metrage = metrageRaw ? parseFloat(metrageRaw) : null;
  if (metrageRaw && (isNaN(metrage) || metrage <= 0)) return showToast('Métrage indicatif invalide.');

  var btn = document.getElementById('btn-pform-submit'); btn.disabled = true; btn.textContent = 'Enregistrement...';
  var existing = id ? findById(allPatrons, id) : null, now = Date.now(), patronId = id || genId('patron');
  dbPut(STORE_PATRONS, {
    id: patronId, nom: nom, marque: marque, categorie: cat, format: fmt,
    metrage: metrage ? round2(metrage) : null, matieres: matieres, notes: notes, photo: patronPhoto,
    createdAt: existing ? existing.createdAt : now, updatedAt: now
  }).then(refreshAllData).then(function() {
    if (id) { showToast('Patron mis à jour'); openPatronDetail(patronId, true); }
    else { showToast('Patron enregistré'); setPatronFilter('Tous'); showView('view-patrons', true); }
  }).finally(function() { btn.disabled = false; btn.textContent = 'Enregistrer'; });
}

function openPatronDetail(id, pushHistory) {
  if (pushHistory === undefined) pushHistory = true;
  var p = findById(allPatrons, id); if (!p) return showView('view-patrons', true);
  currentPatronId = id; showView('view-patron-detail', pushHistory);
  document.getElementById('pdetail-nom').textContent = p.nom;
  document.getElementById('pdetail-cat').textContent = p.categorie;
  document.getElementById('pdetail-fmt').textContent = p.format || 'PDF';
  var mBox = document.getElementById('pdetail-metrage-box');
  if (p.metrage) { mBox.hidden = false; document.getElementById('pdetail-metrage').textContent = metrageFmt.format(Number(p.metrage)) + ' m'; } else mBox.hidden = true;
  document.getElementById('pdetail-marque').textContent = p.marque;
  document.getElementById('pdetail-matieres').textContent = p.matieres || 'Non renseignées';
  document.getElementById('pdetail-notes').textContent = p.notes || 'Aucune note';
  var pb = document.getElementById('pdetail-photo'); pb.innerHTML = '';
  if (p.photo) { var img = document.createElement('img'); img.src = createTrackedUrl(p.photo); pb.appendChild(img); }
  else pb.innerHTML = '<span>Aucune photo</span>';
}
function editCurrentPatron() { var p = findById(allPatrons, currentPatronId); if (p) openPatronForm(p); }

// ==================== STUDIO LOOKS & IA ====================
function switchStudioTab(tab) { currentStudioTab = tab === 'cahier' ? 'cahier' : 'gen'; renderStudioView(); }

function renderStudioView() {
  revokeActiveUrls();
  document.getElementById('tab-studio-gen').classList.toggle('active', currentStudioTab === 'gen');
  document.getElementById('tab-studio-cahier').classList.toggle('active', currentStudioTab === 'cahier');
  document.getElementById('studio-gen-panel').hidden = (currentStudioTab !== 'gen');
  document.getElementById('studio-cahier-panel').hidden = (currentStudioTab !== 'cahier');
  if (currentStudioTab === 'gen') renderStudioSources(); else renderTrendsList();
}

function renderStudioSources() {
  var fList = document.getElementById('studio-fabrics-list'); fList.innerHTML = '';
  if (!allFabrics.length) fList.innerHTML = '<div style="font-size:.85rem;color:var(--text-sec)">Aucun tissu dans la Tissuthèque.</div>';
  else allFabrics.forEach(function(f) {
    var sel = selectedStudioFabricIds.indexOf(f.id) !== -1;
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'source-item' + (sel ? ' selected' : '');
    btn.onclick = function() { toggleStudioSelection(selectedStudioFabricIds, f.id); };
    btn.innerHTML = '<div><div style="font-weight:700;font-size:.92rem">' + escapeHtml(f.nom) + '</div><div style="font-size:.8rem;color:var(--text-sec)">' +
      escapeHtml(f.matiere) + ' · ' + metrageFmt.format(getFabricMetrage(f)) + ' m non coupé</div></div><span class="source-check">' + (sel ? '✓' : '') + '</span>';
    fList.appendChild(btn);
  });

  var pList = document.getElementById('studio-patrons-list'); pList.innerHTML = '';
  if (!allPatrons.length) pList.innerHTML = '<div style="font-size:.85rem;color:var(--text-sec)">Aucun patron dans la Patronthèque.</div>';
  else allPatrons.forEach(function(p) {
    var sel = selectedStudioPatronIds.indexOf(p.id) !== -1;
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'source-item' + (sel ? ' selected' : '');
    btn.onclick = function() { toggleStudioSelection(selectedStudioPatronIds, p.id); };
    var sub = p.marque + ' · ' + p.categorie + (p.metrage ? ' (' + metrageFmt.format(Number(p.metrage)) + ' m)' : '');
    btn.innerHTML = '<div><div style="font-weight:700;font-size:.92rem">' + escapeHtml(p.nom) + '</div><div style="font-size:.8rem;color:var(--text-sec)">' +
      escapeHtml(sub) + '</div></div><span class="source-check">' + (sel ? '✓' : '') + '</span>';
    pList.appendChild(btn);
  });
  renderStudioPhotoPreview();
}

function toggleStudioSelection(arr, id) { var i = arr.indexOf(id); if (i === -1) arr.push(id); else arr.splice(i, 1); renderStudioSources(); }
function handleStudioPhotoSelected(e) { var f = (e.target.files || [])[0]; e.target.value = ''; if (f) { showToast('Préparation de la photo...'); compressImage(f).then(function(b) { studioPhoto = b; renderStudioPhotoPreview(); }); } }
function renderStudioPhotoPreview() {
  var g = document.getElementById('studio-photo-preview'); g.innerHTML = ''; if (!studioPhoto) return;
  var item = document.createElement('div'); item.className = 'photo-preview-item';
  var img = document.createElement('img'); img.src = createTrackedUrl(studioPhoto);
  var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'btn-remove-photo'; rm.textContent = '×';
  rm.onclick = function() { studioPhoto = null; renderStudioPhotoPreview(); };
  item.appendChild(img); item.appendChild(rm); g.appendChild(item);
}

function generateLookPrompt() {
  var saison = document.getElementById('studio-saison').value, style = document.getElementById('studio-style').value;
  var insp = document.getElementById('studio-inspiration').value.trim();
  var selF = allFabrics.filter(function(f) { return selectedStudioFabricIds.indexOf(f.id) !== -1; });
  var selP = allPatrons.filter(function(p) { return selectedStudioPatronIds.indexOf(p.id) !== -1; });
  var lines = ['Tu es styliste et modéliste couture. Crée une mini-collection capsule cohérente de 10 silhouettes complètes et portables.', '', '=== CADRE CRÉATIF ===', '- Saison : ' + saison, '- Style dominant : ' + style];
  if (insp) lines.push('- Tendance / Inspiration : ' + insp);
  if (studioPhoto) lines.push('- Référence visuelle : (photo vitrine/inspiration jointe — analyse ses couleurs, volumes et matières).');
  if (selF.length) {
    lines.push('', '=== TISSUS DISPONIBLES DANS MON ATELIER ===');
    selF.forEach(function(f) { lines.push('- ' + f.nom + ' (' + f.matiere + ', ' + f.fournisseur + ') — Métrage non coupé : ' + metrageFmt.format(getFabricMetrage(f)) + ' m'); });
  }
  if (selP.length) {
    lines.push('', '=== PATRONS DE MON ATELIER À INTÉGRER ===');
    selP.forEach(function(p) { lines.push('- ' + p.nom + ' (' + p.marque + ', ' + p.categorie + (p.metrage ? ', ' + metrageFmt.format(Number(p.metrage)) + ' m' : '') + ')'); });
  }
  lines.push('', '=== POUR CHACUNE DES 10 SILHOUETTES (1 à 10) ===', '1. Titre du look', '2. Pièces et associations (tissus/patrons de l’atelier + pièces complémentaires)', '3. Palette de couleurs et harmonies de textures', '4. Détails de coupe, finitions couture et mercerie', '5. Chaussures et accessoires', 'Vérifie que les métrages disponibles suffisent pour les pièces proposées.');
  document.getElementById('studio-prompt-output').value = lines.join('\n');
  document.getElementById('studio-result-card').hidden = false;
  showToast('Prompt (~10 silhouettes) généré');
}

function copyToClipboard(text) {
  if (!text) return showToast('Rien à copier.');
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function() { showToast('Prompt copié !'); }).catch(function() { fallbackCopy(text); });
  else fallbackCopy(text);
}
function fallbackCopy(text) {
  try {
    var ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.focus(); ta.select(); document.execCommand('copy'); document.body.removeChild(ta); showToast('Prompt copié !');
  } catch (e) { showToast('Sélectionnez le texte pour le copier.'); }
}
function copyCurrentPrompt() { copyToClipboard(document.getElementById('studio-prompt-output').value); }

function saveToTrendsBook() {
  var promptText = document.getElementById('studio-prompt-output').value.trim();
  if (!promptText) return showToast('Générez d’abord un prompt.');
  var now = Date.now();
  dbPut(STORE_TENDANCES, {
    id: genId('trend'), saison: document.getElementById('studio-saison').value, style: document.getElementById('studio-style').value,
    inspiration: document.getElementById('studio-inspiration').value.trim(),
    tissusNoms: allFabrics.filter(function(f) { return selectedStudioFabricIds.indexOf(f.id) !== -1; }).map(function(f) { return f.nom; }),
    patronsNoms: allPatrons.filter(function(p) { return selectedStudioPatronIds.indexOf(p.id) !== -1; }).map(function(p) { return p.nom; }),
    prompt: promptText, photo: studioPhoto, createdAt: now, updatedAt: now
  }).then(refreshAllData).then(function() { showToast('Enregistré au Cahier de tendances'); switchStudioTab('cahier'); });
}

function renderTrendsList() {
  var listEl = document.getElementById('trends-list'), emptyEl = document.getElementById('trends-empty');
  listEl.innerHTML = ''; if (!allTendances.length) { emptyEl.hidden = false; return; } emptyEl.hidden = true;
  allTendances.forEach(function(t) {
    var card = document.createElement('div'); card.className = 'trend-card';
    if (t.photo) { var img = document.createElement('img'); img.className = 'trend-photo'; img.src = createTrackedUrl(t.photo); card.appendChild(img); }
    var sources = [];
    if (t.tissusNoms && t.tissusNoms.length) sources.push('Tissus : ' + t.tissusNoms.join(', '));
    if (t.patronsNoms && t.patronsNoms.length) sources.push('Patrons : ' + t.patronsNoms.join(', '));
    var meta = document.createElement('div');
    meta.innerHTML = '<div class="fabric-meta-row" style="margin-bottom:6px"><span class="badge-matiere">' + escapeHtml(t.saison) + '</span>' +
      '<span class="badge-format">' + escapeHtml(t.style) + '</span><span style="font-size:.8rem;color:var(--text-sec);margin-left:auto">' + dateFmt.format(new Date(t.createdAt)) + '</span></div>' +
      (t.inspiration ? '<div style="font-size:.9rem;font-weight:700;margin-bottom:4px">' + escapeHtml(t.inspiration) + '</div>' : '') +
      (sources.length ? '<div style="font-size:.8rem;color:var(--text-sec)">' + escapeHtml(sources.join(' · ')) + '</div>' : '');
    card.appendChild(meta);
    var pBox = document.createElement('div'); pBox.className = 'trend-prompt-box'; pBox.textContent = t.prompt; card.appendChild(pBox);
    var actions = document.createElement('div'); actions.className = 'trend-actions';
    var btnCopy = document.createElement('button'); btnCopy.type = 'button'; btnCopy.className = 'btn-primary'; btnCopy.textContent = 'Copier à nouveau';
    btnCopy.onclick = function() { copyToClipboard(t.prompt); };
    var btnDel = document.createElement('button'); btnDel.type = 'button'; btnDel.className = 'btn-danger-outline'; btnDel.textContent = 'Supprimer';
    btnDel.onclick = function() { pendingDeleteTrendId = t.id; askDelete('tendance'); };
    actions.appendChild(btnCopy); actions.appendChild(btnDel); card.appendChild(actions); listEl.appendChild(card);
  });
}

// ==================== SUPPRESSION & DÉMARRAGE ====================
function askDelete(kind) {
  pendingDeleteKind = kind;
  var titles = { mercerie: 'Supprimer cette mercerie ?', patron: 'Supprimer ce patron ?', tendance: 'Supprimer ce look du cahier ?', tissu: 'Supprimer ce tissu ?' };
  var descs = { mercerie: 'Cet article et sa photo seront supprimés.', patron: 'La fiche patron et son visuel seront supprimés.', tendance: 'Ce prompt et sa photo seront supprimés.', tissu: 'La fiche, ses photos, sa vidéo et ses coupes seront supprimées.' };
  document.getElementById('modal-del-title').textContent = titles[kind] || 'Supprimer ?';
  document.getElementById('modal-del-desc').textContent = descs[kind] || '';
  document.getElementById('confirm-modal').hidden = false;
}
function closeModal() { document.getElementById('confirm-modal').hidden = true; }
function confirmDelete() {
  closeModal();
  if (pendingDeleteKind === 'mercerie' && currentMercerieId) {
    dbDelete(STORE_MERCERIE, currentMercerieId).then(function() { currentMercerieId = null; currentTab = 'mercerie'; return refreshAllData(); }).then(function() { showToast('Mercerie supprimée'); showView('view-list', true); });
  } else if (pendingDeleteKind === 'patron' && currentPatronId) {
    dbDelete(STORE_PATRONS, currentPatronId).then(function() { currentPatronId = null; return refreshAllData(); }).then(function() { showToast('Patron supprimé'); showView('view-patrons', true); });
  } else if (pendingDeleteKind === 'tendance' && pendingDeleteTrendId) {
    var tid = pendingDeleteTrendId; pendingDeleteTrendId = null;
    dbDelete(STORE_TENDANCES, tid).then(refreshAllData).then(function() { showToast('Entrée supprimée'); });
  } else if (currentDetailId) {
    dbDelete(STORE_TISSUS, currentDetailId).then(function() { currentDetailId = null; currentTab = 'tissus'; return refreshAllData(); }).then(function() { showToast('Tissu supprimé'); showView('view-list', true); });
  }
}

try { if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(function() {}); } catch (e) {}
try { history.replaceState({ view: 'view-home', tab: 'tissus', studioTab: 'gen' }, ''); } catch (e) {}
refreshAllData().catch(function() {});