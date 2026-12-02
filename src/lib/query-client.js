import { QueryClient } from '@tanstack/react-query';

const getStatus = (error) => Number(
  error?.status ||
  error?.statusCode ||
  error?.context?.status ||
  error?.response?.status ||
  0
);

const shouldRetryQuery = (failureCount, error) => {
  const status = getStatus(error);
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
      refetchOnReconnect: false,
      retry: shouldRetryQuery,
      retryDelay: 1500,
      staleTime: 30_000,
      gcTime: 5 * 60_000,
    },
    mutations: {
      retry: false,
    },
  },
});
