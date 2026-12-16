// Έλεγχοι υπολογισμού με node: node test/calc.test.js
const assert = require('assert');
const C = require('../calc.js');

const jan = {
  expenses: [
    { desc: 'Πακέτο εργασιών', amount: 33.54, cat: 'Κοινόχρηστα' },
    { desc: 'Έκδοση κ/χ μήνος', amount: 5.54, cat: 'Κοινόχρηστα' },
    { desc: 'Καθαρισμός πολυκατοικίας Ιανουαρίου', amount: 70, cat: 'Κοινόχρηστα' }
  ],
  oil: '573,95',
  hours: { 'Α1': 65, 'Α2': 71, 'Β1': 28, 'Β2': 83, 'Γ1': 33, 'Γ2': 94 }
};
const r = C.calculate(jan);
assert.equal(r.fixedTotal, 173.33);
assert.equal(r.hoursTotal, 400.62);
const cols = ['koin', 'elev', 'heatHours', 'heatFixed', 'tenant', 'owner', 'total'];
const expected = {
  'Α1': [17.40, 0, 66.89, 24.68, 108.97, 0, 108.97],
  'Α2': [18.98, 0, 76.24, 25.83, 121.05, 0, 121.05],
  'Β1': [17.40, 0, 29.17, 34.44, 81.01, 0, 81.01],
  'Β2': [18.87, 0, 90.18, 36.16, 145.21, 0, 145.21],
  'Γ1': [17.34, 0, 34.80, 25.83, 77.97, 0, 77.97],
  'Γ2': [18.83, 0, 103.34, 26.40, 148.57, 0, 148.57], // έντυπο: 148,56 (διαφορά 1 λεπτού στη στρογγυλοποίηση)
  'Ρ6': [0.27, 0, 0, 0, 0.27, 0, 0.27]
};
r.rows.forEach(x => assert.deepEqual(cols.map(c => x[c]), expected[x.code], 'Ιαν 2024 ' + x.code));
assert.deepEqual(cols.map(c => r.totals[c]), [109.09, 0, 400.62, 173.34, 683.05, 0, 683.05]);
console.log('OK Ιανουάριος 2024');

const may = { expenses: [{ amount: 41.54 }, { amount: 105 }, { amount: 14.26 }] };
const m = C.calculate(may);
assert.deepEqual(m.rows.map(x => x.total), [25.65, 27.98, 25.65, 27.83, 25.57, 27.74, 0.40]);
assert.equal(m.totals.total, 160.82);
assert.equal(m.hasHeating, false);
console.log('OK Μάιος 2026');

// Ανελκυστήρας με χιλιοστά ανελκυστήρα, Ιδιοκτήτη χωριστά από τον ένοικο
const mix = C.calculate({ expenses: [
  { amount: 100, cat: 'Ανελκυστήρας' }, { amount: 50, cat: 'Ιδιοκτήτη' }
] });
assert.deepEqual(mix.rows.map(x => x.elev), [14.5, 15.8, 15.9, 17.4, 17.4, 19, 0]);
assert.deepEqual(mix.rows.map(x => x.owner), [7.98, 8.7, 7.98, 8.65, 7.95, 8.63, 0.13]);
assert.deepEqual(mix.rows.map(x => x.tenant), [14.5, 15.8, 15.9, 17.4, 17.4, 19, 0]);
console.log('OK ανελκυστήρας / ιδιοκτήτη');

// Απόθεμα πετρελαίου: ίδια αξία με το ποσό => ίδια αποτελέσματα
const st = Object.assign({}, jan, { oilMode: 'stock', stock: { start: 1200, bought: 1000, price: 1.1479, end: 1700 } });
const o = C.oilValue(st);
assert.equal(o.liters, 500);
assert.equal(o.value, 573.95);
assert.deepEqual(C.calculate(st).rows.map(x => x.total), r.rows.map(x => x.total));
console.log('OK απόθεμα πετρελαίου');

assert.equal(C.round2(12.075), 12.08);
assert.equal(C.formatMoney(1234.5), '1.234,50');
console.log('Όλοι οι έλεγχοι πέρασαν.');
