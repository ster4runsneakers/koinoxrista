// Δοκιμές αρχικών υπολοίπων διαμερισμάτων & ελέγχου αποθεματικού (συμφωνία).
const assert = require('assert');
const C = require('../calc.js');
const LG = require('../ledger.js');
const S = require('../sync.js');

function eq(a, b, msg) {
  assert.ok(Math.abs(a - b) < 0.005, (msg || '') + ': got ' + a + ', expected ' + b);
}

// 1. Αρχικό υπόλοιπο ανά διαμέρισμα (ιδιοκατοίκηση & νοικιασμένο, χρέωση & πίστωση)
{
  const apts = [
    { id: 'u1', code: 'Α1', rented: false, openingBalance: 120.5, k: 500, e: 500, t: 500, p: 50 },
    { id: 'u2', code: 'Α2', rented: true, openingBalance: -30, ownerOpeningBalance: 45, k: 500, e: 500, t: 500, p: 50 }
  ];

  // Με 0 μήνες: το current και η καρτέλα δείχνουν ήδη το αρχικό υπόλοιπο
  const b0 = LG.buildBook({ months: [], apartments: apts, entries: [], ledgerPayments: [] });
  eq(b0.current['u1|owner'], 120.5, 'u1 current με 0 μήνες');
  eq(b0.current['u2|tenant'], -30, 'u2 tenant current με 0 μήνες');
  eq(b0.current['u2|owner'], 45, 'u2 owner current με 0 μήνες');
  assert.equal(b0.lines['u1|owner'][0].type, 'opening');
  assert.equal(b0.lines['u2|tenant'][0].type, 'opening');
  eq(LG.personStatement(b0, 'u1', 'owner').totals.balance, 120.5, 'u1 statement balance');
  eq(LG.personStatement(b0, 'u2', 'tenant').totals.balance, -30, 'u2 tenant statement balance');

  // Με 1ο μήνα: περνάει αυτόματα στο prev («Προηγούμενο υπόλοιπο»)
  const m1 = {
    id: 'm1', title: 'Οκτώβριος 2026', created: 1,
    expenses: [
      { id: 'ex1', desc: 'Καθαρισμός', amount: 100, cat: 'Κοινόχρηστα', payer: 'tenant' },
      { id: 'ex2', desc: 'Επισκευή', amount: 40, cat: 'Κοινόχρηστα', payer: 'owner' }
    ],
    oilMode: 'direct', oil: 0, hours: {}, payments: []
  };
  const b1 = LG.buildBook({ months: [m1], apartments: apts, entries: [], ledgerPayments: [] });
  const r1 = b1.byMonth['m1'];
  eq(r1.u1.owner.prev, 120.5, 'u1 prev');
  eq(r1.u1.owner.issue, 70, 'u1 issue (50 + 20)');
  eq(r1.u1.owner.balance, 190.5, 'u1 balance');
  eq(r1.u2.tenant.prev, -30, 'u2 tenant prev');
  eq(r1.u2.tenant.issue, 50, 'u2 tenant issue');
  eq(r1.u2.tenant.balance, 20, 'u2 tenant balance');
  eq(r1.u2.owner.prev, 45, 'u2 owner prev');
  eq(r1.u2.owner.issue, 20, 'u2 owner issue');
  eq(r1.u2.owner.balance, 65, 'u2 owner balance');

  // sync.hasContent για openingBalance & reserveInitial
  const defs = C.DEFAULT_APARTMENTS;
  const empty = () => ({ version: 1, buildingName: '', managerName: '', apartments: defs.map((a, i) => Object.assign({ id: 'u-' + i, name: '', ownerName: '', openingBalance: 0, ownerOpeningBalance: 0 }, a)), months: [], entries: [], ledgerPayments: [], cashbox: { openingBalance: 0, reserveInitial: 0, outflows: [] } });
  assert.equal(S.hasContent(empty(), defs), false, 'κενή συσκευή');
  const dOb = empty(); dOb.apartments[0].openingBalance = 25;
  assert.equal(S.hasContent(dOb, defs), true, 'hasContent με openingBalance');
  const dRes = empty(); dRes.cashbox.reserveInitial = 500;
  assert.equal(S.hasContent(dRes, defs), true, 'hasContent με reserveInitial');
  console.log('OK αρχικά υπόλοιπα διαμερισμάτων + sync.hasContent');
}

