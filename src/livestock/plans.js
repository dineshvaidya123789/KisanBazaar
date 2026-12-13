// Trial, plans and limits for livestock sellers and buyers (Phase 3). Pure functions only (no Firebase), so they can be tested alone.
//
// Where the facts live:
//   livestockConfig/main     trialDays, trialPlan, plans { free, business, pro, ... }       (admin settings)
//   livestockAccounts/{uid}  createdAt (set when the seller first posts; the rules keep it close to the server time) and, written only
//                            by the admin: plan, paidUntil (ms), trialEndsAt (ms, overrides the computed end), paused (true/false)
//
// How an account is treated, in this order:
//   paused by the admin                   -> state 'paused'      free limits, no new listings
//   a paid period that has not ended      -> state 'paid'        the limits of that plan
//   a paid period that has ended          -> state 'paid_ended'  free limits
//   the trial has not ended               -> state 'trial'       the limits of the trial plan
//   the trial has ended                   -> state 'trial_ended' free limits
//   no account yet (nothing posted)       -> state 'new'         the limits of the trial plan (the first listing starts the trial)
// The free plan never expires. Nothing here deletes or hides anything: the screens and the admin act on what these say.

export const DAY_MS = 24 * 60 * 60 * 1000;
export const FREE_PLAN_ID = 'free';
const HARD_MAX_PHOTOS = 6; // the database rules allow at most 6 photos in a listing

const num = (v, fallback) => (Number.isFinite(Number(v)) && v !== '' && v !== null && v !== undefined ? Number(v) : fallback);
const planOf = (config, id) => (config.plans && config.plans[id]) || (config.plans && config.plans[FREE_PLAN_ID]) || {};

// When the trial ends: the admin's own date if set, otherwise account creation + trialDays.
export const trialEndsAt = (account, config) => {
    if (!account) return null;
    const override = num(account.trialEndsAt, null);
    if (override) return override;
    const created = num(account.createdAt, null);
    if (!created) return null;
    return created + num(config.trialDays, 14) * DAY_MS;
};

const daysLeft = (endMs, nowMs) => Math.max(0, Math.ceil((endMs - nowMs) / DAY_MS));

// The one answer every screen and rule of thumb uses.
export const resolveAccess = (account, config, nowMs) => {
    const free = planOf(config, FREE_PLAN_ID);
    const base = { planId: FREE_PLAN_ID, plan: free, state: 'trial_ended', trialEndsAt: null, trialDaysLeft: 0, paidUntil: null, paidDaysLeft: 0, canPost: true };
    if (!account) {
        const id = config.trialPlan && config.plans[config.trialPlan] ? config.trialPlan : FREE_PLAN_ID;
        return { ...base, planId: id, plan: planOf(config, id), state: 'new', trialDaysLeft: num(config.trialDays, 14) };
    }
    const end = trialEndsAt(account, config);
    const paidUntil = num(account.paidUntil, null);
    const out = { ...base, trialEndsAt: end, paidUntil };
    if (account.paused === true) return { ...out, state: 'paused', canPost: false };
    const paidPlanId = typeof account.plan === 'string' && account.plan && account.plan !== FREE_PLAN_ID && config.plans[account.plan] ? account.plan : '';
    if (paidPlanId && paidUntil) {
        if (paidUntil > nowMs) return { ...out, planId: paidPlanId, plan: planOf(config, paidPlanId), state: 'paid', paidDaysLeft: daysLeft(paidUntil, nowMs) };
        return { ...out, state: 'paid_ended' };
    }
    if (end && end > nowMs) {
        const id = config.trialPlan && config.plans[config.trialPlan] ? config.trialPlan : FREE_PLAN_ID;
        return { ...out, planId: id, plan: planOf(config, id), state: 'trial', trialDaysLeft: daysLeft(end, nowMs) };
    }
    return out;
};

// A listing counts against the limit while it is waiting for approval or live (not sold, rejected or expired).
export const isActive = (l, nowMs) => !!l && ['pending', 'approved'].includes(l.status) && Number(l.expiresAt) > nowMs;
export const countActive = (listings, nowMs) => (listings || []).filter((l) => isActive(l, nowMs)).length;

