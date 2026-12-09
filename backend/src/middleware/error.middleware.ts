import { type Request, type Response, type NextFunction } from 'express';

export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  next: NextFunction
): void {
  // Request-body errors from express.json() (malformed JSON, too large) carry a 4xx status.
  const status = (err as Error & { status?: number }).status;
  if (status && status >= 400 && status < 500) {
    res.status(status).json({
      success: false,
      error: status === 413 ? 'Request body is too large.' : 'Invalid request body.'
    });
    return;
  }

  // Log the real cause server-side only: raw errors can expose internals.
  console.error('[Backend Error]:', err.message, err.stack);
  res.status(500).json({
    success: false,
    error: 'Internal server error occurred.'
  });
}
