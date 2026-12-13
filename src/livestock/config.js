// Livestock marketplace settings. Defaults live here; the admin can override them in Firestore document
// livestockConfig/main (no code change needed). The module stays dark until that document says enabled: true.

export const DEFAULT_CONFIG = {
    enabled: false,                       // master switch: only the admin sees the module while false
    categories: { goat: true, cow: false, buffalo: false }, // cows and buffaloes stay off until the legal check
    breeds: {
        goat: ['Osmanabadi', 'Sangamneri', 'Beetal', 'Jamunapari', 'Sirohi', 'Other'],
        cow: ['Gir', 'Sahiwal', 'Jersey cross', 'HF cross', 'Other'],
        buffalo: ['Murrah', 'Jaffarabadi', 'Nili-Ravi', 'Pandharpuri', 'Other'],
    },
    autoApproveAfterFirst: true,          // after the admin approves a seller once, that seller's listings go live at once
    expiryDays: 30,                       // a listing disappears from the public after this many days unless renewed
    maxPhotos: 4,
    revealLimitPerDay: 20,                // phone numbers one buyer may open per day (the server function enforces it)
    defaultState: '',
    defaultDistrict: '',
    // Trial and plans (Phase 3). Everything here is an admin setting; these are only the starting numbers. Prices are placeholders
    // (0 = not set yet): the admin fills them in. A new seller account gets the trial plan for trialDays from the day it is created;
    // after that, or when a paid period ends, the account falls back to the free plan.
    trialDays: 14,
    trialPlan: 'business',
    freeLaunch: false,                    // true = free launch: sellers see no trial or plan banner (limits still apply; set the Free plan numbers high)
    upgradeWhatsapp: '',                  // number sellers are sent to for upgrading (digits only, with country code), set by the admin
    plans: {
        free:     { name: 'Free',     priceMonthly: 0, maxActiveListings: 2,   maxPhotos: 4, revealsPerDay: 20,  featured: false, verifiedBadge: false },
        business: { name: 'Business', priceMonthly: 0, maxActiveListings: 50,  maxPhotos: 6, revealsPerDay: 100, featured: false, verifiedBadge: true },
        pro:      { name: 'Pro',      priceMonthly: 0, maxActiveListings: 200, maxPhotos: 6, revealsPerDay: 300, featured: true,  verifiedBadge: true },
    },
};

export const OWNER_TYPES = ['individual', 'farm', 'trader', 'fpo'];
export const PRICE_TYPES = ['per_animal', 'per_kg', 'per_lot'];
export const PURPOSES = ['dairy', 'breeding', 'rearing'];
export const SEXES = ['male', 'female', 'mixed'];
export const STATUSES = ['pending', 'approved', 'rejected', 'sold', 'expired'];

// Each stored plan is merged over the default of the same id, so a plan with only a price saved still has every limit.
// A plan the admin adds with a new id is kept as it is.
const mergePlans = (stored) => {
    const s = stored && typeof stored === 'object' ? stored : {};
    const out = {};
    Object.keys(DEFAULT_CONFIG.plans).forEach((id) => { out[id] = { ...DEFAULT_CONFIG.plans[id], ...(s[id] && typeof s[id] === 'object' ? s[id] : {}) }; });
    Object.keys(s).forEach((id) => { if (!out[id] && s[id] && typeof s[id] === 'object') out[id] = { ...s[id] }; });
    return out;
};

export const mergeConfig = (stored) => {
    const s = stored && typeof stored === 'object' ? stored : {};
    return {
        ...DEFAULT_CONFIG,
        ...s,
        categories: { ...DEFAULT_CONFIG.categories, ...(s.categories || {}) },
        breeds: { ...DEFAULT_CONFIG.breeds, ...(s.breeds || {}) },
        plans: mergePlans(s.plans),
    };
};
