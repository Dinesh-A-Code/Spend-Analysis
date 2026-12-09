const PROGRAMMING_ERRORS = [TypeError, ReferenceError, SyntaxError, RangeError];

/**
 * The message to send to the client for a caught error.
 *
 * Services throw plain `Error`s with messages written for users (for example
 * "Cannot synchronize: Consent for this account has been revoked."). Database,
 * driver and network errors carry a `code` (e.g. Postgres '42703',
 * 'ECONNREFUSED'), and built-in JS errors are bugs: their text can expose
 * internals, so they are logged here and the client gets `fallback`.
 */
export function clientErrorMessage(error: unknown, fallback: string): string {
  const isIntended =
    error instanceof Error &&
    !('code' in error) &&
    !PROGRAMMING_ERRORS.some((ErrorType) => error instanceof ErrorType);

  if (isIntended) return error.message;

  console.error('[Internal error]', error);
  return fallback;
}
