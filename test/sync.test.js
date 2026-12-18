// Δοκιμές της λογικής συγχρονισμού με φανταστικά στοιχεία.
const assert = require('assert');
const L = require('../sync.js');
const C = require('../calc.js');
const defs = C.DEFAULT_APARTMENTS;

const empty = () => ({ version: 1, buildingName: '', managerName: '', apartments: defs.map((a, i) => Object.assign({ id: 'u-' + i, name: '', ownerName: '' }, a)), months: [], entries: [], ledgerPayments: [] });
const withMonths = (title) => { const d = empty(); d.months = [{ id: 'm1', title: title || 'Ιανουάριος 2026', expenses: [], hours: {} }]; return d; };
const cloud = (data, dev) => ({ json: JSON.stringify(data), updatedAt: Date.now(), lastDeviceId: dev || 'other' });

let n = 0;
function t(name, fn) { fn(); n++; console.log('ok', name); }

t('hasContent: empty device', () => {
  assert.equal(L.hasContent(empty(), defs), false);
  assert.equal(L.hasContent(withMonths(), defs), true);
  const named = empty(); named.apartments[0].name = 'Δοκιμή';
  assert.equal(L.hasContent(named, defs), true);
  const changed = empty(); changed.apartments[0].k = 160;
  assert.equal(L.hasContent(changed, defs), true);
});

t('empty cloud + local data -> upload', () => {
  assert.equal(L.decideInitial(withMonths(), null, defs), 'upload');
  assert.equal(L.decideInitial(withMonths(), cloud(empty()), defs), 'upload');
});

t('cloud data + empty local -> download', () => {
  assert.equal(L.decideInitial(empty(), cloud(withMonths()), defs), 'download');
});

t('nothing anywhere -> none', () => {
  assert.equal(L.decideInitial(empty(), null, defs), 'none');
  assert.equal(L.decideInitial(empty(), cloud(empty()), defs), 'none');
});

t('both non-empty & different -> conflict prompt', () => {
  assert.equal(L.decideInitial(withMonths('Ιανουάριος 2026'), cloud(withMonths('Φεβρουάριος 2026')), defs), 'conflict');
});

t('both non-empty & identical -> same (updatedAt ignored)', () => {
  const a = withMonths(), b = withMonths(); b.updatedAt = 123;
  assert.equal(L.decideInitial(a, cloud(b), defs), 'same');
});

t('same device echo -> ignore', () => {
  const local = withMonths('Μάρτιος 2026');
  const meta = { lastSyncedFp: L.fingerprint(withMonths('Ιανουάριος 2026')), pending: true };
  assert.equal(L.decideRemote(local, cloud(withMonths('Ιανουάριος 2026'), 'me'), meta, 'me', defs), 'ignore');
});

t('other device change, local unchanged -> apply', () => {
  const base = withMonths('Ιανουάριος 2026');
  const meta = { lastSyncedFp: L.fingerprint(base), pending: false };
  assert.equal(L.decideRemote(base, cloud(withMonths('Φεβρουάριος 2026'), 'phone'), meta, 'pc', defs), 'apply');
});

t('other device change while local has unsynced edits -> conflict', () => {
  const base = withMonths('Ιανουάριος 2026');
  const meta = { lastSyncedFp: L.fingerprint(base), pending: true };
  assert.equal(L.decideRemote(withMonths('Μάρτιος 2026'), cloud(withMonths('Φεβρουάριος 2026'), 'phone'), meta, 'pc', defs), 'conflict');
});

t('remote empty cloud never overwrites local data', () => {
  const base = withMonths();
  const meta = { lastSyncedFp: L.fingerprint(base), pending: false };
  assert.equal(L.decideRemote(base, cloud(empty(), 'phone'), meta, 'pc', defs), 'push');
  assert.equal(L.decideRemote(base, null, meta, 'pc', defs), 'push');
});

t('wrong email or unverified -> reject', () => {
  assert.equal(L.isAllowedUser({ email: 'someone@example.com', emailVerified: true }), false);
  assert.equal(L.isAllowedUser({ email: 'oikoslabs.apps@gmail.com', emailVerified: false }), false);
  assert.equal(L.isAllowedUser(null), false);
  assert.equal(L.isAllowedUser({ email: 'OikosLabs.Apps@gmail.com', emailVerified: true }), true);
});

console.log(n + ' sync tests passed');
