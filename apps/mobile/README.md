# @expenseapp/mobile

App do colaborador em Expo SDK 58, Expo Router e MVVM. Este card inclui login, sessão local, registro degradável do token de push, listagem de despesas com scroll infinito e pull-to-refresh, e detalhes/auditoria somente leitura.

## Configuração

Na raiz do monorepo, instale as dependências e suba a API com o seed. Copie `apps/mobile/.env.example` para `apps/mobile/.env` e ajuste a URL sem `/api/v1` e sem barra final:

| Ambiente | `EXPO_PUBLIC_API_URL` |
| --- | --- |
| Simulador iOS | `http://localhost:3333` |
| Emulador Android | `http://10.0.2.2:3333` |
| Aparelho físico | `http://IP_DA_SUA_LAN:3333` |

Em um aparelho físico, `localhost` aponta para o próprio aparelho; use o IP da máquina na mesma rede. A variável `EXPO_PUBLIC_EAS_PROJECT_ID` é opcional neste card e preenche `extra.eas.projectId` quando definida; sem ela, o push continua degradável e retorna `null`. O `projectId` oficial virá do EAS na Fase 7.

Variáveis `EXPO_PUBLIC_*` ficam visíveis no bundle e não devem guardar segredos. Depois de mudar o `.env`, reinicie o Metro com cache limpo:

```bash
pnpm --filter @expenseapp/mobile exec expo start --clear
```

## Comandos

Execute na raiz do repositório:

```bash
pnpm --filter @expenseapp/mobile start
pnpm --filter @expenseapp/mobile android
pnpm --filter @expenseapp/mobile ios
pnpm --filter @expenseapp/mobile typecheck
pnpm --filter @expenseapp/mobile test
```

Os comandos de desenvolvimento e verificação compilam `@expenseapp/shared` antes de iniciar. O botão **Entrar como Colaborador (Ana — JrSistemas)** usa as credenciais do seed (`ana@jrsistemas.com.br` / `123456`) e só aparece quando `EXPO_PUBLIC_DEMO=true` no `.env` — o mesmo padrão do `NEXT_PUBLIC_DEMO` do painel web. Sem a flag, o login aceita apenas credenciais reais e `loginAsDemoEmployee` não faz nada. Como as variáveis `EXPO_PUBLIC_*` são lidas no boot, mude o `.env` e reinicie o Metro com cache limpo (comando acima) para a flag ter efeito.

## Sessão e push

O splash espera apenas o SecureStore. Token e usuário válidos entram na lista de despesas mesmo sem rede; `GET /api/v1/auth/me` revalida em background. Assim, uma sessão em cache continua autenticada offline mesmo com JWT expirado. Ao voltar a chamar a API online, um `401` limpa a sessão e o `queryClient` — comportamento necessário para a fila offline do MOB-04.

O push nunca bloqueia o login. Após autenticar, o app registra o token com `PATCH /api/v1/auth/push-token`. Sem `extra.eas.projectId`, sem permissão ou em caso de erro, o registro devolve `null` e apenas loga. No Expo Go, o push remoto não está disponível a partir do SDK 53; essa degradação é esperada neste card.

No logout, o app envia `DELETE /api/v1/auth/push-token` de forma best-effort, sem bloquear a limpeza local da sessão. Sem rede, a falha gera apenas um warning e nenhuma fila nova é criada neste card; a limpeza pendente poderá ser incorporada à fila offline do MOB-04.

## Lista de despesas (rota `/`)

A home provisória deu lugar à lista real de despesas (`ExpensesListScreen`), alimentada por `GET /api/v1/expenses` via `useInfiniteQuery`:

- **Filtros rápidos por status** (Todas, Pendente, Aprovada, Rejeitada, Paga). O filtro vira o parâmetro `status`; em "Todas" o parâmetro é omitido. Trocar de filtro troca a query key, então os resultados nunca se misturam.
- **Scroll infinito**: páginas de 20 itens em `createdAt desc` até `meta.totalPages`, com `loadMore` protegido contra chamadas concorrentes (guardas por ref + estado da query).
- **Pull-to-refresh** pelas props `refreshing`/`onRefresh` da `FlatList`, sem `RefreshControl` customizado.
- Estados de carregamento inicial, lista vazia (geral e por filtro), erro inicial com "Tentar novamente", rodapé "Carregando mais..." e erro de próxima página com retry — o erro de página seguinte nunca apaga os itens já carregados.
- O colaborador (`EMPLOYEE`) vê apenas as próprias despesas; o app não envia `organizationId` nem `userId` — o JWT resolve isso na API.

## Detalhes e auditoria (rota `/expenses/[id]`)

Somente leitura neste card (aprovar/rejeitar/pagar ficam no painel web):

- `GET /api/v1/expenses/:id` preenche título, valor em BRL, badge de status, categoria, data da despesa, centro de custo, colaborador, data de lançamento e descrição.
- **Motivo da rejeição** aparece em card destacado apenas quando `status === REJECTED` e o motivo existe.
- **Linha do tempo de auditoria** (`auditLogs`, ordem crescente vinda da API): ação, data/hora em pt-BR (`America/Sao_Paulo`), ator (com fallback "Usuário indisponível"), transição de status e nota.
- 404 vira "Despesa não encontrada ou você não tem acesso a ela." (sem retry); falha de rede/5xx tenta uma vez e ainda oferece "Tentar novamente".
- Views não fazem HTTP: `ExpenseRepository` encapsula `apiRequest` e valida as respostas com `paginatedExpensesSchema`/`expenseDetailSchema`.

## Comprovante autenticado

O app nunca carrega `detail.receiptUrl` como imagem (exigiria token e poderia apontar para outra origem). O `receiptUrl` só passa pela allowlist `allowedReceiptPathname` do `@expenseapp/shared`; a imagem sai sempre de `GET /api/v1/expenses/:id/receipt` montada por `buildReceiptSource` com o header `Authorization: Bearer <accessToken>`. Sem token, sem allowlist ou em falha de carregamento (`onError`), a tela mostra "Comprovante indisponível.". O preview abre em **tela cheia** em um `Modal` com botão "Fechar comprovante".

## Fora deste card

Criação de despesa, câmera e upload (`MOB-03`); fila offline, `NetInfo`, banner de sincronização e push real (`MOB-04`); ações de gestor no app.