// 2. Έλεγχος αποθεματικού (συμφωνία = 0,00 €) σε πλήρες ρεαλιστικό σενάριο
{
  const apts = C.DEFAULT_APARTMENTS.map((a, i) => Object.assign({
    id: 'u' + i, name: '', ownerName: '', rented: i === 1,
    openingBalance: i === 0 ? 200 : (i === 1 ? -50 : 0),
    ownerOpeningBalance: 0
  }, a));
  // Αρχικά: Ταμείο 500 € + Ανεξόφλητα (200 - 50 = 150 €) + Πετρέλαιο αρχής (300λ * 1.30 = 390 €) = 1040 €
  const db = {
    apartments: apts,
    months: [{
      id: 'm1', title: 'Νοέμβριος 2026', created: 1,
      expenses: [
        { id: 'ex-dei', desc: 'ΔΕΗ', amount: 123.45, cat: 'Κοινόχρηστα', payer: 'tenant' },
        { id: 'ex-clean', desc: 'Καθαρισμός', amount: 80, cat: 'Κοινόχρηστα', payer: 'tenant' },
        { id: 'ex-elev', desc: 'Συντήρηση ασανσέρ', amount: 45, cat: 'Ανελκυστήρας', payer: 'tenant' }
      ],
      oilMode: 'stock',
      stock: { start: 300, bought: 500, end: 400, price: 1.30 },
      hours: { u0: 12, u1: 18, u2: 10, u3: 15, u4: 8, u5: 20, u6: 0 },
      payments: [
        { id: 'p1', unitId: 'u0', role: 'owner', amount: 250, date: '2026-11-20', receiptNo: 1 },
        { id: 'p2', unitId: 'u1', role: 'tenant', amount: 100, date: '2026-11-21', receiptNo: 2 }
      ]
    }],
    entries: [
      { id: 'e1', unitId: 'u2', role: 'owner', type: 'charge', amount: 25, date: '2026-11-15', desc: 'Κλειδί εισόδου' }
    ],
    ledgerPayments: [],
    cashbox: {
      openingBalance: 500,
      reserveInitial: 1040,
      outflows: [
        // ΔΕΗ & αγορά πετρελαίου πληρώθηκαν από το ταμείο, Καθαρισμός & Ασανσέρ μένουν απλήρωτα
        { id: 'cb1', date: '2026-11-18', cat: 'ΔΕΗ / Ρεύμα', desc: 'ΔΕΗ', amount: 123.45, link: { kind: 'expense', monthId: 'm1', expId: 'ex-dei' } },
        { id: 'cb2', date: '2026-11-10', cat: 'Πετρέλαιο', desc: 'Αγορά πετρελαίου', amount: 650, link: { kind: 'oil', monthId: 'm1' } }
      ]
    }
  };

  const rec1 = LG.reconcileReserve(db);
  assert.equal(rec1.balanced, true, 'Πρέπει να συμφωνεί με 2 απλήρωτα έξοδα');
  eq(rec1.diff, 0, 'diff == 0');
  eq(rec1.computedReserve, 1040, 'computedReserve == 1040');
  assert.equal(rec1.unpaidBills.length, 2, '2 απλήρωτα έξοδα');
  eq(rec1.unpaidExpenses, 125, 'unpaidExpenses == 125');
  eq(rec1.oilStockValue, 520, 'oilStockValue == 400 * 1.30');
  eq(rec1.extraEntriesNet, 25, 'extraEntriesNet == 25');

  // Τώρα πληρώνονται και τα υπόλοιπα 2 έξοδα από το ταμείο -> εξακολουθεί να συμφωνεί 0,00 €!
  db.cashbox.outflows.push(
    { id: 'cb3', date: '2026-11-25', cat: 'Καθαρισμός', desc: 'Καθαρισμός', amount: 80, link: { kind: 'expense', monthId: 'm1', expId: 'ex-clean' } },
    { id: 'cb4', date: '2026-11-26', cat: 'Ανελκυστήρας', desc: 'Ασανσέρ', amount: 45, link: { kind: 'expense', monthId: 'm1', expId: 'ex-elev' } }
  );
  const rec2 = LG.reconcileReserve(db);
  assert.equal(rec2.balanced, true, 'Πρέπει να συμφωνεί και αφού πληρωθούν όλα');
  eq(rec2.diff, 0, 'diff == 0 μετά από όλες τις πληρωμές');
  assert.equal(rec2.unpaidBills.length, 0, '0 απλήρωτα έξοδα');
  eq(rec2.unpaidExpenses, 0, 'unpaidExpenses == 0');
  console.log('OK έλεγχος αποθεματικού: συμφωνία 0,00 € σε πλήρες σενάριο');
}

