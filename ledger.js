// Εισπράξεις, υπόλοιπα, Βιβλίο κοινοχρήστων, καρτέλες, ταμείο και ετήσιος απολογισμός.
// Καθαροί υπολογισμοί, χωρίς αποθήκευση.
// ΜΙΑ πηγή αλήθειας: buildBook() φτιάχνει μία χρονολογική λίστα κινήσεων ανά άτομο (μονάδα + ρόλος).
// Ιδιοκατοίκηση (apt.rented !== true): η μονάδα έχει ΕΝΑ μόνο άτομο ('owner' - Ιδιοκτήτης),
// όπου ενώνονται αυτόματα όλες οι χρεώσεις (τρέχουσες + ιδιοκτήτη) και τυχόν παλιές κινήσεις/πληρωμές 'tenant' ή 'owner'.
// Νοικιασμένο (apt.rented === true): κρατάει χωριστά 'tenant' (Ένοικος) και 'owner' (Ιδιοκτήτης).
(function (root) {
  'use strict';
  var C = (typeof module !== 'undefined' && module.exports) ? require('./calc.js') : root.KoinCalc;
  var ROLES = ['tenant', 'owner'];
  var GREEK_MONTHS = ['Ιανουάριος','Φεβρουάριος','Μάρτιος','Απρίλιος','Μάιος','Ιούνιος','Ιούλιος','Αύγουστος','Σεπτέμβριος','Οκτώβριος','Νοέμβριος','Δεκέμβριος'];
  var CASHBOX_CATS = ['ΔΕΗ / Ρεύμα', 'Νερό / ΕΥΔΑΠ', 'Καθαρισμός', 'Ανελκυστήρας', 'Πετρέλαιο', 'Επισκευές', 'Διάφορα'];

  function r2(x) { return C.round2(x); }
  function roleOf(x) { return x && x.role === 'owner' ? 'owner' : 'tenant'; }
  function isRented(apt) { return !!(apt && apt.rented); }
  function openingBalanceOf(apt, role) {
    if (!apt) return 0;
    if (isRented(apt)) return r2(C.num(role === 'owner' ? apt.ownerOpeningBalance : apt.openingBalance));
    return r2(C.num(apt.openingBalance) + C.num(apt.ownerOpeningBalance));
  }

  function titleKey(title) {
    var p = String(title || '').trim().split(/\s+/);
    var mi = GREEK_MONTHS.indexOf(p[0]);
    var y = parseInt(p[p.length - 1], 10);
    return (mi >= 0 && isFinite(y)) ? y * 12 + mi : null;
  }
  function dateKey(iso) {
    var p = String(iso || '').split('-');
    var y = parseInt(p[0], 10), m = parseInt(p[1], 10);
    return (isFinite(y) && isFinite(m)) ? y * 12 + (m - 1) : null;
  }
  function yearOfMonth(m) {
    if (!m) return null;
    var p = String(m.title || '').trim().split(/\s+/);
    var y = parseInt(p[p.length - 1], 10);
    if (isFinite(y) && y >= 1900 && y <= 2999) return y;
    if (m.created) return new Date(m.created).getFullYear();
    return null;
  }
  function yearOfDate(iso) {
    var p = String(iso || '').split('-');
    var y = parseInt(p[0], 10);
    return (isFinite(y) && y >= 1900 && y <= 2999) ? y : null;
  }

  function paymentsOf(month, unitId, role, rented) {
    return (month.payments || []).filter(function (p) {
      if (p.unitId !== unitId) return false;
      if (rented === false) return role === 'owner';
      return roleOf(p) === role;
    });
  }

  // data = { months (χρονολογικά), apartments, entries, ledgerPayments }
  function buildBook(data) {
    var months = data.months || [];
    var apartments = data.apartments || [];
    var extras = [];
    (data.entries || []).forEach(function (e) { extras.push({ kind: e.type === 'credit' ? 'credit' : 'charge', src: e }); });
    (data.ledgerPayments || []).forEach(function (p) { extras.push({ kind: 'payment', src: p }); });

    var aptById = {};
    apartments.forEach(function (a) { aptById[a.id] = a; });
    function effRole(unitId, role) {
      return isRented(aptById[unitId]) ? (role === 'owner' ? 'owner' : 'tenant') : 'owner';
    }

    var monthIds = {};
    months.forEach(function (m, i) { monthIds[m.id] = i; });
    var keys = months.map(function (m) { return titleKey(m.title); });

    function periodOf(x) {
      if (!months.length) return -1;
      if (x.monthId && monthIds[x.monthId] != null) return monthIds[x.monthId];
      var dk = dateKey(x.date);
      if (dk == null) return months.length - 1;
      for (var i = 0; i < months.length; i++) if (keys[i] === dk) return i;
      var best = -1;
      for (var j = 0; j < months.length; j++) if (keys[j] != null && keys[j] < dk) best = j;
      return best >= 0 ? best : 0;
    }

    var buckets = months.map(function () { return []; });
    var orphans = [];
    extras.forEach(function (x) {
      var pi = periodOf(x.src);
      if (pi < 0) orphans.push(x); else buckets[pi].push(x);
    });

    var persons = [];
    apartments.forEach(function (a) {
      var rented = isRented(a);
      var rs = rented ? ROLES : ['owner'];
      rs.forEach(function (role) {
        persons.push({ key: a.id + '|' + role, unitId: a.id, code: a.code, role: role, rented: rented, apt: a });
      });
    });

    var bal = {};
    persons.forEach(function (p) { bal[p.key] = 0; });

    function extrasFor(list, person, kinds) {
      return list.filter(function (x) {
        return x.src.unitId === person.unitId && effRole(x.src.unitId, x.src.role) === person.role && kinds.indexOf(x.kind) >= 0;
      }).sort(function (a, b) {
        var d = String(a.src.date || '').localeCompare(String(b.src.date || ''));
        return d || String(a.src.createdAt || '').localeCompare(String(b.src.createdAt || ''));
      });
    }

    var periods = [];
    var byMonth = {};
    var lines = {}; // person key -> [{...}]
    persons.forEach(function (p) { lines[p.key] = []; });

    function pushLine(person, line) {
      var k = person.key;
      bal[k] = r2(bal[k] + (line.charge || 0) - (line.credit || 0));
      line.balance = bal[k];
      lines[k].push(line);
    }

    persons.forEach(function (person) {
      var ob = openingBalanceOf(person.apt, person.role);
      if (Math.abs(ob) > 0.004) {
        pushLine(person, {
          type: 'opening', monthId: null, period: -1, date: '',
          desc: 'Αρχικό υπόλοιπο',
          charge: ob > 0 ? ob : 0,
          credit: ob < 0 ? -ob : 0
        });
      }
    });

    months.forEach(function (m, pi) {
      var res = C.calculate(m, apartments);
      var rows = [];
      var out = {};
      persons.forEach(function (person) {
        var idx = apartments.indexOf(person.apt);
        var calcRow = res.rows[idx];
        var prev = bal[person.key];
        var issue = person.rented ? (person.role === 'tenant' ? calcRow.tenant : calcRow.owner) : calcRow.total;
        pushLine(person, { type: 'issue', monthId: m.id, period: pi, date: '', desc: 'Κοινόχρηστα ' + m.title, charge: r2(issue), credit: 0 });
        var ex = extrasFor(buckets[pi], person, ['charge', 'credit']);
        ex.forEach(function (x) {
          var amt = r2(C.num(x.src.amount));
          pushLine(person, { type: x.kind, monthId: m.id, period: pi, date: x.src.date || '', desc: x.src.desc || (x.kind === 'credit' ? 'Πίστωση' : 'Χρέωση'), charge: x.kind === 'charge' ? amt : 0, credit: x.kind === 'credit' ? amt : 0, ref: x.src, comment: x.src.comment || '' });
        });
        var pays = paymentsOf(m, person.unitId, person.role, person.rented).map(function (p) { return { kind: 'payment', src: p, inMonth: true }; })
          .concat(extrasFor(buckets[pi], person, ['payment']));
        pays.forEach(function (x) {
          pushLine(person, { type: 'payment', monthId: m.id, period: pi, date: x.src.date || '', desc: 'Πληρωμή' + (x.src.receiptNo ? ' (απόδ. Νο ' + x.src.receiptNo + ')' : ''), charge: 0, credit: r2(C.num(x.src.amount)), ref: x.src, paymentId: x.src.id, comment: x.src.comment || '' });
        });
        var extraCharges = r2(ex.filter(function (x) { return x.kind === 'charge'; }).reduce(function (s, x) { return s + C.num(x.src.amount); }, 0));
        var credits = r2(ex.filter(function (x) { return x.kind === 'credit'; }).reduce(function (s, x) { return s + C.num(x.src.amount); }, 0));
        var paid = r2(pays.reduce(function (s, x) { return s + C.num(x.src.amount); }, 0));
        var charges = r2(issue + extraCharges);
        var newCredits = r2(paid + credits);
        var rest = bal[person.key];
        var due = r2(prev + charges);
        var row = {
          person: person, unitId: person.unitId, code: person.code, role: person.role, rented: person.rented,
          prev: r2(prev), issue: r2(issue), extraCharges: extraCharges, charges: charges,
          credits: credits, paid: paid, newCredits: newCredits,
          due: due, balance: r2(rest),
          comments: ex.map(function (x) { return x.src.comment; }).concat(pays.map(function (x) { return x.src.comment; })).filter(function (c) { return c && String(c).trim(); }),
          payments: pays.map(function (x) { return x.src; }),
          extras: ex.map(function (x) { return x.src; }),
          status: statusOf(due, newCredits, rest)
        };
        row.charge = row.issue; // παλιό όνομα πεδίου
        rows.push(row);
        if (!out[person.unitId]) out[person.unitId] = {};
        out[person.unitId][person.role] = row;
      });
      Object.keys(out).forEach(function (uid) {
        var u = out[uid];
        ['prev', 'issue', 'charges', 'credits', 'paid', 'newCredits', 'due', 'balance'].forEach(function (k) {
          u[k] = r2((u.tenant ? u.tenant[k] : 0) + (u.owner ? u.owner[k] : 0));
        });
      });
      var tot = {};
      ['prev', 'issue', 'extraCharges', 'charges', 'credits', 'paid', 'newCredits', 'balance'].forEach(function (k) {
        tot[k] = r2(rows.reduce(function (s, x) { return s + x[k]; }, 0));
      });
      periods.push({ month: m, rows: rows, totals: tot });
      byMonth[m.id] = out;
    });

    var current = {};
    persons.forEach(function (p) { current[p.key] = bal[p.key]; });
    return { periods: periods, byMonth: byMonth, persons: persons, lines: lines, current: current, orphans: orphans, order: months.map(function (m) { return m.id; }) };
  }

  // Συμβατό API: ledger(monthsChrono, apartments, data)
  function ledger(monthsChrono, apartments, data) {
    data = data || {};
    var B = buildBook({ months: monthsChrono, apartments: apartments, entries: data.entries, ledgerPayments: data.ledgerPayments });
    var final = {};
    apartments.forEach(function (a) {
      final[a.id] = { tenant: B.current[a.id + '|tenant'] || 0, owner: B.current[a.id + '|owner'] || 0 };
    });
    return { byMonth: B.byMonth, order: B.order, final: final, book: B };
  }

  function statusOf(due, paid, rest) {
    if (rest <= 0.004) return rest < -0.004 ? 'credit' : 'paid';
    if (paid > 0.004) return 'partial';
    return 'unpaid';
  }
  var STATUS_LABEL = { paid: 'Εξοφλημένο', partial: 'Μερικώς', unpaid: 'Απλήρωτο', credit: 'Πίστωση' };

  // Σύνολα ανά μονάδα/ρόλο και για όλη την πολυκατοικία.
  function totals(monthsChrono, apartments, data) {
    var L = ledger(monthsChrono, apartments, data);
    var B = L.book;
    var units = apartments.map(function (a) {
      var u = { id: a.id, code: a.code, rented: isRented(a) };
      ROLES.forEach(function (role) {
        var issue = 0, extra = 0, credits = 0, collected = 0;
        B.periods.forEach(function (per) {
          var x = per.rows.filter(function (rw) { return rw.unitId === a.id && rw.role === role; })[0];
          if (!x) return;
          issue += x.issue; extra += x.extraCharges; credits += x.credits; collected += x.paid;
        });
        u[role] = {
          issue: r2(issue), extra: r2(extra), charged: r2(issue + extra), credits: r2(credits),
          collected: r2(collected), owed: r2(B.current[a.id + '|' + role] || 0)
        };
      });
      u.all = {
        issue: r2(u.tenant.issue + u.owner.issue),
        extra: r2(u.tenant.extra + u.owner.extra),
        charged: r2(u.tenant.charged + u.owner.charged),
        credits: r2(u.tenant.credits + u.owner.credits),
        collected: r2(u.tenant.collected + u.owner.collected),
        owed: r2(u.tenant.owed + u.owner.owed)
      };
      return u;
    });
    var building = { issue: 0, extra: 0, charged: 0, credits: 0, collected: 0, owed: 0 };
    units.forEach(function (u) {
      Object.keys(building).forEach(function (k) { building[k] += u.all[k]; });
    });
    Object.keys(building).forEach(function (k) { building[k] = r2(building[k]); });
    var months = B.periods.map(function (per) {
      var t = per.totals;
      return { id: per.month.id, title: per.month.title, charged: t.charges, extra: t.extraCharges, credits: t.credits, due: r2(t.prev + t.charges), collected: t.paid, newCredits: t.newCredits, balance: t.balance };
    });
    return { units: units, building: building, months: months, ledger: L };
  }

  function resolveKey(book, unitId, role) {
    var k = unitId + '|' + (role === 'owner' ? 'owner' : 'tenant');
    if (book.lines[k]) return k;
    var ok = unitId + '|owner';
    if (book.lines[ok]) return ok;
    return k;
  }

  // Καρτέλα ενός ατόμου: κινήσεις με υπόλοιπο + σύνολα.
  function personStatement(book, unitId, role) {
    var key = resolveKey(book, unitId, role);
    var ls = book.lines[key] || [];
    var t = { charges: 0, credits: 0, payments: 0 };
    ls.forEach(function (l) {
      if (l.type === 'issue' || l.type === 'charge') t.charges += l.charge;
      else if (l.type === 'credit') t.credits += l.credit;
      else if (l.type === 'payment') t.payments += l.credit;
      else if (l.type === 'opening') {
        if (l.charge) t.charges += l.charge;
        if (l.credit) t.credits += l.credit;
      }
    });
    t.charges = r2(t.charges); t.credits = r2(t.credits); t.payments = r2(t.payments);
    t.balance = r2(book.current[key] || 0);
    return { lines: ls, totals: t };
  }

  // Υπόλοιπο ατόμου αμέσως μετά από μια πληρωμή (για την απόδειξη).
  function balanceAfterPayment(book, unitId, role, paymentId) {
    var st = personStatement(book, unitId, role);
    for (var i = 0; i < st.lines.length; i++) {
      if (st.lines[i].type === 'payment' && st.lines[i].paymentId === paymentId) return st.lines[i].balance;
    }
    return st.totals.balance;
  }

  function nextReceiptNo(months, current) {
    var max = C.num(current) || 0;
    months.forEach(function (m) {
      (m.payments || []).forEach(function (p) { if (C.num(p.receiptNo) > max) max = C.num(p.receiptNo); });
    });
    return max + 1;
  }

  // Ταμείο πολυκατοικίας: αρχικό υπόλοιπο + όλες οι εισπράξεις διαμερισμάτων − πληρωμές προμηθευτών.
  function cashboxSummary(db) {
    db = db || {};
    var cb = db.cashbox || {};
    var openingBalance = r2(C.num(cb.openingBalance));
    var inflows = 0;
    (db.months || []).forEach(function (m) {
      (m.payments || []).forEach(function (p) { inflows += C.num(p.amount); });
    });
    (db.ledgerPayments || []).forEach(function (p) { inflows += C.num(p.amount); });
    inflows = r2(inflows);
    var outList = Array.isArray(cb.outflows) ? cb.outflows : [];
    var outflows = r2(outList.reduce(function (s, o) { return s + C.num(o && o.amount); }, 0));
    var balance = r2(openingBalance + inflows - outflows);
    return { openingBalance: openingBalance, inflows: inflows, outflows: outflows, balance: balance, count: outList.length };
  }

  // Διαθέσιμα έτη από μήνες, κινήσεις και πληρωμές ταμείου (νεότερο πρώτα).
  function availableYears(db) {
    db = db || {};
    var set = {};
    (db.months || []).forEach(function (m) {
      var y = yearOfMonth(m); if (y) set[y] = true;
      (m.payments || []).forEach(function (p) { var py = yearOfDate(p.date); if (py) set[py] = true; });
    });
    ((db.cashbox && db.cashbox.outflows) || []).forEach(function (o) { var y = yearOfDate(o.date); if (y) set[y] = true; });
    (db.entries || []).forEach(function (e) { var y = yearOfDate(e.date); if (y) set[y] = true; });
    (db.ledgerPayments || []).forEach(function (p) { var y = yearOfDate(p.date); if (y) set[y] = true; });
    var yrs = Object.keys(set).map(Number).sort(function (a, b) { return b - a; });
    if (!yrs.length) yrs.push(new Date().getFullYear());
    return yrs;
  }

  // Ετήσιος απολογισμός για ένα έτος (για συνέλευση / εκτύπωση).
  function annualReport(db, year) {
    db = db || {};
    year = Number(year);
    var months = (db.months || []).slice().sort(function (a, b) {
      var ka = titleKey(a.title), kb = titleKey(b.title);
      if (ka != null && kb != null && ka !== kb) return ka - kb;
      return (a.created || 0) - (b.created || 0);
    });
    var apartments = db.apartments || [];
    var B = buildBook({ months: months, apartments: apartments, entries: db.entries || [], ledgerPayments: db.ledgerPayments || [] });

    var monthYear = {};
    months.forEach(function (m) { monthYear[m.id] = yearOfMonth(m); });

    var exp = { koin: 0, elev: 0, oil: 0, owner: 0, total: 0, oilLiters: 0, monthCount: 0 };
    months.forEach(function (m) {
      if (monthYear[m.id] !== year) return;
      exp.monthCount++;
      (m.expenses || []).forEach(function (raw) {
        var x = C.normalizeExpense(raw);
        if (!x.amount) return;
        if (x.payer === 'owner') exp.owner += x.amount;
        else if (x.cat === 'Ανελκυστήρας') exp.elev += x.amount;
        else exp.koin += x.amount;
      });
      var ov = C.oilValue(m);
      exp.oil += ov.value;
      if (ov.mode === 'stock') exp.oilLiters += ov.liters;
    });
    exp.koin = r2(exp.koin);
    exp.elev = r2(exp.elev);
    exp.oil = r2(exp.oil);
    exp.owner = r2(exp.owner);
    exp.total = r2(exp.koin + exp.elev + exp.oil + exp.owner);
    exp.oilLiters = Math.round(exp.oilLiters * 1000) / 1000;

    var outflowsList = ((db.cashbox && db.cashbox.outflows) || []).filter(function (o) { return yearOfDate(o.date) === year; });
    var outflows = r2(outflowsList.reduce(function (s, o) { return s + C.num(o.amount); }, 0));

    var persons = B.persons.map(function (p) {
      var charges = 0, credits = 0, payments = 0;
      B.periods.forEach(function (per) {
        if (monthYear[per.month.id] !== year) return;
        var row = per.rows.filter(function (rw) { return rw.unitId === p.unitId && rw.role === p.role; })[0];
        if (!row) return;
        charges += row.charges;
        credits += row.credits;
      });
      (B.lines[p.key] || []).forEach(function (l) {
        if (l.type !== 'payment') return;
        var py = yearOfDate(l.date) || monthYear[l.monthId];
        if (py === year) payments += l.credit;
      });
      return {
        key: p.key, unitId: p.unitId, code: p.code, role: p.role, rented: p.rented,
        charges: r2(charges), credits: r2(credits), payments: r2(payments),
        owed: r2(B.current[p.key] || 0)
      };
    });

    var pTot = { charges: 0, credits: 0, payments: 0, owed: 0 };
    persons.forEach(function (x) {
      pTot.charges += x.charges; pTot.credits += x.credits; pTot.payments += x.payments; pTot.owed += x.owed;
    });
    Object.keys(pTot).forEach(function (k) { pTot[k] = r2(pTot[k]); });

    var collected = pTot.payments;
    var cashflow = { collected: collected, outflows: outflows, net: r2(collected - outflows) };

    return { year: year, expenses: exp, cashflow: cashflow, persons: persons, totals: pTot };
  }

  function outflowLinkKey(link) {
    if (!link || typeof link !== 'object' || !link.monthId) return null;
    if (link.kind === 'expense' && link.expId) return 'expense|' + link.monthId + '|' + link.expId;
    if (link.kind === 'oil') return 'oil|' + link.monthId;
    return null;
  }

  // Έλεγχος Αποθεματικού (Συμφωνία):
  // Μετρητά Ταμείου + Ανεξόφλητα διαμερισμάτων + Αξία πετρελαίου δεξαμενής − Απλήρωτα έξοδα μηνών
  // − Διαφορές στρογγυλοποίησης − Καθαρές έξτρα κινήσεις βιβλίου == Αρχικό Αποθεματικό.
  function reconcileReserve(db) {
    db = db || {};
    var apartments = db.apartments || [];
    var months = (db.months || []).slice().sort(function (a, b) {
      var ka = titleKey(a.title), kb = titleKey(b.title);
      if (ka != null && kb != null && ka !== kb) return ka - kb;
      return (a.created || 0) - (b.created || 0);
    });
    var B = buildBook({ months: months, apartments: apartments, entries: db.entries || [], ledgerPayments: db.ledgerPayments || [] });
    var cb = cashboxSummary(db);
    var cashboxBalance = cb.balance;

    var pendingApartments = 0;
    B.persons.forEach(function (p) { pendingApartments += B.current[p.key] || 0; });
    pendingApartments = r2(pendingApartments);

    var oilStockValue = 0, oilStockValueA = 0, oilStockValueB = 0;
    var oilStockLiters = 0, oilHasTankB = false, oilEndLitersA = 0, oilEndLitersB = 0;
    for (var si = months.length - 1; si >= 0; si--) {
      if (months[si].oilMode === 'stock') {
        var lst = months[si].stock || {};
        oilStockLiters = Math.round(C.num(lst.end) * 1000) / 1000;
        var lov = C.oilValue(months[si]);
        oilStockValueA = r2(lov.endValueA != null ? lov.endValueA : lov.endValue);
        oilStockValueB = r2(lov.endValueB || 0);
        oilStockValue = r2(oilStockValueA + oilStockValueB);
        oilHasTankB = !!lov.hasTankB;
        oilEndLitersA = oilStockLiters;
        oilEndLitersB = Math.round(C.num(lov.endLitersB) * 1000) / 1000;
        break;
      }
    }

    var outflowsList = (db.cashbox && Array.isArray(db.cashbox.outflows)) ? db.cashbox.outflows : [];
    var linkedKeys = {};
    var unlinkedOutflowsCount = 0;
    var unlinkedOutflowsSum = 0;
    outflowsList.forEach(function (o) {
      var k = outflowLinkKey(o && o.link);
      if (k) linkedKeys[k] = true;
      else if (o && C.num(o.amount) > 0) {
        unlinkedOutflowsCount++;
        unlinkedOutflowsSum += C.num(o.amount);
      }
    });
    unlinkedOutflowsSum = r2(unlinkedOutflowsSum);

    var unpaidBills = [];
    var roundingDiff = 0;
    var roundingByMonth = [];
    var oilMismatches = [];
    var oilPriceChanges = [];
    var prevStock = null;

    months.forEach(function (m) {
      var res = C.calculate(m, apartments);
      var chargedSum = r2(res.rows.reduce(function (s, r) { return s + r.total; }, 0));
      var actualCost = r2(res.expensesTotal + res.oil);
      var mRound = r2(chargedSum - actualCost);
      roundingDiff = r2(roundingDiff + mRound);
      if (Math.abs(mRound) > 0.004) {
        roundingByMonth.push({ monthId: m.id, title: m.title || '', diff: mRound });
      }

      (m.expenses || []).forEach(function (e, idx) {
        var nx = C.normalizeExpense(e);
        if (!(nx.amount > 0)) return;
        var eid = e.id || ('idx-' + idx);
        var key = 'expense|' + m.id + '|' + eid;
        if (!linkedKeys[key]) {
          unpaidBills.push({
            key: key, kind: 'expense', monthId: m.id, monthTitle: m.title || '',
            expId: eid, desc: nx.desc || nx.cat,
            cat: nx.cat === 'Ανελκυστήρας' ? 'Ανελκυστήρας' : 'Διάφορα',
            expCat: nx.cat, payer: nx.payer, amount: r2(nx.amount)
          });
        }
      });

      if (m.oilMode === 'stock') {
        var st = m.stock || {};
        var ov = C.oilValue(m);
        // Όλες οι αγορές του μήνα = ένας λογαριασμός «oil|μήνας» (όπως πριν), με το σύνολο boughtValue.
        if (ov.bought > 0 && ov.boughtValue > 0) {
          var okey = 'oil|' + m.id;
          if (!linkedKeys[okey]) {
            var nBuys = ov.purchases.filter(function (p) { return p.liters > 0; }).length;
            unpaidBills.push({
              key: okey, kind: 'oil', monthId: m.id, monthTitle: m.title || '',
              desc: 'Αγορά πετρελαίου (' + ov.bought + ' λ.' + (nBuys > 1 ? ', ' + nBuys + ' αγορές' : '') + ')', cat: 'Πετρέλαιο', amount: ov.boughtValue
            });
          }
        }
        if (prevStock) {
          var pov = C.oilValue(prevStock);
          var prevEnd = pov.end;
          var curStart = ov.start;
          if (Math.abs(curStart - prevEnd) > 0.01) {
            oilMismatches.push({ prevTitle: prevStock.title || '', curTitle: m.title || '', prevEnd: prevEnd, curStart: curStart });
          }
          var prevPrice = pov.endPrice;
          var price = ov.startPrice;
          if (curStart > 0 && prevPrice > 0 && price > 0 && Math.abs(price - prevPrice) > 0.0001) {
            oilPriceChanges.push({ prevTitle: prevStock.title || '', curTitle: m.title || '', prevPrice: prevPrice, curPrice: price });
          }
        }
        prevStock = m;
      } else {
        var oilAmt = r2(C.num(m.oil));
        if (oilAmt > 0) {
          var dkey = 'oil|' + m.id;
          if (!linkedKeys[dkey]) {
            unpaidBills.push({
              key: dkey, kind: 'oil', monthId: m.id, monthTitle: m.title || '',
              desc: 'Πετρέλαιο θέρμανσης', cat: 'Πετρέλαιο', amount: oilAmt
            });
          }
        }
      }
    });

    var unpaidExpenses = r2(unpaidBills.reduce(function (s, b) { return s + b.amount; }, 0));

    var extraEntriesNet = 0;
    B.periods.forEach(function (per) {
      per.rows.forEach(function (rw) {
        extraEntriesNet += (rw.extraCharges || 0) - (rw.credits || 0);
      });
    });
    extraEntriesNet = r2(extraEntriesNet);

    var netAssets = r2(cashboxBalance + pendingApartments + oilStockValue - unpaidExpenses);
    var adjustments = (Array.isArray(db.reserveAdjustments) ? db.reserveAdjustments : []).map(function (a) {
      a = a || {};
      return { id: a.id, label: String(a.label || ''), amount: r2(C.num(a.amount)) };
    });
    var adjustmentsTotal = r2(adjustments.reduce(function (s, a) { return s + a.amount; }, 0));
    var computedReserve = r2(netAssets - roundingDiff - extraEntriesNet + adjustmentsTotal);
    var reserveInitial = r2(C.num(db.cashbox && db.cashbox.reserveInitial));
    var diff = r2(computedReserve - reserveInitial);
    var balanced = Math.abs(diff) <= 0.01;

    var hints = [];
    if (!balanced) {
      if (reserveInitial === 0 && Math.abs(computedReserve) > 0.01) {
        hints.push('Δεν έχεις συμπληρώσει ακόμα «Αρχικό αποθεματικό». Με τα τωρινά στοιχεία βγαίνει ' + C.formatMoney(computedReserve) + ' €.');
      }
      if (unpaidBills.length > 0) {
        hints.push('Υπάρχουν ' + unpaidBills.length + ' έξοδα μηνών (' + C.formatMoney(unpaidExpenses) + ' €) που δεν έχουν σημειωθεί «Πληρώθηκε από το Ταμείο».');
        if (unlinkedOutflowsCount > 0) {
          hints.push('Έχεις ' + unlinkedOutflowsCount + ' χειροκίνητες πληρωμές στο Ταμείο (' + C.formatMoney(unlinkedOutflowsSum) + ' €) χωρίς σύνδεση με μήνα — έλεγξε μήπως κάποια έχει περαστεί διπλά (και στο Ταμείο και ως απλήρωτο έξοδο μήνα).');
        }
      } else if (unlinkedOutflowsCount > 0) {
        hints.push('Υπάρχουν ' + unlinkedOutflowsCount + ' πληρωμές στο Ταμείο (' + C.formatMoney(unlinkedOutflowsSum) + ' €) που δεν συνδέονται με κάποιο έξοδο μήνα.');
      }
      if (Math.abs(roundingDiff) > 0.004) {
        hints.push('Συνολική διαφορά στρογγυλοποιήσεων όλων των μηνών: ' + (roundingDiff > 0 ? '+' : '') + C.formatMoney(roundingDiff) + ' € (έχει ήδη υπολογιστεί αυτόματα).');
      }
      oilMismatches.forEach(function (mm) {
        hints.push('Ασυμφωνία λίτρων πετρελαίου: ο «' + mm.prevTitle + '» έκλεισε με ' + mm.prevEnd + ' λ., αλλά ο «' + mm.curTitle + '» ξεκίνησε με ' + mm.curStart + ' λ.');
      });
      oilPriceChanges.forEach(function (pc) {
        hints.push('Άλλαξε η τιμή λίτρου πετρελαίου από «' + pc.prevTitle + '» (' + C.formatMoney(pc.prevPrice) + ' €) σε «' + pc.curTitle + '» (' + C.formatMoney(pc.curPrice) + ' €), που αλλάζει την αξία του αποθέματος στη δεξαμενή.');
      });
    }

    return {
      cashboxBalance: cashboxBalance,
      pendingApartments: pendingApartments,
      oilStockValue: oilStockValue,
      oilStockLiters: oilStockLiters,
      oilStockValueA: oilStockValueA,
      oilStockValueB: oilStockValueB,
      oilHasTankB: oilHasTankB,
      oilEndLitersA: oilEndLitersA,
      oilEndLitersB: oilEndLitersB,
      adjustments: adjustments,
      adjustmentsTotal: adjustmentsTotal,
      unpaidBills: unpaidBills,
      unpaidExpenses: unpaidExpenses,
      roundingDiff: roundingDiff,
      roundingByMonth: roundingByMonth,
      extraEntriesNet: extraEntriesNet,
      netAssets: netAssets,
      computedReserve: computedReserve,
      reserveInitial: reserveInitial,
      diff: diff,
      balanced: balanced,
      hints: hints,
      unlinkedOutflowsCount: unlinkedOutflowsCount,
      unlinkedOutflowsSum: unlinkedOutflowsSum,
      oilMismatches: oilMismatches
    };
  }

  var api = {
    buildBook: buildBook, ledger: ledger, totals: totals, personStatement: personStatement,
    balanceAfterPayment: balanceAfterPayment, statusOf: statusOf, STATUS_LABEL: STATUS_LABEL,
    nextReceiptNo: nextReceiptNo, paymentsOf: paymentsOf, titleKey: titleKey,
    isRented: isRented, CASHBOX_CATS: CASHBOX_CATS, cashboxSummary: cashboxSummary,
    availableYears: availableYears, annualReport: annualReport, yearOfMonth: yearOfMonth,
    openingBalanceOf: openingBalanceOf, reconcileReserve: reconcileReserve
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KoinLedger = api;
})(typeof self !== 'undefined' ? self : this);