// May this seller add one more listing? { ok } or { ok: false, reason: 'paused' | 'limit', limit }.
export const canPostMore = (activeCount, access) => {
    if (!access.canPost) return { ok: false, reason: 'paused', limit: 0 };
    const limit = num(access.plan.maxActiveListings, 0);
    if (activeCount >= limit) return { ok: false, reason: 'limit', limit };
    return { ok: true, limit };
};

// Photos allowed in one listing: the plan's number, else the global setting, never above what the rules allow.
export const photoLimit = (access, config) =>
    Math.max(1, Math.min(HARD_MAX_PHOTOS, num(access.plan.maxPhotos, num(config.maxPhotos, 4))));

// Phone numbers a buyer may open per day: the plan's number, else the global setting (default 20).
export const revealLimitFor = (access, config) => {
    const v = num(access.plan.revealsPerDay, num(config.revealLimitPerDay, 20));
    return v >= 1 && v <= 5000 ? Math.floor(v) : 20;
};

// What the seller's banner should nag about: 'ended' (trial or paid period over), 'last_days' (2 days or fewer), 'soon' (7 days or fewer), or null.
export const reminderLevel = (access) => {
    if (access.state === 'trial_ended' || access.state === 'paid_ended') return 'ended';
    const left = access.state === 'trial' ? access.trialDaysLeft : access.state === 'paid' ? access.paidDaysLeft : null;
    if (left === null) return null;
    if (left <= 2) return 'last_days';
    if (left <= 7) return 'soon';
    return null;
};

// Admin "extend": a new trial end date, from the later of now and the current end.
export const extendTrial = (account, config, nowMs, days) => {
    const cur = trialEndsAt(account, config) || nowMs;
    return Math.max(cur, nowMs) + Math.max(0, Math.floor(num(days, 0))) * DAY_MS;
};

// Admin "mark paid": the new paid-until date, counted from the later of now and the current paid-until (paying early adds on).
export const paidUntilAfter = (account, nowMs, months) => {
    const cur = num(account && account.paidUntil, 0);
    return Math.max(cur, nowMs) + Math.max(0, Math.floor(num(months, 0))) * 30 * DAY_MS;
};

// What the seller's banner says. The screen turns this into words (texts plan_<kind>, plan_remind_<remind>). Pure, so it can be tested.
//   kind: new | trial | paid | free_after_trial | free_after_paid | paused     remind: soon | last_days | ended | null
export const planSummary = (access, activeCount, config) => {
    const base = { max: num(access.plan.maxActiveListings, 0), used: activeCount, plan: access.plan.name || access.planId, remind: reminderLevel(access), n: 0 };
    switch (access.state) {
        case 'new': return { ...base, kind: 'new', n: access.trialDaysLeft, max: base.max };
        case 'trial': return { ...base, kind: 'trial', n: access.trialDaysLeft };
        case 'paid': return { ...base, kind: 'paid', n: access.paidDaysLeft };
        case 'paid_ended': return { ...base, kind: 'free_after_paid' };
        case 'paused': return { ...base, kind: 'paused', remind: null };
        default: return { ...base, kind: 'free_after_trial' };
    }
};

// The WhatsApp link a seller is sent to for upgrading, from the admin's setting (digits with country code). Empty when not set.
export const upgradeUrl = (config) => {
    const d = String((config && config.upgradeWhatsapp) || '').replace(/\D/g, '');
    return d.length >= 10 && d.length <= 15 ? 'https://wa.me/' + d + '?text=' + encodeURIComponent('I would like to upgrade my KisanBazaar livestock plan.') : '';
};

// ---- admin side (Phase 3, night 3): saving settings, marking payments, one row of the accounts table ----

const clampInt = (v, lo, hi, fallback) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && String(v).trim() !== '' ? Math.max(lo, Math.min(hi, n)) : fallback;
};

// The plans as they are saved: every number kept inside a sane range, so a typing slip cannot save nonsense. Plan ids are kept as they are.
export const sanitizePlans = (draft, current) => {
    const out = {};
    Object.keys(current || {}).forEach((id) => {
        const d = (draft && draft[id]) || {};
        const c = current[id] || {};
        out[id] = {
            name: String(d.name === undefined ? c.name : d.name).trim().slice(0, 30) || c.name || id,
            priceMonthly: clampInt(d.priceMonthly, 0, 10000000, num(c.priceMonthly, 0)),
            maxActiveListings: clampInt(d.maxActiveListings, 0, 10000, num(c.maxActiveListings, 0)),
            maxPhotos: clampInt(d.maxPhotos, 1, HARD_MAX_PHOTOS, num(c.maxPhotos, 4)),
            revealsPerDay: clampInt(d.revealsPerDay, 1, 5000, num(c.revealsPerDay, 20)),
            featured: d.featured === undefined ? !!c.featured : d.featured === true,
            verifiedBadge: d.verifiedBadge === undefined ? !!c.verifiedBadge : d.verifiedBadge === true,
        };
    });
    return out;
};

