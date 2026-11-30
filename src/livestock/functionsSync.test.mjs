// The phone-reveal function (functions/logic.js, CommonJS) keeps its own copy of the "daily reveals for this plan" rule, because it cannot
// import the app's code. This test runs the app's version (plans.js) and the function's version on the same cases, so they cannot drift apart.
// The one deliberate difference, checked on its own below: a buyer with NO livestock account is on the Free plan in the function, while the
// seller screens show the trial plan to someone who has not posted yet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mergeConfig } from './config.js';
import { resolveAccess, revealLimitFor, DAY_MS } from './plans.js';

const require = createRequire(import.meta.url);
const { buyerRevealLimit } = require('../../functions/logic.js');

const NOW = Date.UTC(2026, 10, 30, 10, 0, 0);
const configs = {
  defaults: mergeConfig({}),
  small: mergeConfig({ plans: { free: { revealsPerDay: 2 }, business: { revealsPerDay: 5 }, pro: { revealsPerDay: 7 } } }),
  longTrial: mergeConfig({ trialDays: 30, trialPlan: 'pro', plans: { free: { revealsPerDay: 3 }, pro: { revealsPerDay: 40 } } }),
  freeTrial: mergeConfig({ trialPlan: 'free' }),
  extraPlan: mergeConfig({ plans: { gold: { name: 'Gold', revealsPerDay: 60, maxActiveListings: 9 } } }),
  general: mergeConfig({ revealLimitPerDay: 9 }),
};
const base = { uid: 'u', businessName: 'F', ownerType: 'farm' };
const accounts = {
  trialDay3: { ...base, createdAt: NOW - 3 * DAY_MS },
  trialLastDay: { ...base, createdAt: NOW - 13 * DAY_MS - 1000 },
  trialEndsNow: { ...base, createdAt: NOW - 14 * DAY_MS },
  trialEnded: { ...base, createdAt: NOW - 40 * DAY_MS },
  trialOverride: { ...base, createdAt: NOW - 40 * DAY_MS, trialEndsAt: NOW + 2 * DAY_MS },
  trialOverrideOver: { ...base, createdAt: NOW - 1 * DAY_MS, trialEndsAt: NOW - DAY_MS },
  paidPro: { ...base, createdAt: NOW - 90 * DAY_MS, plan: 'pro', paidUntil: NOW + 10 * DAY_MS },
  paidBusiness: { ...base, createdAt: NOW - 90 * DAY_MS, plan: 'business', paidUntil: NOW + DAY_MS },
  paidGold: { ...base, createdAt: NOW - 90 * DAY_MS, plan: 'gold', paidUntil: NOW + DAY_MS },
  paidEnded: { ...base, createdAt: NOW - 90 * DAY_MS, plan: 'pro', paidUntil: NOW - DAY_MS },
  paidExactEnd: { ...base, createdAt: NOW - 90 * DAY_MS, plan: 'pro', paidUntil: NOW },
  planNoDate: { ...base, createdAt: NOW - 3 * DAY_MS, plan: 'pro' },
  unknownPlan: { ...base, createdAt: NOW - 3 * DAY_MS, plan: 'platinum', paidUntil: NOW + DAY_MS },
  freeExplicit: { ...base, createdAt: NOW - 40 * DAY_MS, plan: 'free', paidUntil: NOW + DAY_MS },
  paused: { ...base, createdAt: NOW - 3 * DAY_MS, paused: true },
  pausedPaid: { ...base, createdAt: NOW - 90 * DAY_MS, plan: 'pro', paidUntil: NOW + DAY_MS, paused: true },
  junkDate: { ...base, createdAt: 'x' },
  empty: {},
};

for (const [cName, cfg] of Object.entries(configs)) {
  for (const [aName, acct] of Object.entries(accounts)) {
    test(`same daily limit in the app and in the function: ${cName} / ${aName}`, () => {
      assert.equal(buyerRevealLimit(acct, cfg, NOW), revealLimitFor(resolveAccess(acct, cfg, NOW), cfg));
    });
  }
}
test('the deliberate difference: no account is the Free plan in the function, the trial plan on the seller screens', () => {
  const cfg = configs.small;
  assert.equal(buyerRevealLimit(null, cfg, NOW), 2);
  assert.equal(revealLimitFor(resolveAccess(null, cfg, NOW), cfg), 5);
});
