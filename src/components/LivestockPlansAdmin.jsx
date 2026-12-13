import React, { useEffect, useState } from 'react';
import { saveConfig, markPaid, subscribePayments, setPaused, setTrialEnd } from '../livestock/livestockService';
import { sanitizePlans, sanitizePlanSettings, validatePayment, buildPayment, accountRow, countActive, extendTrial } from '../livestock/plans';

// Admin side of Phase 3: trial and plan settings, the sellers' accounts (plan, days left, animals used) with mark paid / extend trial /
// pause, and the payment log. Everything here is written by the admin only (the database rules enforce that).
const box = { border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem', marginBottom: '1rem', background: '#f8fafc' };
const cell = { padding: '0.5rem', verticalAlign: 'top', borderBottom: '1px solid #e2e8f0' };
const input = { width: '100%', boxSizing: 'border-box', padding: '0.35rem' };
const small = { ...input, width: 90 };
const errText = { color: '#b91c1c', fontSize: '0.8rem' };
const rupees = (n) => 'Rs ' + Number(n || 0).toLocaleString('en-IN');
const day = (ms) => new Date(ms).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const PLAN_FIELDS = [['name', 'Name', 'text'], ['priceMonthly', 'Price per month (Rs)', 'number'], ['maxActiveListings', 'Active animals', 'number'], ['maxPhotos', 'Photos per animal (1-6)', 'number'], ['revealsPerDay', 'Phone numbers a buyer opens per day', 'number']];

const LivestockPlansAdmin = ({ config, accounts, items, adminUid }) => {
    const [draft, setDraft] = useState(() => ({ trialDays: config.trialDays, trialPlan: config.trialPlan, upgradeWhatsapp: config.upgradeWhatsapp || '', freeLaunch: !!config.freeLaunch, plans: JSON.parse(JSON.stringify(config.plans)) }));
    const [msg, setMsg] = useState('');
    const [payFor, setPayFor] = useState(null);       // uid of the account whose payment form is open
    const [form, setForm] = useState({});
    const [errors, setErrors] = useState({});
    const [payments, setPayments] = useState([]);
    useEffect(() => subscribePayments(setPayments), []);

    const run = async (fn, ok) => { setMsg(''); try { await fn(); if (ok) setMsg(ok); } catch (e) { console.error(e); setMsg('Failed: ' + (e.code || e.message)); } };
    const now = Date.now();
    const paidPlans = Object.keys(config.plans).filter((id) => id !== 'free');

    const saveSettings = () => run(async () => {
        const plans = sanitizePlans(draft.plans, config.plans);
        const settings = sanitizePlanSettings(draft, plans);
        await saveConfig({ ...settings, plans });
        setDraft({ ...settings, plans });
    }, 'Plan settings saved.');

    const rows = Object.keys(accounts)
        .map((uid) => ({ uid, ...accounts[uid] }))
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const nameOf = (a) => a.businessName || (items.find((l) => l.ownerUid === a.uid && l.sellerName) || {}).sellerName || `Seller ${a.uid.slice(0, 6)}`;

    const openPay = (a) => {
        const plan = a.plan && a.plan !== 'free' && config.plans[a.plan] ? a.plan : paidPlans[0];
        setPayFor(a.uid); setErrors({});
        setForm({ plan, months: '1', amount: String((config.plans[plan] || {}).priceMonthly || 0), upiRef: '', note: '' });
    };
    const changePlanOrMonths = (patch) => setForm((f) => {
        const next = { ...f, ...patch };
        // keep the suggested amount in step with plan and months until the admin types an amount of their own
        if (('plan' in patch || 'months' in patch) && !f.amountTouched) next.amount = String(Math.round((Number((config.plans[next.plan] || {}).priceMonthly) || 0) * (Number(next.months) || 0)));
        return next;
    });
    const savePay = (a) => {
        const errs = validatePayment(form, config);
        setErrors(errs);
        if (Object.keys(errs).length) return;
        const { record, accountPatch } = buildPayment({ uid: a.uid, businessName: nameOf(a), account: a, ...form, adminUid, nowMs: Date.now() });
        run(async () => { await markPaid({ uid: a.uid, record, accountPatch }); setPayFor(null); },
            `Payment recorded: ${(config.plans[form.plan] || {}).name || form.plan} plan until ${day(record.paidUntil)}.`);
    };
    const extend = (a) => {
        const v = window.prompt('Extend the trial by how many days?', '7');
        if (v === null) return;
        const days = Number(v);
        if (!Number.isInteger(days) || days < 1 || days > 365) { setMsg('Failed: enter a whole number of days from 1 to 365.'); return; }
        run(() => setTrialEnd(a.uid, extendTrial(a, config, Date.now(), days)), `Trial extended by ${days} day(s).`);
    };
    const togglePause = (a) => {
        const to = !a.paused;
        if (!window.confirm(to ? 'Pause this account? The seller cannot post new animals until you resume it. Live animals stay as they are.' : 'Resume this account?')) return;
        run(() => setPaused(a.uid, to), to ? 'Account paused.' : 'Account resumed.');
    };

    return (
        <div>
            <div style={box}>
                <strong>Trial and plans</strong>
                <div style={{ color: '#64748b', fontSize: '0.85rem', margin: '4px 0 10px' }}>
                    A new seller gets the trial plan for the trial days, from the day their account is created. After that, or when a paid period ends, the account falls back to the Free plan. Nothing is hidden or deleted automatically: sellers over the Free limit keep their live animals but cannot post more.
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
                    <label>Trial length (days)<input type="number" style={input} value={draft.trialDays} onChange={(e) => setDraft({ ...draft, trialDays: e.target.value })} /></label>
                    <label>Plan during the trial
                        <select style={input} value={draft.trialPlan} onChange={(e) => setDraft({ ...draft, trialPlan: e.target.value })}>
                            {Object.keys(draft.plans).map((id) => <option key={id} value={id}>{draft.plans[id].name || id}</option>)}
                        </select>
                    </label>
                    <label>Upgrade WhatsApp number (with country code)<input style={input} placeholder="919876543210" value={draft.upgradeWhatsapp} onChange={(e) => setDraft({ ...draft, upgradeWhatsapp: e.target.value })} /></label>
                    <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={!!draft.freeLaunch} onChange={(e) => setDraft({ ...draft, freeLaunch: e.target.checked })} /> Free launch: hide the trial and plan banner from sellers</label>
                </div>
                <div style={{ overflowX: 'auto', marginTop: 12 }}>
                    <table style={{ borderCollapse: 'collapse', fontSize: '0.9rem', textAlign: 'left' }}>
                        <thead><tr><th style={cell}>Plan</th>{PLAN_FIELDS.map(([k, label]) => <th key={k} style={cell}>{label}</th>)}<th style={cell}>Featured</th><th style={cell}>Verified badge</th></tr></thead>
                        <tbody>
                            {Object.keys(draft.plans).map((id) => (
                                <tr key={id}>
                                    <td style={cell}><b>{id}</b></td>
                                    {PLAN_FIELDS.map(([k, , type]) => (
                                        <td key={k} style={cell}><input type={type} style={k === 'name' ? { ...small, width: 110 } : small} value={draft.plans[id][k] ?? ''} onChange={(e) => setDraft({ ...draft, plans: { ...draft.plans, [id]: { ...draft.plans[id], [k]: e.target.value } } })} /></td>
                                    ))}
                                    <td style={cell}><input type="checkbox" checked={!!draft.plans[id].featured} onChange={(e) => setDraft({ ...draft, plans: { ...draft.plans, [id]: { ...draft.plans[id], featured: e.target.checked } } })} /></td>
                                    <td style={cell}><input type="checkbox" checked={!!draft.plans[id].verifiedBadge} onChange={(e) => setDraft({ ...draft, plans: { ...draft.plans, [id]: { ...draft.plans[id], verifiedBadge: e.target.checked } } })} /></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <div style={{ color: '#64748b', fontSize: '0.8rem', marginTop: 6 }}>Featured and Verified badge are recorded per plan for later; they do not change the screens yet. Price 0 means not set.</div>
                <button onClick={saveSettings} style={{ marginTop: 12, padding: '0.6rem 1.4rem' }}>Save plan settings</button>
            </div>

            {msg && <div role="status" style={{ margin: '6px 0 12px', color: msg.startsWith('Failed') ? '#b91c1c' : '#166534' }}>{msg}</div>}

            <div style={box}>
                <strong>Seller accounts</strong> <span style={{ color: '#64748b' }}>({rows.length})</span>
                {rows.length === 0 && <div style={{ color: '#94a3b8', marginTop: 6 }}>No seller accounts yet. An account appears when a seller posts their first animal.</div>}
                {rows.length > 0 && (
                    <div style={{ overflowX: 'auto', marginTop: 8 }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem', textAlign: 'left' }}>
                            <thead style={{ color: '#64748b' }}><tr><th style={cell}>Seller</th><th style={cell}>Plan</th><th style={cell}>Animals</th><th style={cell}>Actions</th></tr></thead>
                            <tbody>
                                {rows.map((a) => {
                                    const used = countActive(items.filter((l) => l.ownerUid === a.uid), now);
                                    const r = accountRow(a, config, now, used);
                                    return (
                                        <React.Fragment key={a.uid}>
                                            <tr data-testid={`acct-${a.uid}`} style={{ background: r.endingSoon ? '#fffbeb' : 'transparent' }}>
                                                <td style={cell}><b>{nameOf(a)}</b><br /><small style={{ color: '#64748b' }}>{a.ownerType} · {a.uid.slice(0, 6)}{a.verified ? ' · verified' : ''}</small></td>
                                                <td style={cell}>{r.label}{r.endingSoon && <><br /><small style={{ color: '#b45309' }}>ending soon</small></>}</td>
                                                <td style={cell}>{r.active} of {r.limit}{r.overLimit && <><br /><small style={{ color: '#b91c1c' }}>over the limit (animals stay live)</small></>}</td>
                                                <td style={cell}>
                                                    <button onClick={() => (payFor === a.uid ? setPayFor(null) : openPay(a))}>Mark paid</button>{' '}
                                                    {(r.state === 'trial' || r.state === 'trial_ended' || r.state === 'new') && <><button onClick={() => extend(a)}>Extend trial</button>{' '}</>}
                                                    <button onClick={() => togglePause(a)}>{a.paused ? 'Resume' : 'Pause'}</button>
                                                </td>
                                            </tr>
                                            {payFor === a.uid && (
                                                <tr><td colSpan="4" style={{ ...cell, background: '#f1f5f9' }}>
                                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
                                                        <label>Plan<select style={input} value={form.plan} onChange={(e) => changePlanOrMonths({ plan: e.target.value })}>{paidPlans.map((id) => <option key={id} value={id}>{config.plans[id].name || id}</option>)}</select>{errors.plan && <div style={errText}>{errors.plan}</div>}</label>
                                                        <label>Months (30 days each)<input type="number" style={input} value={form.months} onChange={(e) => changePlanOrMonths({ months: e.target.value })} />{errors.months && <div style={errText}>{errors.months}</div>}</label>
                                                        <label>Amount paid (Rs)<input type="number" style={input} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value, amountTouched: true })} />{errors.amount && <div style={errText}>{errors.amount}</div>}</label>
                                                        <label>UPI reference<input style={input} value={form.upiRef} onChange={(e) => setForm({ ...form, upiRef: e.target.value })} />{errors.upiRef && <div style={errText}>{errors.upiRef}</div>}</label>
                                                        <label>Note<input style={input} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />{errors.note && <div style={errText}>{errors.note}</div>}</label>
                                                    </div>
                                                    <div style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                                                        <button onClick={() => savePay(a)}>Record payment</button>
                                                        <button onClick={() => setPayFor(null)}>Cancel</button>
                                                        <small style={{ color: '#64748b' }}>Paying early adds the months on to the current paid-until date. Amount 0 records a free grant.</small>
                                                    </div>
                                                </td></tr>
                                            )}
                                        </React.Fragment>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            <div style={box}>
                <strong>Payments</strong> <span style={{ color: '#64748b' }}>({payments.length}{payments.length === 100 ? ', latest 100' : ''} · total {rupees(payments.reduce((s, p) => s + (Number(p.amount) || 0), 0))})</span>
                {payments.length === 0 && <div style={{ color: '#94a3b8', marginTop: 6 }}>No payments recorded.</div>}
                {payments.length > 0 && (
                    <div style={{ overflowX: 'auto', marginTop: 8 }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem', textAlign: 'left' }}>
                            <thead style={{ color: '#64748b' }}><tr><th style={cell}>Date</th><th style={cell}>Seller</th><th style={cell}>Plan</th><th style={cell}>Amount</th><th style={cell}>UPI ref</th><th style={cell}>Paid until</th></tr></thead>
                            <tbody>
                                {payments.map((p) => (
                                    <tr key={p.id}>
                                        <td style={cell}>{day(p.at)}</td>
                                        <td style={cell}>{p.businessName || `Seller ${String(p.uid || '').slice(0, 6)}`}</td>
                                        <td style={cell}>{(config.plans[p.plan] || {}).name || p.plan} × {p.months} mo</td>
                                        <td style={cell}>{rupees(p.amount)}{p.note && <><br /><small>{p.note}</small></>}</td>
                                        <td style={cell}>{p.upiRef || '-'}</td>
                                        <td style={cell}>{day(p.paidUntil)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
};

export default LivestockPlansAdmin;
