// Εισπράξεις και υπόλοιπα. Καθαροί υπολογισμοί, χωρίς αποθήκευση.
// Κάθε μήνας: payments = [{ id, unitId, role: 'tenant'|'owner', amount, date, receiptNo }]
// Υπόλοιπο = προηγούμενο υπόλοιπο + χρέωση μήνα − πληρωμές μήνα. Θετικό = οφειλή, αρνητικό = πίστωση.
(function (root) {
  'use strict';
  var C = (typeof module !== 'undefined' && module.exports) ? require('./calc.js') : root.KoinCalc;
  var ROLES = ['tenant', 'owner'];

  function r2(x) { return C.round2(x); }

  function paymentsOf(month, unitId, role) {
    return (month.payments || []).filter(function (p) {
      return p.unitId === unitId && (p.role || 'tenant') === role;
    });
  }

  // monthsChrono: μήνες από τον παλαιότερο στον νεότερο.
  // Επιστρέφει { byMonth: {monthId: {unitId: {tenant:{...}, owner:{...}}}}, order: [monthId] }
  function ledger(monthsChrono, apartments) {
    var bal = {}; // unitId -> role -> υπόλοιπο
    var byMonth = {};
    apartments.forEach(function (a) { bal[a.id] = { tenant: 0, owner: 0 }; });
    monthsChrono.forEach(function (m) {
      var res = C.calculate(m, apartments);
      var out = {};
      res.rows.forEach(function (row, i) {
        var a = apartments[i];
        var u = {};
        ROLES.forEach(function (role) {
          var prev = bal[a.id] ? bal[a.id][role] : 0;
          var charge = role === 'tenant' ? row.tenant : row.owner;
          var pays = paymentsOf(m, a.id, role);
          var paid = r2(pays.reduce(function (s, p) { return s + C.num(p.amount); }, 0));
          var due = r2(prev + charge);
          var rest = r2(due - paid);
          u[role] = { prev: r2(prev), charge: r2(charge), due: due, paid: paid, balance: rest, payments: pays, status: statusOf(due, paid, rest) };
          if (!bal[a.id]) bal[a.id] = { tenant: 0, owner: 0 };
          bal[a.id][role] = rest;
        });
        u.prev = r2(u.tenant.prev + u.owner.prev);
        u.charge = r2(u.tenant.charge + u.owner.charge);
        u.due = r2(u.tenant.due + u.owner.due);
        u.paid = r2(u.tenant.paid + u.owner.paid);
        u.balance = r2(u.tenant.balance + u.owner.balance);
        out[a.id] = u;
      });
      byMonth[m.id] = out;
    });
    return { byMonth: byMonth, order: monthsChrono.map(function (m) { return m.id; }), final: bal };
  }

  function statusOf(due, paid, rest) {
    if (rest <= 0.004) return rest < -0.004 ? 'credit' : 'paid';
    if (paid > 0.004) return 'partial';
    return 'unpaid';
  }
  var STATUS_LABEL = { paid: 'Εξοφλημένο', partial: 'Μερικώς', unpaid: 'Απλήρωτο', credit: 'Πίστωση' };

  // Σύνολα ανά μονάδα/ρόλο και για όλη την πολυκατοικία, για όλους τους μήνες.
  function totals(monthsChrono, apartments) {
    var L = ledger(monthsChrono, apartments);
    var units = apartments.map(function (a) {
      var u = { id: a.id, code: a.code };
      ROLES.forEach(function (role) {
        var charged = 0, collected = 0, last = 0;
        monthsChrono.forEach(function (m) {
          var x = L.byMonth[m.id][a.id];
          if (!x) return;
          charged += x[role].charge;
          collected += x[role].paid;
          last = x[role].balance;
        });
        u[role] = { charged: r2(charged), collected: r2(collected), owed: r2(last) };
      });
      u.all = {
        charged: r2(u.tenant.charged + u.owner.charged),
        collected: r2(u.tenant.collected + u.owner.collected),
        owed: r2(u.tenant.owed + u.owner.owed)
      };
      return u;
    });
    var building = { charged: 0, collected: 0, owed: 0 };
    units.forEach(function (u) {
      building.charged += u.all.charged; building.collected += u.all.collected; building.owed += u.all.owed;
    });
    Object.keys(building).forEach(function (k) { building[k] = r2(building[k]); });
    var months = monthsChrono.map(function (m) {
      var s = { id: m.id, title: m.title, charged: 0, due: 0, collected: 0, balance: 0 };
      apartments.forEach(function (a) {
        var x = L.byMonth[m.id][a.id];
        if (!x) return;
        s.charged += x.charge; s.due += x.due; s.collected += x.paid; s.balance += x.balance;
      });
      ['charged', 'due', 'collected', 'balance'].forEach(function (k) { s[k] = r2(s[k]); });
      return s;
    });
    return { units: units, building: building, months: months, ledger: L };
  }

  function nextReceiptNo(months, current) {
    var max = C.num(current) || 0;
    months.forEach(function (m) {
      (m.payments || []).forEach(function (p) { if (C.num(p.receiptNo) > max) max = C.num(p.receiptNo); });
    });
    return Math.max(max, C.num(current) || 0) + 1 > max ? max + 1 : max + 1;
  }

  var api = { ledger: ledger, totals: totals, statusOf: statusOf, STATUS_LABEL: STATUS_LABEL, nextReceiptNo: nextReceiptNo, paymentsOf: paymentsOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KoinLedger = api;
})(typeof self !== 'undefined' ? self : this);
