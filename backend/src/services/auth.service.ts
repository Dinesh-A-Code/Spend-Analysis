import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { db } from '../db/database.js';

/**
 * An auth failure caused by the user's input (bad credentials, invalid fields,
 * duplicate email). Anything else thrown from this service is an internal or
 * infrastructure failure (e.g. database unreachable) and must not be reported
 * to the client as "invalid credentials".
 */
export class AuthValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthValidationError';
  }
}
import {
  type User,
  type UserProfileResponse,
  type AuthTokenPayload
} from '../types/index.js';

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production') {
    if (!secret || secret.trim().length < 32) {
      throw new Error('[Fatal Security Error]: In production mode, JWT_SECRET must be explicitly provided in environment variables with at least 32 characters.');
    }
    return secret;
  }
  // Development / Test fallback
  return secret || 'spend_analysis_dev_jwt_secret_not_for_production_2026';
}

const JWT_EXPIRES_IN = '7d';

export class AuthService {
  public static generateToken(payload: AuthTokenPayload): string {
    return jwt.sign(payload, getJwtSecret(), { expiresIn: JWT_EXPIRES_IN, jwtid: randomUUID() });
  }

  /** Records a token as logged out until it would have expired anyway. */
  public static async revokeToken(jti: string, expSeconds: number): Promise<void> {
    await db.query('DELETE FROM revoked_tokens WHERE expires_at < $1', [new Date().toISOString()]);
    await db.query(
      'INSERT INTO revoked_tokens (jti, expires_at) VALUES ($1, $2) ON CONFLICT (jti) DO NOTHING',
      [jti, new Date(expSeconds * 1000).toISOString()]
    );
  }

  public static async isTokenRevoked(jti: string): Promise<boolean> {
    const row = await db.queryOne('SELECT jti FROM revoked_tokens WHERE jti = $1', [jti]);
    return row !== undefined;
  }

  public static async signup(data: {
    name: string;
    email: string;
    password: string;
    phone?: unknown;
    monthly_income?: number;
    savings_target?: number;
  }): Promise<{ user: UserProfileResponse; token: string }> {
    const email = data.email.trim().toLowerCase();
    const name = data.name.trim();
    // Stored in E.164 form (+91XXXXXXXXXX); throws on an invalid number
    const phone = data.phone === undefined ? null : normalizeIndianMobile(data.phone);

    if (!email || !email.includes('@')) {
      throw new AuthValidationError('Please provide a valid email address.');
    }

    if (!data.password || data.password.length < 6) {
      throw new AuthValidationError('Password must be at least 6 characters long.');
    }

    if (!name) {
      throw new AuthValidationError('Name is required.');
    }

    // Check if user exists
    const existing = await db.queryOne<{ id: number }>('SELECT id FROM users WHERE email = $1', [email]);
    if (existing) {
      throw new AuthValidationError('An account with this email already exists.');
    }

    // Hash password
    const salt = bcrypt.genSaltSync(10);
    const passwordHash = bcrypt.hashSync(data.password, salt);

    const monthlyIncome = data.monthly_income ?? 0;
    const savingsTarget = data.savings_target ?? 0;

    await db.query(`
      INSERT INTO users (email, password_hash, name, phone, monthly_income, savings_target)
      VALUES ($1, $2, $3, $4, $5, $6)
    `, [email, passwordHash, name, phone, monthlyIncome, savingsTarget]);

    const newUser = await db.queryOne<UserProfileResponse>(`
      SELECT id, email, name, phone, monthly_income, savings_target, created_at
      FROM users WHERE email = $1
    `, [email]);

    if (!newUser) {
      throw new Error('Failed to create user account.');
    }

    const token = this.generateToken({ userId: newUser.id, email: newUser.email });

    return { user: newUser, token };
  }

