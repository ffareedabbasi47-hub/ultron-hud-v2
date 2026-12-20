import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected UI error' };
  }

  componentDidCatch(error: Error) {
    // Log without crashing renderer shell
    console.error('[ULTRON ErrorBoundary]', error);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="w-full h-screen bg-[#070405] text-[#F4F6F9] flex flex-col items-center justify-center p-6 text-center gap-4">
        <div className="w-3 h-3 rounded-full bg-rose-500 shadow-[0_0_16px_rgba(244,63,94,0.9)]" />
        <h2 className="text-lg font-semibold tracking-wide">ULTRON HUD Recovered</h2>
        <p className="text-xs font-mono text-[#94A3B8] max-w-md break-words">{this.state.message}</p>
        <button
          onClick={() => window.location.reload()}
          className="px-4 py-2 rounded-full text-xs font-semibold bg-[#FF2A1F] text-white cursor-pointer"
        >
          Reload HUD
        </button>
      </div>
    );
  }
}
