import { AppMain } from '@/app/(app)/app-main';

export default function AppLoading() {
  return (
    <AppMain>
      <div className="h-8 w-56 animate-pulse rounded-md bg-muted" />
      <div className="h-4 w-72 max-w-full animate-pulse rounded-md bg-muted" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {['pendente', 'aprovado', 'pago', 'quantidade'].map((key) => (
          <div key={key} className="h-24 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-xl bg-muted" />
    </AppMain>
  );
}
