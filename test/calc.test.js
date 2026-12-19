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

// Χωρίς πάγιο θέρμανσης (100% βάσει ωρών σε όσους άναψαν)
(function () {
  var r = C.calculate({
    expenses: [],
    oil: 400,
    noFixedHeat: true,
    hours: { 'Α1': 0, 'Α2': 0, 'Β1': 0, 'Β2': 10, 'Γ1': 20, 'Γ2': 10 }
  });
  assert.strictEqual(r.fixedTotal, 0);
  assert.strictEqual(r.hoursTotal, 400);
  assert.strictEqual(r.rows[0].total, 0);
  assert.strictEqual(r.rows[1].total, 0);
  assert.strictEqual(r.rows[2].total, 0);
  assert.ok(r.rows[3].total > 0 && r.rows[4].total > 0 && r.rows[5].total > 0);
  assert.ok(Math.abs(r.totals.total - 400) <= 0.02);
  console.log('OK θέρμανση χωρίς πάγιο (μόνο όσοι άναψαν)');
})();

console.log('Όλοι οι έλεγχοι πέρασαν.');

// ---- Πρόσθετη μονάδα (π.χ. δεύτερη θέση) ----
const base = C.calculate(jan);
// Μονάδα με 0 χιλιοστά: τα υπόλοιπα δεν αλλάζουν
const withZero = C.DEFAULT_APARTMENTS.concat([{ id: 'x1', code: 'Ρ7', k: 0, e: 0, t: 0, p: 0 }]);
const z = C.calculate(jan, withZero);
assert.equal(z.rows.length, 8);
assert.deepEqual(z.rows.slice(0, 7).map(x => x.total), base.rows.map(x => x.total));
assert.equal(z.rows[7].total, 0);
// Μονάδα με χιλιοστά: μοιράζεται με τα δικά της χιλιοστά / 1000, θέρμανση 0
const withP7 = C.DEFAULT_APARTMENTS.concat([{ id: 'x2', code: 'Ρ7', k: 2.5, e: 0, t: 0, p: 0 }]);
const q = C.calculate(jan, withP7);
assert.deepEqual(q.rows.slice(0, 7).map(x => x.total), base.rows.map(x => x.total));
assert.equal(q.rows[7].koin, 0.27);
assert.equal(q.rows[7].total, 0.27);
assert.equal(C.calculate(may, withP7).rows[7].total, 0.40);
// Παλιός μήνας με ώρες ανά κωδικό + νέος μήνας με ώρες ανά id, μονάδα που λείπει = 0 ώρες
const byId = C.DEFAULT_APARTMENTS.map((a, i) => Object.assign({ id: 'id' + i }, a)).concat([{ id: 'x3', code: 'Ρ7', k: 0, e: 0, t: 0, p: 0 }]);
const janId = Object.assign({}, jan, { hours: { id0: 65, id1: 71, id2: 28, id3: 83, id4: 33, id5: 94 } });
assert.deepEqual(C.calculate(janId, byId).rows.slice(0, 7).map(x => x.total), base.rows.map(x => x.total));
assert.deepEqual(C.calculate(jan, byId).rows.slice(0, 7).map(x => x.total), base.rows.map(x => x.total));
// Μετονομασία κωδικού: οι ώρες μένουν στο id
const renamed = byId.map(a => a.code === 'Γ2' ? Object.assign({}, a, { code: 'Γ2α' }) : a);
assert.equal(C.calculate(janId, renamed).rows[5].total, 148.57);
console.log('OK πρόσθετη μονάδα');
console.log('Όλοι οι έλεγχοι πέρασαν (2).');


