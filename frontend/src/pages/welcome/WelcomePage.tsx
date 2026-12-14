import React, { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthBackground } from '../../components/auth/AuthBackground.js';
import { Logo } from '../../components/brand/Logo.js';
import { CATEGORY_COLORS } from '../../components/dashboard/categoryColors.js';

/* ---------- Slide visuals (replay when their slide becomes active) ---------- */

const cardClass =
  'w-64 rounded-3xl bg-white p-5 text-left shadow-[0_1px_2px_rgba(17,17,19,0.04),0_20px_44px_-16px_rgba(17,17,19,0.16)]';

const LogoVisual: React.FC = () => (
  <Logo tile className="w-44 h-44 rounded-[22.5%] shadow-[0_24px_44px_-16px_rgba(17,17,19,0.35),0_2px_8px_rgba(17,17,19,0.08)]" />
);

const BudgetVisual: React.FC = () => {
  const rows = [
    { label: 'Food', pct: 72 },
    { label: 'Transport', pct: 48 },
    { label: 'Shopping', pct: 91 },
  ];
  return (
    <div className={`${cardClass} flex flex-col gap-5`} aria-hidden="true">
      {rows.map((r, i) => (
        <div key={r.label}>
          <div className="flex justify-between text-[13px] text-text-secondary mb-2">
            <span>{r.label}</span>
            <span className="text-text-primary font-semibold">{r.pct}%</span>
          </div>
          <div className="h-2 rounded-full bg-surface-container-high overflow-hidden">
            <div className="wl-bar h-full rounded-full" style={{ width: `${r.pct}%`, background: CATEGORY_COLORS[r.label], animationDelay: `${100 + i * 70}ms` }} />
          </div>
        </div>
      ))}
    </div>
  );
};

const InsightVisual: React.FC = () => {
  const bars = [38, 62, 46, 80, 58, 92, 70];
  return (
    <div className={cardClass} aria-hidden="true">
      <div className="flex items-end justify-between h-32 gap-2">
        {bars.map((h, i) => (
          <div key={i} className={`wl-grow flex-1 rounded-t-lg rounded-b-[3px] ${i === 5 ? 'bg-primary' : 'bg-surface-container-highest'}`} style={{ height: `${h}%`, animationDelay: `${i * 60}ms` }} />
        ))}
      </div>
      <div className="wl-chip mt-4 rounded-full bg-pastel-green px-3 py-2 text-[12.5px] font-medium text-[#1C4A0B]">
        12% less on food this week
      </div>
    </div>
  );
};

const SLIDES = [
  { title: 'Know where every rupee goes', body: 'See all your spending in one clear picture, sorted automatically.', visual: <LogoVisual /> },
  { title: 'Budgets that actually stick', body: 'Set limits for each category and stay ahead before you overspend.', visual: <BudgetVisual /> },
  { title: 'Insights that think for you', body: 'Smart nudges spot patterns and show you simple ways to save.', visual: <InsightVisual /> },
];

interface WelcomePageProps {
  /** False while the logo opening is on screen: the page stays hidden, then enters once it has gone. */
  visible: boolean;
}

export const WelcomePage: React.FC<WelcomePageProps> = ({ visible }) => {
  const navigate = useNavigate();
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  const onScroll = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    setActive(Math.round(el.scrollLeft / el.clientWidth));
  }, []);

  const goTo = (i: number) => scroller.current?.scrollTo({ left: i * scroller.current.clientWidth, behavior: 'smooth' });
  const last = active === SLIDES.length - 1;
  const enter = (step: number): React.CSSProperties => ({ animationDelay: `${step * 60}ms` });

  return (
    <div className="relative min-h-screen min-h-[100dvh] w-full overflow-hidden bg-background text-text-primary flex flex-col">
      <AuthBackground />

      {/* Nothing of the page is shown until the logo opening has gone */}
      <div className={`relative z-10 flex-1 flex flex-col pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] ${visible ? '' : 'invisible'}`} key={visible ? 'page' : 'waiting'}>
        <header className="wl-enter flex items-center justify-between pl-6 pr-3 pt-2">
          <div className="relative flex items-center h-11">
            {/* The first slide already shows the logo large, so the small one joins from the second */}
            <Logo tile className={`absolute left-0 w-9 h-9 rounded-[22.5%] shadow-[0_0_0_1px_rgba(17,17,19,0.07),0_4px_10px_-3px_rgba(17,17,19,0.2)] transition duration-300 ease-out ${active > 0 ? 'opacity-100' : 'opacity-0 scale-90'}`} />
            <span className={`text-[15px] font-semibold tracking-tight transition-transform duration-300 ease-out ${active > 0 ? 'translate-x-[46px]' : ''}`}>Traceit Money</span>
          </div>
          <button
            type="button"
            onClick={() => navigate('/login')}
            className={`h-11 px-3 text-[14px] font-medium text-text-secondary hover:text-text-primary transition-all duration-300 cursor-pointer ${last ? 'opacity-0 pointer-events-none' : ''}`}
          >
            Skip
          </button>
        </header>

        {/* Swipeable slides */}
        <div ref={scroller} onScroll={onScroll} className="wl-scroll flex-1 flex overflow-x-auto snap-x snap-mandatory">
          {SLIDES.map((s, i) => (
            <section key={s.title} className={`w-full shrink-0 snap-center flex flex-col items-center justify-center px-7 text-center ${i === active ? 'wl-active' : ''}`} aria-hidden={i !== active}>
              <div className="wl-enter h-60 flex items-center justify-center" style={enter(0)}>{s.visual}</div>
              <h1 className="wl-enter mt-6 max-w-[320px] text-[30px] leading-9 font-semibold tracking-tight text-balance" style={enter(1)}>{s.title}</h1>
              <p className="wl-enter mt-3 max-w-[310px] text-[15px] leading-6 text-text-secondary" style={enter(2)}>{s.body}</p>
            </section>
          ))}
        </div>

        {/* Dots + actions */}
        <footer className="px-6 w-full max-w-[420px] mx-auto">
          <div className="wl-enter flex justify-center mb-3" style={enter(3)} role="tablist" aria-label="Intro slides">
            {SLIDES.map((s, i) => (
              <button
                key={s.title}
                type="button"
                role="tab"
                aria-selected={i === active}
                aria-label={`Slide ${i + 1}`}
                onClick={() => goTo(i)}
                className="h-8 px-1 flex items-center cursor-pointer"
              >
                <span className={`h-1.5 rounded-full transition-all duration-300 ${i === active ? 'w-6 bg-primary' : 'w-1.5 bg-primary/20'}`} />
              </button>
            ))}
          </div>
          <div className="wl-enter" style={enter(4)}>
            <button
              type="button"
              onClick={() => (last ? navigate('/signup') : goTo(active + 1))}
              className="btn-primary w-full h-[54px] text-[16px] active:scale-[0.98] hover:opacity-90 transition-all duration-200 cursor-pointer"
            >
              {last ? 'Get started' : 'Next'}
            </button>
          </div>
          <div className="wl-enter" style={enter(5)}>
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="mt-3 w-full h-[54px] rounded-full bg-white border border-border-subtle text-[15px] font-medium hover:bg-surface-container-low active:scale-[0.98] transition-all duration-200 cursor-pointer"
            >
              I already have an account
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};

export default WelcomePage;
