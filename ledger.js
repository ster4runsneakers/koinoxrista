// Εισπράξεις, υπόλοιπα, Βιβλίο κοινοχρήστων και καρτέλες. Καθαροί υπολογισμοί, χωρίς αποθήκευση.
// ΜΙΑ πηγή αλήθειας: buildBook() φτιάχνει μία χρονολογική λίστα κινήσεων ανά άτομο (μονάδα + ρόλος).
// Κινήσεις:
//  - χρέωση μήνα (από την έκδοση κοινοχρήστων)
//  - πληρωμή μήνα: month.payments = [{ id, unitId, role, amount, date, receiptNo }]
//  - έξτρα χρέωση / πίστωση: db.entries = [{ id, unitId, role, type: 'charge'|'credit', date, desc, amount, monthId }]
//  - πληρωμή από καρτέλα: db.ledgerPayments = [{ id, unitId, role, amount, date, receiptNo, monthId }]
// Κάθε έξτρα κίνηση ανήκει σε μια «περίοδο» (μήνα):
//  1) αν έχει monthId που υπάρχει, σε εκείνον τον μήνα·
//  2) αλλιώς στον μήνα με ίδιο μήνα/έτος με την ημερομηνία της·
//  3) αλλιώς στον τελευταίο μήνα πριν από την ημερομηνία (ή στον πρώτο, αν είναι πριν από όλους).
// Μέσα σε κάθε μήνα η σειρά είναι: χρέωση μήνα, έξτρα χρεώσεις/πιστώσεις, πληρωμές.
// Υπόλοιπο = προηγούμενο + χρεώσεις − πιστώσεις − πληρωμές. Θετικό = οφειλή, αρνητικό = πίστωση.
(function (root) {
  'use strict';
  var C = (typeof module !== 'undefined' && module.exports) ? require('./calc.js') : root.KoinCalc;
  var ROLES = ['tenant', 'owner'];
  var GREEK_MONTHS = ['Ιανουάριος','Φεβρουάριος','Μάρτιος','Απρίλιος','Μάιος','Ιούνιος','Ιούλιος','Αύγουστος','Σεπτέμβριος','Οκτώβριος','Νοέμβριος','Δεκέμβριος'];

  function r2(x) { return C.round2(x); }
  function roleOf(x) { return x.role === 'owner' ? 'owner' : 'tenant'; }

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

  function paymentsOf(month, unitId, role) {
    return (month.payments || []).filter(function (p) {
      return p.unitId === unitId && roleOf(p) === role;
    });
  }

  // data = { months (χρονολογικά), apartments, entries, ledgerPayments }
  function buildBook(data) {
    var months = data.months || [];
    var apartments = data.apartments || [];
    var extras = [];
    (data.entries || []).forEach(function (e) { extras.push({ kind: e.type === 'credit' ? 'credit' : 'charge', src: e }); });
    (data.ledgerPayments || []).forEach(function (p) { extras.push({ kind: 'payment', src: p }); });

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

    // buckets[period] = extras
    var buckets = months.map(function () { return []; });
    var orphans = [];
    extras.forEach(function (x) {
      var pi = periodOf(x.src);
      if (pi < 0) orphans.push(x); else buckets[pi].push(x);
    });

    var persons = [];
    apartments.forEach(function (a) {
      ROLES.forEach(function (role) { persons.push({ key: a.id + '|' + role, unitId: a.id, code: a.code, role: role, apt: a }); });
    });

    var bal = {};
    persons.forEach(function (p) { bal[p.key] = 0; });

    function extrasFor(list, person, kinds) {
      return list.filter(function (x) {
        return x.src.unitId === person.unitId && roleOf(x.src) === person.role && kinds.indexOf(x.kind) >= 0;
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

    // Κινήσεις πριν από κάθε μήνα (όταν δεν υπάρχει κανένας μήνας)
    months.forEach(function (m, pi) {
      var res = C.calculate(m, apartments);
      var rows = [];
      var out = {};
      persons.forEach(function (person) {
        var idx = apartments.indexOf(person.apt);
        var calcRow = res.rows[idx];
        var prev = bal[person.key];
        var issue = person.role === 'tenant' ? calcRow.tenant : calcRow.owner;
        pushLine(person, { type: 'issue', monthId: m.id, period: pi, date: '', desc: 'Κοινόχρηστα ' + m.title, charge: r2(issue), credit: 0 });
        var ex = extrasFor(buckets[pi], person, ['charge', 'credit']);
        ex.forEach(function (x) {
          var amt = r2(C.num(x.src.amount));
          pushLine(person, { type: x.kind, monthId: m.id, period: pi, date: x.src.date || '', desc: x.src.desc || (x.kind === 'credit' ? 'Πίστωση' : 'Χρέωση'), charge: x.kind === 'charge' ? amt : 0, credit: x.kind === 'credit' ? amt : 0, ref: x.src, comment: x.src.comment || '' });
        });
        var pays = paymentsOf(m, person.unitId, person.role).map(function (p) { return { kind: 'payment', src: p, inMonth: true }; })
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
          person: person, unitId: person.unitId, code: person.code, role: person.role,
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
      var u = { id: a.id, code: a.code };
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

  // Καρτέλα ενός ατόμου: κινήσεις με υπόλοιπο + σύνολα.
  function personStatement(book, unitId, role) {
    var key = unitId + '|' + (role === 'owner' ? 'owner' : 'tenant');
    var ls = book.lines[key] || [];
    var t = { charges: 0, credits: 0, payments: 0 };
    ls.forEach(function (l) {
      if (l.type === 'issue' || l.type === 'charge') t.charges += l.charge;
      else if (l.type === 'credit') t.credits += l.credit;
      else if (l.type === 'payment') t.payments += l.credit;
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

  var api = {
    buildBook: buildBook, ledger: ledger, totals: totals, personStatement: personStatement,
    balanceAfterPayment: balanceAfterPayment, statusOf: statusOf, STATUS_LABEL: STATUS_LABEL,
    nextReceiptNo: nextReceiptNo, paymentsOf: paymentsOf, titleKey: titleKey
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KoinLedger = api;
})(typeof self !== 'undefined' ? self : this);
