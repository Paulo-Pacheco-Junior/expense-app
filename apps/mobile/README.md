# @expenseapp/mobile

App do colaborador em Expo SDK 58, Expo Router e MVVM. Inclui login, sessão local, registro degradável do token de push, listagem de despesas com scroll infinito e pull-to-refresh, detalhes/auditoria somente leitura e criação de despesa com câmera/galeria, upload de comprovante e validação Zod.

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

## Nova despesa (rota `/expenses/new`)

O botão **Nova despesa** na lista abre o formulário (`CreateExpenseScreen` + `useCreateExpenseViewModel`). O envio segue sempre a ordem **validação → upload → create**:

- **Formulário (`react-hook-form` + `zodResolver`):** título (trim, 3–160), descrição opcional (trim, ≤ 1000, vira `null` no payload), valor em reais convertido para `amountCents` inteiro pelo parser puro `parseBrlToCents` (`85,50`, `1.500,00`, `1500.50`; sem float, limite `INT32_MAX`), categoria em chips (`EXPENSE_CATEGORY_LABEL`, sem pré-seleção), centro de custo em chips `Nome (CÓDIGO)` vindos de `GET /api/v1/cost-centers` (estados loading/erro com "Tentar novamente"/vazio), data da despesa em picker nativo (`@react-native-community/datetimepicker`; diálogo no Android, spinner com "Confirmar"/"Cancelar" e backdrop que fecha no iOS) e comprovante obrigatório. O payload nunca inclui `organizationId`/`userId` — o JWT resolve a identidade na API.
- **Data:** o formulário começa em "hoje" no fuso `America/Sao_Paulo` (`getTodayCivilDate`) e envia `${YYYY-MM-DD}T12:00:00.000Z` (`toExpenseDateUtcNoon`), imune a deriva de fuso. **Datas futuras são bloqueadas só no cliente** (`maximumDate` no picker + regra no schema: "A data da despesa não pode ser futura."). **Lacuna registrada:** a API/`createExpenseSchema` ainda não restringe datas futuras; a restrição deveria ser adicionada ao contrato em um card futuro para valer também no painel web.
- **Captura (`expo-image-picker`):** "Tirar foto" pede `requestCameraPermissionsAsync`; "Escolher da galeria" pede `requestMediaLibraryPermissionsAsync` antes de abrir (`mediaTypes: ['images']`, `quality: 0.6`, sem edição/base64/EXIF; no iOS a galeria usa `preferredAssetRepresentationMode: 'compatible'` para favorecer JPEG). Cancelamento não muda nada; permissão negada exibe mensagem e, quando `canAskAgain === false`, mostra "Abrir configurações" (`Linking.openSettings`). Antes do preview/upload, `resolveReceiptFile` valida MIME (jpeg/png/webp por `mimeType` ou extensão), rejeita vazio e > 5 MB (arquivo sem `fileSize` segue para o servidor, que responde 413) e normaliza o nome (`comprovante.<ext>` quando incoerente).
- **Upload:** `POST /uploads/receipt` em `multipart/form-data` (campo `file`, descritor `{ uri, name, type }`) via `httpClient`, que passa o `FormData` direto ao `fetch` **sem `Content-Type`** — o boundary vem do runtime nativo. O upload usa timeout próprio de **60 s** (`timeoutMs` por requisição), maior que os 10 s padrão das chamadas JSON, para comportar até 5 MB em redes móveis. Resposta validada por `uploadReceiptResponseSchema`.
- **Create + idempotência:** `POST /expenses` com header `Idempotency-Key` (UUID v4 do pacote `expo`). A chave é gerada apenas depois de um upload bem-sucedido e é **reutilizada enquanto o fingerprint do payload final (incluindo o `receiptUrl`) não mudar**; editar qualquer campo ou trocar a foto gera chave nova. Falha no create preserva foto, formulário e `receiptUrl` — o retry manual pula o upload e repete a mesma chave, sem duplicar a despesa. `isSubmittingRef` impede duplo toque; o botão mostra "Enviando comprovante..." / "Salvando despesa..." e tudo fica desabilitado.
- **Erros:** 400 `FILE_REQUIRED` pede a foto do comprovante ("Anexe uma foto do comprovante."), `INVALID_FILE_TYPE` e 413 mapeiam mensagens de formato/limite; rede/timeout no upload usam as mensagens do `httpClient`; falha parcial (upload OK, create falhou) mostra "Comprovante enviado, mas não foi possível salvar a despesa..."; 404 (centro inativo) sinaliza só o campo de centro de custo, mantém os chips em cache e invalida/refaz a lista (se o refetch falhar, mostra aviso com retry sem descartar os chips); 409 de idempotência limpa a chave pendente; 400 `INVALID_RECEIPT_URL` força novo upload; 401 limpa a sessão pelo callback global e o layout redireciona ao login.
- **Sucesso:** limpa foto/chave/formulário, invalida `expenseQueryKeys.lists()` e navega via `router.replace` ao detalhe da despesa criada ("Voltar" devolve à lista, sem voltar ao formulário preenchido).

### Permissões e plugin

`app.config.ts` registra o plugin `expo-image-picker` com textos pt-BR para `NSCameraUsageDescription`/`NSPhotoLibraryUsageDescription` e `microphonePermission: false` (evita `RECORD_AUDIO` no Android), além do plugin `@react-native-community/datetimepicker` (entrada sem opções; usado para styling Material futuro). Os textos customizados valem em **development build/CNG** (`npx expo prebuild`/`eas build`); no **Expo Go** valem os textos do próprio Expo Go. A câmera não existe no Simulador iOS — valide em aparelho físico.

### Roteiro manual (MOB-03)

1. Suba a API com seed (`docker compose up -d --wait`) e, em aparelho físico, `EXPO_PUBLIC_API_URL=http://IP_DA_LAN:3333`, `API_PUBLIC_URL` coerente na API, `EXPO_PUBLIC_DEMO=true`; reinicie o Metro com `--clear`.
2. Login demo (Ana) → **Nova despesa** → a tela abre com data de hoje, sem categoria e centros de custo carregados.
3. Galeria: negar permissão (mensagem; negação definitiva mostra "Abrir configurações"), cancelar (nada muda), escolher imagem (preview; trocar/remover funcionam). Câmera repete o fluxo em aparelho físico; HEIC da galeria iOS deve virar JPEG (representação compatível).
4. Preencher título/valor (`85,50`)/categoria/centro/data (picker nativo) → salvar → botão desabilita com estágios; toque duplo não duplica.
5. Sucesso: detalhe da despesa com status Pendente e comprovante autenticado; "Voltar" devolve à lista com o novo item.
6. Erros: salvar sem campos mostra erros por campo; API fora do ar preserva tudo para retry; centro inativado no banco gera 404 com invalidação da lista; imagem > 5 MB/tipo inválido é barrada; token expirado redireciona ao login.

## Fora deste card

Fila offline, `NetInfo`, banner de sincronização e push real (`MOB-04`); edição, exclusão ou cancelamento de despesa; ações de gestor no app; restrição de datas futuras na API/contrato compartilhado (hoje só no cliente — ver lacuna acima); exclusão de comprovantes órfãos quando a foto é trocada após o upload (não há endpoint de exclusão).
