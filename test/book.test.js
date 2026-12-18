const assert = require('assert');
const C = require('../calc.js');
const L = require('../ledger.js');
const apts = C.DEFAULT_APARTMENTS.map((a, i) => Object.assign({ id: 'u' + i, rented: true }, a));
const A1 = 'u0', A2 = 'u1';
const mk = (id, title) => ({ id, title, expenses: [{ amount: 41.54 }, { amount: 105 }, { amount: 14.26 }], payments: [] });
const may = mk('may', 'Μάιος 2026'), jun = mk('jun', 'Ιούνιος 2026'), jul = mk('jul', 'Ιούλιος 2026');
// Μάιος Α1 25,65
may.payments.push({ id: 'p1', unitId: A1, role: 'tenant', amount: 10, date: '2026-06-03', receiptNo: 1 });
const entries = [
  { id: 'e1', unitId: A1, role: 'tenant', type: 'charge', date: '2026-06-10', desc: 'Επισκευή', amount: 20 },        // Ιούνιος (ίδιος μήνας με ημερομηνία)
  { id: 'e2', unitId: A1, role: 'tenant', type: 'credit', date: '2026-07-05', desc: 'Έκπτωση', amount: 5 },          // Ιούλιος
  { id: 'e3', unitId: A2, role: 'owner', type: 'charge', date: '2026-01-01', desc: 'Παλιά', amount: 3, monthId: 'jul' } // monthId υπερισχύει
];
const ledgerPayments = [
  { id: 'lp1', unitId: A1, role: 'tenant', amount: 15, date: '2026-08-02', receiptNo: 2 } // Αύγουστος: πάει στον τελευταίο πριν = Ιούλιος
];
const data = { months: [may, jun, jul], apartments: apts, entries, ledgerPayments };
const B = L.buildBook(data);
const row = (mi, uid, role) => B.periods[mi].rows.find(r => r.unitId === uid && r.role === role);

// Μάιος Α1: 25,65 − 10 = 15,65
assert.equal(row(0, A1, 'tenant').balance, 15.65);
// Ιούνιος Α1: προηγ. 15,65 + 25,65 + έξτρα 20 = 61,30
let x = row(1, A1, 'tenant');
assert.equal(x.prev, 15.65); assert.equal(x.extraCharges, 20); assert.equal(x.charges, 45.65); assert.equal(x.balance, 61.30);
// Ιούλιος Α1: προηγ. 61,30 + 25,65 − πίστωση 5 − πληρωμή 15 = 67,00
x = row(2, A1, 'tenant');
assert.equal(x.prev, 61.30); assert.equal(x.credits, 5); assert.equal(x.paid, 15); assert.equal(x.newCredits, 20); assert.equal(x.balance, 66.95);
// Ιδιοκτήτης Α2: έξτρα 3 στον Ιούλιο
assert.equal(row(2, A2, 'owner').extraCharges, 3);
assert.equal(row(2, A2, 'owner').balance, 3);

// Σύνολα μήνα Ιουνίου: νέο υπόλοιπο = προηγ + χρεώσεις − πιστώσεις
const t = B.periods[1].totals;
assert.equal(C.round2(t.prev + t.charges - t.newCredits), t.balance);

// Καρτέλα Α1 ένοικος: τρέχον υπόλοιπο
const st = L.personStatement(B, A1, 'tenant');
assert.deepEqual(st.lines.map(l => [l.type, l.balance]), [
  ['issue', 25.65], ['payment', 15.65],
  ['issue', 41.30], ['charge', 61.30],
  ['issue', 86.95], ['credit', 81.95], ['payment', 66.95]
]);
assert.equal(st.totals.charges, 96.95);
assert.equal(st.totals.credits, 5);
assert.equal(st.totals.payments, 25);
assert.equal(st.totals.balance, 66.95);
// Υπόλοιπο μετά την πληρωμή p1
assert.equal(L.balanceAfterPayment(B, A1, 'tenant', 'p1'), 15.65);
assert.equal(L.balanceAfterPayment(B, A1, 'tenant', 'lp1'), 66.95);

// Σύνολα: οφειλή = χρεώσεις − πιστώσεις − πληρωμές
const T = L.totals([may, jun, jul], apts, data);
const b = T.building;
assert.equal(b.owed, C.round2(b.charged - b.credits - b.collected));
assert.equal(T.units[0].tenant.extra, 20);
assert.equal(T.units[0].tenant.credits, 5);

// Συμβατότητα: χωρίς έξτρα, ίδια αποτελέσματα με πριν
const L0 = L.ledger([may, jun, jul], apts);
assert.equal(L0.byMonth.jun[A1].tenant.prev, 15.65);
console.log('OK βιβλίο / καρτέλες / έξτρα χρεώσεις');
