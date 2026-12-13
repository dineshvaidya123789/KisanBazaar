import React from 'react';
import { Link } from 'react-router-dom';

// "Before you buy" notes and the platform disclaimer, shown on every public listing page.
const BuyerNotes = ({ tx }) => (
    <div style={{ marginTop: 22, padding: '0.9rem 1rem', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, fontSize: '0.92rem', color: '#334155' }}>
        <b>{tx('bn_title')}</b>
        <ul style={{ margin: '8px 0 10px', paddingLeft: 20 }}>
            <li>{tx('bn_1')}</li>
            <li>{tx('bn_2')}</li>
            <li>{tx('bn_3')}</li>
            <li>{tx('bn_4')}</li>
        </ul>
        <div style={{ color: '#475569' }}>{tx('bn_disc')} {tx('bn_legal')}<Link to="/livestock/terms">{tx('bn_terms_link')}</Link></div>
    </div>
);

export default BuyerNotes;
