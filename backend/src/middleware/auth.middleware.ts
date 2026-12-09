import { type Request, type Response, type NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { type AuthTokenPayload } from '../types/index.js';
import { AuthService, getJwtSecret } from '../services/auth.service.js';

export interface AuthenticatedRequest extends Request {
  user?: AuthTokenPayload;
}

export async function authenticateToken(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : null;

  if (!token) {
    res.status(401).json({
      success: false,
      error: 'Authentication token is missing. Please log in.'
    });
    return;
  }

  let decoded: AuthTokenPayload;
  try {
    decoded = jwt.verify(token, getJwtSecret()) as AuthTokenPayload;
  } catch {
    res.status(401).json({
      success: false,
      error: 'Invalid or expired authentication token.'
    });
    return;
  }

  try {
    if (decoded.jti && (await AuthService.isTokenRevoked(decoded.jti))) {
      res.status(401).json({
        success: false,
        error: 'This session has been logged out. Please log in again.'
      });
      return;
    }
  } catch (error) {
    console.error('[Auth] Revocation check failed:', error);
    res.status(503).json({
      success: false,
      error: 'Service temporarily unavailable. Please try again shortly.'
    });
    return;
  }

  req.user = decoded;
  next();
}
