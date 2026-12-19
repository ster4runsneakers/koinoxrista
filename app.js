/* Κοινόχρηστα – όλα αποθηκεύονται μόνο στη συσκευή (localStorage). */
(function () {
  'use strict';
  var C = window.KoinCalc;
  var LG = window.KoinLedger;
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
    return normalize({ version: 1, apartments: clone(C.DEFAULT_APARTMENTS), months: [] });
  }
  // Κάθε μονάδα παίρνει σταθερό id, ώστε να κρατιούνται οι ώρες αν αλλάξει ο κωδικός.
  // Παλιά δεδομένα: οι ώρες ήταν με τον κωδικό και μεταφέρονται στο id.
  function normalize(d) {
    if (typeof d.buildingName !== 'string') d.buildingName = '';
    if (typeof d.managerName !== 'string') d.managerName = '';
    d.schemaVersion = 5;
    if (!Array.isArray(d.entries)) d.entries = [];
    if (!Array.isArray(d.ledgerPayments)) d.ledgerPayments = [];
    if (!Array.isArray(d.reserveAdjustments)) d.reserveAdjustments = [];
    d.entries.forEach(function (e) {
      if (!e.id) e.id = 'e-' + uid();
      if (e.role !== 'owner') e.role = 'tenant';
      if (e.type !== 'credit') e.type = 'charge';
    });
    d.ledgerPayments.forEach(function (p) {
      if (!p.id) p.id = 'lp-' + uid();
      if (p.role !== 'owner') p.role = 'tenant';
    });
    d.apartments.forEach(function (a) {
      if (!a.id) a.id = 'u-' + uid();
      if (typeof a.name !== 'string') a.name = '';
      if (typeof a.ownerName !== 'string') a.ownerName = '';
      a.rented = Boolean(a.rented);
      a.openingBalance = C.num(a.openingBalance);
      a.ownerOpeningBalance = C.num(a.ownerOpeningBalance);
    });
    d.months.forEach(function (m) {
      m.locked = Boolean(m.locked);
      m.expenses = Array.isArray(m.expenses) ? m.expenses : [];
      m.expenses.forEach(function (x) {
        if (!x.id) x.id = 'ex-' + uid();
        var nx = C.normalizeExpense(x);
        x.cat = nx.cat;
        x.payer = nx.payer;
      });
      m.hours = m.hours || {};
      d.apartments.forEach(function (a) {
        if (m.hours[a.id] == null && a.code != null && m.hours[a.code] != null && m.hours[a.code] !== '') {
          m.hours[a.id] = m.hours[a.code];
        }
      });
      d.apartments.forEach(function (a) { if (a.code !== a.id) delete m.hours[a.code]; });
      if (!Array.isArray(m.payments)) m.payments = [];
      m.payments.forEach(function (p) {
        if (!p.id) p.id = 'p-' + uid();
        if (p.role !== 'owner') p.role = 'tenant';
      });
    });
    if (!d.cashbox || typeof d.cashbox !== 'object') d.cashbox = { openingBalance: 0, reserveInitial: 0, outflows: [] };
    d.cashbox.openingBalance = C.num(d.cashbox.openingBalance);
    d.cashbox.reserveInitial = C.num(d.cashbox.reserveInitial);
    if (!Array.isArray(d.cashbox.outflows)) d.cashbox.outflows = [];
    d.cashbox.outflows.forEach(function (o) {
      if (!o.id) o.id = 'cb-' + uid();
      if (!o.cat) o.cat = LG.CASHBOX_CATS[LG.CASHBOX_CATS.length - 1];
    });
    // Αριθμοί αποδείξεων: όσοι λείπουν παίρνουν τον επόμενο ελεύθερο, με χρονολογική σειρά μηνών.
    var maxNo = 0;
    d.months.forEach(function (m) { m.payments.forEach(function (p) { if (+p.receiptNo > maxNo) maxNo = +p.receiptNo; }); });
    d.ledgerPayments.forEach(function (p) { if (+p.receiptNo > maxNo) maxNo = +p.receiptNo; });
    chronoOf(d.months).forEach(function (m) {
      m.payments.forEach(function (p) { if (!(+p.receiptNo > 0)) p.receiptNo = ++maxNo; });
    });
    d.ledgerPayments.forEach(function (p) { if (!(+p.receiptNo > 0)) p.receiptNo = ++maxNo; });
    d.nextReceiptNo = Math.max(+d.nextReceiptNo || 1, maxNo + 1);
    return d;
  }
  function load() {
    try {
      var s = localStorage.getItem(KEY);
      if (s) { var d = JSON.parse(s); if (d && Array.isArray(d.months) && Array.isArray(d.apartments)) return normalize(d); }
    } catch (e) {}
    return fresh();
  }
  var db = load();
  save();
  var booted = false;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { toast('Δεν αποθηκεύτηκε. Η μνήμη είναι γεμάτη;'); }
    if (booted && window.KoinSync) window.KoinSync.localChanged();
  }
  // Στοιχεία που ήρθαν από τον συγχρονισμό: γράφονται τοπικά χωρίς να ξανασταλούν.
  function replaceFromSync(d) {
    db = normalize(d);
    try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {}
    render();
  }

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
  // Χρονολογική σειρά: από τον παλαιότερο στον νεότερο (για μεταφορά υπολοίπων).
  function chronoOf(months) {
    return months.map(function (m, i) { return { m: m, i: i }; }).sort(function (x, y) {
      var ka = monthKey(x.m), kb = monthKey(y.m);
      if (ka >= 0 && kb >= 0 && ka !== kb) return ka - kb;
      if ((ka >= 0) !== (kb >= 0)) return ka >= 0 ? -1 : 1;
      return ((x.m.created || 0) - (y.m.created || 0)) || (x.i - y.i);
    }).map(function (o) { return o.m; });
  }
  function chronoMonths() { return chronoOf(db.months); }
  function ledgerData() { return { entries: db.entries || [], ledgerPayments: db.ledgerPayments || [] }; }
  function ledgerAll() { return LG.ledger(chronoMonths(), db.apartments, ledgerData()); }
  function bookAll() { return ledgerAll().book; }
  function ledgerFor(m) { return ledgerAll().byMonth[m.id] || {}; }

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
    var pr = function (v) { return C.formatMoney(v, 4).replace(/(,\d\d)00$/, '$1').replace(/(,\d\d\d)0$/, '$1'); };
    var h = '';
    var buys = (o.purchases || []).filter(function (p) { return p.liters > 0; });
    if (buys.length) {
      var bt = buys.map(function (p) { return lt(p.liters) + ' λίτρα × ' + pr(p.price) + ' €'; }).join(' + ');
      h += '<div class="bk"><span>Αγορά πετρελαίου: ' + bt + '</span><span>' + fmt(o.boughtValue) + ' € <i class="tag">δεν χρεώνεται</i></span></div>';
    }
    var cons;
    if (o.method === 'fifo' && o.breakdown && o.breakdown.length > 1) {
      cons = o.breakdown.map(function (s) { return lt(s.liters) + ' λτ × ' + pr(s.price) + ' €'; }).join(' + ');
      cons = 'Κατανάλωση ' + lt(o.liters) + ' λίτρα (πρώτα τα παλιά): ' + cons;
    } else {
      cons = 'Κατανάλωση πετρελαίου: ' + lt(o.liters) + ' λίτρα × ' + pr(o.method === 'fifo' && o.breakdown && o.breakdown.length ? o.breakdown[0].price : o.price) + ' €';
    }
    h += '<div class="bk"><span>' + cons + '</span><span><b>' + fmt(o.value) + ' €</b> <i class="tag on">χρεώνεται</i></span></div>';
    var prices = [];
    if (o.start > 0) prices.push(o.startPrice);
    buys.forEach(function (p) { prices.push(p.price); });
    var differ = prices.some(function (x) { return Math.abs(x - prices[0]) > 0.00005; });
    if (o.method !== 'fifo' && differ) h += '<div class="bk muted"><span>Μέση τιμή: ' + pr(o.avgPrice) + ' €/λτ</span></div>';
    if (o.hasTankB) {
      if (o.usedB) h += '<div class="bk"><span>Κατανάλωση Β\' δεξαμενής: ' + lt(o.usedB) + ' λίτρα × ' + pr(o.priceB) + ' € (περιλαμβάνεται)</span><span>' + fmt(o.usedValueB) + ' €</span></div>';
      h += '<div class="bk muted"><span>Μένουν στην Α\' δεξαμενή: ' + lt(o.endLitersA) + ' λίτρα, αξία ' + fmt(o.endValueA) + ' €</span></div>';
      h += '<div class="bk muted"><span>Μένουν στη Β\' δεξαμενή: ' + lt(o.endLitersB) + ' λίτρα, αξία ' + fmt(o.endValueB) + ' €</span></div>';
      return h;
    }
    if (o.end > 0) h += '<div class="bk muted"><span>Μένουν στη δεξαμενή: ' + lt(o.end) + ' λίτρα, αξία ' + fmt(o.endValue) + ' € (τιμή για τον επόμενο μήνα ' + pr(o.endPrice) + ' €/λτ)</span></div>';
    return h;
  }

  // Μεταφορά αποθέματος από τον προηγούμενο μήνα (λίτρα, τιμή, τρόπος, παρτίδες).
  function carryStock(prevMonth) {
    var po = C.oilValue(prevMonth);
    var ps = prevMonth.stock || {};
    var s = { start: ps.end, startPrice: po.end > 0 ? C.round4(po.endPrice) : '', startValue: po.end > 0 ? po.endValue : '',
      method: ps.method === 'fifo' ? 'fifo' : 'avg', purchases: [{ id: uid(), liters: '', price: '' }], end: '' };
    if (ps.hasTankB) { s.hasTankB = true; s.startB = ps.endB != null ? ps.endB : ''; s.priceB = ps.priceB != null ? ps.priceB : ''; s.endB = ''; }
    if (s.method === 'fifo' && po.remainingLots && po.remainingLots.length > 1) s.startLots = po.remainingLots;
    return s;
  }

  // ---------- πλοήγηση ----------
  var app = document.getElementById('app');
  function go(hash) { location.hash = hash; }
  window.addEventListener('hashchange', render);

  function setHeader(title, back) {
    document.getElementById('title').textContent = title;
    var b = document.getElementById('backBtn');
    var cur = (location.hash || '#/').replace(/\/$/, '') || '#';
    var top = ['#', '#/cashbox', '#/reserve', '#/collections', '#/book', '#/persons', '#/annual', '#/settings', '#/backup'].indexOf(cur) >= 0;
    b.hidden = !back || top;
    b.onclick = function () { go(back || '#/'); };
    markNav();
  }
  var NAV = [['#/', '🏠 Αρχική'], ['#/cashbox', '💶 Ταμείο'], ['#/reserve', '🧮 Ανάλυση αποθεματικού'], ['#/collections', '📋 Εισπράξεις / Σύνολα'], ['#/book', '📖 Βιβλίο κοινοχρήστων'], ['#/persons', '👤 Καρτέλες ανά άτομο'], ['#/annual', '📊 Ετήσιος απολογισμός'], ['#/settings', '⚙️ Ρυθμίσεις'], ['#/backup', '💾 Αντίγραφο ασφαλείας']];
  var navMenu = document.getElementById('navMenu'), navBd = document.getElementById('navBackdrop'), menuBtn = document.getElementById('menuBtn');
  navMenu.innerHTML = NAV.map(function (n) { return '<a href="' + n[0] + '">' + n[1] + '</a>'; }).join('');
  function markNav() {
    var cur = (location.hash || '#/').split('/').slice(0, 2).join('/');
    if (cur === '#' || cur === '') cur = '#/';
    Array.prototype.forEach.call(navMenu.querySelectorAll('a'), function (a) { a.classList.toggle('active', a.getAttribute('href') === cur); });
  }
  function setMenu(open) { navMenu.hidden = navBd.hidden = !open; menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false'); }
  menuBtn.onclick = function () { setMenu(navMenu.hidden); };
  navBd.onclick = function () { setMenu(false); };
  navMenu.onclick = function (e) { if (e.target.closest('a')) setMenu(false); };
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });
  document.getElementById('title').onclick = function () { go('#/'); };
  document.getElementById('settingsBtn').onclick = function () { go('#/settings'); };

  function render() {
    var h = location.hash || '#/';
    var parts = h.replace(/^#\/?/, '').split('/');
    window.scrollTo(0, 0);
    setTimeout(fitDocTables, 0);
    if (parts[0] === 'm' && parts[1]) {
      var m = findMonth(parts[1]);
      if (!m) return go('#/');
      if (parts[2] === 'results') return viewResults(m);
      if (parts[2] === 'issue') return viewIssue(m);
      if (parts[2] === 'all') return viewUnitSheets(m, null);
      if (parts[2] === 'u' && parts[3]) return viewUnitSheets(m, decodeURIComponent(parts[3]));
      return viewMonth(m);
    }
    if (parts[0] === 'new') return viewNew();
    if (parts[0] === 'settings') return viewSettings();
    if (parts[0] === 'backup') return viewBackup();
    if (parts[0] === 'collections') return viewCollections();
    if (parts[0] === 'cashbox') return viewCashbox();
    if (parts[0] === 'reserve') return viewReserve();
    if (parts[0] === 'annual') return viewAnnual(parts[1] ? Number(parts[1]) : null);
    if (parts[0] === 'pay' && parts[1]) { var pm = findMonth(parts[1]); if (!pm) return go('#/'); return viewPayments(pm); }
    if (parts[0] === 'receipt' && parts[1]) return viewReceipt(parts[1]);
    if (parts[0] === 'book') return viewBook();
    if (parts[0] === 'persons') return viewPersons();
    if (parts[0] === 'person' && parts[1] && parts[2]) return viewPerson(decodeURIComponent(parts[1]), parts[2]);
    if (parts[0] === 'entry') return viewEntryForm(parts[1] || 'charge', parts[2] ? decodeURIComponent(parts[2]) : '', parts[3] || '', parts[4] ? decodeURIComponent(parts[4]) : '');
    if (parts[0] === 'lpay' && parts[1] && parts[2]) return viewLedgerPayForm(decodeURIComponent(parts[1]), parts[2]);
    return viewList();
  }

  function toggleLock(m) {
    m.locked = !m.locked;
    save();
    toast(m.locked ? 'Ο μήνας κλειδώθηκε.' : 'Ο μήνας ξεκλειδώθηκε.');
    render();
  }

  // ---------- αρχική / πίνακας ελέγχου & λίστα μηνών ----------
  function viewList() {
    setHeader('Κοινόχρηστα', null);
    var ms = sortedMonths();
    var B = bookAll();
    var cb = LG.cashboxSummary(db);
    var pending = [];
    var pendingTotal = 0;
    B.persons.forEach(function (p) {
      var bal = C.round2(B.current[p.key] || 0);
      if (bal > 0.004) {
        pending.push({ p: p, bal: bal });
        pendingTotal += bal;
      }
    });
    pendingTotal = C.round2(pendingTotal);

    var oilStockText = '—';
    for (var oi = 0; oi < ms.length; oi++) {
      if (ms[oi].oilMode === 'stock' && ms[oi].stock && ms[oi].stock.end !== '' && ms[oi].stock.end != null) {
        oilStockText = lt(C.num(ms[oi].stock.end)) + ' λίτρα';
        break;
      }
    }

    var html = '<div class="dash-kpis">' +
      '<div class="dash-kpi' + (pendingTotal > 0.004 ? ' warn-kpi' : '') + '"><span>Εκκρεμή προς είσπραξη</span><b>' + fmt(pendingTotal) + ' €</b></div>' +
      '<button type="button" class="dash-kpi click-kpi" id="kpiCashbox"><span>Υπόλοιπο ταμείου</span><b>' + fmt(cb.balance) + ' €</b></button>' +
      '<div class="dash-kpi"><span>Απόθεμα πετρελαίου</span><b>' + esc(oilStockText) + '</b></div>' +
      '</div>';

    if (ms.length || pending.length) {
      html += '<div class="card"><h2>Εκκρεμούν πληρωμές</h2>';
      if (!pending.length) {
        html += '<div class="all-paid">✓ Όλοι είναι εξοφλημένοι!</div>';
      } else {
        html += '<div class="pending-list">';
        pending.forEach(function (item) {
          var p = item.p;
          var nm = personName(p.apt, p.role);
          var sub = p.rented ? (ROLE_LABEL[p.role] + (nm ? ' · ' + nm : '')) : (nm || 'Ιδιοκτήτης');
          html += '<div class="pending-row" data-pending="' + esc(p.key) + '"><div class="pending-who"><b>' + esc(p.code) + '</b><small>' + esc(sub) + '</small></div>' +
            '<div class="pending-right"><span class="pending-amt">' + fmt(item.bal) + ' €</span>' +
            '<button class="btn xs pri" data-qsettle="' + esc(p.unitId + '|' + p.role + '|' + item.bal) + '">Εξοφλήθηκε</button>' +
            '<button class="btn xs" data-go="#/person/' + esc(encodeURIComponent(p.unitId)) + '/' + esc(p.role) + '">Καρτέλα</button></div></div>';
        });
        html += '</div>';
      }
      html += '</div>';
    }

    html += '<div class="actions-bar"><button class="btn pri" id="newBtn">+ Νέος μήνας</button></div>';
    if (!ms.length) html += '<div class="card"><p>Δεν υπάρχει ακόμα κανένας μήνας.</p><p class="muted">Πάτα «Νέος μήνας» για να ξεκινήσεις.</p></div>';
    html += '<div class="month-list">';
    ms.forEach(function (m) {
      var r = calc(m);
      html += '<button class="month" data-id="' + esc(m.id) + '"><span class="nm">' + (m.locked ? '🔒 ' : '') + esc(m.title) + '</span><span class="amt">' + fmt(r.totals.total) + ' €</span><span>›</span></button>';
    });
    html += '</div>';
    if (ms.length) {
      html += '<div class="tablewrap desk-only months-table"><table class="xl"><thead><tr><th>Μήνας</th><th>Δαπάνες (χωρίς θέρμανση)</th><th>Πετρέλαιο</th><th>Σύνολο μήνα</th><th></th></tr></thead><tbody>';
      ms.forEach(function (m) {
        var r = calc(m);
        var lockBadge = m.locked ? '<span class="lock-badge">🔒 Κλειδωμένος</span>' : '';
        html += '<tr data-id="' + esc(m.id) + '"><td>' + esc(m.title) + lockBadge + '</td><td>' + fmt(r.expensesTotal) + '</td><td>' + fmt(r.oil) + '</td><td class="big">' + fmt(r.totals.total) + '</td><td class="acts"><button class="btn xs" data-go="#/m/' + esc(m.id) + '">Άνοιγμα</button> <button class="btn xs" data-go="#/m/' + esc(m.id) + '/results">Αποτελέσματα</button> <button class="btn xs" data-go="#/pay/' + esc(m.id) + '">Εισπράξεις</button> <button class="btn xs" data-lock="' + esc(m.id) + '">' + (m.locked ? '🔓 Ξεκλείδωμα' : '🔒 Κλείδωμα') + '</button></td></tr>';
      });
      html += '</tbody></table></div>';
    }
    app.innerHTML = html;
    document.getElementById('kpiCashbox').onclick = function () { go('#/cashbox'); };
    document.getElementById('newBtn').onclick = function () { go('#/new'); };
    Array.prototype.forEach.call(app.querySelectorAll('.month'), function (b) {
      b.onclick = function () { go('#/m/' + b.getAttribute('data-id')); };
    });
    Array.prototype.forEach.call(app.querySelectorAll('.months-table tr[data-id]'), function (tr) {
      tr.onclick = function (ev) { if (ev.target.closest('button')) return; go('#/m/' + tr.getAttribute('data-id') + '/results'); };
    });
    Array.prototype.forEach.call(app.querySelectorAll('[data-go]'), function (b) {
      b.onclick = function (ev) { ev.stopPropagation(); go(b.getAttribute('data-go')); };
    });
    Array.prototype.forEach.call(app.querySelectorAll('[data-lock]'), function (b) {
      b.onclick = function (ev) {
        ev.stopPropagation();
        var m = findMonth(b.getAttribute('data-lock'));
        if (m) toggleLock(m);
      };
    });
    Array.prototype.forEach.call(app.querySelectorAll('[data-qsettle]'), function (b) {
      b.onclick = function () {
        var pr = b.getAttribute('data-qsettle').split('|');
        var unitId = pr[0], role = pr[1], bal = C.num(pr[2]);
        if (!(bal > 0.004)) return;
        var target = latestMonth();
        if (target) {
          var p = addPayment(target, unitId, role, bal, todayIso(), '');
          go('#/receipt/' + p.id);
        } else {
          var lp = { id: 'lp-' + uid(), unitId: unitId, role: role, amount: bal, date: todayIso(), monthId: '', comment: '', receiptNo: db.nextReceiptNo || 1, createdAt: new Date().toISOString() };
          db.nextReceiptNo = (db.nextReceiptNo || 1) + 1;
          db.ledgerPayments = db.ledgerPayments || [];
          db.ledgerPayments.push(lp);
          save();
          go('#/receipt/' + lp.id);
        }
      };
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
      var m = { id: uid(), title: title, created: Date.now(), locked: false, expenses: [], oilMode: 'direct', oil: '', stock: { start: '', bought: '', price: '', end: '' }, hours: {} };
      var dup = document.getElementById('dup');
      var p = prevOf(m) || prev;
      if (dup && dup.checked && p) {
        m.expenses = (p.expenses || []).map(function (x) {
          var nx = C.normalizeExpense(x);
          return { desc: x.desc, amount: x.amount, cat: nx.cat, payer: nx.payer };
        });
      }
      if (p && p.oilMode === 'stock' && p.stock) {
        m.oilMode = 'stock';
        m.stock = carryStock(p);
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
    var locked = !!m.locked;
    var dis = locked ? ' disabled' : '';
    var html = '';
    if (locked) {
      html += '<div class="lock-banner"><span>🔒 Ο μήνας είναι κλειδωμένος — πάτα «Ξεκλείδωμα» για αλλαγές.</span><button class="btn small" id="unlockTopBtn">🔓 Ξεκλείδωμα</button></div>';
    }
    html += '<div class="card"><label for="mtitle">Όνομα μήνα</label><input id="mtitle" value="' + esc(m.title) + '"' + dis + '></div>';

    html += '<div class="card"><h2>Δαπάνες</h2><div class="exp-head desk-only"><span>#</span><span>Δαπάνη</span><span>Ποσό (€)</span><span>Χιλιοστά</span><span>Επιβαρύνει</span><span></span></div><div id="exps">';
    m.expenses.forEach(function (x, i) { html += expenseHtml(x, i, locked); });
    html += '</div><button class="btn block" id="addExp"' + dis + '>+ Προσθήκη δαπάνης</button><p class="hint" id="expTot"></p></div>';

    html += '<div class="card"><h2>Θέρμανση – πετρέλαιο</h2>';
    html += '<div class="seg" id="oilSeg"><button data-mode="direct"' + dis + '>Ποσό σε €</button><button data-mode="stock"' + dis + '>Από απόθεμα (λίτρα)</button></div>';
    html += '<div id="oilBody"></div><label class="rented-check" style="margin-top:10px"><input type="checkbox" id="noFixedHeat"' + (m.noFixedHeat ? ' checked' : '') + dis + '><span>Χωρίς πάγιο αυτόν τον μήνα (100% μόνο σε όσους άναψαν)</span></label></div>';

    html += '<div class="card"><h2>Ώρες θέρμανσης</h2><p class="hint">Ώρες που μέτρησε ο ωρομετρητής κάθε διαμερίσματος αυτόν τον μήνα. Άφησέ το κενό αν δεν είχε θέρμανση.</p><div style="height:8px"></div><div class="hours-grid">';
    db.apartments.forEach(function (a) {
      if (C.num(a.t) === 0) return;
      html += '<div class="hours"><b>' + esc(a.code) + '</b><input inputmode="decimal" data-hours="' + esc(a.id) + '" value="' + esc(fmtIn(m.hours[a.id])) + '" placeholder="0"' + dis + '></div>';
    });
    html += '</div></div>';

    html += '<button class="btn pri block" id="resBtn">Δες αποτελέσματα</button><div style="height:8px"></div><button class="btn block" id="payBtn">Εισπράξεις μήνα</button>';
    html += '<div style="height:12px"></div><div class="row"><button class="btn small" id="dupBtn">Αντίγραφο σε νέο μήνα</button><button class="btn small" id="lockBtn">' + (locked ? '🔓 Ξεκλείδωμα' : '🔒 Κλείδωμα') + '</button><button class="btn small danger" id="delBtn"' + dis + '>Διαγραφή μήνα</button></div>';
    app.innerHTML = html;

    if (locked) {
      document.getElementById('unlockTopBtn').onclick = function () { toggleLock(m); };
    }
    document.getElementById('lockBtn').onclick = function () { toggleLock(m); };
    document.getElementById('mtitle').oninput = function (e) { if (locked) return; m.title = e.target.value; save(); setHeader(m.title || 'Μήνας', '#/'); };

    function bindExpenses() {
      Array.prototype.forEach.call(app.querySelectorAll('[data-exp]'), function (el) {
        el.oninput = el.onchange = function () {
          if (locked) return;
          var i = +el.getAttribute('data-exp'), f = el.getAttribute('data-f');
          m.expenses[i][f] = el.value;
          save(); updateExpTot();
        };
      });
      Array.prototype.forEach.call(app.querySelectorAll('[data-delexp]'), function (b) {
        b.onclick = function () {
          if (locked) return;
          m.expenses.splice(+b.getAttribute('data-delexp'), 1); save(); redrawExps();
        };
      });
    }
    function redrawExps() {
      var h = '';
      m.expenses.forEach(function (x, i) { h += expenseHtml(x, i, locked); });
      document.getElementById('exps').innerHTML = h;
      bindExpenses(); updateExpTot();
    }
    function updateExpTot() {
      var t = m.expenses.reduce(function (s, x) { return s + C.num(x.amount); }, 0);
      document.getElementById('expTot').textContent = 'Σύνολο δαπανών: ' + fmt(t) + ' €';
    }
    bindExpenses(); updateExpTot();
    document.getElementById('addExp').onclick = function () {
      if (locked) return;
      m.expenses.push({ id: 'ex-' + uid(), desc: '', amount: '', cat: 'Κοινόχρηστα', payer: 'tenant' }); save(); redrawExps();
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
        // Παλιός μήνας: μετατροπή σε λίστα αγορών χωρίς να αλλάξει το αποτέλεσμα.
        if (!Array.isArray(s.purchases)) {
          if (s.startPrice == null || s.startPrice === '') s.startPrice = s.price != null ? s.price : '';
          s.purchases = [{ id: uid(), liters: s.bought != null ? s.bought : '', price: s.price != null ? s.price : '' }];
          if (!locked) save();
        }
        if (!s.purchases.length) s.purchases.push({ id: uid(), liters: '', price: '' });
        var dl = locked ? ' disabled' : '';
        var ph = '';
        s.purchases.forEach(function (p, i) {
          ph += '<div class="buy-row"><div><label for="buyL' + i + '">Αγορά (λίτρα)</label><input id="buyL' + i + '" inputmode="decimal" data-buy="' + i + '" data-f="liters" value="' + esc(fmtIn(p.liters)) + '"' + dl + '></div>' +
            '<div><label for="buyP' + i + '">Τιμή αγοράς (€/λτ)</label><input id="buyP' + i + '" inputmode="decimal" data-buy="' + i + '" data-f="price" value="' + esc(fmtIn(p.price)) + '"' + dl + '></div>' +
            '<button class="btn small buy-x" data-buyx="' + i + '" title="Αφαίρεση αγοράς" aria-label="Αφαίρεση αγοράς"' + dl + '>×</button></div>';
        });
        var meth = s.method === 'fifo' ? 'fifo' : 'avg';
        body.innerHTML =
          '<div class="grid2"><div><label for="stStart">Απόθεμα αρχής (λίτρα)</label><input id="stStart" inputmode="decimal" data-st="start" value="' + esc(fmtIn(s.start)) + '"' + dl + '></div>' +
          '<div><label for="stStartPrice">Τιμή αρχικού αποθέματος (€/λτ)</label><input id="stStartPrice" inputmode="decimal" data-st="startPrice" value="' + esc(fmtIn(s.startPrice)) + '"' + dl + '></div></div>' +
          '<div class="buys">' + ph + '</div>' +
          '<button class="btn small" id="addBuy"' + dl + '>+ Προσθήκη αγοράς</button>' +
          '<div class="grid2"><div><label for="stEnd">Απόθεμα τέλους (λίτρα)</label><input id="stEnd" inputmode="decimal" data-st="end" value="' + esc(fmtIn(s.end)) + '"' + dl + '></div>' +
          '<div><label for="stMethod">Πώς υπολογίζεται η αξία</label><select id="stMethod"' + dl + '>' +
          '<option value="avg"' + (meth === 'avg' ? ' selected' : '') + '>Μέση τιμή δεξαμενής</option>' +
          '<option value="fifo"' + (meth === 'fifo' ? ' selected' : '') + '>Πρώτα τα παλιά, μετά τα καινούργια</option></select></div></div>' +
          '<label class="rented-check" style="margin-top:10px"><input type="checkbox" id="stHasB"' + (s.hasTankB ? ' checked' : '') + dl + '><span>Έχω και Β\' δεξαμενή</span></label>' +
          (s.hasTankB ? '<div class="grid2"><div><label for="stStartB">Β\' δεξαμενή — αρχή (λίτρα)</label><input id="stStartB" inputmode="decimal" data-st="startB" value="' + esc(fmtIn(s.startB)) + '"' + dl + '></div>' +
          '<div><label for="stEndB">Β\' δεξαμενή — τέλος (λίτρα)</label><input id="stEndB" inputmode="decimal" data-st="endB" value="' + esc(fmtIn(s.endB)) + '"' + dl + '></div></div>' +
          '<label for="stPriceB">Τιμή Β\' δεξαμενής (€/λτ, προαιρετικό)</label><input id="stPriceB" inputmode="decimal" data-st="priceB" value="' + esc(fmtIn(s.priceB)) + '" placeholder="ίδια τιμή με Α\'"' + dl + '>' : '') +
          '<div class="result" id="oilRes"></div>';
        if (!locked) {
          Array.prototype.forEach.call(body.querySelectorAll('[data-st]'), function (el) {
            el.oninput = function () {
              var f = el.getAttribute('data-st');
              m.stock[f] = el.value;
              if (f === 'start' || f === 'startPrice') { delete m.stock.startLots; delete m.stock.startValue; }
              save(); showOilRes();
            };
          });
          Array.prototype.forEach.call(body.querySelectorAll('[data-buy]'), function (el) {
            el.oninput = function () { s.purchases[+el.getAttribute('data-buy')][el.getAttribute('data-f')] = el.value; save(); showOilRes(); };
          });
          Array.prototype.forEach.call(body.querySelectorAll('[data-buyx]'), function (el) {
            el.onclick = function () {
              var i = +el.getAttribute('data-buyx');
              if (s.purchases.length > 1) s.purchases.splice(i, 1);
              else s.purchases[0] = { id: uid(), liters: '', price: '' };
              save(); drawOil();
            };
          });
          document.getElementById('addBuy').onclick = function () {
            s.purchases.push({ id: uid(), liters: '', price: '' }); save(); drawOil();
            var ins = body.querySelectorAll('[data-f="liters"]'); if (ins.length) ins[ins.length - 1].focus();
          };
          document.getElementById('stHasB').onchange = function (e) { s.hasTankB = !!e.target.checked; save(); drawOil(); };
          document.getElementById('stMethod').onchange = function (e) { s.method = e.target.value; save(); showOilRes(); };
        }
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
    document.getElementById('noFixedHeat').onchange = function (e) { if (locked) return; m.noFixedHeat = !!e.target.checked; save(); };
    if (locked) {
      Array.prototype.forEach.call(document.querySelectorAll('#oilBody input, #oilBody select, #oilBody button'), function (el) { el.disabled = true; });
    }

    Array.prototype.forEach.call(app.querySelectorAll('[data-hours]'), function (el) {
      el.oninput = function () { if (locked) return; m.hours[el.getAttribute('data-hours')] = el.value; save(); };
    });

    document.getElementById('resBtn').onclick = function () { go('#/m/' + m.id + '/results'); };
    document.getElementById('payBtn').onclick = function () { go('#/pay/' + m.id); };
    document.getElementById('dupBtn').onclick = function () {
      var n = clone(m); n.id = uid(); n.created = Date.now(); n.title = nextTitle(); n.locked = false;
      if (m.oilMode === 'stock' && m.stock) { n.stock = carryStock(m); }
      (n.expenses || []).forEach(function (x) { x.id = 'ex-' + uid(); });
      n.hours = {};
      n.payments = [];
      db.months.push(n); save(); go('#/m/' + n.id);
    };
    document.getElementById('delBtn').onclick = function () {
      if (locked) return;
      if (confirm('Να διαγραφεί ο μήνας «' + m.title + '»; Δεν μπορεί να επιστρέψει.')) {
        db.months = db.months.filter(function (x) { return x.id !== m.id; }); save(); go('#/');
      }
    };
  }

  function expenseHtml(x, i, locked) {
    var nx = C.normalizeExpense(x);
    var dis = locked ? ' disabled' : '';
    var opts = CATS.map(function (c) { return '<option' + (c === nx.cat ? ' selected' : '') + '>' + c + '</option>'; }).join('');
    var pOpts = '<option value="tenant"' + (nx.payer === 'tenant' ? ' selected' : '') + '>Τρέχουσα (όλοι)</option><option value="owner"' + (nx.payer === 'owner' ? ' selected' : '') + '>Μόνο ιδιοκτήτες (κτίριο)</option>';
    return '<div class="exp"><span class="exp-n desk-only">' + (i + 1) + '</span><label class="mob-only">Δαπάνη ' + (i + 1) + '</label><input data-exp="' + i + '" data-f="desc" value="' + esc(x.desc) + '" placeholder="π.χ. Καθαρισμός"' + dis + '>' +
      '<div class="grid2 exp-amts"><div><input inputmode="decimal" data-exp="' + i + '" data-f="amount" value="' + esc(fmtIn(x.amount)) + '" placeholder="Ποσό €" aria-label="Ποσό"' + dis + '></div>' +
      '<div><select data-exp="' + i + '" data-f="cat" aria-label="Βάση χιλιοστών"' + dis + '>' + opts + '</select></div></div>' +
      '<div class="exp-payer-row"><select data-exp="' + i + '" data-f="payer" aria-label="Επιβαρύνει"' + dis + '>' + pOpts + '</select></div>' +
      '<div class="exp-del"><button class="btn small danger" data-delexp="' + i + '"' + dis + '><span class="mob-only">Αφαίρεση</span><span class="desk-only">✕</span></button></div></div>';
  }

  // ---------- αποτελέσματα ----------
  function viewResults(m) {
    setHeader('Αποτελέσματα', '#/m/' + m.id);
    var r = calc(m);
    var heat = r.hasHeating;
    var anyOwner = r.rows.some(function (x) { return x.owner !== 0; });
    var curLabel = anyOwner ? 'Τρέχουσες δαπάνες' : 'Κοινόχρηστα μήνα';
    var html = '<h2 style="margin:4px 0 10px">Κοινόχρηστα – ' + esc(m.title) + (m.locked ? '<span class="lock-badge">🔒 Κλειδωμένος</span>' : '') + '</h2>';

    html += '<div class="card only-screen kpis"><div class="kpi"><span>Δαπάνες (χωρίς θέρμανση)</span><b>' + fmt(r.expensesTotal) + ' €</b></div><div class="kpi"><span>Σύνολο μήνα</span><b>' + fmt(r.totals.total) + ' €</b></div>';
    if (heat) {
      if (r.oilInfo.mode === 'stock') {
        html += bookLines(r.oilInfo);
      } else {
        html += '<div class="kpi"><span>Αξία πετρελαίου</span><b>' + fmt(r.oil) + ' €</b></div>';
      }
      html += '<div class="kpi"><span>Με τις ώρες</span><b>' + fmt(r.hoursTotal) + ' €</b></div><div class="kpi"><span>Πάγιο</span><b>' + fmt(r.fixedTotal) + ' €</b></div>';
    }
    if (Math.abs(r.sumK - 1000) > 0.001) html += '<div class="warn">Τα χιλιοστά κοινοχρήστων δεν βγάζουν 1000 (τώρα ' + C.formatMoney(r.sumK, 1) + ').</div>';
    html += '</div>';

    // κάρτες ανά διαμέρισμα (εύκολες στο κινητό)
    html += '<div class="apt-cards only-screen">';
    r.rows.forEach(function (x) {
      html += '<div class="apt"><div class="h"><span>' + esc(x.code) + (x.name ? ' <small class="nm">' + esc(x.name) + '</small>' : '') + '</span><span>' + fmt(x.total) + ' €</span></div>';
      html += '<div class="d"><span>Κοινόχρηστα</span><span>' + fmt(x.koin) + '</span></div>';
      if (x.elev || r.totals.elev) html += '<div class="d"><span>Ανελκυστήρας</span><span>' + fmt(x.elev) + '</span></div>';
      if (heat) {
        html += '<div class="d"><span>Θέρμανση (ώρες)' + (x.hours ? ' · ' + C.formatMoney(x.hours, x.hours % 1 ? 1 : 0) + ' ώρες' : '') + '</span><span>' + fmt(x.heatHours) + '</span></div>';
        html += '<div class="d"><span>Θέρμανση (πάγιο)</span><span>' + fmt(x.heatFixed) + '</span></div>';
      }
      if (anyOwner) {
        html += '<div class="d"><span>' + curLabel + '</span><span>' + fmt(x.tenant) + '</span></div>';
        html += '<div class="d"><span>Ιδιοκτήτη</span><span>' + fmt(x.owner) + '</span></div>';
      }
      html += '<div style="text-align:right;margin-top:6px"><button class="btn small" data-unit="' + esc(x.id) + '">Ειδοποιητήριο</button></div>';
      html += '</div>';
    });
    html += '<div class="apt" style="background:var(--pri2)"><div class="h"><span>ΣΥΝΟΛΟ</span><span>' + fmt(r.totals.total) + ' €</span></div></div></div>';

    // πίνακας για εκτύπωση / φωτογραφία
    html += '<h3 class="tbl-title">Πίνακας</h3><div class="tablewrap"><table id="resTable" class="xl"><thead><tr><th>Διαμ.</th><th class="desk-col l">Όνομα</th>';
    if (heat) html += '<th>Ώρες</th>';
    html += '<th>Κοινόχρηστα</th>';
    if (r.totals.elev) html += '<th>Ανελκυστήρας</th>';
    if (heat) html += '<th>Θέρμανση (ώρες)</th><th>Θέρμανση (πάγιο)</th>';
    html += '<th>' + curLabel + '</th>';
    if (anyOwner) html += '<th>Ιδιοκτήτη</th><th>Γενικό σύνολο</th>';
    html += '<th class="desk-col no-print"></th></tr></thead><tbody>';
    r.rows.forEach(function (x) {
      html += '<tr data-code="' + esc(x.code) + '"><td>' + esc(x.code) + '</td><td class="desk-col l">' + esc(x.name || '') + '</td>';
      if (heat) html += '<td>' + (x.hours ? C.formatMoney(x.hours, x.hours % 1 ? 1 : 0) : '') + '</td>';
      html += '<td>' + fmt(x.koin) + '</td>';
      if (r.totals.elev) html += '<td>' + fmt(x.elev) + '</td>';
      if (heat) html += '<td>' + fmt(x.heatHours) + '</td><td>' + fmt(x.heatFixed) + '</td>';
      html += '<td' + (anyOwner ? '' : ' class="big"') + '>' + fmt(x.tenant) + '</td>';
      if (anyOwner) html += '<td>' + fmt(x.owner) + '</td><td class="big">' + fmt(x.total) + '</td>';
      html += '<td class="desk-col no-print acts"><button class="btn xs" data-unit="' + esc(x.id) + '">Ειδοποιητήριο</button></td></tr>';
    });
    var t = r.totals;
    html += '<tr class="tot"><td>ΣΥΝΟΛΟ</td><td class="desk-col"></td>';
    if (heat) html += '<td>' + C.formatMoney(t.hours, t.hours % 1 ? 1 : 0) + '</td>';
    html += '<td>' + fmt(t.koin) + '</td>';
    if (t.elev) html += '<td>' + fmt(t.elev) + '</td>';
    if (heat) html += '<td>' + fmt(t.heatHours) + '</td><td>' + fmt(t.heatFixed) + '</td>';
    html += '<td>' + fmt(t.tenant) + '</td>';
    if (anyOwner) html += '<td>' + fmt(t.owner) + '</td><td>' + fmt(t.total) + '</td>';
    html += '<td class="desk-col no-print"></td></tr></tbody></table></div>';
    html += '<p class="hint">Ποσά σε €. Για να το στείλεις, βγάλε φωτογραφία την οθόνη ή τύπωσέ το.</p>';

    html += '<div class="card no-print" style="margin-top:12px"><h2>Για εκτύπωση ή αποστολή</h2><button class="btn pri block" id="issueBtn">Έκδοση όλης της πολυκατοικίας</button><div style="height:8px"></div><button class="btn block" id="allUnitsBtn">Ειδοποιητήρια όλων (ένα ανά σελίδα)</button><div style="height:8px"></div><button class="btn block" id="payBtn2">Εισπράξεις μήνα</button></div>';
    html += '<div class="row no-print" style="margin-top:12px"><button class="btn" id="printBtn">Εκτύπωση / PDF</button><button class="btn" id="shareBtn">Κοινοποίηση</button><button class="btn" id="lockResBtn">' + (m.locked ? '🔓 Ξεκλείδωμα' : '🔒 Κλείδωμα') + '</button></div>';
    html += '<div style="height:10px"></div><button class="btn block no-print" id="editBtn">Πίσω στις αλλαγές</button>';
    app.innerHTML = html;

    document.getElementById('printBtn').onclick = function () { window.print(); };
    document.getElementById('issueBtn').onclick = function () { go('#/m/' + m.id + '/issue'); };
    document.getElementById('allUnitsBtn').onclick = function () { go('#/m/' + m.id + '/all'); };
    document.getElementById('payBtn2').onclick = function () { go('#/pay/' + m.id); };
    Array.prototype.forEach.call(app.querySelectorAll('[data-unit]'), function (b) {
      b.onclick = function () { go('#/m/' + m.id + '/u/' + b.getAttribute('data-unit')); };
    });
    document.getElementById('editBtn').onclick = function () { go('#/m/' + m.id); };
    document.getElementById('lockResBtn').onclick = function () { toggleLock(m); };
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
  function milsSums() {
    var out = {};
    ['k', 'e', 't', 'p'].forEach(function (c) {
      out[c] = db.apartments.reduce(function (a, x) { return a + C.num(x[c]); }, 0);
    });
    return out;
  }
  function milsWarnHtml() {
    var sm = milsSums();
    var h = '';
    if (Math.abs(sm.k - 1000) > 0.001) h += '<div class="warn">Προσοχή: τα χιλιοστά κοινοχρήστων βγάζουν ' + C.formatMoney(sm.k, sm.k % 1 ? 1 : 0) + ' αντί για 1000.</div>';
    var codes = db.apartments.map(function (a) { return String(a.code || '').trim(); });
    var dup = codes.filter(function (c, i) { return c && codes.indexOf(c) !== i; });
    if (dup.length) h += '<div class="warn">Προσοχή: ο κωδικός «' + esc(dup[0]) + '» υπάρχει δύο φορές.</div>';
    if (codes.indexOf('') >= 0) h += '<div class="warn">Προσοχή: μια μονάδα δεν έχει κωδικό.</div>';
    return h;
  }
  function viewSettings() {
    setHeader('Ρυθμίσεις', '#/');
    var cols = [['k', 'Κοινόχρηστα'], ['e', 'Ανελκυστήρα'], ['t', 'Θέρμανσης'], ['p', 'Πάγιο πετρελαίου']];
    var html = '<div class="card"><label for="bname">Όνομα / τίτλος πολυκατοικίας (προαιρετικό)</label><input id="bname" value="' + esc(db.buildingName) + '" placeholder="π.χ. Πολυκατοικία"><p class="hint">Μπαίνει πάνω στις εκδόσεις και στα ειδοποιητήρια.</p><label for="mgr">Όνομα διαχειριστή (προαιρετικό)</label><input id="mgr" value="' + esc(db.managerName) + '"><p class="hint">Μπαίνει στις αποδείξεις είσπραξης, πάνω από την υπογραφή.</p></div>';
    html += '<div class="card"><h2>Διαμερίσματα / θέσεις και χιλιοστά</h2><p class="hint">Μπορείς να αλλάξεις κωδικό και χιλιοστά, να προσθέσεις ή να αφαιρέσεις μονάδα. Το όνομα είναι προαιρετικό.</p><div id="units">';
    db.apartments.forEach(function (a, i) {
      var ownerVal = a.rented ? a.ownerName : (a.ownerName || a.name);
      html += '<div class="unit">';
      if (a.rented) {
        html += '<div class="grid2"><div><label>Κωδικός</label><input data-u="' + i + '" data-f="code" value="' + esc(a.code) + '"></div>' +
          '<div><label>Όνομα ενοίκου (προαιρετικό)</label><input data-u="' + i + '" data-f="name" value="' + esc(a.name) + '" placeholder="ένοικος"></div></div>' +
          '<label>Όνομα ιδιοκτήτη (προαιρετικό)</label><input data-u="' + i + '" data-f="ownerName" value="' + esc(a.ownerName) + '" placeholder="ιδιοκτήτης">';
      } else {
        html += '<div class="grid2"><div><label>Κωδικός</label><input data-u="' + i + '" data-f="code" value="' + esc(a.code) + '"></div>' +
          '<div><label>Όνομα ιδιοκτήτη (προαιρετικό)</label><input data-u="' + i + '" data-f="singleOwner" value="' + esc(ownerVal) + '" placeholder="ιδιοκτήτης"></div></div>';
      }
      html += '<label class="rented-check"><input type="checkbox" data-rented="' + i + '"' + (a.rented ? ' checked' : '') + '><span>Νοικιασμένο (έχει ενοικιαστή)</span></label>';
      if (a.rented) {
        html += '<div class="grid2">' +
          '<div><label class="small">Αρχικό υπόλοιπο ενοίκου (€)</label><input data-u="' + i + '" data-f="openingBalance" value="' + esc(C.num(a.openingBalance) ? fmtIn(C.num(a.openingBalance)) : '') + '" placeholder="0,00"></div>' +
          '<div><label class="small">Αρχικό υπόλοιπο ιδιοκτήτη (€)</label><input data-u="' + i + '" data-f="ownerOpeningBalance" value="' + esc(C.num(a.ownerOpeningBalance) ? fmtIn(C.num(a.ownerOpeningBalance)) : '') + '" placeholder="0,00"></div></div>' +
          '<p class="hint">+ αν χρωστάει, − αν έχει πίστωση</p>';
      } else {
        var singleOb = C.round2(C.num(a.openingBalance) + C.num(a.ownerOpeningBalance));
        html += '<label class="small">Αρχικό υπόλοιπο (€)</label><input data-u="' + i + '" data-f="singleOpening" value="' + esc(singleOb ? fmtIn(singleOb) : '') + '" placeholder="0,00">' +
          '<p class="hint">+ αν χρωστάει, − αν έχει πίστωση</p>';
      }
      html += '<div class="grid4">';
      cols.forEach(function (c) { html += '<div><label class="small">Χιλ. ' + c[1] + '</label><input inputmode="decimal" data-u="' + i + '" data-f="' + c[0] + '" value="' + esc(fmtIn(a[c[0]])) + '"></div>'; });
      html += '</div><div style="text-align:right;margin-top:8px"><button class="btn small danger" data-delunit="' + i + '">Αφαίρεση</button></div></div>';
    });
    html += '</div><button class="btn block" id="addUnit">+ Προσθήκη διαμερίσματος / θέσης</button>';
    html += '<div class="result" id="milSums"></div><div id="milWarn"></div>';
    html += '<div style="height:10px"></div><button class="btn small" id="resetMils">Επαναφορά αρχικών διαμερισμάτων και χιλιοστών</button></div>';
    if (window.KoinSync) html += window.KoinSync.settingsHtml();
    html += '<div class="card"><h2>Αντίγραφο ασφαλείας</h2><button class="btn block" id="bkBtn2">Αντίγραφο ασφαλείας / Επαναφορά</button></div>';
    html += '<p class="muted">Χωρίς σύνδεση Google, όλα τα στοιχεία, και τα ονόματα, μένουν μόνο σε αυτή τη συσκευή και στο αρχείο αντιγράφου. Με σύνδεση αποθηκεύονται και στον ιδιωτικό σου χώρο στο cloud, που τον βλέπει μόνο ο εξουσιοδοτημένος λογαριασμός.</p>';
    app.innerHTML = html;

    function refresh() {
      var sm = milsSums();
      document.getElementById('milSums').innerHTML = 'Σύνολο χιλιοστών · Κοινόχρηστα: <b>' + C.formatMoney(sm.k, sm.k % 1 ? 1 : 0) + '</b> · Ανελκυστήρα: <b>' + C.formatMoney(sm.e, sm.e % 1 ? 1 : 0) +
        '</b> · Θέρμανσης: <b>' + C.formatMoney(sm.t, sm.t % 1 ? 1 : 0) + '</b> · Πάγιο: <b>' + C.formatMoney(sm.p, sm.p % 1 ? 1 : 0) + '</b>';
      document.getElementById('milWarn').innerHTML = milsWarnHtml();
    }
    refresh();
    document.getElementById('bname').oninput = function (e) { db.buildingName = e.target.value; save(); };
    document.getElementById('mgr').oninput = function (e) { db.managerName = e.target.value; save(); };
    Array.prototype.forEach.call(app.querySelectorAll('[data-u]'), function (el) {
      var f = el.getAttribute('data-f');
      el.oninput = function () {
        var a = db.apartments[+el.getAttribute('data-u')];
        if (f === 'code') {
          // Κράτα τις ώρες παλιών μηνών που είναι γραμμένες με τον παλιό κωδικό.
          var old = a.code;
          db.months.forEach(function (m) {
            if (m.hours && m.hours[a.id] == null && m.hours[old] != null) m.hours[a.id] = m.hours[old];
          });
        }
        if (f === 'singleOwner') { a.ownerName = el.value; a.name = ''; }
        else if (f === 'singleOpening') { a.openingBalance = C.num(el.value); a.ownerOpeningBalance = 0; }
        else if (f === 'openingBalance' || f === 'ownerOpeningBalance') { a[f] = C.num(el.value); }
        else a[f] = el.value;
        save(); refresh();
      };
    });
    Array.prototype.forEach.call(app.querySelectorAll('[data-rented]'), function (cb) {
      cb.onchange = function () {
        var a = db.apartments[+cb.getAttribute('data-rented')];
        a.rented = !!cb.checked;
        save(); viewSettings();
      };
    });
    Array.prototype.forEach.call(app.querySelectorAll('[data-delunit]'), function (b) {
      b.onclick = function () {
        var i = +b.getAttribute('data-delunit');
        if (db.apartments.length <= 1) { toast('Πρέπει να μείνει τουλάχιστον μία μονάδα.'); return; }
        if (confirm('Να αφαιρεθεί το «' + db.apartments[i].code + '»; Θα λείπει από όλους τους μήνες.')) {
          db.apartments.splice(i, 1); save(); viewSettings();
        }
      };
    });
    document.getElementById('addUnit').onclick = function () {
      db.apartments.push({ id: 'u-' + uid(), code: '', name: '', ownerName: '', rented: false, openingBalance: 0, ownerOpeningBalance: 0, k: '', e: '', t: '', p: '' });
      save(); viewSettings();
      var inputs = app.querySelectorAll('[data-f="code"]');
      if (inputs.length) inputs[inputs.length - 1].focus();
    };
    document.getElementById('resetMils').onclick = function () {
      if (confirm('Να επανέλθουν τα αρχικά διαμερίσματα και χιλιοστά; Οι μονάδες που πρόσθεσες και τα ονόματα θα χαθούν.')) {
        db.apartments = clone(C.DEFAULT_APARTMENTS); normalize(db); save(); viewSettings();
      }
    };
    document.getElementById('bkBtn2').onclick = function () { go('#/backup'); };
    if (window.KoinSync) window.KoinSync.afterRender();
  }

  // ---------- εκδόσεις για εκτύπωση / αποστολή ----------
  function bname() { return (db.buildingName || '').trim(); }
  function lt(v) { return C.formatMoney(v, v % 1 ? 1 : 0); }
  function hrs(v) { return v ? lt(v) : ''; }

  function expensesBlock(m, r) {
    var h = '<table class="doc-exp"><thead><tr><th>Δαπάνη</th><th>Κατηγορία</th><th>Ποσό €</th></tr></thead><tbody>';
    var any = false;
    (m.expenses || []).forEach(function (x) {
      var amt = C.num(x.amount);
      if (!amt) return;
      any = true;
      var nx = C.normalizeExpense(x);
      h += '<tr><td>' + esc(x.desc || '—') + '</td><td>' + esc(nx.cat + (nx.payer === 'owner' ? ' (Μόνο ιδιοκτήτες)' : '')) + '</td><td>' + fmt(amt) + '</td></tr>';
    });
    if (!any) h += '<tr><td colspan="3" class="muted">—</td></tr>';
    h += '<tr class="tot"><td colspan="2">Σύνολο δαπανών (χωρίς θέρμανση)</td><td>' + fmt(r.expensesTotal) + '</td></tr>';
    var o = r.oilInfo;
    if (o.mode === 'stock') {
      var rbuys = (o.purchases || []).filter(function (p) { return p.liters > 0; });
      var rpr = function (v) { return C.formatMoney(v, 4); };
      h += '<tr class="nocharge"><td>Αγορά πετρελαίου' + (rbuys.length ? ' (' + rbuys.map(function (p) { return lt(p.liters) + ' λίτρα × ' + rpr(p.price) + ' €'; }).join(' + ') + ')' : '') + '</td><td><i class="tag">δεν χρεώνεται</i></td><td>' + fmt(o.boughtValue) + '</td></tr>';
      var rc = (o.method === 'fifo' && o.breakdown && o.breakdown.length > 1)
        ? o.breakdown.map(function (s) { return lt(s.liters) + ' λτ × ' + rpr(s.price) + ' €'; }).join(' + ')
        : lt(o.liters) + ' λίτρα × ' + rpr(o.method === 'fifo' && o.breakdown && o.breakdown.length ? o.breakdown[0].price : o.price) + ' €';
      h += '<tr><td>Κατανάλωση πετρελαίου (' + rc + ')</td><td>Θέρμανση</td><td>' + fmt(o.value) + '</td></tr>';
    } else if (o.value) {
      h += '<tr><td>Κατανάλωση πετρελαίου</td><td>Θέρμανση</td><td>' + fmt(o.value) + '</td></tr>';
    }
    if (r.hasHeating) {
      h += '<tr class="sub"><td colspan="2">Θέρμανση με τις ώρες</td><td>' + fmt(r.hoursTotal) + '</td></tr>';
      h += '<tr class="sub"><td colspan="2">Θέρμανση πάγιο</td><td>' + fmt(r.fixedTotal) + '</td></tr>';
    }
    h += '</tbody></table>';
    return h;
  }

  function shareText(title, text) {
    if (navigator.share) navigator.share({ title: title, text: text }).catch(function () {});
    else if (navigator.clipboard) navigator.clipboard.writeText(text).then(function () { toast('Αντιγράφηκε. Μπορείς να το επικολλήσεις.'); });
    else window.print();
  }

  function viewIssue(m) {
    setHeader('Έκδοση πολυκατοικίας', '#/m/' + m.id + '/results');
    var r = calc(m);
    var heat = r.hasHeating;
    var anyOwner = r.rows.some(function (x) { return x.owner !== 0; });
    var anyName = r.rows.some(function (x) { return x.name; });
    // Η συνολική έκδοση δείχνει ΜΟΝΟ τον μήνα — χωρίς υπόλοιπα/οφειλές/πληρωμές.
    var html = '<div class="doc" id="issueDoc">';
    html += '<div class="doc-head">' + (bname() ? '<div class="bn">' + esc(bname()) + '</div>' : '') + '<h2>Έκδοση κοινοχρήστων – ' + esc(m.title) + '</h2></div>';
    html += '<h3>Δαπάνες</h3>' + expensesBlock(m, r);
    if (Math.abs(r.sumK - 1000) > 0.001) html += '<div class="warn">Τα χιλιοστά κοινοχρήστων δεν βγάζουν 1000 (τώρα ' + C.formatMoney(r.sumK, 1) + ').</div>';
    html += '<h3>Κατανομή</h3><div class="tablewrap"><table class="doc-table" id="issueTable"><thead><tr><th>' + (anyName ? 'Διαμ. / Όνομα' : 'Διαμ.') + '</th>';
    if (heat) html += '<th>Ώρες</th>';
    html += '<th>Κοινόχρηστα</th>';
    if (r.totals.elev) html += '<th>Ανελκυστήρας</th>';
    if (heat) html += '<th>Θέρμανση (ώρες)</th><th>Θέρμανση (πάγιο)</th>';
    if (anyOwner) html += '<th>Τρέχουσες δαπάνες</th><th>Ιδιοκτήτη</th>';
    html += '<th>Σύνολο μήνα</th></tr></thead><tbody>';
    r.rows.forEach(function (x) {
      html += '<tr data-code="' + esc(x.code) + '"><td>' + esc(x.code) + (x.name ? '<small class="sub-nm">' + esc(x.name) + '</small>' : '') + '</td>';
      if (heat) html += '<td>' + hrs(x.hours) + '</td>';
      html += '<td>' + fmt(x.koin) + '</td>';
      if (r.totals.elev) html += '<td>' + fmt(x.elev) + '</td>';
      if (heat) html += '<td>' + fmt(x.heatHours) + '</td><td>' + fmt(x.heatFixed) + '</td>';
      if (anyOwner) html += '<td>' + fmt(x.tenant) + '</td><td>' + fmt(x.owner) + '</td>';
      html += '<td class="big">' + fmt(x.total) + '</td></tr>';
    });
    var t = r.totals;
    html += '<tr class="tot"><td>ΣΥΝΟΛΟ</td>';
    if (heat) html += '<td>' + lt(t.hours) + '</td>';
    html += '<td>' + fmt(t.koin) + '</td>';
    if (t.elev) html += '<td>' + fmt(t.elev) + '</td>';
    if (heat) html += '<td>' + fmt(t.heatHours) + '</td><td>' + fmt(t.heatFixed) + '</td>';
    if (anyOwner) html += '<td>' + fmt(t.tenant) + '</td><td>' + fmt(t.owner) + '</td>';
    html += '<td>' + fmt(t.total) + '</td></tr></tbody></table></div>';
    html += '<p class="hint">Ποσά σε €.</p></div>';
    html += '<div class="row no-print" style="margin-top:12px"><button class="btn pri" id="printBtn">Εκτύπωση / PDF</button><button class="btn" id="shareBtn">Κοινοποίηση</button></div>';
    html += '<div class="no-print" style="margin-top:12px"><label for="unitSel">Ειδοποιητήριο για:</label><div class="row"><select id="unitSel">';
    r.rows.forEach(function (x) { html += '<option value="' + esc(x.id) + '">' + esc(x.code) + (x.name ? ' – ' + esc(x.name) : '') + '</option>'; });
    html += '</select><button class="btn" id="unitGo">Άνοιγμα</button></div><div style="height:8px"></div><button class="btn block" id="allBtn">Ειδοποιητήρια όλων (ένα ανά σελίδα)</button></div>';
    app.innerHTML = html;
    document.getElementById('printBtn').onclick = function () { window.print(); };
    document.getElementById('unitGo').onclick = function () { go('#/m/' + m.id + '/u/' + document.getElementById('unitSel').value); };
    document.getElementById('allBtn').onclick = function () { go('#/m/' + m.id + '/all'); };
    document.getElementById('shareBtn').onclick = function () {
      var lines = [(bname() ? bname() + ' – ' : '') + 'Κοινόχρηστα – ' + m.title];
      r.rows.forEach(function (x) { lines.push(x.code + (x.name ? ' ' + x.name : '') + ': ' + fmt(x.total) + ' €'); });
      lines.push('Σύνολο: ' + fmt(r.totals.total) + ' €');
      shareText('Κοινόχρηστα – ' + m.title, lines.join('\n'));
    };
  }

  function unitSheetHtml(m, r, x) {
    var heat = r.hasHeating;
    var a = aptById(x.id) || {};
    var h = '<div class="doc sheet" data-code="' + esc(x.code) + '">';
    h += '<div class="doc-head">' + (bname() ? '<div class="bn">' + esc(bname()) + '</div>' : '') + '<h2>Ειδοποιητήριο κοινοχρήστων</h2><div class="mo">' + esc(m.title) + '</div></div>';
    h += '<div class="who"><span>' + esc(x.code) + '</span>' + (x.name ? '<span>' + esc(x.name) + '</span>' : '') + '</div>';
    h += '<table class="doc-lines"><tbody>';
    h += '<tr><td>Κοινόχρηστα</td><td>' + fmt(x.koin) + ' €</td></tr>';
    if (x.elev || r.totals.elev) h += '<tr><td>Ανελκυστήρας</td><td>' + fmt(x.elev) + ' €</td></tr>';
    if (heat) {
      h += '<tr><td>Θέρμανση (ώρες)' + (x.hours ? ' · ' + lt(x.hours) + ' ώρες' : '') + '</td><td>' + fmt(x.heatHours) + ' €</td></tr>';
      h += '<tr><td>Θέρμανση (πάγιο)</td><td>' + fmt(x.heatFixed) + ' €</td></tr>';
    }
    if (a.rented) {
      h += '<tr class="tot"><td>Τρέχουσες δαπάνες (Ένοικος)</td><td>' + fmt(x.tenant) + ' €</td></tr>';
      h += '<tr><td>Ιδιοκτήτη</td><td>' + fmt(x.owner) + ' €</td></tr>';
    } else if (x.owner) {
      h += '<tr><td>Δαπάνες ιδιοκτήτη</td><td>' + fmt(x.owner) + ' €</td></tr>';
    }
    h += '<tr class="grand"><td>Σύνολο μήνα</td><td>' + fmt(x.total) + ' €</td></tr>';
    h += '</tbody></table>' + noticeLedgerHtml(m, x.id) + '</div>';
    return h;
  }

  function unitText(m, r, x) {
    var a = aptById(x.id) || {};
    var lines = [(bname() ? bname() + ' – ' : '') + 'Ειδοποιητήριο κοινοχρήστων – ' + m.title, x.code + (x.name ? ' ' + x.name : '')];
    lines.push('Κοινόχρηστα: ' + fmt(x.koin) + ' €');
    if (x.elev || r.totals.elev) lines.push('Ανελκυστήρας: ' + fmt(x.elev) + ' €');
    if (r.hasHeating) {
      lines.push('Θέρμανση (ώρες' + (x.hours ? ' ' + lt(x.hours) : '') + '): ' + fmt(x.heatHours) + ' €');
      lines.push('Θέρμανση (πάγιο): ' + fmt(x.heatFixed) + ' €');
    }
    if (a.rented) {
      lines.push('Τρέχουσες δαπάνες (Ένοικος): ' + fmt(x.tenant) + ' €');
      lines.push('Ιδιοκτήτη: ' + fmt(x.owner) + ' €');
    } else if (x.owner) {
      lines.push('Δαπάνες ιδιοκτήτη: ' + fmt(x.owner) + ' €');
    }
    lines.push('Σύνολο μήνα: ' + fmt(x.total) + ' €');
    lines = lines.concat(noticeLedgerText(m, x.id));
    return lines.join('\n');
  }

  function viewUnitSheets(m, unitId) {
    var r = calc(m);
    var rows = unitId ? r.rows.filter(function (x) { return x.id === unitId; }) : r.rows;
    if (!rows.length) return go('#/m/' + m.id + '/issue');
    setHeader(unitId ? 'Ειδοποιητήριο ' + rows[0].code : 'Ειδοποιητήρια', '#/m/' + m.id + '/results');
    var html = '';
    rows.forEach(function (x) { html += unitSheetHtml(m, r, x); });
    html += '<div class="row no-print" style="margin-top:12px"><button class="btn pri" id="printBtn">Εκτύπωση / PDF</button><button class="btn" id="shareBtn">Κοινοποίηση</button></div>';
    if (unitId) {
      var idx = r.rows.indexOf(rows[0]);
      html += '<div class="row no-print" style="margin-top:8px">';
      if (idx > 0) html += '<button class="btn" id="prevU">‹ ' + esc(r.rows[idx - 1].code) + '</button>';
      if (idx < r.rows.length - 1) html += '<button class="btn" id="nextU">' + esc(r.rows[idx + 1].code) + ' ›</button>';
      html += '</div><div style="height:8px"></div><button class="btn block no-print" id="allBtn">Όλα τα ειδοποιητήρια</button>';
    }
    app.innerHTML = html;
    document.getElementById('printBtn').onclick = function () { window.print(); };
    document.getElementById('shareBtn').onclick = function () {
      var text = rows.map(function (x) { return unitText(m, r, x); }).join('\n\n');
      shareText('Ειδοποιητήριο – ' + m.title, text);
    };
    var pb = document.getElementById('prevU'), nb = document.getElementById('nextU'), ab = document.getElementById('allBtn');
    if (pb) pb.onclick = function () { go('#/m/' + m.id + '/u/' + r.rows[r.rows.indexOf(rows[0]) - 1].id); };
    if (nb) nb.onclick = function () { go('#/m/' + m.id + '/u/' + r.rows[r.rows.indexOf(rows[0]) + 1].id); };
    if (ab) ab.onclick = function () { go('#/m/' + m.id + '/all'); };
  }

  // ---------- εισπράξεις ----------
  var ROLE_LABEL = { tenant: 'Ένοικος', owner: 'Ιδιοκτήτης' };
  function unitRoles(a) { return (a && a.rented) ? ['tenant', 'owner'] : ['owner']; }
  function personName(a, role) {
    if (!a) return '';
    if (!a.rented) return (a.ownerName || a.name || '').trim();
    return ((role === 'owner' ? a.ownerName : a.name) || '').trim();
  }
  function aptById(id) { return db.apartments.filter(function (a) { return a.id === id; })[0]; }
  function todayIso() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function fmtDate(iso) { var p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : (iso || ''); }
  function statusBadge(st) { return '<span class="st st-' + st + '">' + LG.STATUS_LABEL[st] + '</span>'; }
  function balText(b) { return b < -0.004 ? 'Πίστωση ' + fmt(-b) + ' €' : fmt(b) + ' €'; }
  function touch(o) { o.updatedAt = new Date().toISOString(); }

  function addPayment(m, unitId, role, amount, date, comment) {
    m.payments = m.payments || [];
    var p = { id: 'p-' + uid(), unitId: unitId, role: role, amount: amount, date: date || todayIso(), receiptNo: db.nextReceiptNo || 1, comment: (comment || '').trim(), createdAt: new Date().toISOString() };
    db.nextReceiptNo = (db.nextReceiptNo || 1) + 1;
    m.payments.push(p);
    touch(m); save();
    return p;
  }

  function viewPayments(m) {
    setHeader('Εισπράξεις – ' + m.title, '#/m/' + m.id);
    m.payments = m.payments || [];
    var L = ledgerFor(m);
    var html = '';
    var sumDue = 0, sumPaid = 0, sumBal = 0;
    db.apartments.forEach(function (a) {
      var u = L[a.id];
      if (!u) return;
      sumDue += u.due; sumPaid += u.paid; sumBal += u.balance;
      var roles = unitRoles(a);
      var anyOwed = roles.some(function (rl) { return u[rl] && u[rl].balance > 0.004; });
      html += '<div class="card pay-unit" data-code="' + esc(a.code) + '"><div class="h"><b>' + esc(a.code) + '</b>' + statusBadge(anyOwed ? (u.paid > 0.004 ? 'partial' : 'unpaid') : (u.balance < -0.004 ? 'credit' : 'paid')) + '</div>';
      roles.forEach(function (role) {
        var x = u[role];
        if (!x) return;
        var nm = personName(a, role);
        if (a.rented && role === 'owner' && Math.abs(x.charge) < 0.005 && Math.abs(x.prev) < 0.005 && !x.payments.length && !(x.extras || []).length) return;
        html += '<div class="role"><div class="rh"><b>' + ROLE_LABEL[role] + (nm ? ' · ' + esc(nm) : '') + '</b>' + statusBadge(x.status) + '</div>';
        html += '<div class="kv"><span>Χρέωση μήνα</span><span>' + fmt(x.charge) + ' €</span></div>';
        (x.extras || []).forEach(function (e) {
          html += '<div class="kv muted"><span>' + (e.type === 'credit' ? 'Πίστωση: ' : 'Έξτρα χρέωση: ') + esc(e.desc || '') + '</span><span>' + (e.type === 'credit' ? '−' : '') + fmt(C.num(e.amount)) + ' €</span></div>';
        });
        if (Math.abs(x.prev) > 0.004) html += '<div class="kv"><span>' + (x.prev < 0 ? 'Προηγούμενη πίστωση' : 'Προηγούμενο υπόλοιπο') + '</span><span>' + fmt(x.prev) + ' €</span></div>';
        html += '<div class="kv"><span>Πληρωτέο</span><span><b>' + fmt(x.due) + ' €</b></span></div>';
        html += '<div class="kv"><span>Πληρωμένα</span><span>' + fmt(x.paid) + ' €</span></div>';
        html += '<div class="kv"><span>Υπόλοιπο</span><span><b>' + balText(x.balance) + '</b></span></div>';
        x.payments.forEach(function (p) {
          html += '<div class="pay"><span>' + fmtDate(p.date) + ' · ' + fmt(C.num(p.amount)) + ' € · Απόδειξη Νο ' + esc(p.receiptNo) + (p.comment ? ' · <i>' + esc(p.comment) + '</i>' : '') + '</span><span><button class="btn small" data-receipt="' + esc(p.id) + '">Απόδειξη</button> <button class="btn small danger" data-delpay="' + esc(p.id) + '">✕</button></span></div>';
        });
        html += '<div class="addpay"><input inputmode="decimal" placeholder="Ποσό €" aria-label="Ποσό" data-amt="' + esc(a.id) + '|' + role + '"><input type="date" aria-label="Ημερομηνία" data-date="' + esc(a.id) + '|' + role + '" value="' + todayIso() + '"></div>';
        html += '<div class="cmt">' + commentFieldHtml('cmt-' + a.id + '-' + role, '', m.title).replace('<label for', '<label class="small" for').replace('id="cmt-' + a.id + '-' + role + '"', 'id="cmt-' + a.id + '-' + role + '" data-comment="' + esc(a.id) + '|' + role + '"') + '</div>';
        html += '<div class="row" style="margin-top:6px"><button class="btn small" data-add="' + esc(a.id) + '|' + role + '">+ Πληρωμή</button>';
        if (x.balance > 0.004) html += '<button class="btn small pri" data-full="' + esc(a.id) + '|' + role + '">Εξοφλήθηκε (' + fmt(x.balance) + ' €)</button>';
        html += '</div></div>';
      });
      html += '</div>';
    });
    html = '<div class="card kpis"><div class="kpi"><span>Σύνολο πληρωτέο</span><b>' + fmt(sumDue) + ' €</b></div><div class="kpi"><span>Εισπράχθηκαν</span><b>' + fmt(sumPaid) + ' €</b></div><div class="kpi"><span>Υπόλοιπο</span><b>' + balText(C.round2(sumBal)) + '</b></div></div>' + payTableHtml(m, L) + '<div class="mob-cards">' + html + '</div>';
    html += '<button class="btn block" id="collBtn2">Εισπράξεις / Σύνολα όλων των μηνών</button>';
    app.innerHTML = html;
    bindChips();

    function field(kind, key) {
      // Υπάρχει πεδίο και στην κάρτα (κινητό) και στον πίνακα (υπολογιστής): πάρε αυτό που φαίνεται.
      var els = app.querySelectorAll('[data-' + kind + '="' + key + '"]');
      for (var i = 0; i < els.length; i++) if (els[i].offsetParent !== null) return els[i];
      return els[0];
    }
    Array.prototype.forEach.call(app.querySelectorAll('[data-add]'), function (b) {
      b.onclick = function () {
        var key = b.getAttribute('data-add'), pr = key.split('|');
        var amt = C.num(field('amt', key).value);
        if (!(amt > 0)) { toast('Γράψε πρώτα το ποσό.'); return; }
        var cf = field('comment', key);
        addPayment(m, pr[0], pr[1], amt, field('date', key).value, cf ? cf.value : '');
        viewPayments(m);
      };
    });
    Array.prototype.forEach.call(app.querySelectorAll('[data-full]'), function (b) {
      b.onclick = function () {
        var key = b.getAttribute('data-full'), pr = key.split('|');
        var x = ledgerFor(m)[pr[0]][pr[1]];
        if (!(x.balance > 0.004)) return;
        var cf2 = field('comment', key);
        var p = addPayment(m, pr[0], pr[1], x.balance, field('date', key).value, cf2 && cf2.value ? cf2.value : 'Εξόφληση ' + m.title);
        go('#/receipt/' + p.id);
      };
    });
    Array.prototype.forEach.call(app.querySelectorAll('[data-delpay]'), function (b) {
      b.onclick = function () {
        if (!confirm('Να διαγραφεί αυτή η πληρωμή;')) return;
        var id = b.getAttribute('data-delpay');
        m.payments = m.payments.filter(function (p) { return p.id !== id; });
        db.ledgerPayments = (db.ledgerPayments || []).filter(function (p) { return p.id !== id; });
        touch(m); save(); viewPayments(m);
      };
    });
    Array.prototype.forEach.call(app.querySelectorAll('[data-receipt]'), function (b) {
      b.onclick = function () { go('#/receipt/' + b.getAttribute('data-receipt')); };
    });
    document.getElementById('collBtn2').onclick = function () { go('#/collections'); };
  }

  // Πίνακας εισπράξεων σε στυλ υπολογιστικού φύλλου (μόνο σε μεγάλη οθόνη).
  function payTableHtml(m, L) {
    var h = '<div class="tablewrap desk-only pay-table"><table class="xl"><thead><tr><th>Διαμ.</th><th class="l">Όνομα</th><th class="l">Ρόλος</th><th>Χρέωση</th><th>Προηγ. υπόλοιπο</th><th>Πληρωτέο</th><th>Πληρωμένα</th><th>Υπόλοιπο</th><th>Κατάσταση</th><th class="l">Πληρωμές</th><th class="l">Νέα πληρωμή</th></tr></thead><tbody>';
    var tDue = 0, tPaid = 0, tBal = 0;
    db.apartments.forEach(function (a) {
      var u = L[a.id];
      if (!u) return;
      unitRoles(a).forEach(function (role) {
        var x = u[role];
        if (!x) return;
        var nm = personName(a, role);
        if (a.rented && role === 'owner' && Math.abs(x.charge) < 0.005 && Math.abs(x.prev) < 0.005 && !x.payments.length && !(x.extras || []).length) return;
        var key = esc(a.id) + '|' + role;
        tDue += x.due; tPaid += x.paid; tBal += x.balance;
        h += '<tr data-code="' + esc(a.code) + '"><td>' + esc(a.code) + '</td><td class="l">' + esc(nm) + '</td><td class="l">' + ROLE_LABEL[role] + '</td>';
        h += '<td>' + fmt(x.charge) + (x.extras || []).map(function (e) { return '<small class="sub-nm">' + (e.type === 'credit' ? 'πίστ. −' : '+έξτρα ') + fmt(C.num(e.amount)) + '</small>'; }).join('') + '</td>';
        h += '<td>' + fmt(x.prev) + '</td><td><b>' + fmt(x.due) + '</b></td><td>' + fmt(x.paid) + '</td><td class="big">' + balText(x.balance) + '</td><td>' + statusBadge(x.status) + '</td>';
        h += '<td class="l pays">';
        x.payments.forEach(function (p) {
          h += '<div class="payline"><span>' + fmtDate(p.date) + ' · ' + fmt(C.num(p.amount)) + ' €' + (p.comment ? ' · <i>' + esc(p.comment) + '</i>' : '') + '</span> <button class="btn xs" data-receipt="' + esc(p.id) + '">Απόδειξη Νο ' + esc(p.receiptNo) + '</button> <button class="btn xs danger" data-delpay="' + esc(p.id) + '" aria-label="Διαγραφή πληρωμής">✕</button></div>';
        });
        h += '</td><td class="l newpay"><div class="np"><input inputmode="decimal" placeholder="Ποσό €" aria-label="Ποσό" data-amt="' + key + '"><input type="date" aria-label="Ημερομηνία" data-date="' + key + '" value="' + todayIso() + '"></div>';
        h += '<input class="npc" placeholder="Σχόλιο (προαιρετικό)" aria-label="Σχόλιο" data-comment="' + key + '">';
        h += '<div class="npb"><button class="btn xs" data-add="' + key + '">+ Πληρωμή</button>';
        if (x.balance > 0.004) h += ' <button class="btn xs pri" data-full="' + key + '">Εξοφλήθηκε</button>';
        h += '</div></td></tr>';
      });
    });
    h += '<tr class="tot"><td>ΣΥΝΟΛΟ</td><td></td><td></td><td></td><td></td><td>' + fmt(tDue) + '</td><td>' + fmt(tPaid) + '</td><td>' + balText(C.round2(tBal)) + '</td><td></td><td></td><td></td></tr>';
    h += '</tbody></table></div>';
    return h;
  }

  function findPayment(pid) {
    for (var i = 0; i < db.months.length; i++) {
      var m = db.months[i];
      var p = (m.payments || []).filter(function (x) { return x.id === pid; })[0];
      if (p) return { m: m, p: p };
    }
    var lp = (db.ledgerPayments || []).filter(function (x) { return x.id === pid; })[0];
    if (lp) return { m: lp.monthId ? findMonth(lp.monthId) || null : null, p: lp, ledger: true };
    return null;
  }

  // Υπόλοιπο του ατόμου αμέσως μετά από αυτή την πληρωμή (από το Βιβλίο, μία πηγή αλήθειας).
  function balanceAfter(m, p) {
    return LG.balanceAfterPayment(bookAll(), p.unitId, p.role === 'owner' ? 'owner' : 'tenant', p.id);
  }

  function viewReceipt(pid) {
    var f = findPayment(pid);
    if (!f) return go('#/');
    var m = f.m, p = f.p;
    if (!m) {
      // Πληρωμή από καρτέλα χωρίς μήνα: δείξε τον μήνα της περιόδου όπου μετράει.
      var BB = bookAll();
      var ls = LG.personStatement(BB, p.unitId, p.role).lines;
      var ln = ls.filter(function (l) { return l.paymentId === p.id; })[0];
      if (ln) m = findMonth(ln.monthId) || null;
    }
    var a = aptById(p.unitId) || { code: '', name: '', ownerName: '' };
    var role = a.rented ? (p.role === 'owner' ? 'owner' : 'tenant') : 'owner';
    setHeader('Απόδειξη είσπραξης', m && !f.ledger ? '#/pay/' + m.id : '#/person/' + p.unitId + '/' + role);
    var rest = balanceAfter(m, p);
    var settled = rest <= 0.004;
    var nm = personName(a, role);
    var title = settled ? 'Εξοφλητική απόδειξη' : 'Απόδειξη είσπραξης';
    var html = '<div class="doc receipt" id="receiptDoc">';
    html += '<div class="doc-head">' + (bname() ? '<div class="bn">' + esc(bname()) + '</div>' : '') + '<h2>' + title + '</h2><div class="mo">Αριθμός ' + esc(p.receiptNo) + ' · ' + fmtDate(p.date) + '</div></div>';
    html += '<table class="doc-lines"><tbody>';
    html += '<tr><td>Διαμέρισμα / θέση</td><td>' + esc(a.code) + '</td></tr>';
    html += '<tr><td>Πληρωμή από</td><td>' + (nm ? esc(nm) + ' · ' : '') + ROLE_LABEL[role].toLowerCase() + '</td></tr>';
    html += '<tr><td>Για τον μήνα</td><td>' + esc(m ? m.title : '—') + '</td></tr>';
    html += '<tr class="grand"><td>Ποσό που εισπράχθηκε</td><td>' + fmt(C.num(p.amount)) + ' €</td></tr>';
    html += '<tr><td>' + (rest < -0.004 ? 'Πίστωση που μένει' : 'Υπόλοιπο που μένει') + '</td><td>' + fmt(Math.abs(rest)) + ' €</td></tr>';
    html += '</tbody></table>';
    if (settled && rest > -0.004) html += '<div class="stamp">ΕΞΟΦΛΗΘΗΚΕ</div>';
    html += '<div class="sign"><div>Ο Διαχειριστής</div>' + ((db.managerName || '').trim() ? '<div class="mname">' + esc(db.managerName.trim()) + '</div>' : '') + '<div class="sigspace"></div></div>';
    html += '</div>';
    html += '<div class="row no-print" style="margin-top:12px"><button class="btn pri" id="printBtn">Εκτύπωση / PDF</button><button class="btn" id="shareBtn">Κοινοποίηση</button></div>';
    html += '<div style="height:8px"></div><button class="btn block no-print" id="backPay">Πίσω στις εισπράξεις</button>';
    app.innerHTML = html;
    document.getElementById('printBtn').onclick = function () { window.print(); };
    document.getElementById('backPay').onclick = function () { go(m && !f.ledger ? '#/pay/' + m.id : '#/person/' + p.unitId + '/' + role); };
    document.getElementById('shareBtn').onclick = function () {
      var lines = [(bname() ? bname() + ' – ' : '') + title + ' Νο ' + p.receiptNo, 'Ημερομηνία: ' + fmtDate(p.date),
        'Διαμέρισμα / θέση: ' + a.code, 'Πληρωμή από: ' + (nm ? nm + ' · ' : '') + ROLE_LABEL[role].toLowerCase(),
        'Για τον μήνα: ' + (m ? m.title : '—'), 'Ποσό: ' + fmt(C.num(p.amount)) + ' €',
        (rest < -0.004 ? 'Πίστωση που μένει: ' : 'Υπόλοιπο που μένει: ') + fmt(Math.abs(rest)) + ' €'];
      if (settled && rest > -0.004) lines.push('ΕΞΟΦΛΗΘΗΚΕ');
      shareText(title + ' Νο ' + p.receiptNo, lines.join('\n'));
    };
  }

  function viewCollections() {
    setHeader('Εισπράξεις / Σύνολα', '#/');
    var T = LG.totals(chronoMonths(), db.apartments, ledgerData());
    var html = '<div class="doc" id="collDoc">';
    html += '<div class="doc-head">' + (bname() ? '<div class="bn">' + esc(bname()) + '</div>' : '') + '<h2>Εισπράξεις / Σύνολα</h2><div class="mo">Όλοι οι μήνες</div></div>';
    html += '<div class="result kpis"><div class="kv kpi"><span>Χρεώθηκαν</span><b>' + fmt(T.building.charged) + ' €</b></div>' + (T.building.extra ? '<div class="kv muted"><span>από αυτά έξτρα χρεώσεις</span><span>' + fmt(T.building.extra) + ' €</span></div>' : '') + '<div class="kv"><span>Πιστώσεις</span><span><b>' + fmt(T.building.credits) + ' €</b></span></div><div class="kv"><span>Εισπράχθηκαν</span><span><b>' + fmt(T.building.collected) + ' €</b></span></div><div class="kv"><span>Οφειλή</span><span><b>' + balText(T.building.owed) + '</b></span></div></div>';
    if (!db.months.length) html += '<p class="muted">Δεν υπάρχει ακόμα κανένας μήνας.</p>';
    html += '<h3>Ανά διαμέρισμα / άτομο</h3>';
    T.units.forEach(function (u) {
      var a = aptById(u.id) || {};
      html += '<div class="apt" data-code="' + esc(u.code) + '"><div class="h"><span>' + esc(u.code) + '</span><span>Οφειλή ' + balText(u.all.owed) + '</span></div>';
      html += '<table class="mini"><thead><tr><th></th><th>Χρεώσεις</th><th>Πιστώσεις</th><th>Πληρωμές</th><th>Οφειλή</th></tr></thead><tbody>';
      unitRoles(a).forEach(function (role) {
        var x = u[role];
        var nm = personName(a, role);
        if (a.rented && role === 'owner' && !nm && !x.charged && !x.collected && !x.owed && !x.credits) return;
        html += '<tr><td>' + ROLE_LABEL[role] + (nm ? '<small class="sub-nm">' + esc(nm) + '</small>' : '') + '</td><td>' + fmt(x.charged) + (x.extra ? '<small class="sub-nm">+έξτρα ' + fmt(x.extra) + '</small>' : '') + '</td><td>' + fmt(x.credits) + '</td><td>' + fmt(x.collected) + '</td><td>' + fmt(x.owed) + '</td></tr>';
      });
      html += '</tbody></table></div>';
    });
    html += '<div class="tablewrap desk-only coll-persons"><table class="xl" id="collPersons"><thead><tr><th>Διαμ.</th><th class="l">Ρόλος</th><th class="l">Όνομα</th><th>Χρεώσεις</th><th>από αυτά έξτρα</th><th>Πιστώσεις</th><th>Πληρωμές</th><th>Οφειλή</th></tr></thead><tbody>';
    var cT = { charged: 0, extra: 0, credits: 0, collected: 0, owed: 0 };
    T.units.forEach(function (u) {
      var a = aptById(u.id) || {};
      unitRoles(a).forEach(function (role) {
        var x = u[role];
        var nm = personName(a, role);
        if (a.rented && role === 'owner' && !nm && !x.charged && !x.collected && !x.owed && !x.credits) return;
        ['charged', 'extra', 'credits', 'collected', 'owed'].forEach(function (k) { cT[k] += x[k] || 0; });
        html += '<tr class="click" data-person="' + esc(u.id + '|' + role) + '"><td>' + esc(u.code) + '</td><td class="l">' + ROLE_LABEL[role] + '</td><td class="l">' + esc(nm) + '</td><td>' + fmt(x.charged) + '</td><td>' + fmt(x.extra) + '</td><td>' + fmt(x.credits) + '</td><td>' + fmt(x.collected) + '</td><td class="big">' + fmt(x.owed) + '</td></tr>';
      });
    });
    html += '<tr class="tot"><td>ΣΥΝΟΛΟ</td><td></td><td></td><td>' + fmt(cT.charged) + '</td><td>' + fmt(cT.extra) + '</td><td>' + fmt(cT.credits) + '</td><td>' + fmt(cT.collected) + '</td><td>' + fmt(cT.owed) + '</td></tr></tbody></table></div>';
    html += '<h3>Ανά μήνα</h3><div class="tablewrap"><table class="doc-table" id="collMonths"><thead><tr><th>Μήνας</th><th>Χρεώσεις</th><th>Πιστώσεις</th><th>Πληρωμές</th><th>Υπόλοιπο</th><th></th></tr></thead><tbody>';
    T.months.forEach(function (s) {
      html += '<tr data-month="' + esc(s.id) + '"><td>' + esc(s.title) + '</td><td>' + fmt(s.charged) + '</td><td>' + fmt(s.credits) + '</td><td>' + fmt(s.collected) + '</td><td>' + fmt(s.balance) + '</td><td class="no-print"><button class="btn small" data-pay="' + esc(s.id) + '">Εισπράξεις</button></td></tr>';
    });
    html += '</tbody></table></div><p class="hint">Ποσά σε €. Το υπόλοιπο κάθε μήνα περιλαμβάνει ό,τι δεν πληρώθηκε από πριν.</p></div>';
    html += '<div class="row no-print" style="margin-top:12px"><button class="btn pri" id="printBtn">Εκτύπωση / PDF</button><button class="btn" id="shareBtn">Κοινοποίηση</button></div>';
    app.innerHTML = html;
    Array.prototype.forEach.call(app.querySelectorAll('[data-pay]'), function (b) {
      b.onclick = function () { go('#/pay/' + b.getAttribute('data-pay')); };
    });
    Array.prototype.forEach.call(app.querySelectorAll('#collPersons tr[data-person]'), function (tr) {
      tr.onclick = function () { var pr = tr.getAttribute('data-person').split('|'); go('#/person/' + pr[0] + '/' + pr[1]); };
    });
    document.getElementById('printBtn').onclick = function () { window.print(); };
    document.getElementById('shareBtn').onclick = function () {
      var lines = [(bname() ? bname() + ' – ' : '') + 'Εισπράξεις / Σύνολα'];
      T.units.forEach(function (u) {
        var a = aptById(u.id) || {};
        lines.push(u.code + (personName(a, 'tenant') ? ' ' + personName(a, 'tenant') : '') + ': χρεώθηκαν ' + fmt(u.tenant.charged) + ' · εισπράχθηκαν ' + fmt(u.tenant.collected) + ' · οφειλή ' + fmt(u.tenant.owed) + ' €');
        if (u.owner.charged || u.owner.collected || u.owner.owed) lines.push('   ιδιοκτήτης' + (personName(a, 'owner') ? ' ' + personName(a, 'owner') : '') + ': χρεώθηκαν ' + fmt(u.owner.charged) + ' · εισπράχθηκαν ' + fmt(u.owner.collected) + ' · οφειλή ' + fmt(u.owner.owed) + ' €');
      });
      lines.push('Σύνολο: χρεώθηκαν ' + fmt(T.building.charged) + ' · εισπράχθηκαν ' + fmt(T.building.collected) + ' · οφειλή ' + fmt(T.building.owed) + ' €');
      shareText('Εισπράξεις / Σύνολα', lines.join('\n'));
    };
  }

  // Γραμμές υπολοίπων/πληρωμών για το ειδοποιητήριο μιας μονάδας.
  function noticeLedgerHtml(m, unitId) {
    var u = ledgerFor(m)[unitId];
    if (!u) return '';
    var a = aptById(unitId) || {};
    var h = '<table class="doc-lines ledger"><tbody>';
    var any = false;
    unitRoles(a).forEach(function (role) {
      var x = u[role];
      if (!x) return;
      if (a.rented && role === 'owner' && Math.abs(x.charge) < 0.005 && Math.abs(x.prev) < 0.005 && !x.payments.length && !(x.extras || []).length) return;
      any = true;
      var nm = personName(a, role);
      h += '<tr class="tot"><td>' + ROLE_LABEL[role] + (nm ? ' · ' + esc(nm) : '') + '</td><td></td></tr>';
      if (Math.abs(x.prev) > 0.004) h += '<tr><td>' + (x.prev < 0 ? 'Προηγούμενη πίστωση' : 'Προηγούμενο υπόλοιπο') + '</td><td>' + fmt(x.prev) + ' €</td></tr>';
      (x.extras || []).forEach(function (e) {
        h += '<tr><td>' + (e.type === 'credit' ? 'Πίστωση: ' : 'Έξτρα χρέωση: ') + esc(e.desc || '') + '</td><td>' + (e.type === 'credit' ? '−' : '') + fmt(C.num(e.amount)) + ' €</td></tr>';
      });
      h += '<tr><td>Σύνολο πληρωτέο</td><td>' + fmt(C.round2(x.due - (x.credits || 0))) + ' €</td></tr>';
      x.payments.forEach(function (p) {
        h += '<tr><td>Πληρωμή ' + fmtDate(p.date) + ' (απόδ. Νο ' + esc(p.receiptNo) + ')</td><td>−' + fmt(C.num(p.amount)) + ' €</td></tr>';
      });
      h += '<tr class="grand"><td>' + (x.balance < -0.004 ? 'Πίστωση' : 'Υπόλοιπο') + '</td><td>' + fmt(Math.abs(x.balance)) + ' €</td></tr>';
    });
    h += '</tbody></table>';
    return any ? h : '';
  }
  function noticeLedgerText(m, unitId) {
    var u = ledgerFor(m)[unitId];
    if (!u) return [];
    var a = aptById(unitId) || {};
    var lines = [];
    unitRoles(a).forEach(function (role) {
      var x = u[role];
      if (!x) return;
      if (a.rented && role === 'owner' && Math.abs(x.charge) < 0.005 && Math.abs(x.prev) < 0.005 && !x.payments.length && !(x.extras || []).length) return;
      lines.push(ROLE_LABEL[role] + ':');
      if (Math.abs(x.prev) > 0.004) lines.push((x.prev < 0 ? 'Προηγούμενη πίστωση: ' : 'Προηγούμενο υπόλοιπο: ') + fmt(x.prev) + ' €');
      (x.extras || []).forEach(function (e) {
        lines.push((e.type === 'credit' ? 'Πίστωση: ' : 'Έξτρα χρέωση: ') + (e.desc || '') + ' ' + (e.type === 'credit' ? '−' : '') + fmt(C.num(e.amount)) + ' €');
      });
      lines.push('Σύνολο πληρωτέο: ' + fmt(C.round2(x.due - (x.credits || 0))) + ' €');
      if (x.paid) lines.push('Πληρωμένα: ' + fmt(x.paid) + ' €');
      lines.push((x.balance < -0.004 ? 'Πίστωση: ' : 'Υπόλοιπο: ') + fmt(Math.abs(x.balance)) + ' €');
    });
    return lines;
  }

  // ---------- Βιβλίο κοινοχρήστων & καρτέλες ----------
  function personLabel(unitId, role) {
    var a = aptById(unitId) || { code: '?' };
    var nm = personName(a, role);
    return a.code + ' · ' + ROLE_LABEL[role] + (nm ? ' · ' + nm : '');
  }
  function personOptions(selUnit, selRole) {
    var h = '';
    db.apartments.forEach(function (a) {
      unitRoles(a).forEach(function (role) {
        var v = a.id + '|' + role;
        h += '<option value="' + esc(v) + '"' + (a.id === selUnit && role === selRole ? ' selected' : '') + '>' + esc(personLabel(a.id, role)) + '</option>';
      });
    });
    return h;
  }
  function monthOptions(sel) {
    var h = '<option value="">Αυτόματα (από την ημερομηνία)</option>';
    chronoMonths().forEach(function (m) {
      h += '<option value="' + esc(m.id) + '"' + (m.id === sel ? ' selected' : '') + '>' + esc(m.title) + '</option>';
    });
    return h;
  }

  function bookTableHtml(per) {
    var h = '<div class="tablewrap"><table class="doc-table book-table"><thead><tr><th>Άτομο</th><th>Προηγούμενο υπόλοιπο</th><th>Νέα κοινόχρηστα</th><th>Πιστώσεις</th><th>Νέο υπόλοιπο</th><th>Σχόλια</th></tr></thead><tbody>';
    per.rows.forEach(function (x) {
      var a = aptById(x.unitId) || {};
      var nm = personName(a, x.role);
      if (a.rented && x.role === 'owner' && !nm && Math.abs(x.charges) < 0.005 && Math.abs(x.prev) < 0.005 && Math.abs(x.newCredits) < 0.005) return;
      h += '<tr data-person="' + esc(x.unitId + '|' + x.role) + '"><td>' + esc(x.code) + '<small class="sub-nm">' + ROLE_LABEL[x.role] + (nm ? ' · ' + esc(nm) : '') + '</small></td>';
      h += '<td>' + fmt(x.prev) + '</td>';
      h += '<td>' + fmt(x.charges) + (x.extraCharges ? '<small class="sub-nm">+έξτρα ' + fmt(x.extraCharges) + '</small>' : '') + '</td>';
      h += '<td>' + fmt(x.newCredits) + (x.credits ? '<small class="sub-nm">πίστ. ' + fmt(x.credits) + '</small>' : '') + '</td>';
      h += '<td class="big">' + fmt(x.balance) + '</td><td class="cmt-cell">' + esc((x.comments || []).join(' · ')) + '</td></tr>';
    });
    var t = per.totals;
    h += '<tr class="tot"><td>ΣΥΝΟΛΑ</td><td>' + fmt(t.prev) + '</td><td>' + fmt(t.charges) + '</td><td>' + fmt(t.newCredits) + '</td><td>' + fmt(t.balance) + '</td><td></td></tr>';
    h += '</tbody></table></div>';
    return h;
  }

  // Σχόλιο με γρήγορες επιλογές. ΔΕΝ εμφανίζεται στις αποδείξεις.
  function commentFieldHtml(id, value, monthTitle) {
    return '<label for="' + id + '">Σχόλιο (προαιρετικό)</label><input id="' + id + '" value="' + esc(value || '') + '" placeholder="π.χ. Έναντι">' +
      '<div class="chips"><button type="button" class="chip" data-chip="' + id + '" data-text="' + esc('Εξόφληση ' + (monthTitle || '')) + '">Εξόφληση ' + esc(monthTitle || 'μήνα') + '</button>' +
      '<button type="button" class="chip" data-chip="' + id + '" data-text="Έναντι">Έναντι</button></div>';
  }
  function bindChips(scope) {
    Array.prototype.forEach.call((scope || app).querySelectorAll('[data-chip]'), function (b) {
      b.onclick = function () { var el = document.getElementById(b.getAttribute('data-chip')); if (el) el.value = b.getAttribute('data-text'); };
    });
  }

  function viewBook() {
    setHeader('Βιβλίο κοινοχρήστων', '#/');
    var B = bookAll();
    var html = '<div class="no-print"><div class="row"><button class="btn" id="personsBtn">Καρτέλες ανά άτομο</button><button class="btn pri" id="addEntryBtn">+ Χρέωση / πίστωση</button></div><div style="height:10px"></div></div>';
    html += '<div class="doc-head">' + (bname() ? '<div class="bn">' + esc(bname()) + '</div>' : '') + '<h2>Βιβλίο καταχώρησης κοινοχρήστων</h2></div>';
    if (!B.periods.length) html += '<div class="card"><p>Δεν υπάρχει ακόμα κανένας μήνας.</p></div>';
    B.periods.forEach(function (per) {
      html += '<div class="doc book-month" data-month="' + esc(per.month.id) + '"><h3 class="bm">' + esc(per.month.title) + '</h3>' + bookTableHtml(per) + '</div>';
    });
    html += '<p class="hint">Ποσά σε €. Για κάθε άτομο: Προηγούμενο υπόλοιπο (από τον προηγούμενο μήνα) + Νέα κοινόχρηστα (έκδοση μήνα + έξτρα χρεώσεις) − Πιστώσεις (πληρωμές + πιστώσεις) = Νέο υπόλοιπο, που περνά στον επόμενο μήνα. Αρνητικό υπόλοιπο = πίστωση.</p>';
    html += '<div class="row no-print" style="margin-top:12px"><button class="btn pri" id="printBtn">Εκτύπωση / PDF</button><button class="btn" id="shareBtn">Κοινοποίηση</button></div>';
    app.innerHTML = html;
    document.getElementById('personsBtn').onclick = function () { go('#/persons'); };
    document.getElementById('addEntryBtn').onclick = function () { go('#/entry/charge'); };
    document.getElementById('printBtn').onclick = function () { window.print(); };
    document.getElementById('shareBtn').onclick = function () {
      var lines = [(bname() ? bname() + ' – ' : '') + 'Βιβλίο κοινοχρήστων'];
      B.periods.forEach(function (per) {
        lines.push('', per.month.title + ' (προηγούμενο υπόλοιπο | νέα κοινόχρηστα | πιστώσεις | νέο υπόλοιπο)');
        per.rows.forEach(function (x) {
          lines.push(personLabel(x.unitId, x.role) + ': ' + fmt(x.prev) + ' | ' + fmt(x.charges) + ' | ' + fmt(x.newCredits) + ' | ' + fmt(x.balance));
        });
        lines.push('ΣΥΝΟΛΑ: ' + fmt(per.totals.prev) + ' | ' + fmt(per.totals.charges) + ' | ' + fmt(per.totals.newCredits) + ' | ' + fmt(per.totals.balance));
      });
      shareText('Βιβλίο κοινοχρήστων', lines.join('\n'));
    };
    Array.prototype.forEach.call(app.querySelectorAll('[data-person]'), function (tr) {
      tr.onclick = function () { var pr = tr.getAttribute('data-person').split('|'); go('#/person/' + pr[0] + '/' + pr[1]); };
    });
  }

  function viewPersons() {
    setHeader('Καρτέλες ανά άτομο', '#/book');
    var B = bookAll();
    var html = '<div class="row no-print"><button class="btn" id="ecBtn">+ Νέα χρέωση</button><button class="btn" id="crBtn">+ Νέα πίστωση</button></div><div style="height:10px"></div>';
    db.apartments.forEach(function (a) {
      unitRoles(a).forEach(function (role) {
        var b = B.current[a.id + '|' + role] || 0;
        var nm = personName(a, role);
        var hasLines = (B.lines[a.id + '|' + role] || []).some(function (l) { return l.charge || l.credit; });
        if (a.rented && role === 'owner' && !nm && !hasLines) return;
        html += '<button class="month" data-person="' + esc(a.id + '|' + role) + '"><span class="nm">' + esc(a.code) + '<small class="sub-nm">' + ROLE_LABEL[role] + (nm ? ' · ' + esc(nm) : '') + '</small></span><span class="amt">' + balText(b) + '</span><span>›</span></button>';
      });
    });
    html = html.split('<button class="month" data-person=').join('<button class="month mob-only-flex" data-person=');
    html += '<div class="tablewrap desk-only"><table class="xl" id="personsTable"><thead><tr><th>Διαμ.</th><th class="l">Ρόλος</th><th class="l">Όνομα</th><th>Χρεώσεις</th><th>Πιστώσεις</th><th>Πληρωμές</th><th>Τρέχον υπόλοιπο</th><th></th></tr></thead><tbody>';
    var pT = { owed: 0 };
    db.apartments.forEach(function (a) {
      unitRoles(a).forEach(function (role) {
        var key = a.id + '|' + role;
        var b = B.current[key] || 0;
        var nm = personName(a, role);
        var ls = B.lines[key] || [];
        var hasLines = ls.some(function (l) { return l.charge || l.credit; });
        if (a.rented && role === 'owner' && !nm && !hasLines) return;
        var ch = 0, cr = 0, pa = 0;
        ls.forEach(function (l) {
          if (l.type === 'issue' || l.type === 'charge') ch += l.charge;
          else if (l.type === 'credit') cr += l.credit;
          else if (l.type === 'payment') pa += l.credit;
        });
        pT.owed += b;
        html += '<tr class="click" data-person="' + esc(key) + '"><td>' + esc(a.code) + '</td><td class="l">' + ROLE_LABEL[role] + '</td><td class="l">' + esc(nm) + '</td><td>' + fmt(ch) + '</td><td>' + fmt(cr) + '</td><td>' + fmt(pa) + '</td><td class="big">' + balText(b) + '</td><td class="acts"><button class="btn xs" data-person="' + esc(key) + '">Καρτέλα</button></td></tr>';
      });
    });
    html += '<tr class="tot"><td>ΣΥΝΟΛΟ</td><td></td><td></td><td></td><td></td><td></td><td>' + balText(C.round2(pT.owed)) + '</td><td></td></tr></tbody></table></div>';
    app.innerHTML = html;
    Array.prototype.forEach.call(app.querySelectorAll('[data-person]'), function (b) {
      b.onclick = function (ev) { ev.stopPropagation(); var pr = b.getAttribute('data-person').split('|'); go('#/person/' + pr[0] + '/' + pr[1]); };
    });
    document.getElementById('ecBtn').onclick = function () { go('#/entry/charge'); };
    document.getElementById('crBtn').onclick = function () { go('#/entry/credit'); };
  }

  function stmtActions(l) {
    if (!l.ref) return '';
    if (l.type === 'charge' || l.type === 'credit') {
      return '<button class="btn xs" data-edit="' + esc(l.ref.id) + '">Αλλαγή</button> <button class="btn xs danger" data-delentry="' + esc(l.ref.id) + '">✕</button>';
    }
    if (l.type === 'payment') {
      var isLp = (db.ledgerPayments || []).some(function (p) { return p.id === l.ref.id; });
      return '<button class="btn xs" data-receipt="' + esc(l.ref.id) + '">Απόδειξη</button>' + (isLp ? ' <button class="btn xs danger" data-dellp="' + esc(l.ref.id) + '">✕</button>' : '');
    }
    return '';
  }

  function viewPerson(unitId, role) {
    var a = aptById(unitId);
    if (!a) return go('#/persons');
    role = a.rented ? (role === 'owner' ? 'owner' : 'tenant') : 'owner';
    setHeader('Καρτέλα', '#/persons');
    var B = bookAll();
    var st = LG.personStatement(B, unitId, role);
    var titles = {};
    db.months.forEach(function (m) { titles[m.id] = m.title; });
    var html = '<div class="doc" id="personDoc"><div class="doc-head">' + (bname() ? '<div class="bn">' + esc(bname()) + '</div>' : '') + '<h2>Καρτέλα</h2><div class="mo">' + esc(personLabel(unitId, role)) + '</div></div>';
    html += '<div class="tablewrap"><table class="doc-table stmt xl" id="stmtTable"><thead><tr><th class="mob-col">Ημ/νία / Μήνας</th><th class="desk-col">Ημερομηνία</th><th class="desk-col l">Μήνας</th><th>Περιγραφή</th><th class="desk-col l">Σχόλιο</th><th>Χρέωση</th><th>Πίστωση</th><th class="desk-col">Πληρωμή</th><th>Υπόλοιπο</th><th class="desk-col no-print">Ενέργειες</th></tr></thead><tbody>';
    var lastPeriod = null;
    st.lines.forEach(function (l) {
      if (l.type === 'issue' && !l.charge && st.lines.length > 1 && false) return;
      html += '<tr data-type="' + l.type + '"><td class="mob-col">' + (l.date ? fmtDate(l.date) : esc(titles[l.monthId] || '')) + (l.date ? '<small class="sub-nm">' + esc(titles[l.monthId] || '') + '</small>' : '') + '</td>';
      html += '<td class="desk-col">' + (l.date ? fmtDate(l.date) : '') + '</td><td class="desk-col l">' + esc(titles[l.monthId] || '') + '</td>';
      html += '<td class="l">' + esc(l.desc) + (l.comment ? '<small class="sub-nm cmt-line mob-only">' + esc(l.comment) + '</small>' : '') + '</td>';
      html += '<td class="desk-col l cmt-line">' + esc(l.comment || '') + '</td>';
      html += '<td>' + (l.charge ? fmt(l.charge) : '') + '</td>';
      html += '<td>' + (l.credit && l.type !== 'payment' ? fmt(l.credit) : (l.type === 'payment' ? '<span class="mob-only">' + fmt(l.credit) + '</span>' : '')) + '</td>';
      html += '<td class="desk-col">' + (l.type === 'payment' ? fmt(l.credit) : '') + '</td>';
      html += '<td class="big">' + fmt(l.balance) + '</td>';
      html += '<td class="desk-col no-print acts">' + stmtActions(l) + '</td></tr>';
      lastPeriod = l.period;
    });
    html += '</tbody></table></div>';
    var t = st.totals;
    html += '<div class="result kpis"><div class="kv kpi"><span>Σύνολο χρεώσεων</span><span>' + fmt(t.charges) + ' €</span></div><div class="kv"><span>Σύνολο πιστώσεων</span><span>' + fmt(t.credits) + ' €</span></div><div class="kv"><span>Σύνολο πληρωμών</span><span>' + fmt(t.payments) + ' €</span></div><div class="kv"><span>Τελικό υπόλοιπο</span><span><b>' + balText(t.balance) + '</b></span></div></div></div>';

    // καταχωρίσεις αυτού του ατόμου (επεξεργασία / διαγραφή)
    var mine = (db.entries || []).filter(function (e) { return e.unitId === unitId && (e.role === 'owner' ? 'owner' : 'tenant') === role; });
    var mypays = (db.ledgerPayments || []).filter(function (e) { return e.unitId === unitId && (e.role === 'owner' ? 'owner' : 'tenant') === role; });
    html += '<div class="card no-print"><h2>Καταχωρίσεις</h2><div class="row"><button class="btn small" id="ecBtn">+ Νέα χρέωση</button><button class="btn small" id="crBtn">+ Νέα πίστωση</button><button class="btn small pri" id="lpBtn">+ Νέα πληρωμή</button></div>';
    if (!mine.length && !mypays.length) html += '<p class="hint">Δεν υπάρχουν έξτρα χρεώσεις, πιστώσεις ή πληρωμές από την καρτέλα.</p>';
    mine.forEach(function (e) {
      html += '<div class="pay"><span>' + fmtDate(e.date) + ' · ' + (e.type === 'credit' ? 'Πίστωση' : 'Χρέωση') + ' · ' + esc(e.desc || '') + ' · ' + fmt(C.num(e.amount)) + ' €' + (e.comment ? ' · <i>' + esc(e.comment) + '</i>' : '') + '</span><span><button class="btn small" data-edit="' + esc(e.id) + '">Αλλαγή</button> <button class="btn small danger" data-delentry="' + esc(e.id) + '">✕</button></span></div>';
    });
    mypays.forEach(function (p) {
      html += '<div class="pay"><span>' + fmtDate(p.date) + ' · Πληρωμή · ' + fmt(C.num(p.amount)) + ' € · Απόδειξη Νο ' + esc(p.receiptNo) + (p.comment ? ' · <i>' + esc(p.comment) + '</i>' : '') + '</span><span><button class="btn small" data-receipt="' + esc(p.id) + '">Απόδειξη</button> <button class="btn small danger" data-dellp="' + esc(p.id) + '">✕</button></span></div>';
    });
    html += '</div>';
    html += '<div class="row no-print"><button class="btn pri" id="printBtn">Εκτύπωση / PDF</button><button class="btn" id="shareBtn">Κοινοποίηση</button></div>';
    app.innerHTML = html;
    var back = unitId + '/' + role;
    document.getElementById('ecBtn').onclick = function () { go('#/entry/charge/' + unitId + '/' + role); };
    document.getElementById('crBtn').onclick = function () { go('#/entry/credit/' + unitId + '/' + role); };
    document.getElementById('lpBtn').onclick = function () { go('#/lpay/' + unitId + '/' + role); };
    document.getElementById('printBtn').onclick = function () { window.print(); };
    document.getElementById('shareBtn').onclick = function () {
      var lines = [(bname() ? bname() + ' – ' : '') + 'Καρτέλα – ' + personLabel(unitId, role)];
      st.lines.forEach(function (l) {
        lines.push((l.date ? fmtDate(l.date) + ' ' : '') + (titles[l.monthId] || '') + ' · ' + l.desc + ' · ' + (l.charge ? 'χρέωση ' + fmt(l.charge) : 'πίστωση ' + fmt(l.credit)) + ' · υπόλοιπο ' + fmt(l.balance));
      });
      lines.push('Χρεώσεις ' + fmt(t.charges) + ' · Πιστώσεις ' + fmt(t.credits) + ' · Πληρωμές ' + fmt(t.payments) + ' · Υπόλοιπο ' + fmt(t.balance) + ' €');
      shareText('Καρτέλα', lines.join('\n'));
    };
    Array.prototype.forEach.call(app.querySelectorAll('[data-edit]'), function (b) {
      b.onclick = function () {
        var e = db.entries.filter(function (x) { return x.id === b.getAttribute('data-edit'); })[0];
        if (e) go('#/entry/' + e.type + '/' + unitId + '/' + role + '/' + e.id);
      };
    });
    Array.prototype.forEach.call(app.querySelectorAll('[data-delentry]'), function (b) {
      b.onclick = function () {
        if (!confirm('Να διαγραφεί αυτή η καταχώριση;')) return;
        db.entries = db.entries.filter(function (x) { return x.id !== b.getAttribute('data-delentry'); });
        save(); viewPerson(unitId, role);
      };
    });
    Array.prototype.forEach.call(app.querySelectorAll('[data-dellp]'), function (b) {
      b.onclick = function () {
        if (!confirm('Να διαγραφεί αυτή η πληρωμή;')) return;
        db.ledgerPayments = db.ledgerPayments.filter(function (x) { return x.id !== b.getAttribute('data-dellp'); });
        save(); viewPerson(unitId, role);
      };
    });
    Array.prototype.forEach.call(app.querySelectorAll('[data-receipt]'), function (b) {
      b.onclick = function () { go('#/receipt/' + b.getAttribute('data-receipt')); };
    });
  }

  function viewEntryForm(type, unitId, role, entryId) {
    type = type === 'credit' ? 'credit' : 'charge';
    var e = entryId ? (db.entries || []).filter(function (x) { return x.id === entryId; })[0] : null;
    if (e) { type = e.type; unitId = e.unitId; role = e.role; }
    role = role === 'owner' ? 'owner' : 'tenant';
    var backTo = unitId ? '#/person/' + unitId + '/' + role : '#/book';
    setHeader((e ? 'Αλλαγή ' : 'Νέα ') + (type === 'credit' ? 'πίστωση' : 'χρέωση'), backTo);
    var html = '<div class="card">';
    html += '<label for="ePerson">Για ποιον</label><select id="ePerson">' + personOptions(unitId, role) + '</select>';
    html += '<label for="eDate">Ημερομηνία</label><input type="date" id="eDate" value="' + esc(e ? e.date : todayIso()) + '">';
    html += '<label for="eDesc">Περιγραφή</label><input id="eDesc" value="' + esc(e ? e.desc : '') + '" placeholder="' + (type === 'credit' ? 'π.χ. Έκπτωση, επιστροφή' : 'π.χ. Επισκευή') + '">';
    html += '<label for="eAmt">Ποσό (€)</label><input id="eAmt" inputmode="decimal" value="' + esc(e ? fmtIn(e.amount) : '') + '">';
    html += commentFieldHtml('eComment', e ? e.comment : '', '');
    html += '<label for="eMonth">Σχετικός μήνας (προαιρετικό)</label><select id="eMonth">' + monthOptions(e ? e.monthId : '') + '</select>';
    html += '<div class="row" style="margin-top:14px"><button class="btn" id="eCancel">Άκυρο</button><button class="btn pri" id="eSave">Αποθήκευση</button></div></div>';
    app.innerHTML = html;
    bindChips();
    document.getElementById('eCancel').onclick = function () { go(backTo); };
    document.getElementById('eSave').onclick = function () {
      var amt = C.num(document.getElementById('eAmt').value);
      if (!(amt > 0)) { toast('Γράψε το ποσό.'); return; }
      var pr = document.getElementById('ePerson').value.split('|');
      var now = new Date().toISOString();
      var obj = e || { id: 'e-' + uid(), createdAt: now };
      obj.unitId = pr[0]; obj.role = pr[1] === 'owner' ? 'owner' : 'tenant'; obj.type = type;
      obj.date = document.getElementById('eDate').value || todayIso();
      obj.desc = document.getElementById('eDesc').value.trim();
      obj.comment = document.getElementById('eComment').value.trim();
      obj.amount = amt;
      obj.monthId = document.getElementById('eMonth').value || '';
      obj.updatedAt = now;
      if (!e) { db.entries = db.entries || []; db.entries.push(obj); }
      save();
      go('#/person/' + obj.unitId + '/' + obj.role);
    };
  }

  function viewLedgerPayForm(unitId, role) {
    role = role === 'owner' ? 'owner' : 'tenant';
    if (!aptById(unitId)) return go('#/persons');
    setHeader('Νέα πληρωμή', '#/person/' + unitId + '/' + role);
    var b = bookAll().current[unitId + '|' + role] || 0;
    var html = '<div class="card"><p><b>' + esc(personLabel(unitId, role)) + '</b></p><div class="kv"><span>Τρέχον υπόλοιπο</span><span>' + balText(b) + '</span></div>';
    html += '<label for="lpAmt">Ποσό (€)</label><input id="lpAmt" inputmode="decimal"' + (b > 0.004 ? ' value="' + fmtIn(b.toFixed(2)) + '"' : '') + '>';
    html += '<label for="lpDate">Ημερομηνία</label><input type="date" id="lpDate" value="' + todayIso() + '">';
    html += commentFieldHtml('lpComment', '', '');
    html += '<label for="lpMonth">Σχετικός μήνας (προαιρετικό)</label><select id="lpMonth">' + monthOptions('') + '</select>';
    html += '<div class="row" style="margin-top:14px"><button class="btn" id="lpCancel">Άκυρο</button><button class="btn pri" id="lpSave">Αποθήκευση</button></div></div>';
    app.innerHTML = html;
    bindChips();
    document.getElementById('lpCancel').onclick = function () { go('#/person/' + unitId + '/' + role); };
    document.getElementById('lpSave').onclick = function () {
      var amt = C.num(document.getElementById('lpAmt').value);
      if (!(amt > 0)) { toast('Γράψε το ποσό.'); return; }
      var p = { id: 'lp-' + uid(), unitId: unitId, role: role, amount: amt, date: document.getElementById('lpDate').value || todayIso(), monthId: document.getElementById('lpMonth').value || '', comment: document.getElementById('lpComment').value.trim(), receiptNo: db.nextReceiptNo || 1, createdAt: new Date().toISOString() };
      db.nextReceiptNo = (db.nextReceiptNo || 1) + 1;
      db.ledgerPayments = db.ledgerPayments || [];
      db.ledgerPayments.push(p);
      save();
      go('#/receipt/' + p.id);
    };
  }


  // ---------- Ταμείο πολυκατοικίας ----------
  function guessCashboxCat(bill) {
    if (!bill) return LG.CASHBOX_CATS[LG.CASHBOX_CATS.length - 1];
    if (bill.kind === 'oil') return 'Πετρέλαιο';
    var d = String(bill.desc || '').toLowerCase();
    if (bill.expCat === 'Ανελκυστήρας' || d.indexOf('ανελκυστ') >= 0 || d.indexOf('ασανσ') >= 0) return 'Ανελκυστήρας';
    if (d.indexOf('δεη') >= 0 || d.indexOf('ρεύμα') >= 0 || d.indexOf('ρευμα') >= 0 || d.indexOf('ηλεκτρ') >= 0) return 'ΔΕΗ / Ρεύμα';
    if (d.indexOf('ευδαπ') >= 0 || d.indexOf('νερό') >= 0 || d.indexOf('νερο') >= 0 || d.indexOf('ύδρευ') >= 0) return 'Νερό / ΕΥΔΑΠ';
    if (d.indexOf('καθαρ') >= 0) return 'Καθαρισμός';
    if (d.indexOf('πετρ') >= 0) return 'Πετρέλαιο';
    if (d.indexOf('επισκευ') >= 0 || d.indexOf('συντηρ') >= 0 || d.indexOf('υδραυλ') >= 0) return 'Επισκευές';
    return 'Διάφορα';
  }

  function viewReserve() {
    setHeader('Ανάλυση αποθεματικού', '#/');
    db.cashbox = db.cashbox || { openingBalance: 0, reserveInitial: 0, outflows: [] };
    db.reserveAdjustments = Array.isArray(db.reserveAdjustments) ? db.reserveAdjustments : [];
    var rec = LG.reconcileReserve(db);
    var sgn = function (v) { return (v < 0 ? '−' : '') + fmt(Math.abs(v)) + ' €'; };
    var row = function (label, v) { return '<tr><td>' + label + '</td><td class="amt">' + sgn(v) + '</td></tr>'; };
    var litr = function (v) { return v ? ' <span class="muted">(' + lt(v) + ' λίτρα)</span>' : ''; };
    var html = '<div class="card no-print"><div class="grid2"><div><label for="rsInit">Αρχικό αποθεματικό (€)</label><input id="rsInit" inputmode="decimal" value="' + esc(fmtIn(db.cashbox.reserveInitial)) + '" placeholder="0,00"></div>' +
      '<div style="display:flex;align-items:flex-end;gap:8px;flex-wrap:wrap"><button class="btn pri small" id="rsSave">Αποθήκευση</button><button class="btn small" id="rsPrint">🖨 Εκτύπωση</button></div></div></div>';
    html += '<div class="card rsv-card"><h2>Ανάλυση Αποθεματικού</h2><table class="rsv-table"><tbody>' +
      row('Ταμείο (μετρητά στο χέρι)', rec.cashboxBalance) +
      row('Εκκρεμείς αποδείξεις κοινοχρήστων <span class="muted">(διαμερίσματα που χρωστούν)</span>', rec.pendingApartments);
    if (rec.oilHasTankB) {
      html += row('Υπόλοιπο πετρελαίου Α\' δεξαμενή' + litr(rec.oilEndLitersA), rec.oilStockValueA) +
        row('Υπόλοιπο πετρελαίου Β\' δεξαμενή' + litr(rec.oilEndLitersB), rec.oilStockValueB);
    } else {
      html += row('Υπόλοιπο πετρελαίου στη δεξαμενή' + litr(rec.oilStockLiters), rec.oilStockValue);
    }
    if (Math.abs(rec.unpaidExpenses) > 0.004) html += row('Απλήρωτοι λογαριασμοί / αγορές', -rec.unpaidExpenses);
    if (Math.abs(rec.roundingDiff) > 0.004) html += row('Στρογγυλοποίηση αποδείξεων', -rec.roundingDiff);
    if (Math.abs(rec.extraEntriesNet) > 0.004) html += row('Έξτρα χρεώσεις/πιστώσεις', -rec.extraEntriesNet);
    db.reserveAdjustments.forEach(function (a, i) {
      html += '<tr class="adj"><td><input class="no-print-in" data-adj="' + i + '" data-f="label" value="' + esc(a.label || '') + '" placeholder="π.χ. Διαφορά δεξαμενών ή στρογγυλοποίηση πετρελαίου" aria-label="Περιγραφή διόρθωσης"><span class="print-only">' + esc(a.label || 'Διόρθωση') + '</span></td>' +
        '<td class="amt"><span class="adj-in no-print"><input data-adj="' + i + '" data-f="amount" inputmode="decimal" value="' + esc(fmtIn(a.amount)) + '" placeholder="0,00" aria-label="Ποσό διόρθωσης"> € <button class="btn xs danger" data-adjx="' + i + '" aria-label="Διαγραφή διόρθωσης">×</button></span><span class="print-only">' + sgn(C.num(a.amount)) + '</span></td></tr>';
    });
    html += '<tr class="no-print"><td colspan="2"><button class="btn small" id="rsAddAdj">+ Προσθήκη διόρθωσης</button><p class="hint" style="margin:6px 0 0">Βάλε μείον (−) για αφαίρεση, π.χ. -12,09</p></td></tr>';
    html += '<tr class="rec-sep"><td><b>Γενικό Σύνολο</b></td><td class="amt"><b id="rsTotal">' + sgn(rec.computedReserve) + '</b></td></tr>' +
      '<tr><td>Αρχικό Αποθεματικό</td><td class="amt">' + sgn(rec.reserveInitial) + '</td></tr></tbody></table>';
    if (rec.balanced) html += '<div class="rec-badge ok">✓ Συμφωνεί (0,00 €)</div>';
    else {
      html += '<div class="rec-badge warn">Διαφορά: ' + (rec.diff > 0 ? '+' : '') + fmt(rec.diff) + ' €</div>';
      if (rec.hints.length) {
        html += '<div class="rec-hints no-print"><b>Πού να κοιτάξεις:</b><ul>';
        rec.hints.forEach(function (h) { html += '<li>' + esc(h) + '</li>'; });
        html += '</ul></div>';
      }
    }
    html += '</div>';
    app.innerHTML = html;
    document.getElementById('rsSave').onclick = function () { db.cashbox.reserveInitial = C.num(document.getElementById('rsInit').value); save(); toast('Αποθηκεύτηκε.'); viewReserve(); };
    document.getElementById('rsPrint').onclick = function () { window.print(); };
    document.getElementById('rsAddAdj').onclick = function () {
      db.reserveAdjustments.push({ id: 'adj-' + uid(), label: '', amount: '' }); save(); viewReserve();
      var ins = app.querySelectorAll('[data-adj][data-f="label"]'); if (ins.length) ins[ins.length - 1].focus();
    };
    Array.prototype.forEach.call(app.querySelectorAll('[data-adj]'), function (el) {
      el.oninput = function () { db.reserveAdjustments[+el.getAttribute('data-adj')][el.getAttribute('data-f')] = el.value; save(); };
      if (el.getAttribute('data-f') === 'amount') el.onchange = function () { viewReserve(); };
    });
    Array.prototype.forEach.call(app.querySelectorAll('[data-adjx]'), function (b) {
      b.onclick = function () { db.reserveAdjustments.splice(+b.getAttribute('data-adjx'), 1); save(); viewReserve(); };
    });
  }

  function viewCashbox(editId) {
    setHeader('Ταμείο πολυκατοικίας', '#/');
    db.cashbox = db.cashbox || { openingBalance: 0, reserveInitial: 0, outflows: [] };
    db.cashbox.outflows = db.cashbox.outflows || [];
    var cb = LG.cashboxSummary(db);
    var rec = LG.reconcileReserve(db);
    var editing = editId ? db.cashbox.outflows.filter(function (o) { return o.id === editId; })[0] : null;
    var catOpts = LG.CASHBOX_CATS.map(function (c) {
      return '<option value="' + esc(c) + '"' + (editing && editing.cat === c ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');

    var html = '<div class="cb-kpis">' +
      '<div class="dash-kpi"><span>Αρχικό υπόλοιπο</span><b id="cbOpenVal">' + fmt(cb.openingBalance) + ' €</b></div>' +
      '<div class="dash-kpi"><span>Εισπράξεις</span><b>' + fmt(cb.inflows) + ' €</b></div>' +
      '<div class="dash-kpi"><span>Πληρωμές έξω</span><b>' + fmt(cb.outflows) + ' €</b></div>' +
      '<div class="dash-kpi' + (cb.balance < -0.004 ? ' warn-kpi' : '') + '"><span>Υπόλοιπο ταμείου</span><b id="cbBalVal">' + fmt(cb.balance) + ' €</b></div>' +
      '</div>';

    // Top settings strip: Αρχικό υπόλοιπο ταμείου & Αρχικό αποθεματικό
    html += '<div class="card"><div class="grid2">' +
      '<div><label for="cbOpen">Αρχικό υπόλοιπο ταμείου (€)</label><input id="cbOpen" inputmode="decimal" value="' + esc(fmtIn(db.cashbox.openingBalance)) + '" placeholder="0,00"></div>' +
      '<div><label for="cbReserve">Αρχικό αποθεματικό (€)</label><input id="cbReserve" inputmode="decimal" value="' + esc(fmtIn(db.cashbox.reserveInitial)) + '" placeholder="0,00"></div>' +
      '</div><div class="row" style="margin-top:10px;align-items:center;justify-content:space-between">' +
      '<p class="hint" style="margin:0;flex:1 1 200px">Όσα χρήματα υπήρχαν στο ταμείο και το συνολικό αρχικό αποθεματικό της πολυκατοικίας.</p>' +
      '<button class="btn pri small" id="cbSettingsSave">Αποθήκευση</button></div></div>';

    // Σύντομη κατάσταση αποθεματικού (η πλήρης ανάλυση είναι στην καρτέλα «Ανάλυση αποθεματικού»)
    html += '<div class="card rec-summary"><div class="rec-badge ' + (rec.balanced ? 'ok">✓ Αποθεματικό: Συμφωνεί' : 'warn">Διαφορά αποθεματικού: ' + (rec.diff > 0 ? '+' : '') + fmt(rec.diff) + ' €') + '</div>' +
      '<button class="btn small" id="openReserve">Άνοιγμα Ανάλυσης αποθεματικού →</button></div>';

    // Απλήρωτα έξοδα μηνών (1-click «Πληρώθηκε από το Ταμείο»)
    if (rec.unpaidBills.length) {
      html += '<div class="card"><h2>Απλήρωτα έξοδα μηνών (' + rec.unpaidBills.length + ')</h2>' +
        '<p class="hint">Έξοδα και αγορές πετρελαίου από μήνες που δεν έχουν περαστεί ακόμα ως πληρωμή από το Ταμείο.</p>' +
        '<div class="unpaid-list">';
      rec.unpaidBills.forEach(function (b, idx) {
        html += '<div class="unpaid-row"><div class="unpaid-info"><b>' + esc(b.desc) + '</b><small>' + esc(b.monthTitle) + ' · ' + esc(b.cat) + '</small></div>' +
          '<div class="unpaid-right"><span class="unpaid-amt">' + fmt(b.amount) + ' €</span><button class="btn small pri" data-paybill="' + idx + '">✓ Πληρώθηκε από το Ταμείο</button></div></div>';
      });
      html += '</div></div>';
    }

    html += '<div class="card"><h2>' + (editing ? 'Αλλαγή πληρωμής προμηθευτή' : '+ Νέα πληρωμή προμηθευτή') + '</h2>' +
      '<div class="grid2"><div><label for="cbDate">Ημερομηνία</label><input type="date" id="cbDate" value="' + esc(editing ? editing.date : todayIso()) + '"></div>' +
      '<div><label for="cbCat">Κατηγορία</label><select id="cbCat">' + catOpts + '</select></div></div>' +
      '<div class="grid2"><div><label for="cbDesc">Περιγραφή</label><input id="cbDesc" value="' + esc(editing ? editing.desc : '') + '" placeholder="π.χ. Λογαριασμός ΔΕΗ"></div>' +
      '<div><label for="cbAmt">Ποσό (€)</label><input id="cbAmt" inputmode="decimal" value="' + esc(editing ? fmtIn(editing.amount) : '') + '" placeholder="0,00"></div></div>' +
      '<label for="cbCmt">Σχόλιο (προαιρετικό)</label><input id="cbCmt" value="' + esc(editing ? editing.comment : '') + '" placeholder="π.χ. αρ. παραστατικού">' +
      '<div class="row" style="margin-top:12px">' + (editing ? '<button class="btn" id="cbCancel">Άκυρο</button>' : '') + '<button class="btn pri" id="cbSave">' + (editing ? 'Αποθήκευση αλλαγών' : '+ Καταχώρηση πληρωμής') + '</button></div></div>';

    var list = db.cashbox.outflows.slice().sort(function (a, b) {
      return String(b.date || '').localeCompare(String(a.date || '')) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    });

    html += '<h3>Πληρωμές προμηθευτών</h3>';
    if (!list.length) {
      html += '<div class="card"><p class="muted">Δεν έχει καταχωρηθεί ακόμα καμία πληρωμή προμηθευτή.</p></div>';
    } else {
      html += '<div class="tablewrap cb-desk"><table class="xl" id="cbTable"><thead><tr><th>Ημερομηνία</th><th class="l">Κατηγορία</th><th class="l">Περιγραφή</th><th class="l">Σχόλιο</th><th>Ποσό (€)</th><th></th></tr></thead><tbody>';
      list.forEach(function (o) {
        var tag = o.link ? ' <span class="link-tag">Από μήνα</span>' : '';
        html += '<tr><td>' + esc(fmtDate(o.date)) + '</td><td class="l">' + esc(o.cat) + '</td><td class="l">' + esc(o.desc || '—') + tag + '</td><td class="l muted">' + esc(o.comment || '') + '</td><td class="big">' + fmt(C.num(o.amount)) + '</td><td class="acts"><button class="btn xs" data-cbedit="' + esc(o.id) + '">Αλλαγή</button> <button class="btn xs danger" data-cbdel="' + esc(o.id) + '">✕</button></td></tr>';
      });
      html += '<tr class="tot"><td>ΣΥΝΟΛΟ</td><td></td><td></td><td></td><td>' + fmt(cb.outflows) + '</td><td></td></tr></tbody></table></div>';

      html += '<div class="cb-mob">';
      list.forEach(function (o) {
        var tag = o.link ? ' <span class="link-tag">Από μήνα</span>' : '';
        html += '<div class="cb-card"><div class="h"><span>' + esc(o.desc || o.cat) + tag + '</span><span>' + fmt(C.num(o.amount)) + ' €</span></div>' +
          '<div class="m">' + esc(fmtDate(o.date)) + ' · ' + esc(o.cat) + (o.comment ? ' · ' + esc(o.comment) : '') + '</div>' +
          '<div class="a"><button class="btn xs" data-cbedit="' + esc(o.id) + '">Αλλαγή</button><button class="btn xs danger" data-cbdel="' + esc(o.id) + '">Διαγραφή</button></div></div>';
      });
      html += '</div>';
    }

    app.innerHTML = html;

    document.getElementById('openReserve').onclick = function () { go('#/reserve'); };
    document.getElementById('cbSettingsSave').onclick = function () {
      db.cashbox.openingBalance = C.num(document.getElementById('cbOpen').value);
      db.cashbox.reserveInitial = C.num(document.getElementById('cbReserve').value);
      save();
      toast('Αποθηκεύτηκαν τα αρχικά ποσά.');
      viewCashbox(editId);
    };
    Array.prototype.forEach.call(app.querySelectorAll('[data-paybill]'), function (b) {
      b.onclick = function () {
        var bill = rec.unpaidBills[+b.getAttribute('data-paybill')];
        if (!bill) return;
        var now = new Date().toISOString();
        db.cashbox.outflows.push({
          id: 'cb-' + uid(),
          date: todayIso(),
          cat: guessCashboxCat(bill),
          desc: bill.desc + (bill.monthTitle ? ' (' + bill.monthTitle + ')' : ''),
          amount: bill.amount,
          comment: '',
          link: bill.kind === 'oil'
            ? { kind: 'oil', monthId: bill.monthId }
            : { kind: 'expense', monthId: bill.monthId, expId: bill.expId },
          createdAt: now,
          updatedAt: now
        });
        save();
        toast('Καταχωρήθηκε ως πληρωμένο από το Ταμείο.');
        viewCashbox();
      };
    });
    if (editing) {
      document.getElementById('cbCancel').onclick = function () { viewCashbox(); };
    }
    document.getElementById('cbSave').onclick = function () {
      var amt = C.num(document.getElementById('cbAmt').value);
      if (!(amt > 0)) { toast('Γράψε το ποσό.'); return; }
      var now = new Date().toISOString();
      var obj = editing || { id: 'cb-' + uid(), createdAt: now };
      obj.date = document.getElementById('cbDate').value || todayIso();
      obj.cat = document.getElementById('cbCat').value;
      obj.desc = document.getElementById('cbDesc').value.trim();
      obj.amount = amt;
      obj.comment = document.getElementById('cbCmt').value.trim();
      obj.updatedAt = now;
      if (!editing) db.cashbox.outflows.push(obj);
      save();
      toast(editing ? 'Η πληρωμή ενημερώθηκε.' : 'Η πληρωμή καταχωρήθηκε στο ταμείο.');
      viewCashbox();
    };
    Array.prototype.forEach.call(app.querySelectorAll('[data-cbedit]'), function (b) {
      b.onclick = function () { viewCashbox(b.getAttribute('data-cbedit')); window.scrollTo(0, 0); };
    });
    Array.prototype.forEach.call(app.querySelectorAll('[data-cbdel]'), function (b) {
      b.onclick = function () {
        if (!confirm('Να διαγραφεί αυτή η πληρωμή από το ταμείο;')) return;
        var id = b.getAttribute('data-cbdel');
        db.cashbox.outflows = db.cashbox.outflows.filter(function (o) { return o.id !== id; });
        save(); toast('Διαγράφηκε.'); viewCashbox();
      };
    });
  }

  // ---------- Ετήσιος απολογισμός ----------
  function viewAnnual(selYear) {
    setHeader('Ετήσιος απολογισμός', '#/');
    var years = LG.availableYears(db);
    var year = (selYear && years.indexOf(selYear) >= 0) ? selYear : years[0];
    var rep = LG.annualReport(db, year);

    var yOpts = years.map(function (y) { return '<option value="' + y + '"' + (y === year ? ' selected' : '') + '>' + y + '</option>'; }).join('');
    var html = '<div class="year-bar no-print"><label for="yearSel" style="margin:0">Έτος:</label><select id="yearSel">' + yOpts + '</select><button class="btn pri small" id="printAnnualBtn">Εκτύπωση / PDF</button></div>';

    html += '<div class="doc" id="annualDoc">';
    html += '<div class="doc-head">' + (bname() ? '<div class="bn">' + esc(bname()) + '</div>' : '') + '<h2>Ετήσιος απολογισμός – ' + year + '</h2><div class="mo">' + rep.expenses.monthCount + ' ' + (rep.expenses.monthCount === 1 ? 'μήνας' : 'μήνες') + '</div></div>';

    html += '<h3>1. Δαπάνες έτους ανά κατηγορία</h3><div class="tablewrap"><table class="doc-table" id="annExpTable"><thead><tr><th>Κατηγορία</th><th>Ποσό (€)</th></tr></thead><tbody>';
    html += '<tr><td>Κοινόχρηστα</td><td>' + fmt(rep.expenses.koin) + '</td></tr>';
    html += '<tr><td>Ανελκυστήρας</td><td>' + fmt(rep.expenses.elev) + '</td></tr>';
    html += '<tr><td>Πετρέλαιο' + (rep.expenses.oilLiters ? ' (' + lt(rep.expenses.oilLiters) + ' λίτρα)' : '') + '</td><td>' + fmt(rep.expenses.oil) + '</td></tr>';
    html += '<tr><td>Δαπάνες ιδιοκτήτη</td><td>' + fmt(rep.expenses.owner) + '</td></tr>';
    html += '<tr class="tot"><td>Σύνολο δαπανών ' + year + '</td><td>' + fmt(rep.expenses.total) + '</td></tr>';
    html += '</tbody></table></div>';

    html += '<h3>2. Ταμειακή εικόνα ' + year + '</h3><div class="tablewrap"><table class="doc-table" id="annCashTable"><thead><tr><th>Κίνηση</th><th>Ποσό (€)</th></tr></thead><tbody>';
    html += '<tr><td>Εισπράξεις από διαμερίσματα</td><td>' + fmt(rep.cashflow.collected) + '</td></tr>';
    html += '<tr><td>Πληρωμές προμηθευτών (Ταμείο)</td><td>' + fmt(rep.cashflow.outflows) + '</td></tr>';
    html += '<tr class="tot"><td>Καθαρή διαφορά έτους</td><td>' + fmt(rep.cashflow.net) + '</td></tr>';
    html += '</tbody></table></div>';

    html += '<h3>3. Ανά διαμέρισμα / άτομο</h3><div class="tablewrap"><table class="doc-table xl" id="annPersonsTable"><thead><tr><th>Διαμ.</th><th class="l">Όνομα</th><th>Χρεώσεις ' + year + '</th><th>Πιστώσεις ' + year + '</th><th>Πληρωμές ' + year + '</th><th>Τρέχουσα οφειλή</th></tr></thead><tbody>';
    rep.persons.forEach(function (x) {
      var a = aptById(x.unitId) || {};
      var nm = personName(a, x.role);
      var lbl = x.rented ? (ROLE_LABEL[x.role] + (nm ? ' · ' + nm : '')) : (nm || 'Ιδιοκτήτης');
      if (x.rented && x.role === 'owner' && !nm && !x.charges && !x.credits && !x.payments && !x.owed) return;
      html += '<tr><td>' + esc(x.code) + '</td><td class="l">' + esc(lbl) + '</td><td>' + fmt(x.charges) + '</td><td>' + fmt(x.credits) + '</td><td>' + fmt(x.payments) + '</td><td class="big">' + balText(x.owed) + '</td></tr>';
    });
    var pt = rep.totals;
    html += '<tr class="tot"><td>ΣΥΝΟΛΟ</td><td></td><td>' + fmt(pt.charges) + '</td><td>' + fmt(pt.credits) + '</td><td>' + fmt(pt.payments) + '</td><td>' + balText(pt.owed) + '</td></tr>';
    html += '</tbody></table></div>';
    html += '<p class="hint">Ποσά σε €. Η στήλη «Τρέχουσα οφειλή» δείχνει το συνολικό σημερινό υπόλοιπο κάθε διαμερίσματος.</p></div>';

    app.innerHTML = html;
    document.getElementById('yearSel').onchange = function (e) { go('#/annual/' + e.target.value); };
    document.getElementById('printAnnualBtn').onclick = function () { window.print(); };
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
          db = normalize(d); save(); toast('Η επαναφορά έγινε.'); go('#/');
        } catch (err) { toast('Το αρχείο δεν είναι σωστό αντίγραφο.'); }
      };
      rd.readAsText(f);
    };
  }

  // Σε στενή οθόνη ο πίνακας της έκδοσης μικραίνει ώστε να χωράει ολόκληρος (για φωτογραφία οθόνης).
  function fitDocTables() {
    Array.prototype.forEach.call(document.querySelectorAll('.doc .tablewrap, .tablewrap:has(#resTable)'), function (w) {
      var t = w.querySelector('table');
      if (!t) return;
      t.style.zoom = '';
      if (t.scrollWidth > w.clientWidth + 1) t.style.zoom = String(Math.min(1, w.clientWidth / t.scrollWidth));
    });
  }
  window.addEventListener('resize', fitDocTables);
  window.addEventListener('beforeprint', function () {
    Array.prototype.forEach.call(document.querySelectorAll('.doc table, #resTable'), function (t) { t.style.zoom = ''; });
  });

  render();
  booted = true;
  if (window.KoinSync) window.KoinSync.init({ getData: function () { return db; }, replaceData: replaceFromSync, toast: toast });

  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  }
})();
