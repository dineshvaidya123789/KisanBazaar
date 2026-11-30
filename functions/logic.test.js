'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseLimit, istDayKey, isPublicListing, validListingId, DEFAULT_LIMIT } = require('./logic');

test('limit: whole numbers 1 to 500 are used, everything else falls back to 20', () => {
  assert.equal(parseLimit(5), 5); assert.equal(parseLimit('7'), 7); assert.equal(parseLimit(500), 500); assert.equal(parseLimit(1), 1);
  for (const bad of [0, -3, 501, 2.5, 'abc', null, undefined, NaN, Infinity, '']) assert.equal(parseLimit(bad), DEFAULT_LIMIT, String(bad));
});
test('day key follows the Indian calendar day (UTC+5:30)', () => {
  assert.equal(istDayKey(Date.UTC(2026, 10, 24, 0, 0, 0)), '20261124');      // 05:30 IST on the 24th
  assert.equal(istDayKey(Date.UTC(2026, 10, 24, 18, 29, 59)), '20261124');   // 23:59:59 IST on the 24th
  assert.equal(istDayKey(Date.UTC(2026, 10, 24, 18, 30, 0)), '20261125');    // midnight IST: new day
  assert.equal(istDayKey(Date.UTC(2026, 11, 31, 19, 0, 0)), '20270101');     // year end
});
test('only approved, unexpired listings are public', () => {
  const now = 1000;
  assert.equal(isPublicListing({ status: 'approved', expiresAt: 2000 }, now), true);
  assert.equal(isPublicListing({ status: 'approved', expiresAt: 1000 }, now), false);
  assert.equal(isPublicListing({ status: 'approved', expiresAt: 999 }, now), false);
  for (const s of ['pending', 'rejected', 'sold']) assert.equal(isPublicListing({ status: s, expiresAt: 2000 }, now), false, s);
  assert.equal(isPublicListing(null, now), false); assert.equal(isPublicListing({ status: 'approved' }, now), false);
});
test('listing ids: auto-id characters only, never a path', () => {
  assert.equal(validListingId('6Y2LSD5wczxFtrU45cn7'), true); assert.equal(validListingId('L01'), true);
  for (const bad of ['', 'a/b', '../x', 'a b', 'x'.repeat(101), 5, null, undefined, {}, 'a.b', 'livestockContacts/x']) assert.equal(validListingId(bad), false, String(bad));
});

const { buyerRevealLimit } = require('./logic');
const NOW = Date.UTC(2026, 10, 30, 10, 0, 0);
const DAY = 86400000;
const cfg = { revealLimitPerDay: 20, trialDays: 14, trialPlan: 'business', plans: { free: { revealsPerDay: 2 }, business: { revealsPerDay: 5 }, pro: { revealsPerDay: 7 } } };
const acct = (o = {}) => ({ uid: 'u', createdAt: NOW - 3 * DAY, ...o });

test('buyer limit: no plans in the settings keeps today\'s general setting for everyone', () => {
  assert.equal(buyerRevealLimit(null, { revealLimitPerDay: 12 }, NOW), 12);
  assert.equal(buyerRevealLimit(acct(), { revealLimitPerDay: 12 }, NOW), 12);
  assert.equal(buyerRevealLimit(null, {}, NOW), 20); assert.equal(buyerRevealLimit(null, null, NOW), 20);
  assert.equal(buyerRevealLimit(acct(), { revealLimitPerDay: 'abc', plans: 'nope' }, NOW), 20);
});
test('buyer limit: no livestock account means the Free plan (only sellers start a trial)', () => {
  assert.equal(buyerRevealLimit(null, cfg, NOW), 2);
});
test('buyer limit: trial plan during the trial, Free after it, the admin end date overrides', () => {
  assert.equal(buyerRevealLimit(acct(), cfg, NOW), 5);
  assert.equal(buyerRevealLimit(acct({ createdAt: NOW - 30 * DAY }), cfg, NOW), 2);
  assert.equal(buyerRevealLimit(acct({ createdAt: NOW - 14 * DAY }), cfg, NOW), 2);
  assert.equal(buyerRevealLimit(acct({ createdAt: NOW - 14 * DAY + 1000 }), cfg, NOW), 5);
  assert.equal(buyerRevealLimit(acct({ createdAt: NOW - 90 * DAY, trialEndsAt: NOW + DAY }), cfg, NOW), 5);
  assert.equal(buyerRevealLimit(acct({ createdAt: NOW - 1 * DAY, trialEndsAt: NOW - DAY }), cfg, NOW), 2);
});
test('buyer limit: a paid plan until paidUntil, then Free', () => {
  assert.equal(buyerRevealLimit(acct({ createdAt: NOW - 90 * DAY, plan: 'pro', paidUntil: NOW + DAY }), cfg, NOW), 7);
  assert.equal(buyerRevealLimit(acct({ createdAt: NOW - 90 * DAY, plan: 'pro', paidUntil: NOW - DAY }), cfg, NOW), 2);
  assert.equal(buyerRevealLimit(acct({ plan: 'pro' }), cfg, NOW), 5, 'a plan without paidUntil is not a paid plan: the trial applies');
  assert.equal(buyerRevealLimit(acct({ plan: 'gold', paidUntil: NOW + DAY }), cfg, NOW), 5, 'an unknown plan id is not a paid plan');
});
test('buyer limit: a paused account is on Free whatever else it has', () => {
  assert.equal(buyerRevealLimit(acct({ paused: true, plan: 'pro', paidUntil: NOW + DAY }), cfg, NOW), 2);
});
test('buyer limit: a plan with a bad number falls back to the general setting; a missing trial plan means Free', () => {
  const c = { ...cfg, plans: { free: { revealsPerDay: 0 }, business: { revealsPerDay: 'x' }, pro: { revealsPerDay: 9999 } } };
  assert.equal(buyerRevealLimit(null, c, NOW), 20); assert.equal(buyerRevealLimit(acct(), c, NOW), 20);
  assert.equal(buyerRevealLimit(acct({ plan: 'pro', paidUntil: NOW + DAY }), c, NOW), 20);
  assert.equal(buyerRevealLimit(acct(), { ...cfg, trialPlan: 'nope' }, NOW), 2);
  assert.equal(buyerRevealLimit(acct(), { ...cfg, plans: { free: { revealsPerDay: 5000 } } }, NOW), 5000);
});
test('buyer limit: junk account values do not crash', () => {
  assert.equal(buyerRevealLimit({ createdAt: 'x' }, cfg, NOW), 2); assert.equal(buyerRevealLimit({}, cfg, NOW), 2); assert.equal(buyerRevealLimit('str', cfg, NOW), 2);
});
