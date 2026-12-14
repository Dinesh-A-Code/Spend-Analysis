import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useCloseOnBack } from '../../services/backButton.js';
import { Overlay } from '../../components/common/Overlay.js';
import { LEGAL_LAST_UPDATED, PrivacyPolicyContent, TermsContent } from './legalContent.js';

export type LegalDocument = 'privacy' | 'terms';

const TITLES: Record<LegalDocument, string> = {
  privacy: 'Privacy Policy',
  terms: 'Terms of Service',
};

const LegalBody: React.FC<{ doc: LegalDocument }> = ({ doc }) => (
  <>
    <p className="font-metadata text-metadata text-text-metadata mb-8">Last updated: {LEGAL_LAST_UPDATED}</p>
    {doc === 'privacy' ? <PrivacyPolicyContent /> : <TermsContent />}
  </>
);

const Header: React.FC<{ title: string; onClose: () => void; closeLabel: string; icon: string }> = ({
  title,
  onClose,
  closeLabel,
  icon,
}) => (
  <header className="sticky top-0 z-10 bg-background/95 backdrop-blur border-b border-border-subtle">
    <div className="max-w-2xl mx-auto flex items-center gap-3 px-margin-mobile h-16">
      <button
        type="button"
        onClick={onClose}
        aria-label={closeLabel}
        className="w-10 h-10 -ml-2 rounded-full flex items-center justify-center text-text-primary hover:bg-surface-container transition-colors cursor-pointer"
      >
        <span className="material-symbols-outlined" aria-hidden="true">
          {icon}
        </span>
      </button>
      <h1 className="font-headline-md text-headline-md font-semibold text-text-primary">{title}</h1>
    </div>
  </header>
);

/** Full page at /privacy or /terms, reachable signed in or out. */
export const LegalPage: React.FC<{ doc: LegalDocument }> = ({ doc }) => {
  const navigate = useNavigate();
  const goBack = () => (window.history.length > 1 ? navigate(-1) : navigate('/'));

  return (
    <div className="min-h-screen bg-background text-text-primary">
      <Header title={TITLES[doc]} onClose={goBack} closeLabel="Back" icon="arrow_back" />
      <main className="max-w-2xl mx-auto px-margin-mobile py-8 pb-16">
        <LegalBody doc={doc} />
      </main>
    </div>
  );
};

/**
 * The same document over the current screen, so forms underneath (sign-up,
 * consent) keep what the user has entered. Closes with ✕ or the back button.
 */
export const LegalSheet: React.FC<{ doc: LegalDocument | null; onClose: () => void }> = ({ doc, onClose }) => {
  useCloseOnBack(doc !== null, onClose);
  if (!doc) return null;

  return (
    <Overlay>
    <div
      role="dialog"
      aria-modal="true"
      aria-label={TITLES[doc]}
      className="fixed inset-0 z-[80] bg-background text-text-primary overflow-y-auto"
    >
      <Header title={TITLES[doc]} onClose={onClose} closeLabel="Close" icon="close" />
      <div className="max-w-2xl mx-auto px-margin-mobile py-8 pb-16">
        <LegalBody doc={doc} />
      </div>
    </div>
    </Overlay>
  );
};
