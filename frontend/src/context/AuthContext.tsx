import { createContext, useContext, useState, useEffect, useCallback, type ReactNode, type Dispatch, type SetStateAction } from 'react';
import { api, ApiError } from '../services/api.js';
import { isConnectedBank } from '../services/accounts.js';
import { turnOffAlerts } from '../services/paymentAlerts.js';
import type { User, ConnectedAccount } from '../types/index.js';

interface OnboardingTempState {
  fullName: string;
  monthlyIncome: string;
  savingsTarget: string;
  selectedPreferences: string[];
  selectedInstitution: string;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  accounts: ConnectedAccount[];
  hasConnectedAccount: boolean;
  /** A real bank is connected right now (an uploaded statement does not count). Only one bank is allowed. */
  hasConnectedBank: boolean;
  isLoading: boolean;
  isAuthenticated: boolean;
  /** True when the saved session could not be checked because the server was unreachable. */
  connectionError: boolean;
  retryConnection: () => Promise<void>;
  onboardingState: OnboardingTempState;
  setOnboardingState: Dispatch<SetStateAction<OnboardingTempState>>;
  login: (params: { email: string; password: string }) => Promise<ConnectedAccount[]>;
  signup: (params: {
    name: string;
    email: string;
    password: string;
    phone: string;
    monthly_income?: number;
    savings_target?: number;
  }) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (params: {
    name?: string;
    phone?: string;
    email?: string;
    current_password?: string;
    monthly_income?: number;
    savings_target?: number;
  }) => Promise<void>;
  refreshAccounts: () => Promise<void>;
  connectAccount: (institutionName: string) => Promise<ConnectedAccount>;
}

const defaultOnboardingState: OnboardingTempState = {
  fullName: '',
  monthlyIncome: '',
  savingsTarget: '',
  selectedPreferences: ['Save more'],
  selectedInstitution: 'ICICI Bank',
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(() => api.getToken());
  const [accounts, setAccounts] = useState<ConnectedAccount[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [connectionError, setConnectionError] = useState<boolean>(false);
  const [onboardingState, setOnboardingState] = useState<OnboardingTempState>(defaultOnboardingState);

  const refreshAccounts = useCallback(async () => {
    if (!api.getToken()) {
      setAccounts([]);
      return;
    }
    try {
      const response = await api.getAccounts();
      setAccounts(response.accounts || []);
    } catch {
      setAccounts([]);
    }
  }, []);

  const loadCurrentUser = useCallback(async () => {
    const currentToken = api.getToken();
    if (!currentToken) {
      setUser(null);
      setAccounts([]);
      setIsLoading(false);
      return;
    }

    try {
      // Together, not one after the other: each round trip adds about a second to startup
      const [{ user: profile }] = await Promise.all([api.getMe(), refreshAccounts()]);
      setUser(profile);
      setOnboardingState((prev) => ({
        ...prev,
        fullName: profile.name || prev.fullName,
        monthlyIncome: profile.monthly_income ? String(profile.monthly_income) : prev.monthlyIncome,
        savingsTarget: profile.savings_target ? String(profile.savings_target) : prev.savingsTarget,
      }));
      setConnectionError(false);
    } catch (err) {
      // Only a rejected token ends the session. A network or server failure keeps
      // the saved login so a weak connection doesn't sign the user out.
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        api.setToken(null);
        setToken(null);
        setUser(null);
        setAccounts([]);
        setConnectionError(false);
      } else {
        setConnectionError(true);
      }
    } finally {
      setIsLoading(false);
    }
  }, [refreshAccounts]);

  useEffect(() => {
    loadCurrentUser();
  }, [loadCurrentUser]);

  const retryConnection = useCallback(async () => {
    setIsLoading(true);
    await loadCurrentUser();
  }, [loadCurrentUser]);

  // Note: login/signup deliberately do NOT toggle the global isLoading flag.
  // AppRoutes replaces the whole tree with a spinner while isLoading is true, which
  // unmounts the Login/Signup forms and discards their error message and field values.
  // The pages track their own isSubmitting state instead.
  const login = async (params: { email: string; password: string }): Promise<ConnectedAccount[]> => {
    // api.login stores the token, so accounts can be fetched before any auth state is
    // committed; all state is then set together so route guards see a complete session.
    const result = await api.login(params);
    const accountsRes = await api.getAccounts();
    const userAccounts = accountsRes.accounts || [];
    setUser(result.user);
    setToken(result.token);
    setOnboardingState((prev) => ({
      ...prev,
      fullName: result.user.name || prev.fullName,
      monthlyIncome: result.user.monthly_income ? String(result.user.monthly_income) : '',
      savingsTarget: result.user.savings_target ? String(result.user.savings_target) : '',
    }));
    setAccounts(userAccounts);
    return userAccounts;
  };

  const signup = async (params: {
    name: string;
    email: string;
    password: string;
    phone: string;
    monthly_income?: number;
    savings_target?: number;
  }): Promise<void> => {
    const result = await api.signup(params);
    await refreshAccounts();
    setUser(result.user);
    setToken(result.token);
    setOnboardingState((prev) => ({
      ...prev,
      fullName: result.user.name,
    }));
  };

  const logout = async (): Promise<void> => {
    setIsLoading(true);
    try {
      // The next person to log in on this phone must not receive these payments
      await turnOffAlerts().catch(() => undefined);
      await api.logout();
    } finally {
      setUser(null);
      setToken(null);
      setAccounts([]);
      setOnboardingState(defaultOnboardingState);
      setIsLoading(false);
    }
  };

  const updateProfile = async (params: {
    name?: string;
    phone?: string;
    email?: string;
    current_password?: string;
    monthly_income?: number;
    savings_target?: number;
  }): Promise<void> => {
    const { user: updatedUser } = await api.updateProfile(params);
    setUser(updatedUser);
  };

  const connectAccount = async (institutionName: string): Promise<ConnectedAccount> => {
    const result = await api.connectMockAccount(institutionName);
    await refreshAccounts();
    return result.account;
  };

  const hasConnectedAccount = accounts.some((acc) => acc.consent_granted === 1);
  const hasConnectedBank = accounts.some(isConnectedBank);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        accounts,
        hasConnectedAccount,
        hasConnectedBank,
        isLoading,
        isAuthenticated: !!user && !!token,
        connectionError,
        retryConnection,
        onboardingState,
        setOnboardingState,
        login,
        signup,
        logout,
        updateProfile,
        refreshAccounts,
        connectAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
