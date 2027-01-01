import React from 'react';
import { reportNotificationEvent } from '../lib/platformApi';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Unexpected error occurred.' };
  }

  componentDidCatch(error: Error) {
    console.error('UI ErrorBoundary caught:', error);
    reportNotificationEvent({
      eventKey: 'system_error_warning',
      severity: 'error',
      title: 'System Error Warning',
      message: (error.message || 'Unexpected UI runtime error occurred.').slice(0, 300),
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#070E16] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#0D1724] border border-slate-800 rounded-3xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-white">Something went wrong</h2>
            <p className="text-sm text-slate-300 break-words font-mono bg-[#070E16] p-3 rounded-xl border border-slate-800">
              {this.state.message}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-5 py-2 text-sm font-bold bg-emerald-400 text-slate-950 rounded-xl hover:bg-emerald-300 transition-colors cursor-pointer"
            >
              Reload <span className="notranslate" translate="no">Earning Pool</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
