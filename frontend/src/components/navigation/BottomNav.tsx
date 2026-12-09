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
      <div className="pointer-events-auto rounded-full bg-[#E9E9EC]/90 backdrop-blur-xl shadow-[0_10px_30px_rgba(17,17,19,0.12)] flex items-center gap-1 p-1.5">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.path)}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`h-12 rounded-full flex items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer active:scale-95 ${
                isActive
                  ? 'bg-white text-text-primary px-4 shadow-[0_2px_10px_rgba(17,17,19,0.1)]'
                  : 'w-12 text-on-surface-variant hover:text-text-primary'
              }`}
            >
              <span className={`material-symbols-outlined text-[22px] ${isActive ? 'icon-filled' : ''}`} aria-hidden="true">
                {item.icon}
              </span>
              {isActive && <span className="text-body-sm font-medium">{item.label}</span>}
            </button>
          );
        })}
      </div>
    </nav>
  );
};

export default BottomNav;
