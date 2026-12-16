const DEFAULT_COOLDOWN_MS = 60 * 1000;
const MAX_COOLDOWN_MS = 24 * 60 * 60 * 1000;

function installRateLimitFailover(client) {
  let blockedUntil = 0;
  let consecutiveLimits = 0;
  let lastReason = '';

  const isRateLimitError = (error) =>
    error?.code === 'API_FOOTBALL_RATE_LIMITED';

  const getErrorText = (errorOrResponse) => {
    const data = errorOrResponse?.response?.data ?? errorOrResponse?.data;
    const errors = data?.errors;
    const errorText = errors && typeof errors === 'object'
      ? Object.values(errors).join(' ')
      : errors;
    return [
      errorOrResponse?.message,
      errorOrResponse?.response?.statusText,
      errorOrResponse?.statusText,
      errorText,
    ].filter(Boolean).join(' ');
  };

  const isRateLimited = (errorOrResponse) =>
    errorOrResponse?.response?.status === 429 ||
    errorOrResponse?.status === 429 ||
    /rate.?limit|quota|request limit|too many requests/i.test(getErrorText(errorOrResponse));

  const retryAfterMs = (headers) => {
    const retryAfter = headers?.['retry-after'];
    if (!retryAfter) return null;
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
    const date = Date.parse(retryAfter);
    return Number.isFinite(date) ? Math.max(0, date - Date.now()) : null;
  };

  const markLimited = (errorOrResponse) => {
    consecutiveLimits += 1;
    const backoff = Math.min(
      DEFAULT_COOLDOWN_MS * (2 ** (consecutiveLimits - 1)),
      MAX_COOLDOWN_MS,
    );
    const headerDelay = retryAfterMs(errorOrResponse?.response?.headers ?? errorOrResponse?.headers);
    const cooldown = Math.min(Math.max(headerDelay ?? backoff, DEFAULT_COOLDOWN_MS), MAX_COOLDOWN_MS);
    blockedUntil = Date.now() + cooldown;
    lastReason = 'API-Football rate limit reached.';
    const error = errorOrResponse instanceof Error
      ? errorOrResponse
      : new Error(lastReason);
    error.code = 'API_FOOTBALL_RATE_LIMITED';
    error.retryAt = new Date(blockedUntil).toISOString();
    return error;
  };

  client.interceptors.request.use((config) => {
    if (blockedUntil > Date.now()) {
      const error = new Error('API-Football is temporarily paused after a rate limit.');
      error.code = 'API_FOOTBALL_RATE_LIMITED';
      error.retryAt = new Date(blockedUntil).toISOString();
      return Promise.reject(error);
    }
    return config;
  });

  client.interceptors.response.use((response) => {
    if (isRateLimited(response)) {
      return Promise.reject(markLimited(response));
    }
    if (response.status < 400 && blockedUntil <= Date.now()) {
      consecutiveLimits = 0;
      lastReason = '';
    }
    return response;
  }, (error) => {
    if (isRateLimited(error)) {
      return Promise.reject(markLimited(error));
    }
    return Promise.reject(error);
  });

  return {
    isRateLimitError,
    getStatus() {
      const secondsRemaining = Math.max(0, Math.ceil((blockedUntil - Date.now()) / 1000));
      return {
        active: secondsRemaining > 0,
        retryAt: secondsRemaining > 0 ? new Date(blockedUntil).toISOString() : null,
        secondsRemaining,
        consecutiveLimits,
        reason: secondsRemaining > 0 ? lastReason : null,
      };
    },
  };
}

module.exports = { installRateLimitFailover };