// Trial days (1 to 90), the plan the trial gives (must exist), the upgrade WhatsApp number (digits only, 10 to 15, or empty), and the free-launch switch.
export const sanitizePlanSettings = (draft, plans) => {
    const ids = Object.keys(plans || {});
    const digits = String((draft && draft.upgradeWhatsapp) || '').replace(/\D/g, '');
    return {
        trialDays: clampInt(draft && draft.trialDays, 1, 90, 14),
        trialPlan: ids.includes(draft && draft.trialPlan) ? draft.trialPlan : (ids.includes('business') ? 'business' : ids[0] || FREE_PLAN_ID),
        upgradeWhatsapp: digits.length >= 10 && digits.length <= 15 ? digits : '',
        freeLaunch: !!(draft && draft.freeLaunch),
    };
};

// "Mark paid" form. Returns { field: message }; empty = valid. The plan must be an existing plan other than Free.
export const validatePayment = ({ plan, months, amount, upiRef, note }, config) => {
    const e = {};
    if (!plan || plan === FREE_PLAN_ID || !(config.plans && config.plans[plan])) e.plan = 'Choose a paid plan';
    const m = Number(months);
    if (!Number.isInteger(m) || m < 1 || m > 24) e.months = 'Months must be a whole number from 1 to 24';
    const a = Number(amount);
    if (String(amount).trim() === '' || !Number.isFinite(a) || a < 0 || a > 10000000) e.amount = 'Enter the amount paid in rupees (0 for a free grant)';
    if (String(upiRef || '').length > 40) e.upiRef = 'UPI reference is too long (40 characters at most)';
    if (String(note || '').length > 200) e.note = 'Note is too long (200 characters at most)';
    return e;
};

// What is written when the admin marks a payment: the log record and the new plan fields for the account.
export const buildPayment = ({ uid, businessName, account, plan, months, amount, upiRef, note, adminUid, nowMs }) => {
    const paidUntil = paidUntilAfter(account, nowMs, months);
    return {
        record: {
            uid, businessName: String(businessName || '').slice(0, 120), plan, months: Number(months), amount: Number(amount),
            upiRef: String(upiRef || '').trim().slice(0, 40), note: String(note || '').trim().slice(0, 200),
            paidUntil, at: nowMs, byAdmin: String(adminUid || ''),
        },
        accountPatch: { plan, paidUntil },
    };
};

// One row of the admin's accounts table, in plain words.
export const accountRow = (account, config, nowMs, activeCount) => {
    const a = resolveAccess(account, config, nowMs);
    const limit = num(a.plan.maxActiveListings, 0);
    const date = (ms) => new Date(ms).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    let label;
    if (a.state === 'paused') label = 'Paused';
    else if (a.state === 'paid') label = `${a.plan.name || a.planId} - paid until ${date(a.paidUntil)} (${a.paidDaysLeft} day${a.paidDaysLeft === 1 ? '' : 's'})`;
    else if (a.state === 'paid_ended') label = `Paid plan ended ${date(a.paidUntil)} - now Free`;
    else if (a.state === 'trial') label = `Trial - ${a.trialDaysLeft} day${a.trialDaysLeft === 1 ? '' : 's'} left (ends ${date(a.trialEndsAt)})`;
    else if (a.state === 'trial_ended') label = a.trialEndsAt ? `Trial ended ${date(a.trialEndsAt)} - now Free` : 'Free';
    else label = 'No account yet';
    const endsInDays = a.state === 'trial' ? a.trialDaysLeft : a.state === 'paid' ? a.paidDaysLeft : null;
    return { state: a.state, planId: a.planId, label, active: activeCount, limit, overLimit: activeCount > limit, endingSoon: endsInDays !== null && endsInDays <= 3 };
};
