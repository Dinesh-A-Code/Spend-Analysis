import { Router } from 'express';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { AuthController } from '../controllers/auth.controller.js';
import { authenticateToken } from '../middleware/auth.middleware.js';

const router = Router();

/**
 * Password-guessing protection: at most 10 failed logins per email address in
 * 15 minutes. Keyed by email rather than IP because behind the host's proxies the
 * client IP is not reliable, and an IP-only limit could end up shared by every
 * user. Successful logins are not counted.
 */
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return email ? `login:${email}` : `login-ip:${ipKeyGenerator(req.ip ?? '')}`;
  },
  handler: (_req, res) => {
    res.status(429).json({
      success: false,
      error: 'Too many failed login attempts. Please wait 15 minutes and try again.'
    });
  }
});

router.post('/signup', AuthController.signup);
router.post('/login', loginLimiter, AuthController.login);
router.post('/logout', authenticateToken, AuthController.logout);
router.get('/me', authenticateToken, AuthController.getMe);
router.put('/profile', authenticateToken, AuthController.updateProfile);

export default router;
