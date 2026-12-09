# @expenseapp/web

Painel do gestor. O browser fala só com o Next. O Next chama a API Nest e grava a sessão num cookie HttpOnly.

## Sessão

`POST /api/auth/login` valida o corpo, chama `POST /api/v1/auth/login` e, se o usuário for `MANAGER`, grava o cookie `ea_session`. A resposta para o browser é `{ user, expiresAt, expiresIn }`. O JWT não vai para o JavaScript.

`POST /api/auth/logout` apaga o cookie. Ele não depende da API, então o botão **Sair** funciona mesmo quando a Nest está fora.

`getSession()` no servidor lê o cookie, confere o `exp` e só então chama `GET /auth/me`. Há três resultados:

- `authenticated` — gestor confirmado pela API
- `anonymous` — sem cookie, token inválido ou vencido, `401`/`403`, ou papel que não é `MANAGER`
- `unavailable` — rede, timeout, `5xx` ou payload inválido, com o JWT ainda não expirado

O papel não é lido do JWT. `expiresIn` é calculado no servidor e o timer do browser usa essa duração, não o relógio local.

## Contas de demonstração

Senha `123456`.

| Organização | E-mail                     |
| ----------- | -------------------------- |
| JrSistemas  | `gestor@jrsistemas.com.br` |
| PjDev       | `gestor@pjdev.com.br`      |

`ana@jrsistemas.com.br` é colaboradora. O painel responde `403` `MANAGER_ONLY` e não grava cookie. O app mobile é o canal dela.

## Ambiente

`API_URL` é só de servidor, sem barra no final. Em produção, a subida do servidor falha se ela não existir. Fora de produção o default é `http://localhost:3333/api/v1`.

`APP_ORIGIN`, se usada, também fica sem barra no final. Atrás de um proxy, ela precisa ser a origem pública do painel.

O cookie é `HttpOnly`, `SameSite=Lax`, `Path=/` e `Secure` em produção. `next start` em HTTP fora de localhost pode recusar esse cookie. Para validar localmente, use `pnpm --filter @expenseapp/web dev` ou HTTPS.

Os POSTs do BFF recusam `Origin` divergente e `Sec-Fetch-Site: cross-site`.

## Produção

Ainda ficam de fora deste card: HTTPS obrigatório na borda, CORS restrito na API, CSP completa, rate limit no login e sessão opaca (o cookie ainda carrega o JWT, invisível ao JavaScript).

## Desenvolvimento

```bash
pnpm --filter @expenseapp/web dev
```

O painel sobe em `http://localhost:3000`. A API precisa estar em `:3333`, com o seed aplicado.
