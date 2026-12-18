// Έλεγχοι v2: υπόχρεος δαπάνης, ιδιοκατοίκηση vs νοικιασμένο, ταμείο, ετήσιος απολογισμός.
const assert = require('assert');
const C = require('../calc.js');
const L = require('../ledger.js');
const S = require('../sync.js');

// 1. Payer choice on elevator & koinoxrista + backward compat for cat: 'Ιδιοκτήτη'
{
  const m = {
    expenses: [
      { desc: 'Καθαρισμός', amount: 100, cat: 'Κοινόχρηστα', payer: 'tenant' },
      { desc: 'Επισκευή ασανσέρ', amount: 200, cat: 'Ανελκυστήρας', payer: 'owner' },
      { desc: 'Παλιά δαπάνη ιδιοκτήτη', amount: 50, cat: 'Ιδιοκτήτη' } // legacy -> koin mils, owner payer
    ]
  };
  const r = C.calculate(m);
  // Α1: k=159.5, e=145 -> koin=15.95, elev=0, owner=round2(200*0.145)+round2(50*0.1595)=29.00+7.98=36.98
  assert.equal(r.rows[0].koin, 15.95);
  assert.equal(r.rows[0].elev, 0);
  assert.equal(r.rows[0].tenant, 15.95);
  assert.equal(r.rows[0].owner, 36.98);
  assert.equal(r.rows[0].total, 52.93);
  // Ρ6: k=2.5, e=0 -> koin=0.25, elev=0, owner=0+0.13=0.13
  assert.equal(r.rows[6].owner, 0.13);
  assert.equal(r.rows[6].tenant, 0.25);
  console.log('OK payer (Ανελκυστήρας/Κοινόχρηστα) + legacy cat Ιδιοκτήτη');
}

// 2. Owner-occupied (rented: false) merges legacy tenant + owner charges, payments, entries into single 'owner' account
{
  const apts = [
    { id: 'u0', code: 'Α1', k: 500, e: 500, t: 500, p: 500, rented: false, name: 'Παλιό Όνομα', ownerName: '' },
    { id: 'u1', code: 'Α2', k: 500, e: 500, t: 500, p: 500, rented: true, name: 'Ένοικος Α2', ownerName: 'Ιδιοκτήτης Α2' }
  ];
  const m1 = {
    id: 'm1', title: 'Μάιος 2026',
    expenses: [
      { desc: 'Καθαρισμός', amount: 100, cat: 'Κοινόχρηστα', payer: 'tenant' },
      { desc: 'Επισκευή', amount: 40, cat: 'Κοινόχρηστα', payer: 'owner' }
    ],
    payments: [
      { id: 'p1', unitId: 'u0', role: 'tenant', amount: 30, date: '2026-05-10', receiptNo: 1 }, // legacy tenant pay on owner-occupied!
      { id: 'p2', unitId: 'u0', role: 'owner', amount: 10, date: '2026-05-12', receiptNo: 2 },
      { id: 'p3', unitId: 'u1', role: 'tenant', amount: 50, date: '2026-05-15', receiptNo: 3 }
    ]
  };
  const entries = [
    { id: 'e1', unitId: 'u0', role: 'tenant', type: 'charge', date: '2026-05-05', desc: 'Έξτρα', amount: 5 },
    { id: 'e2', unitId: 'u0', role: 'owner', type: 'credit', date: '2026-05-06', desc: 'Έκπτωση', amount: 2 }
  ];
  const ledgerPayments = [
    { id: 'lp1', unitId: 'u0', role: 'tenant', amount: 3, date: '2026-05-20', receiptNo: 4 }
  ];
  const B = L.buildBook({ months: [m1], apartments: apts, entries, ledgerPayments });

  // u0 is owner-occupied -> ONLY 1 person (owner); u1 is rented -> 2 persons (tenant, owner)
  assert.equal(B.persons.length, 3);
  assert.deepEqual(B.persons.map(p => p.key), ['u0|owner', 'u1|tenant', 'u1|owner']);

  // u0 total charges = 50 (tenant) + 20 (owner) + 5 (extra) = 75
  // u0 total credits/payments = 2 (credit) + 30 + 10 + 3 = 45 -> balance = 30
  assert.equal(B.current['u0|owner'], 30);
  assert.equal(B.byMonth.m1.u0.tenant, undefined);
  assert.equal(B.byMonth.m1.u0.owner.issue, 70);
  assert.equal(B.byMonth.m1.u0.owner.paid, 43);
  assert.equal(B.byMonth.m1.u0.owner.balance, 30);

  // balanceAfterPayment for legacy 'tenant' payment p1 on owner-occupied u0: 70 + 5 - 2 - 30 = 43
  assert.equal(L.balanceAfterPayment(B, 'u0', 'tenant', 'p1'), 43);

  // u1 is rented -> tenant charged 50, paid 50 (bal 0); owner charged 20, paid 0 (bal 20)
  assert.equal(B.current['u1|tenant'], 0);
  assert.equal(B.current['u1|owner'], 20);
  console.log('OK ιδιοκατοίκηση (συγχώνευση) vs νοικιασμένο (χωριστά)');
}

