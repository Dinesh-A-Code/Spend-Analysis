import React from 'react';

/** Drifting pastel blobs + faint dot grid used behind the welcome, login and signup screens. */
export const AuthBackground: React.FC = () => (
  <div className="pointer-events-none absolute inset-0" aria-hidden="true">
    <div className="auth-blob auth-blob-a -top-24 -left-20 w-[340px] h-[340px] bg-pastel-blue" />
    <div className="auth-blob auth-blob-b -bottom-28 -right-16 w-[360px] h-[360px] bg-pastel-green" />
    <div className="auth-blob auth-blob-c top-[38%] -right-28 w-[260px] h-[260px] bg-pastel-yellow" />
    <div className="auth-blob auth-blob-a bottom-[18%] -left-24 w-[220px] h-[220px] bg-pastel-red opacity-60" />
    <div className="auth-dots absolute inset-0" />
  </div>
);

/** Inline style for the staggered entrance: each step rises in a little after the previous one. */
export const rise = (step: number): React.CSSProperties => ({ animationDelay: `${120 + step * 70}ms` });
