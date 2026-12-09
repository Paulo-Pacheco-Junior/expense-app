'use client';

import { useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import { Button } from '@/components/ui/button';

export function AppHeader() {
  const { user, logout } = useAuth();
  const [pending, setPending] = useState(false);

  return (
    <header className="flex items-center justify-between gap-4 border-b px-4 py-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{user.organization.name}</p>
        <p className="truncate text-sm text-muted-foreground">{user.name}</p>
      </div>
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        onClick={() => {
          setPending(true);
          void logout().finally(() => {
            setPending(false);
          });
        }}
      >
        Sair
      </Button>
    </header>
  );
}
