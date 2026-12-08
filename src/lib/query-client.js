import { QueryClient } from '@tanstack/react-query';

const getStatus = (error) => Number(
  error?.status ||
  error?.statusCode ||
  error?.context?.status ||
  error?.response?.status ||
  0
);

const NETWORK_RE = /failed to fetch|networkerror|network request failed|load failed|fetch failed|timed? ?out|timeout|aborterror|connection (reset|refused|closed)/i;

export const shouldRetryQuery = (failureCount, error) => {
  const status = getStatus(error);
  const text = `${error?.name || ''} ${error?.message || ''}`;
  // Flaky mobile data: the request never reached SKOR, so trying again is safe and usually works.
  if (!status && NETWORK_RE.test(text)) return failureCount < 3;
  // Do not amplify infrastructure outages or authorization failures.
  if ([401, 403, 429, 500, 502, 503, 504, 520, 522, 523, 524].includes(status)) return false;
  const message = String(error?.message || '').toLowerCase();
  if (message.includes('gateway timeout') || message.includes('service unavailable') || message.includes('connection timeout')) return false;
  return failureCount < 1;
};

export const queryClientInstance = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      // Coming back online refreshes only screens whose data is stale.
      refetchOnReconnect: true,
      retry: shouldRetryQuery,
      // 1.5s, 4s, 9s with jitter so many phones on one weak mast do not retry in lockstep.
      retryDelay: (attempt) => Math.min(10_000, 1500 * 2 ** attempt * (0.75 + Math.random() * 0.5) + (attempt ? 1000 : 0)),
      staleTime: 30_000,
      gcTime: 5 * 60_000,
    },
    mutations: {
      retry: false,
    },
  },
});