  public static async login(data: {
    email: string;
    password: string;
  }): Promise<{ user: UserProfileResponse; token: string }> {
    const email = data.email.trim().toLowerCase();

    if (!email || !data.password) {
      throw new AuthValidationError('Email and password are required.');
    }

    const user = await db.queryOne<User>(`
      SELECT id, email, password_hash, name, phone, monthly_income, savings_target, created_at, updated_at
      FROM users WHERE email = $1
    `, [email]);

    if (!user) {
      throw new AuthValidationError('Invalid email or password.');
    }

    const isMatch = bcrypt.compareSync(data.password, user.password_hash);
    if (!isMatch) {
      throw new AuthValidationError('Invalid email or password.');
    }

    const token = this.generateToken({ userId: user.id, email: user.email });

    const userProfile: UserProfileResponse = {
      id: user.id,
      email: user.email,
      name: user.name,
      phone: user.phone ?? null,
      monthly_income: Number(user.monthly_income),
      savings_target: Number(user.savings_target),
      created_at: user.created_at
    };

    return { user: userProfile, token };
  }

  public static async getUserProfile(userId: number): Promise<UserProfileResponse> {
    const user = await db.queryOne<UserProfileResponse>(`
      SELECT id, email, name, phone, monthly_income, savings_target, created_at
      FROM users WHERE id = $1
    `, [userId]);

    if (!user) {
      throw new Error('User not found.');
    }

    return {
      ...user,
      phone: user.phone ?? null,
      monthly_income: Number(user.monthly_income),
      savings_target: Number(user.savings_target),
    };
  }

  /**
   * Updates the fields that are present in `data`. Every field is validated;
   * changing the email (the login name) also requires the current password.
   */
  public static async updateUserProfile(userId: number, data: {
    name?: unknown;
    phone?: unknown;
    email?: unknown;
    current_password?: unknown;
    monthly_income?: unknown;
    savings_target?: unknown;
  }): Promise<UserProfileResponse> {
    const current = await this.getUserProfile(userId);

    let name = current.name;
    if (data.name !== undefined) {
      name = typeof data.name === 'string' ? data.name.trim() : '';
      if (!name) throw new AuthValidationError('Name is required.');
      if (name.length > 80) throw new AuthValidationError('Name must be 80 characters or fewer.');
    }

    let phone = current.phone;
    if (data.phone !== undefined) {
      phone = normalizeIndianMobile(data.phone);
    }

    const amount = (value: unknown, label: string, fallback: number): number => {
      if (value === undefined) return fallback;
      const n = typeof value === 'string' && value.trim() === '' ? 0 : Number(value);
      if (!Number.isFinite(n) || n < 0 || n > 1_000_000_000) {
        throw new AuthValidationError(`${label} must be a number of 0 or more.`);
      }
      return Math.round(n * 100) / 100;
    };
    const monthlyIncome = amount(data.monthly_income, 'Monthly income', current.monthly_income);
    const savingsTarget = amount(data.savings_target, 'Savings target', current.savings_target);

    let email = current.email;
    if (data.email !== undefined) {
      const requested = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requested)) {
        throw new AuthValidationError('Please provide a valid email address.');
      }
      if (requested !== current.email) {
        const row = await db.queryOne<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [userId]);
        const password = typeof data.current_password === 'string' ? data.current_password : '';
        if (!row || !password || !bcrypt.compareSync(password, row.password_hash)) {
          throw new AuthValidationError('Enter your current password to change your email.');
        }
        const taken = await db.queryOne<{ id: number }>('SELECT id FROM users WHERE email = $1 AND id <> $2', [requested, userId]);
        if (taken) throw new AuthValidationError('An account with this email already exists.');
        email = requested;
      }
    }

    await db.query(`
      UPDATE users
      SET name = $1, phone = $2, email = $3, monthly_income = $4, savings_target = $5, updated_at = CURRENT_TIMESTAMP
      WHERE id = $6
    `, [name, phone, email, monthlyIncome, savingsTarget, userId]);

    return this.getUserProfile(userId);
  }
}

/**
 * Accepts an Indian mobile number in common forms (9876543210, 09876543210,
 * +91 98765 43210, 91-98765-43210) and returns +919876543210. An empty value
 * clears the number.
 */
export function normalizeIndianMobile(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string') throw new AuthValidationError('Please enter a valid 10-digit mobile number.');
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^[+\d\s()-]+$/.test(trimmed)) throw new AuthValidationError('Please enter a valid 10-digit mobile number.');
  let digits = trimmed.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(digits)) throw new AuthValidationError('Please enter a valid 10-digit mobile number.');
  return `+91${digits}`;
}