// ---- Πετρέλαιο με πολλές τιμές ----
{
  const ov = (stock) => C.oilValue({ oilMode: 'stock', stock });
  const near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.00051, m + ': ' + a + ' vs ' + b);
  // Παλιός μήνας: ακριβώς όπως πριν
  let o = ov({ start: 100, bought: 200, price: 1.30, end: 50 });
  assert.equal(o.liters, 250); assert.equal(o.value, 325); assert.equal(o.price, 1.3);
  assert.equal(o.bought, 200); assert.equal(o.endValue, 65); assert.equal(o.method, 'avg');
  o = ov({ start: '100', bought: '', price: '1,30', end: '40' });
  assert.equal(o.value, 78); assert.equal(o.bought, 0);
  // Μέση τιμή: 200 @1,20 + 300 @1,35 = 1,29
  o = ov({ start: 200, startPrice: 1.2, purchases: [{ id: 'a', liters: 300, price: 1.35 }], end: 250 });
  near(o.avgPrice, 1.29, 'avg'); assert.equal(o.value, 322.5); assert.equal(o.endValue, 322.5); near(o.endPrice, 1.29, 'avg end');
  assert.equal(C.round2(o.value + o.endValue), o.totalValue);
  // Πρώτα τα παλιά
  o = ov({ start: 200, startPrice: 1.2, purchases: [{ id: 'a', liters: 300, price: 1.35 }], end: 250, method: 'fifo' });
  assert.equal(o.value, 307.5); assert.equal(o.endValue, 337.5); assert.equal(o.endPrice, 1.35);
  assert.deepEqual(o.breakdown.map(s => [s.liters, s.price]), [[200, 1.2], [50, 1.35]]);
  assert.deepEqual(o.remainingLots, [{ liters: 250, price: 1.35 }]);
  // Δύο αγορές στον ίδιο μήνα
  const two = { start: 100, startPrice: 1.2, purchases: [{ id: 'a', liters: 200, price: 1.3 }, { id: 'b', liters: 100, price: 1.4 }], end: 150 };
  o = ov(two);
  assert.equal(o.bought, 300); assert.equal(o.boughtValue, 400); near(o.avgPrice, 1.3, 'avg2');
  assert.equal(o.value, 325); assert.equal(o.endValue, 195);
  o = ov(Object.assign({}, two, { method: 'fifo' }));
  assert.equal(o.value, 315); // 100×1,20 + 150×1,30
  assert.equal(o.endValue, 205); assert.deepEqual(o.remainingLots, [{ liters: 50, price: 1.3 }, { liters: 100, price: 1.4 }]);
  // Μεταφορά παρτίδων (startLots) σε επόμενο μήνα
  o = ov({ start: 300, startPrice: 1.3, startLots: [{ liters: 100, price: 1.2 }, { liters: 200, price: 1.4 }], purchases: [], end: 150, method: 'fifo' });
  assert.equal(o.value, 120 + 70); assert.equal(o.endValue, 210);
  // startLots που δεν ταιριάζει με τα λίτρα αγνοείται
  o = ov({ start: 300, startPrice: 1.3, startLots: [{ liters: 10, price: 9 }], purchases: [], end: 100, method: 'fifo' });
  assert.equal(o.value, 260);
  console.log('OK πετρέλαιο με πολλές τιμές (μέση τιμή & πρώτα τα παλιά)');
}


// Β' δεξαμενή (προαιρετική)
{
  const ov = (st) => C.oilValue({ oilMode: 'stock', stock: st });
  const base = { start: 500, startPrice: 1.2, purchases: [], end: 300 };
  const a = ov(base);
  assert.equal(a.hasTankB, false);
  assert.equal(a.endValueA, a.endValue);
  assert.equal(a.endValueB, 0);
  // Με δική της τιμή
  const b = ov(Object.assign({}, base, { hasTankB: true, startB: 200, endB: 150, priceB: 1.4 }));
  assert.equal(b.usedValueB, 70);
  assert.equal(b.value, Math.round((a.value + 70) * 100) / 100);
  assert.equal(b.endValueA, 360);
  assert.equal(b.endValueB, 210);
  assert.equal(b.endValue, 570);
  assert.equal(b.endLitersA, 300);
  assert.equal(b.endLitersB, 150);
  // Χωρίς τιμή: ίδια τιμή με Α'
  const c = ov(Object.assign({}, base, { hasTankB: true, startB: 100, endB: 80, priceB: '' }));
  assert.equal(c.priceB, 1.2);
  assert.equal(c.endValueB, 96);
  assert.equal(c.usedValueB, 24);
  assert.equal(Math.round((c.endValueA + c.endValueB) * 100) / 100, c.endValue);
  console.log('OK Β\' δεξαμενή (δική της τιμή & ίδια τιμή με Α\')');
}
