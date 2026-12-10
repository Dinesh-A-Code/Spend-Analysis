import { type Response } from 'express';
import { type AuthenticatedRequest } from '../middleware/auth.middleware.js';
import { AuthService, AuthValidationError } from '../services/auth.service.js';
import { clientErrorMessage } from '../utils/errors.js';

const SERVICE_UNAVAILABLE = 'Service temporarily unavailable. Please try again shortly.';

/** Sends user-input errors with their message, and hides internal failures behind a 503. */
function sendAuthError(res: Response, error: unknown, clientStatus: number, context: string): void {
  if (error instanceof AuthValidationError) {
    res.status(clientStatus).json({ success: false, error: error.message });
    return;
  }
  console.error(`[Auth] ${context} failed:`, error);
  res.status(503).json({ success: false, error: SERVICE_UNAVAILABLE });
}

export class AuthController {
  public static async signup(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const { name, email, password, phone, monthly_income, savings_target } = req.body;
      if (typeof phone !== 'string' || !phone.trim()) {
        throw new AuthValidationError('Please enter your mobile number.');
      }
      const result = await AuthService.signup({
        name,
        email,
        password,
        phone,
        monthly_income,
        savings_target
      });

      res.status(201).json({
        success: true,
        data: result
      });
    } catch (error) {
      sendAuthError(res, error, 400, 'Signup');
    }
  }

  public static async login(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const { email, password } = req.body;
      const result = await AuthService.login({ email, password });

      res.status(200).json({
        success: true,
        data: result
      });
    } catch (error) {
      sendAuthError(res, error, 401, 'Login');
    }
  }

  public static async logout(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const { jti, exp } = req.user!;
      if (jti && exp) {
        await AuthService.revokeToken(jti, exp);
      }
      res.status(200).json({
        success: true,
        data: { message: 'Logged out successfully.' }
      });
    } catch (error) {
      res.status(503).json({
        success: false,
        error: clientErrorMessage(error, 'Logout could not be completed. Please try again.')
      });
    }
  }

  public static async getMe(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;
      const user = await AuthService.getUserProfile(userId);

      res.status(200).json({
        success: true,
        data: { user }
      });
    } catch (error) {
      res.status(404).json({
        success: false,
        error: clientErrorMessage(error, 'User profile not found.')
      });
    }
  }

  public static async updateProfile(req: AuthenticatedRequest, res: Response): Promise<void> {
    try {
      const userId = req.user!.userId;
      const { name, phone, email, current_password, monthly_income, savings_target } = req.body ?? {};
      const updated = await AuthService.updateUserProfile(userId, {
        name, phone, email, current_password, monthly_income, savings_target,
      });

      res.status(200).json({
        success: true,
        data: { user: updated }
      });
    } catch (error) {
      sendAuthError(res, error, 400, 'Profile update');
    }
  }
}
