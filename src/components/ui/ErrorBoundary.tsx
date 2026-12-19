import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let message = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(message);
      if (parsed && parsed.error) message = parsed.error;
    } catch {
      // Keep original message
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error): void {
    console.error('ErrorBoundary caught error:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F0F2F5] dark:bg-[#18191A] p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#242526] border border-slate-200 dark:border-[#3A3B3C] rounded-xl p-8 text-center">
            <div className="w-12 h-12 rounded-full bg-red-50 dark:bg-red-900/20 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto mb-4">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h2 className="text-lg font-bold text-[#050505] dark:text-[#E4E6EB] mb-2">
              Something went wrong
            </h2>
            <p className="text-sm text-[#65676B] dark:text-[#B0B3B8] mb-6">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1877F2] hover:bg-[#0866FF] text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              Reload SocialConnect
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
