import React, { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

/* ---------- Slide visuals (pure SVG/CSS, no icon font, replay when the slide becomes active) ---------- */

const RING_DASHES = Array.from({ length: 48 }, (_, i) => {
  const a = (i / 48) * Math.PI * 2 - Math.PI / 2;
  const outer = i % 2 === 0 ? 78 : 68;
  const colors = ['#FFFFFF', '#60A5FA', '#FFFFFF', '#A78BFA', '#FFFFFF', '#4ADE80'];
  return {
    x1: 100 + Math.cos(a) * 52,
    y1: 100 + Math.sin(a) * 52,
    x2: 100 + Math.cos(a) * outer,
    y2: 100 + Math.sin(a) * outer,
    color: colors[Math.floor((i / 48) * colors.length)],
  };
});

const RingVisual: React.FC = () => (
  <svg viewBox="0 0 200 200" className="w-60 h-60" aria-hidden="true">
    <g className="wl-ring">
      {RING_DASHES.map((d, i) => (
        <line key={i} x1={d.x1} y1={d.y1} x2={d.x2} y2={d.y2} pathLength={1} stroke={d.color} strokeWidth={3.5} strokeLinecap="round" className="wl-dash" style={{ animationDelay: `${i * 16}ms` }} />
      ))}
    </g>
    <g className="wl-pop">
      <circle cx="100" cy="100" r="34" fill="#FFFFFF" />
      <text x="100" y="113" textAnchor="middle" fontSize="36" fontWeight="600" fill="#0B0B0D" fontFamily="Inter, sans-serif">₹</text>
    </g>
  </svg>
);

const BudgetVisual: React.FC = () => {
  const rows = [
    { label: 'Food', pct: 72, color: '#4ADE80' },
    { label: 'Travel', pct: 48, color: '#60A5FA' },
    { label: 'Shopping', pct: 91, color: '#FBBF24' },
  ];
  return (
    <div className="w-64 rounded-3xl bg-white/[0.06] border border-white/10 backdrop-blur p-5 flex flex-col gap-5" aria-hidden="true">
      {rows.map((r, i) => (
        <div key={r.label}>
          <div className="flex justify-between text-[13px] text-white/70 mb-2">
            <span>{r.label}</span>
            <span className="text-white font-medium">{r.pct}%</span>
          </div>
          <div className="h-2 rounded-full bg-white/10 overflow-hidden">
            <div className="wl-bar h-full rounded-full" style={{ width: `${r.pct}%`, background: r.color, animationDelay: `${150 + i * 150}ms` }} />
          </div>
        </div>
      ))}
    </div>
  );
};

const InsightVisual: React.FC = () => {
  const bars = [38, 62, 46, 80, 58, 92, 70];
  return (
    <div className="w-64 rounded-3xl bg-white/[0.06] border border-white/10 backdrop-blur p-5" aria-hidden="true">
      <div className="flex items-end justify-between h-32 gap-2">
        {bars.map((h, i) => (
          <div key={i} className="wl-grow flex-1 rounded-t-lg" style={{ height: `${h}%`, background: i === 5 ? '#A78BFA' : 'rgba(255,255,255,0.22)', animationDelay: `${i * 80}ms` }} />
        ))}
      </div>
      <div className="wl-chip mt-4 flex items-center gap-2 rounded-full bg-white/10 px-3 py-2 text-[12px] text-white/90 w-fit">
        <span className="w-1.5 h-1.5 rounded-full bg-[#4ADE80]" />
        You spent 12% less on food this week
      </div>
    </div>
  );
};

const SLIDES = [
  { title: 'Know where every rupee goes', body: 'See all your spending in one clear picture, sorted automatically.', visual: <RingVisual /> },
  { title: 'Budgets that actually stick', body: 'Set limits for each category and stay ahead before you overspend.', visual: <BudgetVisual /> },
  { title: 'Insights that think for you', body: 'Smart nudges spot patterns and show you simple ways to save.', visual: <InsightVisual /> },
];

export const WelcomePage: React.FC = () => {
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

  return (
    <div className="wl-page relative min-h-screen min-h-[100dvh] w-full overflow-hidden bg-[#0B0B0D] text-white flex flex-col pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      {/* Soft aurora glow behind the content */}
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="wl-glow wl-glow-a" />
        <div className="wl-glow wl-glow-b" />
      </div>

      {/* Top bar */}
      <header className="relative z-10 flex items-center justify-between px-6 pt-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-white flex items-center justify-center">
            <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
              <circle cx="12" cy="12" r="7" fill="none" stroke="#0B0B0D" strokeWidth="3" />
              <circle cx="12" cy="12" r="2" fill="#0B0B0D" />
            </svg>
          </div>
          <span className="text-[15px] font-semibold tracking-tight">Spend Analysis</span>
        </div>
        <button
          type="button"
          onClick={() => navigate('/login')}
          className={`text-[14px] text-white/60 hover:text-white transition-all duration-300 cursor-pointer ${last ? 'opacity-0 pointer-events-none' : ''}`}
        >
          Skip
        </button>
      </header>

      {/* Swipeable slides */}
      <div ref={scroller} onScroll={onScroll} className="wl-scroll relative z-10 flex-1 flex overflow-x-auto snap-x snap-mandatory">
        {SLIDES.map((s, i) => (
          <section key={s.title} className="w-full shrink-0 snap-center flex flex-col items-center justify-center px-8 text-center" aria-hidden={i !== active}>
            <div className={`wl-visual ${i === active ? 'wl-active' : ''} h-[260px] flex items-center justify-center`}>{s.visual}</div>
            <div className={`wl-copy ${i === active ? 'wl-active' : ''} mt-10 max-w-[340px]`}>
              <h1 className="text-[32px] leading-[38px] font-semibold tracking-tight">{s.title}</h1>
              <p className="mt-3 text-[15px] leading-6 text-white/60">{s.body}</p>
            </div>
          </section>
        ))}
      </div>

      {/* Dots + actions */}
      <footer className="relative z-10 px-6 w-full max-w-[420px] mx-auto">
        <div className="flex justify-center gap-2 mb-6" role="tablist" aria-label="Intro slides">
          {SLIDES.map((s, i) => (
            <button
              key={s.title}
              type="button"
              role="tab"
              aria-selected={i === active}
              aria-label={`Slide ${i + 1}`}
              onClick={() => goTo(i)}
              className={`h-1.5 rounded-full transition-all duration-500 cursor-pointer ${i === active ? 'w-7 bg-white' : 'w-1.5 bg-white/25'}`}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={() => (last ? navigate('/signup') : goTo(active + 1))}
          className="w-full h-[54px] rounded-full bg-white text-[#0B0B0D] text-[16px] font-semibold active:scale-[0.98] hover:bg-white/90 transition-all duration-200 cursor-pointer"
        >
          {last ? 'Get started' : 'Next'}
        </button>
        <button
          type="button"
          onClick={() => navigate('/login')}
          className="mt-3 w-full h-[54px] rounded-full border border-white/15 text-white text-[15px] font-medium hover:bg-white/5 active:scale-[0.98] transition-all duration-200 cursor-pointer"
        >
          I already have an account
        </button>
      </footer>
    </div>
  );
};

export default WelcomePage;
