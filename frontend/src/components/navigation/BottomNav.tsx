import { useLocation, useNavigate } from 'react-router-dom';

interface NavItem {
  id: string;
  label: string;
  icon: string;
  path: string;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', icon: 'home', path: '/dashboard' },
  { id: 'analytics', label: 'Analytics', icon: 'insights', path: '/analytics' },
  { id: 'transactions', label: 'Transactions', icon: 'receipt_long', path: '/transactions' },
  { id: 'budget', label: 'Budget', icon: 'account_balance_wallet', path: '/budget' },
  { id: 'settings', label: 'Settings', icon: 'settings', path: '/settings' },
];

export const BottomNav: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();

  const getActiveTab = (): string => {
    const currentPath = location.pathname;
    if (currentPath === '/dashboard' || currentPath === '/') return 'home';
    if (currentPath.startsWith('/analytics')) return 'analytics';
    if (currentPath.startsWith('/transactions')) return 'transactions';
    if (currentPath.startsWith('/budget')) return 'budget';
    if (currentPath.startsWith('/settings')) return 'settings';
    // AI insights page does NOT activate any primary tab as per AGENTS.md
    return '';
  };

  const activeTab = getActiveTab();

  return (
    <nav
      aria-label="Main Navigation"
      className="fixed bottom-6 left-0 right-0 z-50 flex justify-center items-center px-4 pointer-events-none"
    >
      <div className="pointer-events-auto rounded-full bg-[#151517]/90 backdrop-blur-xl border border-white/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_16px_40px_rgba(0,0,0,0.6)] flex items-center gap-2 p-2">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.path)}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`w-12 h-12 rounded-full flex items-center justify-center transition-all duration-200 cursor-pointer active:scale-95 ${
                isActive
                  ? 'bg-[#F5F5F5] text-[#0E0E10] shadow-[0_4px_14px_rgba(0,0,0,0.5)]'
                  : 'bg-gradient-to-b from-white/[0.09] to-white/[0.02] border border-white/[0.06] text-[#E4E4E7] hover:from-white/[0.14]'
              }`}
            >
              <span className={`material-symbols-outlined text-[22px] ${isActive ? 'icon-filled' : ''}`} aria-hidden="true">
                {item.icon}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default BottomNav;
