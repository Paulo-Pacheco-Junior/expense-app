export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'edge') {
    return;
  }
  if (process.env.NEXT_PHASE === 'phase-production-build') {
    return;
  }
  if (process.env.NODE_ENV !== 'production') {
    return;
  }
  if (!process.env.API_URL?.trim()) {
    throw new Error('API_URL é obrigatória em produção.');
  }
}
