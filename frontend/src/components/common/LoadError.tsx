import React from 'react';

interface LoadErrorProps {
  message?: string;
  onRetry: () => void;
}

/** Shown when a screen's data could not be loaded, so the user is never left on a blank page. */
export const LoadError: React.FC<LoadErrorProps> = ({ message, onRetry }) => (
  <div role="alert" className="ui-card mx-2 p-6 flex flex-col items-center text-center gap-3">
    <span className="material-symbols-outlined text-3xl text-text-secondary" aria-hidden="true">cloud_off</span>
    <p className="text-body-sm text-text-primary font-medium">Couldn't load your data</p>
    <p className="text-body-sm text-text-secondary">{message || "Check your internet connection and try again."}</p>
    <button type="button" onClick={onRetry} className="chip cursor-pointer active:scale-95 transition-transform">
      Try again
    </button>
  </div>
);