// 3. cashboxSummary math + sync hasContent
{
  const db = {
    months: [
      { id: 'm1', title: 'Μάιος 2026', payments: [{ amount: 120.50 }, { amount: '79,50' }] }
    ],
    ledgerPayments: [{ amount: 50 }],
    cashbox: {
      openingBalance: 300,
      outflows: [
        { id: 'cb1', date: '2026-05-05', cat: 'ΔΕΗ / Ρεύμα', desc: 'ΔΕΗ', amount: 85.40 },
        { id: 'cb2', date: '2026-05-12', cat: 'Καθαρισμός', desc: 'Καθαρισμός', amount: 70 }
      ]
    }
  };
  const cb = L.cashboxSummary(db);
  assert.equal(cb.openingBalance, 300);
  assert.equal(cb.inflows, 250);
  assert.equal(cb.outflows, 155.40);
  assert.equal(cb.balance, 394.60);
  assert.equal(cb.count, 2);

  assert.equal(S.hasContent({ months: [], apartments: [], cashbox: { openingBalance: 0, outflows: [{ amount: 10 }] } }), true);
  assert.equal(S.hasContent({ months: [], apartments: [], cashbox: { openingBalance: 50, outflows: [] } }), true);
  assert.equal(S.hasContent({ months: [], apartments: [], cashbox: { openingBalance: 0, outflows: [] } }), false);
  console.log('OK ταμείο πολυκατοικίας + sync hasContent');
}

// 4. annualReport math (multi-year)
{
  const apts = [
    { id: 'u0', code: 'Α1', k: 600, e: 600, t: 600, p: 600, rented: false },
    { id: 'u1', code: 'Α2', k: 400, e: 400, t: 400, p: 400, rented: false }
  ];
  const db = {
    apartments: apts,
    months: [
      {
        id: 'm2025', title: 'Δεκέμβριος 2025',
        expenses: [{ desc: 'Καθαρισμός', amount: 100, cat: 'Κοινόχρηστα', payer: 'tenant' }],
        oil: 0,
        payments: [{ id: 'p25', unitId: 'u0', role: 'owner', amount: 60, date: '2025-12-20', receiptNo: 1 }]
      },
      {
        id: 'm2026a', title: 'Ιανουάριος 2026',
        expenses: [
          { desc: 'Καθαρισμός', amount: 100, cat: 'Κοινόχρηστα', payer: 'tenant' },
          { desc: 'Συντήρηση', amount: 50, cat: 'Ανελκυστήρας', payer: 'tenant' },
          { desc: 'Βάψιμο', amount: 200, cat: 'Κοινόχρηστα', payer: 'owner' }
        ],
        oilMode: 'stock', stock: { start: 500, bought: 0, price: 1.2, end: 400 },
        hours: { u0: 10, u1: 10 },
        payments: [{ id: 'p26', unitId: 'u0', role: 'owner', amount: 200, date: '2026-01-25', receiptNo: 2 }]
      }
    ],
    entries: [],
    ledgerPayments: [],
    cashbox: {
      openingBalance: 0,
      outflows: [
        { id: 'o1', date: '2025-12-15', cat: 'Καθαρισμός', amount: 100 },
        { id: 'o2', date: '2026-01-18', cat: 'ΔΕΗ / Ρεύμα', amount: 90 }
      ]
    }
  };
  assert.deepEqual(L.availableYears(db), [2026, 2025]);
  const r26 = L.annualReport(db, 2026);
  assert.equal(r26.expenses.monthCount, 1);
  assert.equal(r26.expenses.koin, 100);
  assert.equal(r26.expenses.elev, 50);
  assert.equal(r26.expenses.oil, 120); // 100L * 1.2
  assert.equal(r26.expenses.oilLiters, 100);
  assert.equal(r26.expenses.owner, 200);
  assert.equal(r26.expenses.total, 470);
  assert.equal(r26.cashflow.collected, 200);
  assert.equal(r26.cashflow.outflows, 90);
  assert.equal(r26.cashflow.net, 110);
  // u0 in 2026: 60% of 470 = 282, paid 200 -> current owed = 82 (2025 was paid in full)
  const u0 = r26.persons.find(p => p.unitId === 'u0');
  assert.equal(u0.charges, 282);
  assert.equal(u0.payments, 200);
  assert.equal(u0.owed, 82);
  // u1: 2025 owed 40 + 2026 charged 188 = current owed 228
  const u1 = r26.persons.find(p => p.unitId === 'u1');
  assert.equal(u1.charges, 188);
  assert.equal(u1.owed, 228);
  console.log('OK ετήσιος απολογισμός (πολυετής)');
}

console.log('Όλοι οι v2 έλεγχοι πέρασαν.');
