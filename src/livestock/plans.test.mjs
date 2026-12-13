import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeConfig } from './config.js';
import { DAY_MS, trialEndsAt, resolveAccess, countActive, canPostMore, photoLimit, revealLimitFor, reminderLevel, extendTrial, paidUntilAfter } from './plans.js';

const cfg = mergeConfig({});
const NOW = Date.UTC(2026, 10, 30, 10, 0, 0);
const acct = (over = {}) => ({ uid: 'u1', businessName: 'F', ownerType: 'farm', createdAt: NOW - 3 * DAY_MS, ...over });

test('defaults: 14 day trial on the Business plan, Free plan of 2 listings, 20 reveals a day', () => {
  assert.equal(cfg.trialDays, 14); assert.equal(cfg.trialPlan, 'business');
  assert.equal(cfg.plans.free.maxActiveListings, 2); assert.equal(cfg.plans.free.revealsPerDay, 20);
  assert.deepEqual(Object.keys(cfg.plans), ['free', 'business', 'pro']);
});
test('a saved plan with only a price keeps every other default; a new plan id is kept; junk is ignored', () => {
  const c = mergeConfig({ plans: { business: { priceMonthly: 999 }, gold: { name: 'Gold', maxActiveListings: 9 }, free: 'x', bad: 5 } });
  assert.equal(c.plans.business.priceMonthly, 999); assert.equal(c.plans.business.maxActiveListings, 50); assert.equal(c.plans.business.verifiedBadge, true);
  assert.equal(c.plans.gold.maxActiveListings, 9); assert.equal(c.plans.free.maxActiveListings, 2); assert.equal(c.plans.bad, undefined);
  assert.deepEqual(mergeConfig({ plans: 'nope' }).plans.free, cfg.plans.free);
});

test('no account yet: the first listing will start the trial, so the trial plan limits apply', () => {
  const a = resolveAccess(null, cfg, NOW);
  assert.equal(a.state, 'new'); assert.equal(a.planId, 'business'); assert.equal(a.trialDaysLeft, 14); assert.equal(a.canPost, true);
});
test('inside the trial: trial plan, days left counted up, trial end = created + 14 days', () => {
  const a = resolveAccess(acct(), cfg, NOW);
  assert.equal(a.state, 'trial'); assert.equal(a.planId, 'business'); assert.equal(a.trialDaysLeft, 11);
  assert.equal(a.trialEndsAt, NOW + 11 * DAY_MS);
});
test('after the trial: Free plan, state trial_ended, still allowed to post within the free limit', () => {
  const a = resolveAccess(acct({ createdAt: NOW - 20 * DAY_MS }), cfg, NOW);
  assert.equal(a.state, 'trial_ended'); assert.equal(a.planId, 'free'); assert.equal(a.plan.maxActiveListings, 2); assert.equal(a.canPost, true);
});
test('trial exactly at its end is over; one second before is still on', () => {
  const end = trialEndsAt(acct(), cfg);
  assert.equal(resolveAccess(acct(), cfg, end).state, 'trial_ended');
  assert.equal(resolveAccess(acct(), cfg, end - 1000).state, 'trial');
});
test('the admin can set the trial end himself (extend): it overrides the computed one', () => {
  const a = resolveAccess(acct({ createdAt: NOW - 20 * DAY_MS, trialEndsAt: NOW + 5 * DAY_MS }), cfg, NOW);
  assert.equal(a.state, 'trial'); assert.equal(a.trialDaysLeft, 5);
});
test('paid plan: its limits until paidUntil, then Free', () => {
  const p = acct({ createdAt: NOW - 90 * DAY_MS, plan: 'pro', paidUntil: NOW + 10 * DAY_MS });
  const a = resolveAccess(p, cfg, NOW);
  assert.equal(a.state, 'paid'); assert.equal(a.planId, 'pro'); assert.equal(a.paidDaysLeft, 10);
  const b = resolveAccess(p, cfg, NOW + 11 * DAY_MS);
  assert.equal(b.state, 'paid_ended'); assert.equal(b.planId, 'free');
});
test('a plan id that does not exist, or no paidUntil, is not a paid plan', () => {
  assert.equal(resolveAccess(acct({ plan: 'gold', paidUntil: NOW + DAY_MS }), cfg, NOW).state, 'trial');
  assert.equal(resolveAccess(acct({ plan: 'pro' }), cfg, NOW).state, 'trial');
  assert.equal(resolveAccess(acct({ createdAt: NOW - 30 * DAY_MS, plan: 'free', paidUntil: NOW + DAY_MS }), cfg, NOW).state, 'trial_ended');
});
test('paused by the admin: free limits and no new listings, whatever else is set', () => {
  const a = resolveAccess(acct({ paused: true, plan: 'pro', paidUntil: NOW + 10 * DAY_MS }), cfg, NOW);
  assert.equal(a.state, 'paused'); assert.equal(a.canPost, false); assert.equal(a.planId, 'free');
  assert.deepEqual(canPostMore(0, a), { ok: false, reason: 'paused', limit: 0 });
});
test('when the trial plan setting names a missing plan, the free plan is used instead', () => {
  const c = mergeConfig({ trialPlan: 'nope' });
  assert.equal(resolveAccess(acct(), c, NOW).planId, 'free');
  assert.equal(resolveAccess(null, c, NOW).planId, 'free');
});
test('junk account values do not crash (string dates, nulls)', () => {
  assert.equal(resolveAccess({ createdAt: 'x' }, cfg, NOW).state, 'trial_ended');
  assert.equal(resolveAccess({}, cfg, NOW).state, 'trial_ended');
  assert.equal(trialEndsAt({}, cfg), null);
});

