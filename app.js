/* Κοινόχρηστα – όλα αποθηκεύονται μόνο στη συσκευή (localStorage). */
(function () {
  'use strict';
  var C = window.KoinCalc;
  var KEY = 'koinoxrista.v1';
  var MONTHS = ['Ιανουάριος','Φεβρουάριος','Μάρτιος','Απρίλιος','Μάιος','Ιούνιος','Ιούλιος','Αύγουστος','Σεπτέμβριος','Οκτώβριος','Νοέμβριος','Δεκέμβριος'];
  var CATS = C.CATEGORIES;

  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmt(n) { return C.formatMoney(n); }
  function fmtIn(v) { // τιμή για πεδίο: με κόμμα
    if (v === '' || v == null) return '';
    return String(v).replace('.', ',');
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function fresh() {
    return { version: 1, apartments: clone(C.DEFAULT_APARTMENTS), months: [] };
  }
  function load() {
    try {
      var s = localStorage.getItem(KEY);
      if (s) { var d = JSON.parse(s); if (d && Array.isArray(d.months) && Array.isArray(d.apartments)) return d; }
    } catch (e) {}
    return fresh();
  }
  var db = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { toast('Δεν αποθηκεύτηκε. Η μνήμη είναι γεμάτη;'); } }

  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.hidden = true; }, 2200);
  }

  // ---------- μήνες ----------
  function monthKey(m) {
    var p = String(m.title || '').trim().split(/\s+/);
    var mi = MONTHS.indexOf(p[0]);
    var y = parseInt(p[p.length - 1], 10);
    if (mi >= 0 && isFinite(y)) return y * 12 + mi;
    return -1;
  }
  function sortedMonths() {
    return db.months.slice().sort(function (a, b) {
      var ka = monthKey(a), kb = monthKey(b);
      if (ka >= 0 && kb >= 0) return kb - ka;
      return (b.created || 0) - (a.created || 0);
    });
  }
  function prevOf(m) {
    var k = monthKey(m);
    if (k < 0) return null;
    var best = null;
    db.months.forEach(function (o) {
      if (o.id === m.id) return;
      var ko = monthKey(o);
      if (ko >= 0 && ko < k && (!best || ko > monthKey(best))) best = o;
    });
    return best;
  }
  function latestMonth() { return sortedMonths()[0] || null; }
  function nextTitle() {
    var l = latestMonth();
    var k = l ? monthKey(l) : -1;
    if (k < 0) { var d = new Date(); return MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
    k += 1;
    return MONTHS[k % 12] + ' ' + Math.floor(k / 12);
  }
  function findMonth(id) { return db.months.filter(function (m) { return m.id === id; })[0]; }
  function calc(m) { return C.calculate(m, db.apartments); }

  // Λογιστική πετρελαίου (απόθεμα): η αγορά καταγράφεται αλλά δεν χρεώνεται· χρεώνεται η κατανάλωση.
  function bookLines(o) {
    var lt = function (v) { return C.formatMoney(v, v % 1 ? 1 : 0); };
    return '<div class="bk"><span>Αγορά πετρελαίου: ' + lt(o.bought) + ' λίτρα × ' + C.formatMoney(o.price, 4) + ' €</span><span>' + fmt(C.round2(o.bought * o.price)) + ' € <i class="tag">δεν χρεώνεται</i></span></div>' +
      '<div class="bk"><span>Κατανάλωση πετρελαίου: ' + lt(o.liters) + ' λίτρα × ' + C.formatMoney(o.price, 4) + ' €</span><span><b>' + fmt(o.value) + ' €</b> <i class="tag on">χρεώνεται</i></span></div>';
  }

  // ---------- πλοήγηση ----------
  var app = document.getElementById('app');
  function go(hash) { location.hash = hash; }
  window.addEventListener('hashchange', render);

  function setHeader(title, back) {
    document.getElementById('title').textContent = title;
    var b = document.getElementById('backBtn');
    b.hidden = !back;
    b.onclick = function () { go(back || '#/'); };
  }
  document.getElementById('settingsBtn').onclick = function () { go('#/settings'); };

  function render() {
    var h = location.hash || '#/';
    var parts = h.replace(/^#\/?/, '').split('/');
    window.scrollTo(0, 0);
    if (parts[0] === 'm' && parts[1]) {
      var m = findMonth(parts[1]);
      if (!m) return go('#/');
      if (parts[2] === 'results') return viewResults(m);
      return viewMonth(m);
    }
    if (parts[0] === 'new') return viewNew();
    if (parts[0] === 'settings') return viewSettings();
    if (parts[0] === 'backup') return viewBackup();
    return viewList();
  }

  // ---------- λίστα μηνών ----------
  function viewList() {
    setHeader('Κοινόχρηστα', null);
    var ms = sortedMonths();
    var html = '<button class="btn pri block" id="newBtn">+ Νέος μήνας</button><div style="height:12px"></div>';
    if (!ms.length) html += '<div class="card"><p>Δεν υπάρχει ακόμα κανένας μήνας.</p><p class="muted">Πάτα «Νέος μήνας» για να ξεκινήσεις.</p></div>';
    ms.forEach(function (m) {
      var r = calc(m);
      html += '<button class="month" data-id="' + esc(m.id) + '"><span class="nm">' + esc(m.title) + '</span><span class="amt">' + fmt(r.totals.total) + ' €</span><span>›</span></button>';
    });
    html += '<div class="card" style="margin-top:14px"><h2>Αντίγραφο ασφαλείας</h2><p class="muted">Οι μήνες μένουν μόνο σε αυτό το κινητό. Κράτα ένα αντίγραφο σε αρχείο για να μη χαθούν.</p><button class="btn block" id="bkBtn">Αντίγραφο ασφαλείας / Επαναφορά</button></div>';
    app.innerHTML = html;
    document.getElementById('newBtn').onclick = function () { go('#/new'); };
    document.getElementById('bkBtn').onclick = function () { go('#/backup'); };
    Array.prototype.forEach.call(app.querySelectorAll('.month'), function (b) {
      b.onclick = function () { go('#/m/' + b.getAttribute('data-id')); };
    });
  }

  // ---------- νέος μήνας ----------
  function viewNew() {
    setHeader('Νέος μήνας', '#/');
    var prev = latestMonth();
    var html = '<div class="card"><label for="nt">Όνομα μήνα</label><input id="nt" value="' + esc(nextTitle()) + '">';
    if (prev) {
      html += '<label style="display:flex;gap:10px;align-items:center;font-weight:500;min-height:48px"><input type="checkbox" id="dup" checked style="width:26px;min-height:26px"><span>Ξεκίνα με τις δαπάνες του προηγούμενου μήνα (' + esc(prev.title) + ')</span></label>';
    }
    html += '<p class="hint">Αν ο προηγούμενος μήνας έχει απόθεμα πετρελαίου, το «απόθεμα αρχής» και η τιμή λίτρου θα έρθουν αυτόματα.</p>';
    html += '<div class="row" style="margin-top:14px"><button class="btn" id="cancel">Άκυρο</button><button class="btn pri" id="create">Δημιουργία</button></div></div>';
    app.innerHTML = html;
    document.getElementById('cancel').onclick = function () { go('#/'); };
    document.getElementById('create').onclick = function () {
      var title = document.getElementById('nt').value.trim() || nextTitle();
      var m = { id: uid(), title: title, created: Date.now(), expenses: [], oilMode: 'direct', oil: '', stock: { start: '', bought: '', price: '', end: '' }, hours: {} };
      var dup = document.getElementById('dup');
      var p = prevOf(m) || prev;
      if (dup && dup.checked && p) {
        m.expenses = (p.expenses || []).map(function (x) { return { desc: x.desc, amount: x.amount, cat: x.cat }; });
      }
      if (p && p.oilMode === 'stock' && p.stock) {
        m.oilMode = 'stock';
        m.stock.start = p.stock.end;
        m.stock.price = p.stock.price;
      }
      db.months.push(m); save();
      go('#/m/' + m.id);
    };
  }

  // ---------- επεξεργασία μήνα ----------
  function viewMonth(m) {
    setHeader(m.title, '#/');
    m.expenses = m.expenses || [];
    m.stock = m.stock || { start: '', bought: '', price: '', end: '' };
    m.hours = m.hours || {};
    var html = '';
    html += '<div class="card"><label for="mtitle">Όνομα μήνα</label><input id="mtitle" value="' + esc(m.title) + '"></div>';

    html += '<div class="card"><h2>Δαπάνες</h2><div id="exps">';
    m.expenses.forEach(function (x, i) { html += expenseHtml(x, i); });
    html += '</div><button class="btn block" id="addExp">+ Προσθήκη δαπάνης</button><p class="hint" id="expTot"></p></div>';

    html += '<div class="card"><h2>Θέρμανση – πετρέλαιο</h2>';
    html += '<div class="seg" id="oilSeg"><button data-mode="direct">Ποσό σε €</button><button data-mode="stock">Από απόθεμα (λίτρα)</button></div>';
    html += '<div id="oilBody"></div></div>';

    html += '<div class="card"><h2>Ώρες θέρμανσης</h2><p class="hint">Ώρες που μέτρησε ο ωρομετρητής κάθε διαμερίσματος αυτόν τον μήνα. Άφησέ το κενό αν δεν είχε θέρμανση.</p><div style="height:8px"></div>';
    db.apartments.forEach(function (a) {
      if (C.num(a.t) === 0) return;
      html += '<div class="hours"><b>' + esc(a.code) + '</b><input inputmode="decimal" data-hours="' + esc(a.code) + '" value="' + esc(fmtIn(m.hours[a.code])) + '" placeholder="0"></div>';
    });
    html += '</div>';

    html += '<button class="btn pri block" id="resBtn">Δες αποτελέσματα</button>';
    html += '<div style="height:12px"></div><div class="row"><button class="btn small" id="dupBtn">Αντίγραφο σε νέο μήνα</button><button class="btn small danger" id="delBtn">Διαγραφή μήνα</button></div>';
    app.innerHTML = html;

    document.getElementById('mtitle').oninput = function (e) { m.title = e.target.value; save(); setHeader(m.title || 'Μήνας', '#/'); };

    function bindExpenses() {
      Array.prototype.forEach.call(app.querySelectorAll('[data-exp]'), function (el) {
        el.oninput = el.onchange = function () {
          var i = +el.getAttribute('data-exp'), f = el.getAttribute('data-f');
          m.expenses[i][f] = f === 'amount' ? el.value : el.value;
          save(); updateExpTot();
        };
      });
      Array.prototype.forEach.call(app.querySelectorAll('[data-delexp]'), function (b) {
        b.onclick = function () {
          m.expenses.splice(+b.getAttribute('data-delexp'), 1); save(); redrawExps();
        };
      });
    }
    function redrawExps() {
      var h = '';
      m.expenses.forEach(function (x, i) { h += expenseHtml(x, i); });
      document.getElementById('exps').innerHTML = h;
      bindExpenses(); updateExpTot();
    }
    function updateExpTot() {
      var t = m.expenses.reduce(function (s, x) { return s + C.num(x.amount); }, 0);
      document.getElementById('expTot').textContent = 'Σύνολο δαπανών: ' + fmt(t) + ' €';
    }
    bindExpenses(); updateExpTot();
    document.getElementById('addExp').onclick = function () {
      m.expenses.push({ desc: '', amount: '', cat: 'Κοινόχρηστα' }); save(); redrawExps();
      var inputs = app.querySelectorAll('[data-f="desc"]');
      if (inputs.length) inputs[inputs.length - 1].focus();
    };

    function drawOil() {
      var seg = document.getElementById('oilSeg');
      Array.prototype.forEach.call(seg.querySelectorAll('button'), function (b) {
        b.classList.toggle('on', b.getAttribute('data-mode') === (m.oilMode || 'direct'));
        b.onclick = function () { m.oilMode = b.getAttribute('data-mode'); save(); drawOil(); };
      });
      var body = document.getElementById('oilBody');
      if (m.oilMode === 'stock') {
        var s = m.stock;
        body.innerHTML =
          '<div class="grid2"><div><label for="stStart">Απόθεμα αρχής (λίτρα)</label><input id="stStart" inputmode="decimal" data-st="start" value="' + esc(fmtIn(s.start)) + '"></div>' +
          '<div><label for="stEnd">Απόθεμα τέλους (λίτρα)</label><input id="stEnd" inputmode="decimal" data-st="end" value="' + esc(fmtIn(s.end)) + '"></div></div>' +
          '<div class="grid2"><div><label for="stBought">Αγορά (λίτρα)</label><input id="stBought" inputmode="decimal" data-st="bought" value="' + esc(fmtIn(s.bought)) + '"></div>' +
          '<div><label for="stPrice">Τιμή λίτρου (€)</label><input id="stPrice" inputmode="decimal" data-st="price" value="' + esc(fmtIn(s.price)) + '"></div></div>' +
          '<div class="result" id="oilRes"></div>';
        Array.prototype.forEach.call(body.querySelectorAll('[data-st]'), function (el) {
          el.oninput = function () { m.stock[el.getAttribute('data-st')] = el.value; save(); showOilRes(); };
        });
        showOilRes();
      } else {
        body.innerHTML = '<label for="oilV">Αξία πετρελαίου που κάηκε τον μήνα (€)</label><input id="oilV" inputmode="decimal" value="' + esc(fmtIn(m.oil)) + '" placeholder="0">';
        document.getElementById('oilV').oninput = function (e) { m.oil = e.target.value; save(); };
      }
    }
    function showOilRes() {
      var o = C.oilValue(m);
      var el = document.getElementById('oilRes');
      if (!el) return;
      var warn = o.liters < 0 ? '<div class="warn">Το απόθεμα τέλους είναι μεγαλύτερο από αρχή + αγορά. Έλεγξε τα νούμερα.</div>' : '';
      el.innerHTML = bookLines(o) + warn;
    }
    drawOil();

    Array.prototype.forEach.call(app.querySelectorAll('[data-hours]'), function (el) {
      el.oninput = function () { m.hours[el.getAttribute('data-hours')] = el.value; save(); };
    });

    document.getElementById('resBtn').onclick = function () { go('#/m/' + m.id + '/results'); };
    document.getElementById('dupBtn').onclick = function () {
      var n = clone(m); n.id = uid(); n.created = Date.now(); n.title = nextTitle();
      if (m.oilMode === 'stock' && m.stock) { n.stock = { start: m.stock.end, bought: '', price: m.stock.price, end: '' }; }
      n.hours = {};
      db.months.push(n); save(); go('#/m/' + n.id);
    };
    document.getElementById('delBtn').onclick = function () {
      if (confirm('Να διαγραφεί ο μήνας «' + m.title + '»; Δεν μπορεί να επιστρέψει.')) {
        db.months = db.months.filter(function (x) { return x.id !== m.id; }); save(); go('#/');
      }
    };
  }

  function expenseHtml(x, i) {
    var opts = CATS.map(function (c) { return '<option' + (c === x.cat ? ' selected' : '') + '>' + c + '</option>'; }).join('');
    return '<div class="exp"><label>Δαπάνη ' + (i + 1) + '</label><input data-exp="' + i + '" data-f="desc" value="' + esc(x.desc) + '" placeholder="π.χ. Καθαρισμός">' +
      '<div class="grid2" style="margin-top:8px"><div><input inputmode="decimal" data-exp="' + i + '" data-f="amount" value="' + esc(fmtIn(x.amount)) + '" placeholder="Ποσό €" aria-label="Ποσό"></div>' +
      '<div><select data-exp="' + i + '" data-f="cat" aria-label="Κατηγορία">' + opts + '</select></div></div>' +
      '<div style="text-align:right;margin-top:6px"><button class="btn small danger" data-delexp="' + i + '">Αφαίρεση</button></div></div>';
  }

  // ---------- αποτελέσματα ----------
  function viewResults(m) {
    setHeader('Αποτελέσματα', '#/m/' + m.id);
    var r = calc(m);
    var heat = r.hasHeating;
    var anyOwner = r.rows.some(function (x) { return x.owner !== 0; });
    var html = '<h2 style="margin:4px 0 10px">Κοινόχρηστα – ' + esc(m.title) + '</h2>';

    html += '<div class="card only-screen"><div>Δαπάνες (χωρίς θέρμανση): <b>' + fmt(r.expensesTotal) + ' €</b></div>';
    if (heat) {
      if (r.oilInfo.mode === 'stock') {
        html += bookLines(r.oilInfo);
      } else {
        html += '<div>Αξία πετρελαίου: <b>' + fmt(r.oil) + ' €</b></div>';
      }
      html += '<div class="muted">Με τις ώρες: ' + fmt(r.hoursTotal) + ' € · Πάγιο: ' + fmt(r.fixedTotal) + ' €</div>';
    }
    if (Math.abs(r.sumK - 1000) > 0.001) html += '<div class="warn">Τα χιλιοστά κοινοχρήστων δεν βγάζουν 1000 (τώρα ' + C.formatMoney(r.sumK, 1) + ').</div>';
    html += '</div>';

    // κάρτες ανά διαμέρισμα (εύκολες στο κινητό)
    html += '<div class="apt-cards only-screen">';
    r.rows.forEach(function (x) {
      html += '<div class="apt"><div class="h"><span>' + esc(x.code) + '</span><span>' + fmt(x.total) + ' €</span></div>';
      html += '<div class="d"><span>Κοινόχρηστα</span><span>' + fmt(x.koin) + '</span></div>';
      if (x.elev || r.totals.elev) html += '<div class="d"><span>Ανελκυστήρας</span><span>' + fmt(x.elev) + '</span></div>';
      if (heat) {
        html += '<div class="d"><span>Θέρμανση (ώρες)' + (x.hours ? ' · ' + C.formatMoney(x.hours, x.hours % 1 ? 1 : 0) + ' ώρες' : '') + '</span><span>' + fmt(x.heatHours) + '</span></div>';
        html += '<div class="d"><span>Θέρμανση (πάγιο)</span><span>' + fmt(x.heatFixed) + '</span></div>';
      }
      if (anyOwner) {
        html += '<div class="d"><span>Σύνολο ενοίκου</span><span>' + fmt(x.tenant) + '</span></div>';
        html += '<div class="d"><span>Ιδιοκτήτη</span><span>' + fmt(x.owner) + '</span></div>';
      }
      html += '</div>';
    });
    html += '<div class="apt" style="background:var(--pri2)"><div class="h"><span>ΣΥΝΟΛΟ</span><span>' + fmt(r.totals.total) + ' €</span></div></div></div>';

    // πίνακας για εκτύπωση / φωτογραφία
    html += '<h3>Πίνακας</h3><div class="tablewrap"><table id="resTable"><thead><tr><th>Διαμ.</th>';
    if (heat) html += '<th>Ώρες</th>';
    html += '<th>Κοινόχρηστα</th>';
    if (r.totals.elev) html += '<th>Ανελκυστήρας</th>';
    if (heat) html += '<th>Θέρμανση (ώρες)</th><th>Θέρμανση (πάγιο)</th>';
    html += '<th>Σύνολο ενοίκου</th>';
    if (anyOwner) html += '<th>Ιδιοκτήτη</th><th>Γενικό σύνολο</th>';
    html += '</tr></thead><tbody>';
    r.rows.forEach(function (x) {
      html += '<tr data-code="' + esc(x.code) + '"><td>' + esc(x.code) + '</td>';
      if (heat) html += '<td>' + (x.hours ? C.formatMoney(x.hours, x.hours % 1 ? 1 : 0) : '') + '</td>';
      html += '<td>' + fmt(x.koin) + '</td>';
      if (r.totals.elev) html += '<td>' + fmt(x.elev) + '</td>';
      if (heat) html += '<td>' + fmt(x.heatHours) + '</td><td>' + fmt(x.heatFixed) + '</td>';
      html += '<td' + (anyOwner ? '' : ' class="big"') + '>' + fmt(x.tenant) + '</td>';
      if (anyOwner) html += '<td>' + fmt(x.owner) + '</td><td class="big">' + fmt(x.total) + '</td>';
      html += '</tr>';
    });
    var t = r.totals;
    html += '<tr class="tot"><td>ΣΥΝΟΛΟ</td>';
    if (heat) html += '<td>' + C.formatMoney(t.hours, t.hours % 1 ? 1 : 0) + '</td>';
    html += '<td>' + fmt(t.koin) + '</td>';
    if (t.elev) html += '<td>' + fmt(t.elev) + '</td>';
    if (heat) html += '<td>' + fmt(t.heatHours) + '</td><td>' + fmt(t.heatFixed) + '</td>';
    html += '<td>' + fmt(t.tenant) + '</td>';
    if (anyOwner) html += '<td>' + fmt(t.owner) + '</td><td>' + fmt(t.total) + '</td>';
    html += '</tr></tbody></table></div>';
    html += '<p class="hint">Ποσά σε €. Για να το στείλεις, βγάλε φωτογραφία την οθόνη ή τύπωσέ το.</p>';

    html += '<div class="row no-print" style="margin-top:12px"><button class="btn" id="printBtn">Εκτύπωση / PDF</button><button class="btn" id="shareBtn">Κοινοποίηση</button></div>';
    html += '<div style="height:10px"></div><button class="btn block no-print" id="editBtn">Πίσω στις αλλαγές</button>';
    app.innerHTML = html;

    document.getElementById('printBtn').onclick = function () { window.print(); };
    document.getElementById('editBtn').onclick = function () { go('#/m/' + m.id); };
    document.getElementById('shareBtn').onclick = function () {
      var lines = ['Κοινόχρηστα – ' + m.title];
      r.rows.forEach(function (x) { lines.push(x.code + ': ' + fmt(x.total) + ' €'); });
      lines.push('Σύνολο: ' + fmt(r.totals.total) + ' €');
      var text = lines.join('\n');
      if (navigator.share) navigator.share({ title: 'Κοινόχρηστα – ' + m.title, text: text }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast('Αντιγράφηκε. Μπορείς να το επικολλήσεις.'); });
      else window.print();
    };
  }

  // ---------- ρυθμίσεις ----------
  function viewSettings() {
    setHeader('Ρυθμίσεις', '#/');
    var cols = [['k', 'Κοινόχρ.'], ['e', 'Ανελκ.'], ['t', 'Θέρμανσης'], ['p', 'Πάγιο πετρ.']];
    var html = '<div class="card"><h2>Διαμερίσματα και χιλιοστά</h2><p class="hint">Άλλαξέ τα μόνο αν αλλάξουν τα χιλιοστά της πολυκατοικίας.</p><div class="tablewrap" style="margin-top:8px"><table class="mils"><thead><tr><th>Διαμ.</th>';
    cols.forEach(function (c) { html += '<th>' + c[1] + '</th>'; });
    html += '</tr></thead><tbody>';
    db.apartments.forEach(function (a, i) {
      html += '<tr><td>' + esc(a.code) + '</td>';
      cols.forEach(function (c) { html += '<td><input inputmode="decimal" data-apt="' + i + '" data-col="' + c[0] + '" value="' + esc(fmtIn(a[c[0]])) + '" aria-label="' + esc(a.code + ' ' + c[1]) + '"></td>'; });
      html += '</tr>';
    });
    html += '<tr class="tot" id="milTot"></tr></tbody></table></div><div style="height:10px"></div><button class="btn small" id="resetMils">Επαναφορά αρχικών χιλιοστών</button></div>';
    html += '<div class="card"><h2>Αντίγραφο ασφαλείας</h2><button class="btn block" id="bkBtn2">Αντίγραφο ασφαλείας / Επαναφορά</button></div>';
    html += '<p class="muted">Όλα τα στοιχεία μένουν μόνο σε αυτή τη συσκευή. Δεν στέλνονται πουθενά.</p>';
    app.innerHTML = html;
    function totals() {
      var s = '';
      s += '<td>Σύνολο</td>';
      cols.forEach(function (c) {
        var v = db.apartments.reduce(function (a, x) { return a + C.num(x[c[0]]); }, 0);
        s += '<td>' + C.formatMoney(v, v % 1 ? 1 : 0) + '</td>';
      });
      document.getElementById('milTot').innerHTML = s;
    }
    totals();
    Array.prototype.forEach.call(app.querySelectorAll('[data-apt]'), function (el) {
      el.oninput = function () { db.apartments[+el.getAttribute('data-apt')][el.getAttribute('data-col')] = el.value; save(); totals(); };
    });
    document.getElementById('resetMils').onclick = function () {
      if (confirm('Να επανέλθουν τα αρχικά χιλιοστά;')) { db.apartments = clone(C.DEFAULT_APARTMENTS); save(); viewSettings(); }
    };
    document.getElementById('bkBtn2').onclick = function () { go('#/backup'); };
  }

  // ---------- αντίγραφο ----------
  function viewBackup() {
    setHeader('Αντίγραφο ασφαλείας', '#/');
    app.innerHTML = '<div class="card"><h2>Αποθήκευση σε αρχείο</h2><p class="muted">Κατεβάζει ένα αρχείο με όλους τους μήνες και τα χιλιοστά. Κράτα το κάπου ασφαλές.</p><button class="btn pri block" id="expBtn">Αποθήκευση αντιγράφου</button></div>' +
      '<div class="card"><h2>Επαναφορά από αρχείο</h2><p class="muted">Φέρνει πίσω τους μήνες από ένα αρχείο αντιγράφου. Οι μήνες που υπάρχουν τώρα θα αντικατασταθούν.</p><input type="file" id="impFile" accept=".json,application/json"></div>';
    document.getElementById('expBtn').onclick = function () {
      var blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
      var a = document.createElement('a');
      var d = new Date();
      a.href = URL.createObjectURL(blob);
      a.download = 'koinoxrista-antigrafo-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
      toast('Το αντίγραφο αποθηκεύτηκε.');
    };
    document.getElementById('impFile').onchange = function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var rd = new FileReader();
      rd.onload = function () {
        try {
          var d = JSON.parse(rd.result);
          if (!d || !Array.isArray(d.months) || !Array.isArray(d.apartments)) throw new Error('bad');
          if (!confirm('Να αντικατασταθούν οι μήνες που υπάρχουν τώρα με αυτούς του αρχείου (' + d.months.length + ' μήνες);')) return;
          db = d; save(); toast('Η επαναφορά έγινε.'); go('#/');
        } catch (err) { toast('Το αρχείο δεν είναι σωστό αντίγραφο.'); }
      };
      rd.readAsText(f);
    };
  }

  render();

  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
})();
