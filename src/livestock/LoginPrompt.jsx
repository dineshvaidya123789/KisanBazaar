import React from 'react';
import { Link } from 'react-router-dom';

// Shown on seller pages when the visitor is not logged in: a clear message and a big Login button that returns here after login.
export default function LoginPrompt({ message, buttonText, from }) {
    return (
        <div style={{ maxWidth: 420, margin: '2rem auto 110px', padding: '1.6rem 1.2rem', textAlign: 'center', background: '#fff', border: '1px solid #e0e6e0', borderRadius: 14, boxShadow: '0 2px 10px rgba(0,0,0,0.06)' }}>
            <div style={{ fontSize: '2.4rem' }} aria-hidden="true">🐐</div>
            <p style={{ fontSize: '1.1rem', fontWeight: 600, margin: '0.6rem 0 1.2rem', color: '#1f4d3a' }}>{message}</p>
            <Link to="/login" state={{ from: { pathname: from } }}
                style={{ display: 'inline-block', background: '#1f4d3a', color: '#fff', padding: '0.8rem 2rem', borderRadius: 10, fontSize: '1.05rem', fontWeight: 700, textDecoration: 'none' }}>
                {buttonText}
            </Link>
        </div>
    );
}
