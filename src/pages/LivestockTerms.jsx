import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import SEO from '../components/SEO';
import { makeT } from '../livestock/texts';

// Seller and buyer terms for the livestock marketplace. Plain text from the translation file; open to everyone
// (it is only text, and the seller form links to it). The draft line comes off once a lawyer has checked the wording.
const List = ({ keys, tx }) => (
    <ul style={{ paddingLeft: 20, margin: '6px 0 14px' }}>
        {keys.map((k) => <li key={k} style={{ marginBottom: 4 }}>{tx(k)}</li>)}
    </ul>
);

const LivestockTerms = () => {
    const { language, t } = useLanguage();
    const tx = useMemo(() => makeT(language), [language]);
    return (
        <div style={{ maxWidth: 680, margin: '0.5rem auto', padding: '1rem 1.2rem 110px', background: '#fff', borderRadius: 12, lineHeight: 1.55 }}>
            <SEO title={tx('tm_title')} />
            <p style={{ marginTop: 4 }}><Link to="/livestock">{tx('back_list')}</Link></p>
            <h2>{tx('tm_title')}</h2>
            <div style={{ background: '#fef3c7', padding: '0.5rem 0.8rem', borderRadius: 8, marginBottom: 14 }}>{tx('tm_draft')}</div>
            <h3>{tx('tm_h1')}</h3>
            <p>{tx('tm_p1')}</p>
            <p><b>{tx('bn_legal')}</b></p>
            <h3>{tx('tm_h2')}</h3>
            <List tx={tx} keys={['tm_d1', 'tm_d2', 'tm_d3', 'tm_d4', 'tm_d5', 'tm_d6']} />
            <h3>{tx('tm_h3')}</h3>
            <List tx={tx} keys={['tm_n1', 'tm_n2', 'tm_n3', 'tm_n4']} />
            <h3>{tx('tm_h4')}</h3>
            <p>{tx('tm_m1')}</p>
            <h3>{tx('tm_h5')}</h3>
            <p>{tx('tm_c1')}</p>
            <p>
                {t('email')}: <a href="mailto:kisanbazzar.helpdesk@gmail.com">kisanbazzar.helpdesk@gmail.com</a><br />
                {t('phone')}: <a href="tel:+919987917394">+91 99879 17394</a>
            </p>
        </div>
    );
};

export default LivestockTerms;
