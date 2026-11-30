// Pure rules for the phone-reveal function (no Firebase here, so they can be tested alone).
'use strict';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 500;
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

// The admin sets "phone numbers a buyer may open per day". Anything that is not a whole number from 1 to 500 falls back to 20.
const parseLimit = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= MAX_LIMIT ? n : DEFAULT_LIMIT;
};

// ---- the limit that follows the buyer's plan (Phase 3) ----
// This mirrors revealLimitFor / resolveAccess in src/livestock/plans.js (the app's copy, which cannot be imported here).
// src/livestock/functionsSync.test.mjs runs both on the same cases, so they cannot drift apart.
// One deliberate difference: a buyer with NO livestock account has no trial running (only sellers start one), so they are on the Free plan.
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_PLAN_LIMIT = 5000; // the admin's plan editor allows up to 5000 phone numbers a day

const planLimit = (v, fallback) => {
  const n = Number(v);
  return v !== '' && v !== null && v !== undefined && Number.isFinite(n) && n >= 1 && n <= MAX_PLAN_LIMIT ? Math.floor(n) : fallback;
};

// How many phone numbers this buyer may open today. Falls back to the general setting (revealLimitPerDay, default 20) whenever the
// settings have no plans, the plan is missing, or its number is not valid, so a deployment without plans behaves exactly as before.
const buyerRevealLimit = (account, cfg, nowMs) => {
  const general = parseLimit(cfg && cfg.revealLimitPerDay);
  const plans = cfg && cfg.plans && typeof cfg.plans === 'object' ? cfg.plans : null;
  if (!plans) return general;
  const of = (id) => (plans[id] && typeof plans[id] === 'object' ? planLimit(plans[id].revealsPerDay, general) : general);
  const free = of('free');
  if (!account || typeof account !== 'object' || account.paused === true) return free;
  const paidUntil = Number(account.paidUntil);
  const paidPlan = typeof account.plan === 'string' && account.plan && account.plan !== 'free' && plans[account.plan] ? account.plan : '';
  if (paidPlan && Number.isFinite(paidUntil) && paidUntil > 0) return paidUntil > nowMs ? of(paidPlan) : free;
  const override = Number(account.trialEndsAt);
  const created = Number(account.createdAt);
  const days = Number.isFinite(Number(cfg.trialDays)) && Number(cfg.trialDays) > 0 ? Number(cfg.trialDays) : 14;
  const end = Number.isFinite(override) && override > 0 ? override : (Number.isFinite(created) && created > 0 ? created + days * DAY_MS : 0);
  if (end > nowMs) return of(cfg.trialPlan && plans[cfg.trialPlan] ? cfg.trialPlan : 'free');
  return free;
};

// The "day" the limit resets on: the Indian calendar day (the farmers and buyers are in India).
const istDayKey = (ms) => new Date(ms + IST_OFFSET_MS).toISOString().slice(0, 10).replace(/-/g, '');

// What a buyer may open: an approved, unexpired listing.
const isPublicListing = (l, nowMs) => !!l && l.status === 'approved' && Number(l.expiresAt) > nowMs;

// Listing ids come from the client. Allow only the characters Firestore auto-ids use, so an id can never be a path.
const validListingId = (id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id);

module.exports = { DEFAULT_LIMIT, MAX_LIMIT, parseLimit, buyerRevealLimit, istDayKey, isPublicListing, validListingId };
