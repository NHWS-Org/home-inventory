export function getApiErrorMessage(error: unknown, fallback = 'Operazione non riuscita'): string {
  if (typeof error !== 'object' || error === null || !('response' in error)) return fallback;
  const response = error.response;
  if (typeof response !== 'object' || response === null || !('data' in response)) return fallback;
  const data = response.data;
  if (typeof data !== 'object' || data === null || !('detail' in data)) return fallback;
  return typeof data.detail === 'string' && data.detail.trim() ? data.detail : fallback;
}

export function getErrorMessage(error: unknown, fallback = 'Operazione non riuscita'): string {
  return getApiErrorMessage(error, error instanceof Error && error.message.trim() ? error.message : fallback);
}
