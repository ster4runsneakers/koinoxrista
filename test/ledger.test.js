const assert = require('assert');
const C = require('../calc.js');
const L = require('../ledger.js');
const apts = C.DEFAULT_APARTMENTS.map((a, i) => Object.assign({ id: 'u' + i, rented: true }, a));
const A1 = 'u0', A2 = 'u1';

// Μάιος 2026: Α1 25,65 · Α2 27,98
const may = { id: 'may', expenses: [{ amount: 41.54 }, { amount: 105 }, { amount: 14.26 }], payments: [] };
// Ιανουάριος 2024 μπαίνει ΜΕΤΑ χρονολογικά; εδώ φτιάχνουμε δεύτερο μήνα ίδιο με Μάιο
const jun = { id: 'jun', expenses: [{ amount: 41.54 }, { amount: 105 }, { amount: 14.26 }], payments: [] };
const jul = { id: 'jul', expenses: [{ amount: 41.54 }, { amount: 105 }, { amount: 14.26 }], payments: [] };

// Μάιος: Α1 πληρώνει 10 (μερικώς), Α2 εξοφλεί
may.payments.push({ id: 'p1', unitId: A1, role: 'tenant', amount: 10, date: '2026-06-01', receiptNo: 1 });
may.payments.push({ id: 'p2', unitId: A2, role: 'tenant', amount: '27,98', date: '2026-06-02', receiptNo: 2 });
let l = L.ledger([may, jun, jul], apts);
assert.equal(l.byMonth.may[A1].tenant.balance, 15.65);
assert.equal(l.byMonth.may[A1].tenant.status, 'partial');
assert.equal(l.byMonth.may[A2].tenant.status, 'paid');
assert.equal(l.byMonth.may.u2.tenant.status, 'unpaid');

// Ιούνιος: προηγούμενο υπόλοιπο Α1 15,65 -> πληρωτέο 41,30. Πληρώνει 50 -> πίστωση 8,70
jun.payments.push({ id: 'p3', unitId: A1, role: 'tenant', amount: 50, date: '2026-07-01', receiptNo: 3 });
l = L.ledger([may, jun, jul], apts);
assert.equal(l.byMonth.jun[A1].tenant.prev, 15.65);
assert.equal(l.byMonth.jun[A1].tenant.due, 41.30);
assert.equal(l.byMonth.jun[A1].tenant.balance, -8.70);
assert.equal(l.byMonth.jun[A1].tenant.status, 'credit');
// Ιούλιος: πίστωση 8,70 -> πληρωτέο 16,95
assert.equal(l.byMonth.jul[A1].tenant.prev, -8.70);
assert.equal(l.byMonth.jul[A1].tenant.due, 16.95);

// Ρόλοι χωριστά: χρέωση ιδιοκτήτη
const own = { id: 'own', expenses: [{ amount: 100, cat: 'Ιδιοκτήτη' }], payments: [{ id: 'p4', unitId: A1, role: 'owner', amount: 5 }] };
const lo = L.ledger([own], apts);
assert.equal(lo.byMonth.own[A1].owner.charge, 15.95);
assert.equal(lo.byMonth.own[A1].owner.balance, 10.95);
assert.equal(lo.byMonth.own[A1].tenant.balance, 0);

// Σύνολα
const t = L.totals([may, jun, jul], apts);
const tA1 = t.units[0];
assert.equal(tA1.tenant.charged, 76.95);
assert.equal(tA1.tenant.collected, 60);
assert.equal(tA1.tenant.owed, 16.95);
assert.equal(t.months[1].collected, 50);
const sumCharged = C.round2([may, jun, jul].reduce((s, m) => s + C.calculate(m, apts).totals.total, 0));
assert.equal(t.building.charged, sumCharged);
assert.equal(t.building.owed, C.round2(t.building.charged - t.building.collected));

// Αριθμός απόδειξης
assert.equal(L.nextReceiptNo([may, jun, jul], 0), 4);
assert.equal(L.nextReceiptNo([], 7), 8);
console.log('OK εισπράξεις / υπόλοιπα / μεταφορά');