test('counting active listings: pending and live count; sold, rejected, expired do not', () => {
  const L = (status, d) => ({ status, expiresAt: NOW + d * DAY_MS });
  assert.equal(countActive([L('approved', 5), L('pending', 5), L('sold', 5), L('rejected', 5), L('approved', -1), L('expired', 5)], NOW), 2);
  assert.equal(countActive(null, NOW), 0);
});
test('listing limit: the Free plan allows 2, the third is refused with the limit', () => {
  const free = resolveAccess(acct({ createdAt: NOW - 20 * DAY_MS }), cfg, NOW);
  assert.deepEqual(canPostMore(1, free), { ok: true, limit: 2 });
  assert.deepEqual(canPostMore(2, free), { ok: false, reason: 'limit', limit: 2 });
  assert.equal(canPostMore(49, resolveAccess(acct(), cfg, NOW)).ok, true);
  assert.equal(canPostMore(50, resolveAccess(acct(), cfg, NOW)).ok, false);
});
test('photo and reveal limits come from the plan, else the global setting, with safe bounds', () => {
  const trial = resolveAccess(acct(), cfg, NOW);
  assert.equal(photoLimit(trial, cfg), 6); assert.equal(revealLimitFor(trial, cfg), 100);
  const free = resolveAccess(acct({ createdAt: NOW - 20 * DAY_MS }), cfg, NOW);
  assert.equal(photoLimit(free, cfg), 4); assert.equal(revealLimitFor(free, cfg), 20);
  const c = mergeConfig({ plans: { free: { maxPhotos: 99, revealsPerDay: 0 } }, revealLimitPerDay: 20 });
  const f2 = resolveAccess(acct({ createdAt: NOW - 20 * DAY_MS }), c, NOW);
  assert.equal(photoLimit(f2, c), 6); assert.equal(revealLimitFor(f2, c), 20);
  const noPlanNumbers = { plan: {} };
  assert.equal(photoLimit(noPlanNumbers, { maxPhotos: 3 }), 3); assert.equal(revealLimitFor(noPlanNumbers, { revealLimitPerDay: 7 }), 7);
});
test('reminders: quiet until 7 days left, then soon, last days, ended', () => {
  const at = (days) => resolveAccess(acct({ createdAt: NOW - (14 - days) * DAY_MS - 1000 }), cfg, NOW);
  assert.equal(reminderLevel(at(10)), null); assert.equal(reminderLevel(at(7)), 'soon'); assert.equal(reminderLevel(at(3)), 'soon');
  assert.equal(reminderLevel(at(2)), 'last_days'); assert.equal(reminderLevel(at(1)), 'last_days');
  assert.equal(reminderLevel(resolveAccess(acct({ createdAt: NOW - 30 * DAY_MS }), cfg, NOW)), 'ended');
  assert.equal(reminderLevel(resolveAccess(null, cfg, NOW)), null);
  assert.equal(reminderLevel(resolveAccess(acct({ plan: 'pro', paidUntil: NOW + 5 * DAY_MS }), cfg, NOW)), 'soon');
});
test('admin extend: adds days to the later of now and the current end; mark paid adds months from the later of now and the current paid-until', () => {
  const a = acct();
  assert.equal(extendTrial(a, cfg, NOW, 7), NOW + 11 * DAY_MS + 7 * DAY_MS);
  assert.equal(extendTrial(acct({ createdAt: NOW - 40 * DAY_MS }), cfg, NOW, 7), NOW + 7 * DAY_MS);
  assert.equal(extendTrial(a, cfg, NOW, -5), NOW + 11 * DAY_MS);
  assert.equal(paidUntilAfter(null, NOW, 1), NOW + 30 * DAY_MS);
  assert.equal(paidUntilAfter({ paidUntil: NOW + 10 * DAY_MS }, NOW, 2), NOW + 70 * DAY_MS);
  assert.equal(paidUntilAfter({ paidUntil: NOW - 10 * DAY_MS }, NOW, 1), NOW + 30 * DAY_MS);
});

