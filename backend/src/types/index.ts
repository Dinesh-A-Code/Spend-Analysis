export type PaymentSource = 'Google Pay' | 'PhonePe' | 'Paytm' | 'Unknown/Other';

export type Category =
  | 'Food'
  | 'Shopping'
  | 'Transport'
  | 'Bills'
  | 'Education'
  | 'Entertainment'
  | 'Health'
  | 'Investments'
  | 'Subscriptions'
  | 'Other';

export type TransactionType = 'Debit' | 'Credit';

export type AccountType = 'Savings' | 'Credit Card';

export type InsightType = 'Pattern' | 'Recommendation' | 'Alert';

export type Period = 'daily' | 'weekly' | 'monthly';

export interface User {
  id: number;
  email: string;
  password_hash: string;
  name: string;
  phone?: string | null;
  monthly_income: number;
  savings_target: number;
  created_at: string;
  updated_at: string;
}

export interface UserProfileResponse {
  id: number;
  email: string;
  name: string;
  /** Indian mobile number as +91XXXXXXXXXX, or null when not given. */
  phone: string | null;
  monthly_income: number;
  savings_target: number;
  created_at: string;
}

export interface ConnectedAccount {
  id: number;
  user_id: number;
  institution_name: string;
  account_number_masked: string;
  account_type: AccountType;
  consent_granted: number;
  consent_id: string;
  consent_expiry: string;
  provider_id?: string;
  created_at: string;
}

export interface Transaction {
  id: number;
  account_id: number;
  user_id: number;
  transaction_date: string;
  description: string;
  amount: number;
  type: TransactionType;
  merchant: string;
  payment_source: PaymentSource;
  category: Category;
  external_transaction_id?: string | null;
  created_at: string;
}

export interface Budget {
  id: number;
  user_id: number;
  category: Category;
  limit_amount: number;
  created_at: string;
}

export interface AIInsight {
  id: number;
  user_id: number;
  category: string;
  insight_text: string;
  insight_type: InsightType;
  trigger_metric_value: number | null;
  is_dismissed: number;
  generated_at: string;
}

export interface AuthTokenPayload {
  userId: number;
  email: string;
  /** Unique token ID, used to revoke this token at logout (absent on tokens issued before revocation existed). */
  jti?: string;
  /** Expiry, seconds since the epoch (set by jsonwebtoken). */
  exp?: number;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}