// 3. Εντοπισμός αποκλίσεων & διαγνωστικών (διπλομέτρηση, ασυμφωνία πετρελαίου, κενό αρχικό αποθεματικό)
{
  const apts = [
    { id: 'u1', code: 'Α1', rented: false, openingBalance: 0, k: 500, e: 500, t: 500, p: 50 },
    { id: 'u2', code: 'Α2', rented: false, openingBalance: 0, k: 500, e: 500, t: 500, p: 50 }
  ];
  const db = {
    apartments: apts,
    months: [
      {
        id: 'm1', title: 'Νοέμβριος 2026', created: 1,
        expenses: [{ id: 'e1', desc: 'ΔΕΗ', amount: 100, cat: 'Κοινόχρηστα', payer: 'tenant' }],
        oilMode: 'stock', stock: { start: 200, bought: 0, end: 150, price: 1.20 },
        hours: { u1: 10, u2: 10 }, payments: []
      },
      {
        id: 'm2', title: 'Δεκέμβριος 2026', created: 2,
        expenses: [],
        oilMode: 'stock', stock: { start: 120, bought: 0, end: 100, price: 1.20 }, // 150 -> 120 ασυμφωνία!
        hours: { u1: 5, u2: 5 }, payments: []
      }
    ],
    entries: [],
    ledgerPayments: [],
    cashbox: {
      openingBalance: 300,
      reserveInitial: 0, // δεν έχει συμπληρωθεί!
      outflows: [
        // Χειροκίνητη πληρωμή χωρίς link που διπλομετράει τη ΔΕΗ των 100 €
        { id: 'cb1', date: '2026-11-20', cat: 'ΔΕΗ / Ρεύμα', desc: 'ΔΕΗ χειροκίνητη', amount: 100 }
      ]
    }
  };

  const rec = LG.reconcileReserve(db);
  assert.equal(rec.balanced, false, 'Πρέπει να βγάζει διαφορά');
  assert.equal(rec.oilMismatches.length, 1, '1 ασυμφωνία λίτρων πετρελαίου');
  assert.ok(rec.hints.some(h => h.includes('Αρχικό αποθεματικό')), 'Hint για κενό αρχικό αποθεματικό');
  assert.ok(rec.hints.some(h => h.includes('διπλά')), 'Hint για πιθανή διπλομέτρηση χειροκίνητης πληρωμής');
  assert.ok(rec.hints.some(h => h.includes('Ασυμφωνία λίτρων πετρελαίου')), 'Hint για ασυμφωνία λίτρων πετρελαίου');
  console.log('OK εντοπισμός αποκλίσεων & διαγνωστικών');
}

console.log('Όλοι οι έλεγχοι αποθεματικού πέρασαν.');