import { isActive, planSummary, upgradeUrl } from './plans.js';

test('isActive: pending and live count while not expired; others do not', () => {
  const L = (status, d) => ({ status, expiresAt: NOW + d * DAY_MS });
  assert.equal(isActive(L('approved', 1), NOW), true); assert.equal(isActive(L('pending', 1), NOW), true);
  assert.equal(isActive(L('approved', -1), NOW), false); assert.equal(isActive(L('rejected', 1), NOW), false);
  assert.equal(isActive(L('sold', 1), NOW), false); assert.equal(isActive(null, NOW), false);
});
test('banner summary for each state', () => {
  const s = (a, used = 1, c = cfg) => planSummary(resolveAccess(a, c, NOW), used, c);
  assert.deepEqual(s(null, 0), { kind: 'new', n: 14, max: 50, used: 0, plan: 'Business', remind: null });
  assert.deepEqual(s(acct()), { kind: 'trial', n: 11, max: 50, used: 1, plan: 'Business', remind: null });
  const near = s(acct({ createdAt: NOW - 12 * DAY_MS - 1000 }));
  assert.equal(near.kind, 'trial'); assert.equal(near.n, 2); assert.equal(near.remind, 'last_days');
  assert.deepEqual(s(acct({ createdAt: NOW - 20 * DAY_MS }), 2), { kind: 'free_after_trial', n: 0, max: 2, used: 2, plan: 'Free', remind: 'ended' });
  assert.deepEqual(s(acct({ createdAt: NOW - 90 * DAY_MS, plan: 'pro', paidUntil: NOW + 20 * DAY_MS })), { kind: 'paid', n: 20, max: 200, used: 1, plan: 'Pro', remind: null });
  assert.equal(s(acct({ createdAt: NOW - 90 * DAY_MS, plan: 'pro', paidUntil: NOW - DAY_MS })).kind, 'free_after_paid');
  const paused = s(acct({ paused: true }));
  assert.equal(paused.kind, 'paused'); assert.equal(paused.remind, null);
});
test('upgrade link: from the admin number, digits only, empty when not set or not a number', () => {
  assert.equal(upgradeUrl(cfg), '');
  assert.equal(upgradeUrl({ upgradeWhatsapp: '+91 98765-43210' }).startsWith('https://wa.me/919876543210?text='), true);
  assert.equal(upgradeUrl({ upgradeWhatsapp: '123' }), '');
  assert.equal(upgradeUrl(null), '');
});

import { sanitizePlans, sanitizePlanSettings, validatePayment, buildPayment, accountRow } from './plans.js';

