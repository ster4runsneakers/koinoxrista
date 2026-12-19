// Υπολογισμός κοινοχρήστων με θέρμανση. Ίδια λογική με το φύλλο Koinoxrista_thermansi.xlsx.
(function (root) {
  'use strict';

  var DEFAULT_APARTMENTS = [
    { code: 'Α1', k: 159.5, e: 145, t: 161, p: 43 },
    { code: 'Α2', k: 174,   e: 158, t: 168, p: 45 },
    { code: 'Β1', k: 159.5, e: 159, t: 163, p: 60 },
    { code: 'Β2', k: 173,   e: 174, t: 170, p: 63 },
    { code: 'Γ1', k: 159,   e: 174, t: 165, p: 45 },
    { code: 'Γ2', k: 172.5, e: 190, t: 172, p: 46 },
    { code: 'Ρ6', k: 2.5,   e: 0,   t: 0,   p: 0 }
  ];

  // Βάση χιλιοστών για κάθε δαπάνη. Ο υπόχρεος (payer) ορίζεται ξεχωριστά: 'tenant' ή 'owner'.
  var CATEGORIES = ['Κοινόχρηστα', 'Ανελκυστήρας'];

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v == null) return 0;
    var s = String(v).trim().replace(/\s/g, '').replace(/€/g, '');
    if (!s) return 0;
    // Ελληνική μορφή: 1.234,56 ή 573,95. Αν υπάρχει κόμμα, οι τελείες είναι χιλιάδες.
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    var n = parseFloat(s);
    return isFinite(n) ? n : 0;
  }

  // Στρογγυλοποίηση στα 2 δεκαδικά, όπως το ROUND του φύλλου (μισό προς τα πάνω),
  // με διόρθωση για σφάλματα δυαδικής αναπαράστασης (π.χ. 12.075 -> 12.08).
  function round2(x) {
    if (!isFinite(x)) return 0;
    var sign = x < 0 ? -1 : 1;
    var a = Math.abs(x) * 100;
    var r = Math.floor(a + 0.5);
    if (Math.abs(a + 0.5 - Math.round(a + 0.5)) < 1e-7 && Math.abs(a - Math.floor(a) - 0.5) < 1e-7) {
      r = Math.floor(a) + 1;
    }
    return sign * r / 100;
  }

  function sum(arr) { return arr.reduce(function (s, v) { return s + v; }, 0); }

  // Συμβατότητα προς τα πίσω: παλιές δαπάνες με cat === 'Ιδιοκτήτη' (χωρίς payer)
  // μετατρέπονται σε cat: 'Κοινόχρηστα', payer: 'owner'.
  function normalizeExpense(x) {
    x = x || {};
    var cat = x.cat;
    var payer = x.payer;
    if (cat === 'Ιδιοκτήτη') {
      cat = 'Κοινόχρηστα';
      if (!payer) payer = 'owner';
    }
    if (cat !== 'Ανελκυστήρας') cat = 'Κοινόχρηστα';
    payer = payer === 'owner' ? 'owner' : 'tenant';
    return { desc: x.desc || '', amount: num(x.amount), cat: cat, payer: payer };
  }

  // month: { expenses:[{desc, amount, cat, payer}], oil, hours:{code: value} }
  // apartments: [{code, k, e, t, p, rented?, name?, ownerName?}]
  function calculate(month, apartments) {
    apartments = apartments && apartments.length ? apartments : DEFAULT_APARTMENTS;
    var apts = apartments.map(function (a) {
      var dispName = a.rented ? (a.name || '') : (a.ownerName || a.name || '');
      return { id: a.id, code: a.code, name: dispName, rented: !!a.rented, k: num(a.k), e: num(a.e), t: num(a.t), p: num(a.p) };
    });
    var expenses = (month.expenses || []).map(normalizeExpense).filter(function (x) { return x.amount !== 0; });

    var oilInfo = oilValue(month);
    var oil = oilInfo.value;
    var hours = month.hours || {};

    var sumP = sum(apts.map(function (a) { return a.p; }));
    var fixedTotal = month.noFixedHeat ? 0 : round2(oil * (sumP / 1000));
    var hoursTotal = oil - fixedTotal;

    // Οι ώρες παλιών μηνών είναι αποθηκευμένες με τον κωδικό· οι νέες με σταθερό id.
    // Μονάδα που λείπει από παλιό μήνα = 0 ώρες.
    function hoursOf(a) {
      if (a.id != null && hours[a.id] != null && hours[a.id] !== '') return num(hours[a.id]);
      return num(hours[a.code]);
    }
    var units = apts.map(function (a) { return hoursOf(a) * a.t; });
    var sumUnits = sum(units);

    var rows = apts.map(function (a, i) {
      var koin = 0, elev = 0, owner = 0;
      expenses.forEach(function (x) {
        var mils = x.cat === 'Ανελκυστήρας' ? a.e : a.k;
        var share = round2(x.amount * mils / 1000);
        if (x.payer === 'owner') owner += share;
        else if (x.cat === 'Ανελκυστήρας') elev += share;
        else koin += share;
      });
      var heatHours = sumUnits === 0 ? 0 : round2(hoursTotal * units[i] / sumUnits);
      var heatFixed = sumP === 0 ? 0 : round2(fixedTotal * a.p / sumP);
      koin = round2(koin); elev = round2(elev); owner = round2(owner);
      var tenant = round2(koin + elev + heatHours + heatFixed);
      return {
        id: a.id,
        code: a.code,
        name: a.name,
        rented: a.rented,
        hours: hoursOf(a),
        units: units[i],
        koin: koin,
        elev: elev,
        heatHours: heatHours,
        heatFixed: heatFixed,
        tenant: tenant,
        owner: owner,
        total: round2(tenant + owner)
      };
    });

    var totals = {};
    ['koin', 'elev', 'heatHours', 'heatFixed', 'tenant', 'owner', 'total', 'hours', 'units'].forEach(function (key) {
      totals[key] = round2(sum(rows.map(function (r) { return r[key]; })));
    });

    return {
      rows: rows,
      totals: totals,
      oil: oil,
      oilInfo: oilInfo,
      fixedTotal: fixedTotal,
      hoursTotal: round2(hoursTotal),
      expensesTotal: round2(sum(expenses.map(function (x) { return x.amount; }))),
      hasHeating: oil !== 0,
      sumK: sum(apts.map(function (a) { return a.k; })),
      sumE: sum(apts.map(function (a) { return a.e; })),
      sumT: sum(apts.map(function (a) { return a.t; })),
      sumP: sumP
    };
  }

  // Αξία πετρελαίου μήνα.
  // oilMode 'direct': oil = ποσό €.
  // oilMode 'stock': απόθεμα αρχής + αγορά − απόθεμα τέλους = λίτρα που κάηκαν· αξία = λίτρα × τιμή λίτρου.
  function round4(n) { return Math.round((Number(n) || 0) * 10000 + 1e-9) / 10000; }

  // Πολλές τιμές: αρχικό απόθεμα (startPrice ή startLots) + αγορές (purchases).
  // method 'avg' = μέση τιμή δεξαμενής, 'fifo' = πρώτα τα παλιά, μετά τα καινούργια.
  // Παλιοί μήνες { start, bought, price, end } δίνουν ακριβώς το ίδιο αποτέλεσμα με πριν.
  function oilValue(month) {
    month = month || {};
    if (month.oilMode === 'stock') {
      var st = month.stock || {};
      var start = num(st.start), end = num(st.end), legacyPrice = num(st.price);
      var hasStartPrice = st.startPrice != null && String(st.startPrice).trim() !== '';
      var startPrice = hasStartPrice ? num(st.startPrice) : legacyPrice;
      var method = st.method === 'fifo' ? 'fifo' : 'avg';
      var purchases = [];
      if (Array.isArray(st.purchases)) {
        st.purchases.forEach(function (p) {
          p = p || {};
          purchases.push({ id: p.id, liters: num(p.liters), price: num(p.price) });
        });
      } else if (num(st.bought) > 0) {
        purchases.push({ id: 'legacy', liters: num(st.bought), price: legacyPrice });
      }
      var boughtLiters = 0, boughtValue = 0;
      purchases.forEach(function (p) { boughtLiters += p.liters; boughtValue += p.liters * p.price; });
      boughtLiters = Math.round(boughtLiters * 1000) / 1000;
      boughtValue = round2(boughtValue);
      var totalLiters = start + boughtLiters;
      var used = Math.round((totalLiters - end) * 1000) / 1000;

      var lots = [];
      if (start > 0) {
        var sl = Array.isArray(st.startLots) ? st.startLots.map(function (l) { return { liters: num(l && l.liters), price: num(l && l.price) }; }).filter(function (l) { return l.liters > 0; }) : null;
        var slSum = 0;
        if (sl) sl.forEach(function (l) { slSum += l.liters; });
        if (sl && sl.length && Math.abs(slSum - start) <= 0.01) lots = sl;
        else {
          // startValue (αξία που έμεινε τον προηγούμενο μήνα) κρατά τα λεπτά ακριβή χωρίς στρογγυλοποίηση τιμής.
          var sv = (st.startValue != null && String(st.startValue).trim() !== '') ? num(st.startValue) : null;
          if (sv != null && Math.abs(sv - start * startPrice) <= Math.max(0.05, start * 0.0001)) lots.push({ liters: start, price: sv / start });
          else lots.push({ liters: start, price: startPrice });
        }
      }
      purchases.forEach(function (p) { if (p.liters > 0) lots.push({ liters: p.liters, price: p.price }); });
      // Αξία δεξαμενής = αξία αρχικού αποθέματος + σύνολο αγορών (όπως πληρώθηκαν), ώστε
      // χρεωμένο + ό,τι έμεινε να συμφωνεί πάντα στο λεπτό με το αποθεματικό.
      var startLotsValue = 0, nStartLots = lots.length - purchases.filter(function (p) { return p.liters > 0; }).length;
      for (var li = 0; li < nStartLots; li++) startLotsValue += lots[li].liters * lots[li].price;
      var totalValue = round2(round2(startLotsValue) + boughtValue);
      var totalExact = 0;
      lots.forEach(function (l) { totalExact += l.liters * l.price; });
      var lastPrice = 0;
      lots.forEach(function (l) { if (l.price) lastPrice = l.price; });
      if (!lastPrice) lastPrice = startPrice || legacyPrice;

      var value, endValue, endPrice, avgPrice, breakdown = [], remainingLots = [];
      if (method === 'fifo') {
        var left = used > 0 ? used : 0, sumUsed = 0, sumRem = 0;
        lots.forEach(function (l) {
          var take = Math.min(l.liters, left);
          if (take > 0.0005) {
            breakdown.push({ liters: Math.round(take * 1000) / 1000, price: l.price, value: round2(take * l.price) });
            sumUsed += take * l.price;
            left -= take;
          } else take = 0;
          var rem = Math.round((l.liters - take) * 1000) / 1000;
          if (rem > 0.0005) { remainingLots.push({ liters: rem, price: l.price }); sumRem += rem * l.price; }
        });
        if (left > 0.0005) sumUsed += left * lastPrice; // κάηκαν περισσότερα από όσα υπήρχαν: τελευταία τιμή
        endValue = round2(sumRem);
        value = used > 0 ? round2(totalValue - endValue) : 0;
        if (used > 0 && left > 0.0005) value = round2(sumUsed);
        endPrice = end > 0 ? round4(endValue / end) : lastPrice;
        avgPrice = used > 0 ? round4(value / used) : endPrice;
      } else {
        avgPrice = totalLiters > 0 ? totalExact / totalLiters : lastPrice;
        value = used > 0 ? round2(used * avgPrice) : 0;
        endValue = (end > 0 && totalLiters > 0) ? round2(totalValue - value) : 0;
        endPrice = end > 0 ? round4(endValue / end) : round4(avgPrice);
        remainingLots = end > 0 ? [{ liters: end, price: endPrice }] : [];
        breakdown = used > 0 ? [{ liters: used, price: round4(avgPrice), value: value }] : [];
      }
      // Παλιό πεδίο price: η τιμή που χρεώνεται ανά λίτρο (για παλιούς μήνες ίδια με πριν).
      var isLegacy = !hasStartPrice && !Array.isArray(st.purchases) && !Array.isArray(st.startLots);
      var priceOut = isLegacy ? legacyPrice : round4(avgPrice);
      if (used < 0) value = round2(used * (legacyPrice || avgPrice)); // όπως πριν: αρνητικό = λάθος νούμερα
      // Β' δεξαμενή (προαιρετική): χωρίς hasTankB τίποτα δεν αλλάζει.
      var endValueA = endValue, endValueB = 0, endLitersB = 0, startB = 0, usedB = 0, usedValueB = 0, priceB = 0, ownPriceB = false;
      var hasTankB = !!st.hasTankB;
      if (hasTankB) {
        startB = num(st.startB); endLitersB = num(st.endB);
        ownPriceB = num(st.priceB) > 0;
        priceB = ownPriceB ? num(st.priceB) : (endPrice || startPrice || lastPrice);
        usedB = Math.round((startB - endLitersB) * 1000) / 1000;
        usedValueB = usedB !== 0 ? round2(usedB * priceB) : 0;
        endValueB = round2(endLitersB * priceB);
        value = round2(value + usedValueB);
        endValue = round2(endValueA + endValueB);
        used = Math.round((used + usedB) * 1000) / 1000;
      }
      return {
        hasTankB: hasTankB, endLitersA: end, endLitersB: endLitersB, endValueA: endValueA, endValueB: endValueB,
        startB: startB, usedB: usedB, usedValueB: usedValueB, priceB: round4(priceB), ownPriceB: ownPriceB,
        mode: 'stock', method: method, start: start, startPrice: startPrice, bought: boughtLiters, boughtValue: boughtValue,
        price: priceOut, end: end, liters: used, value: value, endValue: endValue, endPrice: endPrice,
        avgPrice: round4(avgPrice), breakdown: breakdown, remainingLots: remainingLots, purchases: purchases,
        totalValue: round2(totalValue)
      };
    }
    return { mode: 'direct', value: num(month.oil) };
  }

  function formatMoney(n, decimals) {
    decimals = decimals == null ? 2 : decimals;
    return Number(n || 0).toLocaleString('el-GR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }

  var api = {
    DEFAULT_APARTMENTS: DEFAULT_APARTMENTS,
    CATEGORIES: CATEGORIES,
    num: num,
    round2: round2,
    round4: round4,
    normalizeExpense: normalizeExpense,
    calculate: calculate,
    oilValue: oilValue,
    formatMoney: formatMoney
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.KoinCalc = api;
})(typeof self !== 'undefined' ? self : this);
