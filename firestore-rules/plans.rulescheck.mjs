// Checks the Phase 3 rules (trial start time, plan fields admin-only, payment log) in firestore.rules.PROPOSED against the Firebase emulator.
// Run from this folder:  firebase emulators:exec --only firestore --project demo-kisanbazaar "node plans.rulescheck.mjs"
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire('C:/Users/Test/.gemini/antigravity/scratch/smart-clinic-suite/scripts/rules-tests/x.js');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');

const rules = fs.readFileSync(new URL('./firestore.rules.PROPOSED', import.meta.url), 'utf8');
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085').split(':');
const env = await initializeTestEnvironment({ projectId: 'demo-kisanbazaar', firestore: { rules, host, port: Number(port) } });

const ADMIN = '+919987917394';
const mk = (uid, n) => ({ uid, phone: '+9190000' + String(10000 + n) });
const ctxOf = (u) => env.authenticatedContext(u.uid, { phone_number: u.phone }).firestore();
const anon = () => env.unauthenticatedContext().firestore();
const admin = () => env.authenticatedContext('adminUid', { phone_number: ADMIN }).firestore();
const seed = async (fn) => env.withSecurityRulesDisabled(async (ctx) => fn(ctx.firestore()));
let n = 0; const fresh = () => { n++; return mk('s' + n, n); };

let pass = 0, fail = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log('  ok   ' + name); } catch (e) { fail++; console.log('  FAIL ' + name + ' -> ' + String(e.message).slice(0, 160)); } };

const DAY = 86400000, MIN = 60000;
const accts = (db) => db.collection('livestockAccounts');
const base = (u, over = {}) => ({ uid: u.uid, businessName: 'Farm', ownerType: 'farm', createdAt: Date.now(), ...over });

await seed(async (db) => { await db.collection('livestockConfig').doc('main').set({ enabled: true }); });

console.log('the trial start time (createdAt) when a seller creates an account');
await t('now is accepted', () => { const u = fresh(); return assertSucceeds(accts(ctxOf(u)).doc(u.uid).set(base(u))); });
await t('4 minutes ago is accepted (a slow phone clock)', () => { const u = fresh(); return assertSucceeds(accts(ctxOf(u)).doc(u.uid).set(base(u, { createdAt: Date.now() - 4 * MIN }))); });
await t('30 seconds ahead is accepted', () => { const u = fresh(); return assertSucceeds(accts(ctxOf(u)).doc(u.uid).set(base(u, { createdAt: Date.now() + 30000 }))); });
await t('a day ago is refused (cannot end the trial early)', () => { const u = fresh(); return assertFails(accts(ctxOf(u)).doc(u.uid).set(base(u, { createdAt: Date.now() - DAY }))); });
await t('10 minutes ago is refused', () => { const u = fresh(); return assertFails(accts(ctxOf(u)).doc(u.uid).set(base(u, { createdAt: Date.now() - 10 * MIN }))); });
await t('a day ahead is refused (cannot stretch the trial)', () => { const u = fresh(); return assertFails(accts(ctxOf(u)).doc(u.uid).set(base(u, { createdAt: Date.now() + DAY }))); });
await t('2 minutes ahead is refused', () => { const u = fresh(); return assertFails(accts(ctxOf(u)).doc(u.uid).set(base(u, { createdAt: Date.now() + 2 * MIN }))); });
await t('createdAt 1 (an old fixed value) is refused', () => { const u = fresh(); return assertFails(accts(ctxOf(u)).doc(u.uid).set(base(u, { createdAt: 1 }))); });
await t('no createdAt is refused', () => { const u = fresh(); const d = base(u); delete d.createdAt; return assertFails(accts(ctxOf(u)).doc(u.uid).set(d)); });
await t('createdAt as text is refused', () => { const u = fresh(); return assertFails(accts(ctxOf(u)).doc(u.uid).set(base(u, { createdAt: 'today' }))); });
await t('createdAt as text of a number is refused', () => { const u = fresh(); return assertFails(accts(ctxOf(u)).doc(u.uid).set(base(u, { createdAt: String(Date.now()) }))); });
await t('the admin can create an account with any createdAt (for a farmer posted by the admin)', () => { const u = fresh(); return assertSucceeds(accts(admin()).doc(u.uid).set(base(u, { createdAt: 5 }))); });