test('sanitizePlans keeps numbers inside safe ranges and falls back to the current value for junk', () => {
  const out = sanitizePlans({ free: { name: '  Free  ', priceMonthly: '-5', maxActiveListings: '3.6', maxPhotos: '99', revealsPerDay: '0', featured: true },
                              business: { priceMonthly: 'abc', maxActiveListings: '', verifiedBadge: false }, ghost: { name: 'x' } }, cfg.plans);
  assert.deepEqual(Object.keys(out), ['free', 'business', 'pro']);
  assert.equal(out.free.name, 'Free'); assert.equal(out.free.priceMonthly, 0); assert.equal(out.free.maxActiveListings, 4);
  assert.equal(out.free.maxPhotos, 6); assert.equal(out.free.revealsPerDay, 1); assert.equal(out.free.featured, true);
  assert.equal(out.business.priceMonthly, 0); assert.equal(out.business.maxActiveListings, 50); assert.equal(out.business.verifiedBadge, false);
  assert.deepEqual(out.pro, { ...cfg.plans.pro });
  assert.equal(sanitizePlans({ free: { name: '' } }, cfg.plans).free.name, 'Free');
  assert.equal(sanitizePlans({ free: { priceMonthly: 99999999999 } }, cfg.plans).free.priceMonthly, 10000000);
});
test('sanitizePlanSettings: trial days 1 to 90, trial plan must exist, WhatsApp number digits only', () => {
  assert.deepEqual(sanitizePlanSettings({ trialDays: '30', trialPlan: 'pro', upgradeWhatsapp: '+91 98765-43210' }, cfg.plans), { trialDays: 30, trialPlan: 'pro', upgradeWhatsapp: '919876543210', freeLaunch: false });
  assert.equal(sanitizePlanSettings({ freeLaunch: true }, cfg.plans).freeLaunch, true);
  assert.equal(sanitizePlanSettings({ freeLaunch: false }, cfg.plans).freeLaunch, false);
  assert.equal(sanitizePlanSettings({}, cfg.plans).freeLaunch, false);
  assert.deepEqual(sanitizePlanSettings({ trialDays: '0', trialPlan: 'nope', upgradeWhatsapp: '123' }, cfg.plans), { trialDays: 1, trialPlan: 'business', upgradeWhatsapp: '', freeLaunch: false });
  assert.equal(sanitizePlanSettings({ trialDays: 500 }, cfg.plans).trialDays, 90);
  assert.equal(sanitizePlanSettings({ trialDays: 'x' }, cfg.plans).trialDays, 14);
  assert.equal(sanitizePlanSettings(null, cfg.plans).trialPlan, 'business');
});
test('validatePayment: needs a paid plan, 1 to 24 whole months, an amount (0 allowed), short reference and note', () => {
  const ok = { plan: 'business', months: '3', amount: '2997', upiRef: 'UPI123', note: '' };
  assert.deepEqual(validatePayment(ok, cfg), {});
  assert.deepEqual(validatePayment({ ...ok, amount: '0' }, cfg), {});
  assert.ok(validatePayment({ ...ok, plan: 'free' }, cfg).plan); assert.ok(validatePayment({ ...ok, plan: 'gold' }, cfg).plan); assert.ok(validatePayment({ ...ok, plan: '' }, cfg).plan);
  for (const m of ['0', '25', '1.5', '', 'x']) assert.ok(validatePayment({ ...ok, months: m }, cfg).months, m);
  for (const a of ['', '-1', 'x', '10000001']) assert.ok(validatePayment({ ...ok, amount: a }, cfg).amount, a);
  assert.ok(validatePayment({ ...ok, upiRef: 'x'.repeat(41) }, cfg).upiRef); assert.ok(validatePayment({ ...ok, note: 'x'.repeat(201) }, cfg).note);
});
test('buildPayment: the log record and the account patch; paying early adds on to the current end', () => {
  const a = acct({ createdAt: NOW - 90 * DAY_MS, plan: 'business', paidUntil: NOW + 10 * DAY_MS });
  const { record, accountPatch } = buildPayment({ uid: 'u1', businessName: 'F', account: a, plan: 'pro', months: 2, amount: 1998, upiRef: ' ref1 ', note: 'n', adminUid: 'adm', nowMs: NOW });
  assert.equal(record.paidUntil, NOW + 10 * DAY_MS + 60 * DAY_MS); assert.equal(record.upiRef, 'ref1'); assert.equal(record.byAdmin, 'adm'); assert.equal(record.at, NOW);
  assert.deepEqual(accountPatch, { plan: 'pro', paidUntil: record.paidUntil });
  assert.equal(buildPayment({ uid: 'u', account: acct(), plan: 'business', months: 1, amount: 0, nowMs: NOW }).record.paidUntil, NOW + 30 * DAY_MS);
});
test('accountRow: plain words for each state, over-limit and ending-soon flags', () => {
  const row = (a, used) => accountRow(a, cfg, NOW, used);
  assert.match(row(acct(), 0).label, /^Trial - 11 days left/); assert.equal(row(acct(), 0).endingSoon, false);
  assert.equal(row(acct({ createdAt: NOW - 12 * DAY_MS - 1000 }), 0).endingSoon, true);
  assert.match(row(acct({ createdAt: NOW - 20 * DAY_MS }), 3).label, /^Trial ended .* - now Free$/);
  assert.equal(row(acct({ createdAt: NOW - 20 * DAY_MS }), 3).overLimit, true); assert.equal(row(acct({ createdAt: NOW - 20 * DAY_MS }), 2).overLimit, false);
  assert.match(row(acct({ createdAt: NOW - 90 * DAY_MS, plan: 'pro', paidUntil: NOW + 20 * DAY_MS }), 1).label, /^Pro - paid until .* \(20 days\)$/);
  assert.match(row(acct({ createdAt: NOW - 90 * DAY_MS, plan: 'pro', paidUntil: NOW - DAY_MS }), 1).label, /^Paid plan ended .* now Free$/);
  assert.equal(row(acct({ paused: true }), 0).label, 'Paused'); assert.equal(row(null, 0).label, 'No account yet');
  assert.match(row(acct({ createdAt: NOW - 90 * DAY_MS, plan: 'pro', paidUntil: NOW + DAY_MS }), 1).label, /\(1 day\)$/);
});
test('freeLaunch: off by default, and a saved true is kept by mergeConfig', () => {
  assert.equal(mergeConfig({}).freeLaunch, false);
  assert.equal(mergeConfig({ freeLaunch: true }).freeLaunch, true);
});
