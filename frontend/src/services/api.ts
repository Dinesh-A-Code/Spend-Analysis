/// <reference types="vite/client" />
import type {
  ApiResponse,
  AuthResponse,
  ConnectedAccount,
  Period,
  Transaction,
  UPISpendingAnalysisResponse,
  AIInsight,
  BudgetOverview,
  BudgetStatusItem,
  User,
  AnalyticsSummary,
  MonthlyTrendItem,
  StatementSummary,
} from '../types/index.js';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');
const TOKEN_KEY = 'spend_analysis_token';
/** The date Home opened on last time (a date only, no amounts), so the next start can load faster. */
export const LAST_DATE_KEY = 'traceit_last_open_date';

/** An API failure. `status` is the HTTP status, or 0 when the server could not be reached. */
export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Today in the phone's own time zone, YYYY-MM-DD (the default date when a screen does not pass one). */
function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

class ApiService {
  private token: string | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      this.token = localStorage.getItem(TOKEN_KEY);
    }
  }

  public setToken(token: string | null): void {
    this.token = token;
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(LAST_DATE_KEY);
    }
  }

  public getToken(): string | null {
    if (!this.token && typeof window !== 'undefined') {
      this.token = localStorage.getItem(TOKEN_KEY);
    }
    return this.token;
  }

  /*
   * Short-lived memory of GET responses, so moving between screens shows data
   * instantly instead of a loading spinner. A remembered answer is used for up
   * to 5 minutes and refreshed quietly in the background once it is 20 seconds
   * old. Any change (POST/PUT/DELETE) or logout clears everything.
   */
  private cache = new Map<string, { at: number; data: unknown }>();
  private inflight = new Map<string, Promise<unknown>>();
  private static readonly CACHE_MAX_AGE_MS = 5 * 60_000;
  private static readonly CACHE_REFRESH_AFTER_MS = 20_000;

  public clearCache(): void {
    this.cache.clear();
    this.inflight.clear();
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const method = (options.method || 'GET').toUpperCase();
    // Session checks always go to the server
    if (method !== 'GET' || endpoint === '/auth/me') {
      const result = await this.send<T>(endpoint, options);
      if (method !== 'GET') this.clearCache();
      return result;
    }

    const key = `${this.getToken() ?? ''} ${endpoint}`;
    const fetchFresh = (): Promise<T> => {
      const pending = this.inflight.get(key);
      if (pending) return pending as Promise<T>;
      const promise = this.send<T>(endpoint, options)
        .then((data) => {
          this.cache.set(key, { at: Date.now(), data });
          return data;
        })
        .finally(() => this.inflight.delete(key));
      this.inflight.set(key, promise);
      return promise;
    };

    const cached = this.cache.get(key);
    const age = cached ? Date.now() - cached.at : Infinity;
    if (cached && age < ApiService.CACHE_MAX_AGE_MS) {
      if (age > ApiService.CACHE_REFRESH_AFTER_MS) void fetchFresh().catch(() => {});
      return cached.data as T;
    }
    return fetchFresh();
  }

  /** Loads the main screens' data in the background so opening them is instant. */
  public prefetchMainScreens(date: string): void {
    const warm = (p: Promise<unknown>) => void p.catch(() => {});
    warm(this.getUPIAnalysis('monthly', date));
    warm(this.getTrends());
    warm(this.getInsights());
    warm(this.getTransactions({ period: 'monthly', date }));
    warm(this.getBudgets(date));
    warm(this.getAccounts());
  }

  private async send<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string>),
    };

    const token = this.getToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers,
      });
    } catch {
      // Tell the offline banner: the phone may report "online" while nothing can actually be reached
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('app:network-error'));
      throw new ApiError("Can't reach Traceit Money. Check your internet connection and try again.", 0);
    }
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('app:network-ok'));

    let data: ApiResponse<T>;
    try {
      data = await response.json();
    } catch {
      throw new ApiError(`The server returned an unexpected response (status ${response.status}).`, response.status);
    }

    if (!response.ok || !data.success) {
      const errorMessage =
        data.error || data.message || `Request failed with status ${response.status}`;
      throw new ApiError(errorMessage, response.status);
    }

    return (data.data !== undefined ? data.data : (data as unknown as T)) as T;
  }

  // --- Auth Endpoints ---

  public async signup(params: {
    name: string;
    email: string;
    password: string;
    phone: string;
    monthly_income?: number;
    savings_target?: number;
  }): Promise<AuthResponse> {
    const result = await this.request<AuthResponse>('/auth/signup', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    this.setToken(result.token);
    return result;
  }

  public async login(params: {
    email: string;
    password: string;
  }): Promise<AuthResponse> {
    const result = await this.request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    this.setToken(result.token);
    return result;
  }

  public async logout(): Promise<void> {
    try {
      await this.request<{ message: string }>('/auth/logout', {
        method: 'POST',
      });
    } catch {
      // Proceed with local logout regardless of network error
    } finally {
      this.setToken(null);
      this.clearCache();
    }
  }

  public async getMe(): Promise<{ user: User }> {
    return this.request<{ user: User }>('/auth/me', {
      method: 'GET',
    });
  }

  public async updateProfile(params: {
    name?: string;
    phone?: string;
    email?: string;
    current_password?: string;
    monthly_income?: number;
    savings_target?: number;
  }): Promise<{ user: User }> {
    return this.request<{ user: User }>('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(params),
    });
  }

  // --- Accounts & Mock AA Endpoints ---

  public async getAccounts(): Promise<{ accounts: ConnectedAccount[] }> {
    return this.request<{ accounts: ConnectedAccount[] }>('/accounts', {
      method: 'GET',
    });
  }

  public async connectMockAccount(institution_name: string): Promise<{
    account: ConnectedAccount;
    message: string;
  }> {
    return this.request<{
      account: ConnectedAccount;
      message: string;
    }>('/accounts/connect-mock', {
      method: 'POST',
      body: JSON.stringify({ institution_name }),
    });
  }

  public async revokeConsent(accountId: number): Promise<{
    account: ConnectedAccount;
    message: string;
  }> {
    return this.request<{
      account: ConnectedAccount;
      message: string;
    }>(`/accounts/${accountId}/revoke-consent`, {
      method: 'POST',
    });
  }

  public async deleteFinancialData(): Promise<{
    success: boolean;
    deletedCount?: { transactions: number; accounts: number };
    message: string;
  }> {
    return this.request<{
      success: boolean;
      deletedCount?: { transactions: number; accounts: number };
      message: string;
    }>('/user/financial-data', {
      method: 'DELETE',
    });
  }

  // --- Uploaded bank statements ---

  /** Sends statement rows in small batches; resolves with the combined counts. */
  public async importStatement(
    transactions: Array<{ date: string; description: string; amount: number; type: 'Debit' | 'Credit'; occurrence: number; ref?: string }>,
    app: 'Google Pay' | 'PhonePe' | 'Paytm' | null,
    onProgress?: (done: number, total: number) => void
  ): Promise<{ insertedCount: number; skippedDuplicates: number; appsMatched: number; invalidRows: number }> {
    const BATCH = 200; // keeps each request well under the server's size limit
    const total = { insertedCount: 0, skippedDuplicates: 0, appsMatched: 0, invalidRows: 0 };
    const rows = transactions.map((t) => ({ ...t, description: t.description.slice(0, 200) }));
    for (let i = 0; i < transactions.length; i += BATCH) {
      const part = await this.request<typeof total>('/transactions/import', {
        method: 'POST',
        body: JSON.stringify({ transactions: rows.slice(i, i + BATCH), ...(app ? { app } : {}) }),
      });
      total.insertedCount += part.insertedCount;
      total.skippedDuplicates += part.skippedDuplicates;
      total.appsMatched += part.appsMatched ?? 0;
      total.invalidRows += part.invalidRows;
      onProgress?.(Math.min(i + BATCH, transactions.length), transactions.length);
    }
    return total;
  }

  /** Payments read from UPI app notifications on this phone. */
  public async addPaymentAlerts(
    payments: Array<{ app: string; amount: number; type: 'Debit' | 'Credit'; merchant: string; at: number; ref?: string }>
  ): Promise<{ insertedCount: number; skippedDuplicates: number; invalidRows: number }> {
    return this.request('/transactions/alerts', { method: 'POST', body: JSON.stringify({ payments }) });
  }

  /** Once the whole statement is saved: sets a starting plan from usual spending and brings insights up to date. */
  public async finishImport(): Promise<{ planCreated: boolean }> {
    return this.request<{ planCreated: boolean }>('/transactions/import/finish', { method: 'POST', body: '{}' });
  }

  public async getStatementSummary(): Promise<{ summary: StatementSummary | null }> {
    return this.request<{ summary: StatementSummary | null }>('/transactions/statement-summary', {
      method: 'GET',
    });
  }

  // --- Analytics & UPI Drill-Down Endpoints ---

  public async getUPIAnalysis(
    period: Period = 'daily',
    date: string = localToday()
  ): Promise<UPISpendingAnalysisResponse> {
    return this.request<UPISpendingAnalysisResponse>(
      `/analytics/upi?period=${period}&date=${date}`,
      { method: 'GET' }
    );
  }

  /** The date the app should open on: the user's latest transaction, never in the future. */
  public async getAnchorDate(): Promise<string> {
    const res = await this.request<{ date: string }>('/transactions/anchor', { method: 'GET' });
    return res.date;
  }

  /** Adds one transaction by hand (cash, a missed UPI payment...). */
  public async addTransaction(input: {
    date: string;
    amount: number;
    type: 'Debit' | 'Credit';
    merchant: string;
    category?: string;
    note?: string;
  }): Promise<{ transaction: Transaction }> {
    return this.request<{ transaction: Transaction }>('/transactions', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  public async getTransactions(params?: {
    period?: Period;
    date?: string;
    payment_source?: string;
    category?: string;
  }): Promise<{ transactions: Transaction[] }> {
    const query = new URLSearchParams();
    if (params?.period) query.append('period', params.period);
    if (params?.date) query.append('date', params.date);
    if (params?.payment_source) query.append('payment_source', params.payment_source);
    if (params?.category) query.append('category', params.category);

    const queryString = query.toString();
    const endpoint = queryString ? `/transactions?${queryString}` : '/transactions';
    return this.request<{ transactions: Transaction[] }>(endpoint, { method: 'GET' });
  }

  public async getBudgets(date: string = localToday()): Promise<BudgetOverview> {
    return this.request<BudgetOverview>(`/budgets?date=${date}`, {
      method: 'GET',
    });
  }

  public async updateBudget(category: string, limit_amount: number): Promise<{ budget: BudgetStatusItem; message: string }> {
    return this.request<{ budget: BudgetStatusItem; message: string }>(`/budgets/${encodeURIComponent(category)}`, {
      method: 'PUT',
      body: JSON.stringify({ limit_amount }),
    });
  }

  public async getAnalyticsSummary(
    period: Period = 'monthly',
    date: string = localToday()
  ): Promise<AnalyticsSummary> {
    return this.request<AnalyticsSummary>(
      `/analytics/summary?period=${period}&date=${date}`,
      { method: 'GET' }
    );
  }

  public async getTrends(): Promise<{ trends: MonthlyTrendItem[] }> {
    const res = await this.request<{ trends: MonthlyTrendItem[] }>('/analytics/trends', {
      method: 'GET',
    });
    const normalized = (res.trends || []).map((t) => ({
      ...t,
      month: t.month,
      month_name: t.month_name || (typeof t.month === 'string' ? t.month : ''),
      expenses: Number(t.total_expenses ?? t.expenses ?? 0),
      total_expenses: Number(t.total_expenses ?? t.expenses ?? 0),
      income: Number(t.total_income ?? t.income ?? 0),
      total_income: Number(t.total_income ?? t.income ?? 0),
      savings: Number(t.savings ?? 0),
    }));
    return { trends: normalized };
  }

  public async getInsights(): Promise<{ insights: AIInsight[] }> {
    return this.request<{ insights: AIInsight[] }>('/insights', {
      method: 'GET',
    });
  }

  public async dismissInsight(id: number): Promise<{ insight: AIInsight }> {
    return this.request<{ insight: AIInsight }>(`/insights/${id}/dismiss`, {
      method: 'POST',
    });
  }
}

export const api = new ApiService();

