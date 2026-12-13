import React, { useMemo } from 'react';
import { useLanguage } from '../context/LanguageContext';
import { makeT } from '../livestock/texts';

// Site-wide notice (home page): KisanBazaar is only a meeting place and is not a party to, or responsible for, what users post or agree.
// Wording to be confirmed by a lawyer; texts live in src/livestock/texts.js (en, hi, mr).
const SiteDisclaimer = () => {
    const { language } = useLanguage();
    const tx = useMemo(() => makeT(language), [language]);
    return (
        <section className="container" style={{ padding: '0 1rem', marginBottom: '2rem' }}>
            <div style={{ maxWidth: 760, margin: '0 auto', padding: '0.9rem 1rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, fontSize: '0.88rem', color: '#475569', lineHeight: 1.5 }}>
                <b>{tx('site_disc_title')}</b> {tx('site_disc')}
            </div>
        </section>
    );
};

export default SiteDisclaimer;