console.log('a seller cannot set plan fields, on create or later');
for (const [k, v] of [['plan', 'pro'], ['paidUntil', Date.now() + 30 * DAY], ['trialEndsAt', Date.now() + 90 * DAY], ['paused', false], ['verified', true], ['autoApprove', true]]) {
  await t(`create with ${k} is refused`, () => { const u = fresh(); return assertFails(accts(ctxOf(u)).doc(u.uid).set(base(u, { [k]: v }))); });
}
const mine = fresh();
await t('own account created fine first', () => assertSucceeds(accts(ctxOf(mine)).doc(mine.uid).set(base(mine))));
for (const [k, v] of [['plan', 'pro'], ['paidUntil', Date.now() + 30 * DAY], ['trialEndsAt', Date.now() + 90 * DAY], ['paused', false], ['createdAt', Date.now() + DAY], ['verified', true]]) {
  await t(`update ${k} is refused`, () => assertFails(accts(ctxOf(mine)).doc(mine.uid).update({ [k]: v })));
}
await t('update businessName is still allowed', () => assertSucceeds(accts(ctxOf(mine)).doc(mine.uid).update({ businessName: 'New name' })));
await t('update businessName together with plan is refused', () => assertFails(accts(ctxOf(mine)).doc(mine.uid).update({ businessName: 'X', plan: 'pro' })));
await t('a seller cannot delete the account', () => assertFails(accts(ctxOf(mine)).doc(mine.uid).delete()));
await t('another seller cannot read it, the owner can', async () => { const o = fresh(); await assertFails(accts(ctxOf(o)).doc(mine.uid).get()); await assertSucceeds(accts(ctxOf(mine)).doc(mine.uid).get()); });
await t('logged-out cannot read or write accounts', async () => { await assertFails(accts(anon()).doc(mine.uid).get()); await assertFails(accts(anon()).doc('zz').set(base({ uid: 'zz' }))); });

console.log('the admin sets the plan, paid-until, trial end and paused');
await t('admin grants a plan with paidUntil', () => assertSucceeds(accts(admin()).doc(mine.uid).update({ plan: 'business', paidUntil: Date.now() + 30 * DAY })));
await t('admin extends the trial', () => assertSucceeds(accts(admin()).doc(mine.uid).update({ trialEndsAt: Date.now() + 20 * DAY })));
await t('admin pauses and unpauses', async () => { await assertSucceeds(accts(admin()).doc(mine.uid).update({ paused: true })); await assertSucceeds(accts(admin()).doc(mine.uid).update({ paused: false })); });
await t('the owner still reads the plan the admin set', async () => { const s = await accts(ctxOf(mine)).doc(mine.uid).get(); if (s.data().plan !== 'business') throw new Error('plan not visible'); });

console.log('the payment log is admin-only');
const pay = (over = {}) => ({ uid: mine.uid, plan: 'business', months: 1, amount: 999, upiRef: 'UPI123', paidUntil: Date.now() + 30 * DAY, at: Date.now(), ...over });
const pays = (db) => db.collection('livestockPayments');
await t('admin creates a payment record', () => assertSucceeds(pays(admin()).doc('p1').set(pay())));
await t('admin reads and updates and deletes it', async () => { await assertSucceeds(pays(admin()).doc('p1').get()); await assertSucceeds(pays(admin()).doc('p1').update({ amount: 1000 })); await assertSucceeds(pays(admin()).doc('p1').delete()); });
await t('admin lists the payments', () => assertSucceeds(pays(admin()).get()));
await seed(async (db) => { await pays(db).doc('p2').set(pay()); });
await t('the seller cannot read their own payment record', () => assertFails(pays(ctxOf(mine)).doc('p2').get()));
await t('the seller cannot create a payment record', () => assertFails(pays(ctxOf(mine)).doc('p3').set(pay())));
await t('the seller cannot list the payments', () => assertFails(pays(ctxOf(mine)).get()));
await t('another user cannot read or write', async () => { const o = fresh(); await assertFails(pays(ctxOf(o)).doc('p2').get()); await assertFails(pays(ctxOf(o)).doc('p4').set(pay({ uid: o.uid }))); });
await t('logged-out cannot read or write', async () => { await assertFails(pays(anon()).doc('p2').get()); await assertFails(pays(anon()).doc('p5').set(pay())); });

console.log('everything else is still closed');
await t('an unknown collection is still refused', () => assertFails(admin().collection('livestockPlansX').doc('a').set({ a: 1 })));

console.log(`\n${pass} passed, ${fail} failed`);
await env.cleanup();
process.exit(fail ? 1 : 0);