// ---- Συμφωνία αποθεματικού με πολλές τιμές πετρελαίου ----
for (const method of ['avg', 'fifo']) {
  const apts = [
    { id: 'u1', code: 'Α1', rented: false, k: 500, e: 500, t: 500, p: 50 },
    { id: 'u2', code: 'Α2', rented: false, k: 500, e: 500, t: 500, p: 50 }
  ];
  const mk = (id, title, created, stock) => ({ id, title, created, expenses: [], oilMode: 'stock', stock, hours: { 'Α1': 10, 'Α2': 30 }, payments: [] });
  const m1 = mk('m1', 'Οκτώβριος 2026', 1, { start: 200, startPrice: 1.2, method, purchases: [{ id: 'p1', liters: 300, price: 1.35 }, { id: 'p2', liters: 150, price: 1.41 }], end: 333 });
  const o1 = C.oilValue(m1);
  const m2 = mk('m2', 'Νοέμβριος 2026', 2, { start: 333, startPrice: C.round4(o1.endPrice), startValue: o1.endValue, method, purchases: [{ id: 'p3', liters: 222, price: 1.287 }], end: 101 });
  if (method === 'fifo' && o1.remainingLots.length > 1) m2.stock.startLots = o1.remainingLots;
  const months = [m1, m2];
  const ledgerPayments = []; // αρχικό αποθεματικό = 200 λτ × 1,20 € στη δεξαμενή = 240 €
  const db0 = { months, apartments: apts, entries: [], ledgerPayments, cashbox: { openingBalance: 0, reserveInitial: 240, outflows: [] } };
  const rec0 = LG.reconcileReserve(db0);
  assert.equal(rec0.unpaidBills.filter(x => x.kind === 'oil').length, 2, method + ' 2 απλήρωτοι λογαριασμοί πετρελαίου');
  eq(rec0.unpaidBills.find(x => x.monthId === 'm1').amount, C.oilValue(m1).boughtValue, method + ' σύνολο αγορών μήνα');
  const outflows = rec0.unpaidBills.map((bill, i) => ({ id: 'o' + i, date: '2026-11-30', amount: bill.amount, desc: bill.desc, link: { kind: bill.kind, monthId: bill.monthId } }));
  const db = Object.assign({}, db0, { cashbox: { openingBalance: 0, reserveInitial: 240, outflows } });
  const rec = LG.reconcileReserve(db);
  assert.equal(rec.unpaidBills.length, 0, method + ' χωρίς διπλομέτρημα');
  eq(rec.oilStockValue, C.oilValue(m2).endValue, method + ' αξία δεξαμενής');
  eq(rec.diff, 0, method + ' συμφωνία 0,00 €');
}
console.log('OK συμφωνία 0,00 € με πολλές τιμές/αγορές πετρελαίου (μέση τιμή & πρώτα τα παλιά)');


// Α' + Β' δεξαμενή + διορθώσεις αποθεματικού (μείον) => συμφωνία 0,00 €
{
  const m = { id: 'tb1', title: 'Ιανουάριος 2027', created: 1, expenses: [], hours: {}, payments: [], oilMode: 'stock',
    stock: { start: 100, startPrice: 1.2, purchases: [], end: 100, hasTankB: true, startB: 50, endB: 50, priceB: 1.4 } };
  const db = { apartments: [], months: [m], entries: [], ledgerPayments: [],
    cashbox: { openingBalance: 23.92, reserveInitial: 201.47, outflows: [] },
    reserveAdjustments: [{ id: 'a1', label: 'Διαφορά δεξαμενών', amount: -12.09 }, { id: 'a2', label: 'Στρογγυλοποίηση πετρελαίου', amount: '-0,36' }] };
  const rec = LG.reconcileReserve(db);
  assert.equal(rec.oilHasTankB, true);
  eq(rec.oilStockValueA, 120, 'Α δεξαμενή');
  eq(rec.oilStockValueB, 70, 'Β δεξαμενή');
  eq(rec.oilStockValue, 190, 'σύνολο πετρελαίου');
  eq(rec.adjustmentsTotal, -12.45, 'διορθώσεις');
  eq(rec.computedReserve, 201.47, 'γενικό σύνολο');
  eq(rec.diff, 0, 'συμφωνία');
  assert.equal(rec.balanced, true);
  // Χωρίς διορθώσεις: παλιά συμπεριφορά
  const rec2 = LG.reconcileReserve(Object.assign({}, db, { reserveAdjustments: undefined }));
  eq(rec2.computedReserve, 213.92, 'χωρίς διορθώσεις');
  // sync: κρατά τις διορθώσεις
  assert.equal(S.hasContent({ reserveAdjustments: [{ id: 'x', label: 'y', amount: 1 }] }), true);
  assert.equal(S.hasContent({ reserveAdjustments: [] }), false);
  const copy = JSON.parse(S.stable ? JSON.stringify(db) : JSON.stringify(db));
  assert.equal(copy.reserveAdjustments.length, 2);
  assert.notEqual(S.fingerprint(db), S.fingerprint(Object.assign({}, db, { reserveAdjustments: [] })));
}
console.log('OK Α\' + Β\' δεξαμενή + διορθώσεις αποθεματικού: συμφωνία 0,00 €');
