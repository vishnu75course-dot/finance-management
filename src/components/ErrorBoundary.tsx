/* eslint-disable @typescript-eslint/no-explicit-any */
import React from 'react';

interface EBProps {
  children: React.ReactNode;
}

interface EBState {
  hasError: boolean;
  errorMsg: string;
}

// Class-based Error Boundary — required by React (hooks cannot catch render errors)
// Written as a plain JS-style class to avoid useDefineForClassFields tsconfig issues.
export default class ErrorBoundary extends React.Component {
  declare props: EBProps;
  declare state: EBState;

  constructor(props: EBProps) {
    super(props as any);
    (this as any).state = { hasError: false, errorMsg: '' };
  }

  static getDerivedStateFromError(error: any): EBState {
    return { hasError: true, errorMsg: String(error?.message || 'Unknown error') };
  }

  componentDidCatch(error: any, info: any) {
    console.error('[FinFlow ErrorBoundary]', error, info?.componentStack ?? '');
  }

  render(): React.ReactNode {
    const s = (this as any).state as EBState;
    const p = (this as any).props as EBProps;

    if (s.hasError) {
      return (
        <div style={{
          minHeight: '100vh', display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center',
          background: '#f8fafc', fontFamily: 'sans-serif', padding: 24
        }}>
          <div style={{
            background: 'white', border: '1px solid #e2e8f0', borderRadius: 16,
            padding: 32, maxWidth: 480, width: '100%', textAlign: 'center',
            boxShadow: '0 4px 24px rgba(0,0,0,0.07)'
          }}>
            <div style={{ fontSize: 48, marginBottom: 12 }}>⚠️</div>
            <h2 style={{ fontSize: 20, fontWeight: 700, color: '#0f172a', marginBottom: 8 }}>
              Something went wrong
            </h2>
            <p style={{ fontSize: 14, color: '#64748b', marginBottom: 20, wordBreak: 'break-word' }}>
              {s.errorMsg}
            </p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                onClick={() => { (this as any).setState({ hasError: false, errorMsg: '' }); window.history.back(); }}
                style={{
                  padding: '10px 20px', borderRadius: 10, border: '1px solid #e2e8f0',
                  background: '#f8fafc', color: '#374151', fontWeight: 600, cursor: 'pointer', fontSize: 13
                }}
              >
                ← Go Back
              </button>
              <button
                onClick={() => { window.location.href = '/'; }}
                style={{
                  padding: '10px 20px', borderRadius: 10, border: 'none',
                  background: '#4f46e5', color: 'white', fontWeight: 700, cursor: 'pointer', fontSize: 13
                }}
              >
                Go to Dashboard
              </button>
            </div>
          </div>
        </div>
      );
    }

    return p.children;
  }
}
