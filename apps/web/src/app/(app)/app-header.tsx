'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import { Button, buttonVariants } from '@/components/ui/button';

const NAV = [
  { href: '/', label: 'Dashboard' },
  { href: '/expenses', label: 'Despesas' },
  { href: '/cost-centers', label: 'Centros de custo' },
] as const;

function isActive(pathname: string, href: string): boolean {
  if (href === '/') {
    return pathname === '/';
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppHeader() {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const [pending, setPending] = useState(false);

  return (
    <header className="border-b">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">
            {user.organization.name}
          </p>
          <p className="truncate text-sm text-muted-foreground">{user.name}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <nav className="flex items-center gap-1" aria-label="Painel">
            {NAV.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={buttonVariants({
                    variant: active ? 'secondary' : 'ghost',
                    size: 'sm',
                  })}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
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
        </div>
      </div>
    </header>
  );
}
