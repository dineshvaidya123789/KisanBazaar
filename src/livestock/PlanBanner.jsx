import React from 'react';
import { resolveAccess, countActive, planSummary, upgradeUrl } from './plans';

// The seller's plan strip: trial days left, plan days left, or Free plan usage, plus a reminder line when the end is near.
// Shown to sellers only (the admin has no plan). It only reads; it never changes anything.
const colours = {
    trial: '#ecfdf5', paid: '#ecfdf5', new: '#ecfdf5', free_after_trial: '#f1f5f9', free_after_paid: '#f1f5f9', paused: '#fee2e2',
    soon: '#fef3c7', last_days: '#ffedd5', ended: '#fee2e2',
};

const PlanBanner = ({ account, items, config, tx, nowMs = Date.now() }) => {
    if (config && config.freeLaunch) return null; // free launch: the admin switched the trial and plan strip off for sellers
    const access = resolveAccess(account, config, nowMs);
    const s = planSummary(access, countActive(items, nowMs), config);
    const url = upgradeUrl(config);
    const showUpgrade = !!url && (s.remind || s.kind === 'free_after_trial' || s.kind === 'free_after_paid');
    const bg = s.remind ? colours[s.remind] : colours[s.kind];
    return (
        <div data-testid="plan-banner" style={{ background: bg, border: '1px solid #e5e7eb', borderRadius: 10, padding: '0.7rem 0.9rem', margin: '0.8rem 0', fontSize: '0.92rem' }}>
            <div>{tx('plan_' + s.kind, { n: s.n, max: s.max, used: s.used, plan: s.plan })}</div>
            {s.remind && <div style={{ marginTop: 4, fontWeight: 600 }}>{tx('plan_remind_' + s.remind)}</div>}
            {showUpgrade && <a href={url} target="_blank" rel="noopener noreferrer" style={{ display: 'inline-block', marginTop: 6, fontWeight: 700 }}>{tx('plan_upgrade')}</a>}
        </div>
    );
};

export default PlanBanner;
