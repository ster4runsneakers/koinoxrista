/* Συγχρονισμός Κοινόχρηστων με Google (προαιρετικός). Χωρίς σύνδεση η εφαρμογή δουλεύει όπως πριν, μόνο στη συσκευή. */
(function (root) {
  'use strict';

  var ALLOWED_EMAIL = 'oikoslabs.apps@gmail.com';
  var SDK = 'https://www.gstatic.com/firebasejs/12.6.0/';
  var CONFIG = {
    apiKey: 'AIzaSyDUsrKgIdR2n9lcQcbW4cb5R-XZPwAiJc8',
    authDomain: 'koinoxrista-sync.firebaseapp.com',
    projectId: 'koinoxrista-sync',
    storageBucket: 'koinoxrista-sync.firebasestorage.app',
    messagingSenderId: '532450926208',
    appId: '1:532450926208:web:df745a9fa009cc4296d065'
  };
  var DATA_KEY = 'koinoxrista.v1';
  var META_KEY = 'koinoxrista.sync.meta';
  var PRE_BACKUP_KEY = 'koinoxrista_pre_sync_backup';
  var DEBOUNCE = 400;

  // ---------- καθαρή λογική (δοκιμάζεται και στο node) ----------
  function stable(v) {
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object') {
      return '{' + Object.keys(v).sort().filter(function (k) { return v[k] !== undefined; }).map(function (k) { return JSON.stringify(k) + ':' + stable(v[k]); }).join(',') + '}';
    }
    return JSON.stringify(v);
  }
  // Το περιεχόμενο χωρίς τα πεδία συγχρονισμού.
  function contentOf(data) {
    if (!data || typeof data !== 'object') return null;
    var c = JSON.parse(JSON.stringify(data));
    delete c.updatedAt;
    delete c.syncDeviceId;
    return c;
  }
  function fingerprint(data) { var c = contentOf(data); return c ? stable(c) : ''; }

  function sameApartments(a, defs) {
    if (!Array.isArray(a) || !Array.isArray(defs) || a.length !== defs.length) return false;
    for (var i = 0; i < a.length; i++) {
      var x = a[i] || {}, y = defs[i] || {};
      if (String(x.code) !== String(y.code)) return false;
      var ks = ['k', 'e', 't', 'p'];
      for (var j = 0; j < ks.length; j++) {
        var xv = x[ks[j]] == null ? '' : String(x[ks[j]]).replace(',', '.');
        var yv = y[ks[j]] == null ? '' : String(y[ks[j]]);
        if (parseFloat(xv) !== parseFloat(yv) && !(xv === '' && yv === '')) return false;
      }
    }
    return true;
  }
  // Έχει η συσκευή πραγματικά στοιχεία (μήνες, κινήσεις, ονόματα, αλλαγές);
  function hasContent(data, defaultApartments) {
    if (!data || typeof data !== 'object') return false;
    if (Array.isArray(data.months) && data.months.length) return true;
    if (Array.isArray(data.entries) && data.entries.length) return true;
    if (Array.isArray(data.ledgerPayments) && data.ledgerPayments.length) return true;
    if (Array.isArray(data.reserveAdjustments) && data.reserveAdjustments.length) return true;
    if (data.cashbox && ((Array.isArray(data.cashbox.outflows) && data.cashbox.outflows.length) || Number(data.cashbox.openingBalance) || Number(data.cashbox.reserveInitial))) return true;
    if (String(data.buildingName || '').trim() || String(data.managerName || '').trim()) return true;
    var apts = Array.isArray(data.apartments) ? data.apartments : [];
    if (apts.some(function (a) { return String((a && a.name) || '').trim() || String((a && a.ownerName) || '').trim() || Number(String((a && a.openingBalance) || 0).replace(',', '.')) || Number(String((a && a.ownerOpeningBalance) || 0).replace(',', '.')); })) return true;
    if (defaultApartments && apts.length && !sameApartments(apts, defaultApartments)) return true;
    return false;
  }
  function counts(data) {
    data = data || {};
    var apts = Array.isArray(data.apartments) ? data.apartments : [];
    var pays = 0;
    (data.months || []).forEach(function (m) { pays += ((m && m.payments) || []).length; });
    return {
      months: (data.months || []).length,
      payments: pays + (data.ledgerPayments || []).length,
      entries: (data.entries || []).length,
      names: apts.filter(function (a) { return String((a && a.name) || '').trim() || String((a && a.ownerName) || '').trim(); }).length
    };
  }

  function isAllowedUser(user) {
    if (!user || !user.email) return false;
    return String(user.email).trim().toLowerCase() === ALLOWED_EMAIL && user.emailVerified === true;
  }

  function cloudDataOf(cloud) {
    if (!cloud) return null;
    if (typeof cloud.json === 'string') { try { return JSON.parse(cloud.json); } catch (e) { return null; } }
    if (cloud.data && typeof cloud.data === 'object') return cloud.data;
    return null;
  }

  /*
   * Απόφαση στον πρώτο συγχρονισμό μετά τη σύνδεση (ή όταν δεν ξέρουμε τι είχε συγχρονιστεί).
   * cloud: το έγγραφο του cloud ή null αν δεν υπάρχει.
   * Επιστρέφει: 'upload' | 'download' | 'conflict' | 'same' | 'none'
   */
  function decideInitial(local, cloud, defaultApartments) {
    var localHas = hasContent(local, defaultApartments);
    if (!cloud) return localHas ? 'upload' : 'none';
    var cd = cloudDataOf(cloud);
    var cloudHas = hasContent(cd, defaultApartments);
    if (!cloudHas) return localHas ? 'upload' : 'none'; // ποτέ άδειο cloud πάνω σε γεμάτη συσκευή
    if (!localHas) return 'download';
    if (fingerprint(local) === fingerprint(cd)) return 'same';
    return 'conflict';
  }

  /*
   * Απόφαση όταν έρχεται αλλαγή από το cloud σε συσκευή που έχει ήδη συγχρονιστεί.
   * meta: { lastSyncedFp, pending }
   * Επιστρέφει: 'ignore' | 'apply' | 'push' | 'conflict' | 'same' | 'none'
   */
  function decideRemote(local, cloud, meta, deviceId, defaultApartments) {
    meta = meta || {};
    if (!cloud) return hasContent(local, defaultApartments) ? 'push' : 'none';
    var cd = cloudDataOf(cloud);
    var lfp = fingerprint(local), cfp = fingerprint(cd);
    if (lfp === cfp) return 'same';
    if (cloud.lastDeviceId && deviceId && cloud.lastDeviceId === deviceId) return 'ignore'; // ηχώ της ίδιας συσκευής
    if (!hasContent(cd, defaultApartments) && hasContent(local, defaultApartments)) return 'push';
    var localChanged = !!meta.pending || (meta.lastSyncedFp != null && meta.lastSyncedFp !== lfp);
    if (localChanged) {
      if (meta.lastSyncedFp != null && meta.lastSyncedFp === cfp) return 'push'; // το cloud δεν άλλαξε, μόνο εμείς
      return 'conflict';
    }
    return 'apply';
  }

  var Logic = {
    ALLOWED_EMAIL: ALLOWED_EMAIL,
    stable: stable, fingerprint: fingerprint, hasContent: hasContent, counts: counts,
    isAllowedUser: isAllowedUser, cloudDataOf: cloudDataOf,
    decideInitial: decideInitial, decideRemote: decideRemote
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = Logic; }
  root.KoinSyncLogic = Logic;
  if (typeof document === 'undefined') return;

  // ---------- εφαρμογή ----------
  var app = null; // { getData, replaceData, toast }
  var state = { status: 'off', user: null, error: '' };
  var fb = null, auth = null, fs = null, docRef = null, unsub = null;
  var meta = loadMeta();
  var timer = null, pushing = false, pushAgain = false, resolving = false, modalOpen = false, sdkLoading = null;
  var deferredRemote = null;

  function loadMeta() {
    var m = {};
    try { m = JSON.parse(localStorage.getItem(META_KEY) || '{}') || {}; } catch (e) { m = {}; }
    if (!m.deviceId) m.deviceId = 'd-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    return m;
  }
  function saveMeta() { try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch (e) {} }
  saveMeta();

  function defaults() { return root.KoinCalc && root.KoinCalc.DEFAULT_APARTMENTS; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmtWhen(ts) {
    var n = typeof ts === 'number' ? ts : Date.parse(ts);
    if (!isFinite(n)) return '—';
    var d = new Date(n);
    var p = function (x) { return String(x).padStart(2, '0'); };
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function setStatus(s, err) {
    state.status = s; state.error = err || '';
    paint();
  }
  function statusText() {
    if (!state.user) return 'Σύνδεση Google';
    if (meta.conflict) return 'Επιλογή εκκρεμεί';
    if (state.status === 'syncing') return 'Συγχρονίζεται…';
    if (state.status === 'offline' || state.status === 'pending') return 'Εκτός σύνδεσης';
    if (state.status === 'error') return 'Σφάλμα συγχρονισμού';
    return 'Συγχρονισμένο';
  }

  function paint() {
    var b = document.getElementById('syncBtn');
    if (b) {
      var t = statusText();
      b.className = 'sync-pill ' + (!state.user ? 'out' : (meta.conflict ? 'conflict' : state.status));
      b.innerHTML = '<span class="sync-dot" aria-hidden="true"></span><span class="sync-txt">' + esc(t) + '</span>';
      b.setAttribute('aria-label', state.user ? 'Συγχρονισμός: ' + t : 'Σύνδεση Google');
      b.title = state.user ? (state.user.email || '') : 'Σύνδεση με Google για συγχρονισμό';
    }
    var box = document.getElementById('syncSettings');
    if (box) { box.innerHTML = settingsHtml(); bindSettings(); }
  }

  function preBackupInfo() { try { return localStorage.getItem(PRE_BACKUP_KEY); } catch (e) { return null; } }

  function settingsHtml() {
    var h = '<h2>Συγχρονισμός με Google</h2>';
    if (!state.user) {
      h += '<p class="muted">Σύνδεσε κινητό και υπολογιστή με τον ίδιο λογαριασμό Google, ώστε ό,τι περνάς στο ένα να φαίνεται αυτόματα στο άλλο. Χωρίς σύνδεση η εφαρμογή δουλεύει κανονικά, μόνο σε αυτή τη συσκευή.</p>';
      h += '<button class="btn pri block" id="syncSignIn">Σύνδεση Google</button>';
      if (state.error) h += '<p class="warn" style="margin-top:8px">' + esc(state.error) + '</p>';
    } else {
      h += '<div class="kv"><span>Λογαριασμός</span><span>' + esc(state.user.email || '') + '</span></div>';
      h += '<div class="kv"><span>Κατάσταση</span><span><b>' + esc(statusText()) + '</b></span></div>';
      if (meta.lastSyncAt) h += '<div class="kv"><span>Τελευταίος συγχρονισμός</span><span>' + esc(fmtWhen(meta.lastSyncAt)) + '</span></div>';
      if (state.error) h += '<p class="warn">' + esc(state.error) + '</p>';
      if (meta.conflict) h += '<button class="btn pri block" id="syncResolve" style="margin-top:8px">Επιλογή δεδομένων</button>';
      h += '<div class="row" style="margin-top:10px"><button class="btn" id="syncNow">Συγχρονισμός τώρα</button><button class="btn" id="syncSignOut">Αποσύνδεση</button></div>';
      if (preBackupInfo()) h += '<button class="btn small block" id="syncPreDl" style="margin-top:8px">Λήψη αντιγράφου πριν τον συγχρονισμό</button>';
    }
    return h;
  }

  function bindSettings() {
    var on = function (id, fn) { var el = document.getElementById(id); if (el) el.onclick = fn; };
    on('syncSignIn', signIn);
    on('syncSignOut', signOut);
    on('syncNow', function () { manualSync(); });
    on('syncResolve', function () { if (meta.conflict) showConflict(meta.conflictCloud); });
    on('syncPreDl', downloadPreBackup);
  }

  function downloadPreBackup() {
    var s = preBackupInfo();
    if (!s) return;
    try {
      var o = JSON.parse(s);
      var blob = new Blob([JSON.stringify(o.data || o, null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'koinoxrista-prin-synchronismo.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    } catch (e) {}
  }

  function savePreBackup(reason) {
    try {
      localStorage.setItem(PRE_BACKUP_KEY, JSON.stringify({ savedAt: new Date().toISOString(), reason: reason, data: app.getData() }));
    } catch (e) {}
  }

  // ---------- SDK ----------
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = function () { res(); };
      s.onerror = function () { rej(new Error('load ' + src)); };
      document.head.appendChild(s);
    });
  }
  function loadSdk() {
    if (sdkLoading) return sdkLoading;
    sdkLoading = Promise.resolve()
      .then(function () { return root.firebase && root.firebase.app ? null : loadScript(SDK + 'firebase-app-compat.js'); })
      .then(function () { return root.firebase.auth ? null : loadScript(SDK + 'firebase-auth-compat.js'); })
      .then(function () { return root.firebase.firestore ? null : loadScript(SDK + 'firebase-firestore-compat.js'); })
      .then(function () {
        if (!fb) {
          fb = root.firebase.apps && root.firebase.apps.length ? root.firebase.app() : root.firebase.initializeApp(CONFIG);
          auth = root.firebase.auth();
          fs = root.firebase.firestore();
          docRef = fs.collection('koinoxrista').doc('main');
        }
      });
    sdkLoading.catch(function () { sdkLoading = null; });
    return sdkLoading;
  }

  function provider() {
    var p = new root.firebase.auth.GoogleAuthProvider();
    p.setCustomParameters({ prompt: 'select_account' });
    return p;
  }

  function signIn() {
    state.error = '';
    setStatus('syncing');
    loadSdk().then(function () {
      return auth.signInWithPopup(provider()).catch(function (e) {
        var code = (e && e.code) || '';
        if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment' || code === 'auth/web-storage-unsupported' || code === 'auth/cancelled-popup-request') {
          return auth.signInWithRedirect(provider());
        }
        throw e;
      });
    }).then(function () { paint(); }).catch(function (e) {
      var code = (e && e.code) || '';
      if (code === 'auth/popup-closed-by-user') { setStatus('off'); return; }
      state.error = 'Η σύνδεση δεν ολοκληρώθηκε. Δοκίμασε ξανά.';
      setStatus('error', state.error);
    });
  }

  function signOut() {
    stopListening();
    var done = function () { state.user = null; state.error = ''; setStatus('off'); if (app) app.toast('Έγινε αποσύνδεση. Τα στοιχεία μένουν σε αυτή τη συσκευή.'); };
    if (auth) auth.signOut().then(done, done); else done();
  }

  function rejectUser() {
    stopListening();
    state.user = null;
    var msg = 'Η πρόσβαση επιτρέπεται μόνο στον εξουσιοδοτημένο λογαριασμό.';
    var after = function () {
      state.error = msg; setStatus('off');
      if (app) app.toast(msg);
      alert(msg);
    };
    if (auth) auth.signOut().then(after, after); else after();
  }

  // ---------- συγχρονισμός ----------
  function stopListening() { if (unsub) { try { unsub(); } catch (e) {} unsub = null; } resolving = false; }

  function startListening() {
    stopListening();
    resolving = true;
    unsub = docRef.onSnapshot({ includeMetadataChanges: true }, function (snap) {
      if (snap.metadata && snap.metadata.hasPendingWrites) return; // δική μας εγγραφή που δεν έχει επιβεβαιωθεί
      var cloud = snap.exists ? snap.data() : null;
      if (resolving) {
        // Εκτός σύνδεσης, χωρίς αντίγραφο του cloud στη συσκευή: δεν ξέρουμε αν το cloud είναι άδειο. Περιμένουμε τον server.
        if (!snap.exists && fromCache(snap) && !navigator.onLine) { setStatus('offline'); return; }
        resolving = false;
        initialResolve(cloud);
        return;
      }
      onRemote(cloud);
    }, function (err) {
      resolving = false;
      var code = (err && err.code) || '';
      setStatus('error', code === 'permission-denied' ? 'Δεν επιτρέπεται η πρόσβαση για αυτόν τον λογαριασμό.' : 'Δεν έγινε σύνδεση με το cloud. Θα ξαναδοκιμάσει.');
    });
  }

  function fromCache(snap) { return !!(snap && snap.metadata && snap.metadata.fromCache); }

  function initialResolve(cloud) {
    if (meta.conflict) { showConflict(cloud); return; }
    if (meta.syncedOnce && meta.lastSyncedFp != null) { handleDecision(decideRemote(app.getData(), cloud, meta, meta.deviceId, defaults()), cloud); return; }
    handleDecision(decideInitial(app.getData(), cloud, defaults()), cloud);
  }

  function editing() {
    var el = document.activeElement;
    return !!(el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT'));
  }

  function onRemote(cloud) {
    if (modalOpen) { meta.conflictCloud = cloud; return; }
    if (editing()) { deferredRemote = { cloud: cloud }; return; } // μην αλλάξεις τη σελίδα ενώ γράφει
    var local = app.getData();
    if (meta.conflict) { meta.conflictCloud = cloud; return; }
    if (!meta.syncedOnce) { handleDecision(decideInitial(local, cloud, defaults()), cloud); return; }
    handleDecision(decideRemote(local, cloud, meta, meta.deviceId, defaults()), cloud);
  }
  document.addEventListener('focusout', function () {
    setTimeout(function () {
      if (!deferredRemote || editing() || !state.user) return;
      var c = deferredRemote.cloud; deferredRemote = null;
      onRemote(c);
    }, 50);
  });

  function handleDecision(d, cloud) {
    if (d === 'upload' || d === 'push') { pushNow(); return; }
    if (d === 'download' || d === 'apply') { applyCloud(cloud); return; }
    if (d === 'conflict') { showConflict(cloud); return; }
    if (d === 'same') {
      markSynced(fingerprint(app.getData()));
      if (meta.pending) { meta.pending = false; saveMeta(); }
      return;
    }
    if (d === 'ignore' && meta.pending) { schedulePush(); return; }
    setStatus(navigator.onLine ? 'synced' : 'offline');
  }

  function markSynced(fp) {
    meta.syncedOnce = true;
    meta.lastSyncedFp = fp;
    meta.pending = false;
    meta.lastSyncAt = Date.now();
    saveMeta();
    setStatus('synced');
  }

  function applyCloud(cloud) {
    var cd = cloudDataOf(cloud);
    if (!cd) return;
    var local = app.getData();
    // Ασφάλεια: ποτέ άδειο cloud πάνω σε συσκευή με στοιχεία.
    if (!hasContent(cd, defaults()) && hasContent(local, defaults())) { pushNow(); return; }
    // Αντικατάσταση στοιχείων που δεν είχαν συγχρονιστεί ποτέ: κράτα αντίγραφο.
    if (hasContent(local, defaults()) && fingerprint(local) !== fingerprint(cd) && (!meta.syncedOnce || meta.lastSyncedFp !== fingerprint(local))) savePreBackup('download');
    app.replaceData(cd);
    markSynced(fingerprint(app.getData()));
    if (app) app.toast('Τα στοιχεία ενημερώθηκαν από τον συγχρονισμό.');
  }

  function schedulePush() {
    if (!state.user || !docRef) return;
    clearTimeout(timer);
    timer = setTimeout(pushNow, DEBOUNCE);
  }

  function pushNow() {
    if (!state.user || !docRef) return Promise.resolve();
    if (modalOpen || meta.conflict) return Promise.resolve();
    if (pushing) { pushAgain = true; return Promise.resolve(); }
    var data = app.getData();
    var fp = fingerprint(data);
    pushing = true;
    setStatus('syncing');
    var payload = { json: JSON.stringify(data), updatedAt: Date.now(), lastDeviceId: meta.deviceId };
    return docRef.set(payload).then(function () {
      pushing = false;
      meta.syncedOnce = true;
      meta.lastSyncedFp = fp;
      meta.lastSyncAt = Date.now();
      var changedMeanwhile = fingerprint(app.getData()) !== fp;
      meta.pending = changedMeanwhile;
      saveMeta();
      setStatus(changedMeanwhile ? 'syncing' : 'synced');
      if (pushAgain || changedMeanwhile) { pushAgain = false; schedulePush(); }
    }).catch(function (err) {
      pushing = false; pushAgain = false;
      meta.pending = true; saveMeta();
      var code = (err && err.code) || '';
      if (code === 'permission-denied') setStatus('error', 'Δεν επιτρέπεται η πρόσβαση για αυτόν τον λογαριασμό.');
      else setStatus('offline');
    });
  }

  function localChanged() {
    if (!state.user) return;
    meta.pending = true;
    var d = app.getData();
    d.updatedAt = Date.now();
    try { localStorage.setItem(DATA_KEY, JSON.stringify(d)); } catch (e) {}
    saveMeta();
    if (!navigator.onLine) { setStatus('offline'); return; }
    if (meta.conflict || modalOpen) return;
    setStatus('syncing');
    schedulePush();
  }

  function manualSync() {
    if (!state.user || !docRef) { if (app && !state.user) signIn(); return; }
    setStatus('syncing');
    docRef.get({ source: 'server' }).then(function (snap) {
      var cloud = snap.exists ? snap.data() : null;
      var local = app.getData();
      if (meta.conflict) { showConflict(cloud); return; }
      var d = (meta.syncedOnce && meta.lastSyncedFp != null) ? decideRemote(local, cloud, meta, meta.deviceId, defaults()) : decideInitial(local, cloud, defaults());
      if (d === 'ignore') d = meta.pending ? 'push' : 'same';
      if (d === 'same' && meta.pending && fingerprint(local) !== (cloud ? fingerprint(cloudDataOf(cloud)) : '')) d = 'push';
      handleDecision(d, cloud);
      if (d === 'same') app.toast('Όλα είναι συγχρονισμένα.');
    }).catch(function () { setStatus('offline'); app.toast('Δεν υπάρχει σύνδεση με το cloud τώρα.'); });
  }

  // ---------- επιλογή όταν υπάρχουν διαφορετικά στοιχεία και στα δύο ----------
  function summaryHtml(title, data, when) {
    var c = counts(data);
    return '<div class="sync-side"><b>' + esc(title) + '</b>' +
      '<div>' + c.months + ' μήνες · ' + c.payments + ' πληρωμές · ' + c.entries + ' χρεώσεις/πιστώσεις</div>' +
      '<div class="muted">Τελευταία αλλαγή: ' + esc(when) + '</div></div>';
  }
  function showConflict(cloud) {
    meta.conflict = true;
    meta.conflictCloud = cloud || null;
    saveMeta();
    setStatus('conflict');
    if (modalOpen || document.getElementById('syncConflict')) return;
    modalOpen = true;
    savePreBackup('conflict');
    var local = app.getData();
    var cd = cloudDataOf(cloud) || {};
    var ov = document.createElement('div');
    ov.className = 'sync-overlay no-print';
    ov.id = 'syncConflict';
    ov.innerHTML = '<div class="sync-modal" role="dialog" aria-modal="true">' +
      '<h2>Βρέθηκαν δεδομένα και σε αυτή τη συσκευή και στο cloud</h2>' +
      '<p>Διάλεξε ποια θα κρατηθούν. Πριν από την επιλογή κρατήθηκε αντίγραφο των στοιχείων αυτής της συσκευής, οπότε δεν χάνεται τίποτα.</p>' +
      summaryHtml('Αυτή η συσκευή', local, local.updatedAt ? fmtWhen(local.updatedAt) : '—') +
      summaryHtml('Cloud', cd, cloud && cloud.updatedAt ? fmtWhen(cloud.updatedAt) : '—') +
      '<button class="btn pri block" id="syncKeepCloud">Κράτα του cloud</button>' +
      '<button class="btn block" id="syncKeepLocal" style="margin-top:8px">Ανέβασε αυτής της συσκευής</button>' +
      '<button class="btn small block" id="syncLater" style="margin-top:8px">Απόφαση αργότερα</button>' +
      '</div>';
    document.body.appendChild(ov);
    var close = function () { modalOpen = false; ov.remove(); paint(); };
    document.getElementById('syncKeepCloud').onclick = function () {
      var c = meta.conflictCloud;
      var cd2 = cloudDataOf(c);
      if (!cd2) { app.toast('Δεν βρέθηκαν στοιχεία στο cloud.'); return; }
      savePreBackup('choose-cloud');
      meta.conflict = false; meta.conflictCloud = null; saveMeta();
      close();
      app.replaceData(cd2);
      markSynced(fingerprint(app.getData()));
      app.toast('Κρατήθηκαν τα στοιχεία του cloud.');
    };
    document.getElementById('syncKeepLocal').onclick = function () {
      meta.conflict = false; meta.conflictCloud = null; saveMeta();
      close();
      pushNow().then(function () { app.toast('Ανέβηκαν τα στοιχεία αυτής της συσκευής.'); });
    };
    document.getElementById('syncLater').onclick = function () {
      close();
      setStatus('conflict');
      app.toast('Ο συγχρονισμός περιμένει την επιλογή σου (Ρυθμίσεις).');
    };
  }

  // ---------- εκκίνηση ----------
  function onUser(user) {
    meta.wasSignedIn = !!user && isAllowedUser(user); saveMeta();
    if (user && !isAllowedUser(user)) { rejectUser(); return; }
    if (!user) { stopListening(); state.user = null; setStatus('off'); return; }
    state.user = { email: user.email };
    state.error = '';
    setStatus(navigator.onLine ? 'syncing' : 'offline');
    startListening();
  }

  function init(hooks) {
    app = hooks;
    var hdr = document.querySelector('header.top');
    if (hdr && !document.getElementById('syncBtn')) {
      var b = document.createElement('button');
      b.id = 'syncBtn'; b.type = 'button'; b.className = 'sync-pill out';
      hdr.insertBefore(b, document.getElementById('settingsBtn'));
      b.onclick = function () {
        if (!state.user) signIn();
        else location.hash = '#/settings';
      };
    }
    paint();
    window.addEventListener('online', function () {
      if (!state.user) return;
      if (resolving) { startListening(); return; }
      if (meta.conflict) return;
      if (meta.pending) manualSync();
      else setStatus('synced');
    });
    window.addEventListener('offline', function () { if (state.user) setStatus('offline'); });

    loadSdk().then(function () {
      return auth.getRedirectResult().catch(function () { return null; });
    }).then(function () {
      auth.onAuthStateChanged(onUser);
    }).catch(function () {
      paint(); // χωρίς internet: η εφαρμογή δουλεύει κανονικά τοπικά
    });
  }

  root.KoinSync = {
    init: init,
    localChanged: localChanged,
    settingsHtml: function () { return '<div class="card" id="syncSettings">' + settingsHtml() + '</div>'; },
    afterRender: function () { bindSettings(); },
    state: state
  };
})(typeof window !== 'undefined' ? window : globalThis);
