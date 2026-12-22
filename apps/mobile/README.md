# @expenseapp/mobile

App do colaborador em Expo SDK 58, Expo Router e MVVM. Inclui login, sessão local, registro degradável do token de push, listagem de despesas com scroll infinito e pull-to-refresh, detalhes/auditoria somente leitura, criação de despesa com câmera/galeria e fila offline (`AsyncStorage` + `NetInfo` + `Idempotency-Key`).

## Configuração

Na raiz do monorepo, instale as dependências e suba a API com o seed. Copie `apps/mobile/.env.example` para `apps/mobile/.env` e ajuste a URL sem `/api/v1` e sem barra final:

| Ambiente         | `EXPO_PUBLIC_API_URL`       |
| ---------------- | --------------------------- |
| Simulador iOS    | `http://localhost:3333`     |
| Emulador Android | `http://10.0.2.2:3333`      |
| Aparelho físico  | `http://IP_DA_SUA_LAN:3333` |

Em um aparelho físico, `localhost` aponta para o próprio aparelho; use o IP da máquina na mesma rede. A variável `EXPO_PUBLIC_EAS_PROJECT_ID` é opcional: quando definida, sobrescreve o `extra.eas.projectId` de `app.config.ts` (que já aponta para o projeto oficial do EAS). Sem `projectId`, o push continua degradável e retorna `null`.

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

## EAS Build, EAS Update e ambientes

O `eas.json` define três perfis, e o `app.config.ts` já carrega `runtimeVersion` (policy `appVersion`), `updates.url` (`https://u.expo.dev/55c2b0ee-66fc-4f97-8126-66cd87fd3080`) e o `projectId` oficial, então o `expo-updates` instalado está funcional. Cada perfil declara explicitamente o `environment` do EAS:

- **development** (`developmentClient: true`, `distribution: internal`, canal `development`): usa `expo-dev-client` e carrega a API local pelo `.env` do Metro (não há URL de placeholder no `eas.json`).
- **preview** (`distribution: internal`, APK Android, canal `preview`): `EXPO_PUBLIC_API_URL` aponta para a API pública e mantém `EXPO_PUBLIC_DEMO=true` para builds internos de teste.
- **production** (canal `production`, `autoIncrement`): o login demo fica desligado — builds de produção pedem credenciais reais.

A URL pública da API é uma só entre app e infraestrutura: `https://expenseapp-api.onrender.com`, o host derivado do serviço `expenseapp-api` do blueprint `render.yaml` (onde `API_PUBLIC_URL` tem o mesmo valor e alimenta o `receiptUrl` em `apps/api/src/config/storage.ts` e a validação `INVALID_RECEIPT_URL`). O `eas.json` aponta para esse mesmo host em `preview` e `production`. O painel web publicado para o fluxo aprovar → push fica em `https://expenseapp-web.onrender.com`, com `API_URL=https://expenseapp-api.onrender.com/api/v1`. O teste `src/core/config/easProfiles.test.ts` (rodado pelo CI) falha o build se o perfil production reabilitar `EXPO_PUBLIC_DEMO=true`, se algum perfil divergir do host oficial, se o `updates.url`/`projectId` sumir do `app.config.ts` ou se o canal default de push sair do lugar.

Fluxo de release:

```bash
# Build nativo (nova versão nativa/runtimeVersion)
npx eas-cli build --profile production --platform all

# Variáveis do environment production do EAS (usadas pelo build e pelo update)
npx eas-cli env:set --name EXPO_PUBLIC_API_URL \
  --value https://expenseapp-api.onrender.com \
  --environment production --visibility plaintext

# Update OTA (JS/imagens), mesma runtimeVersion.
# No SDK 55+ o --environment é obrigatório e ignora arquivos .env locais.
npx eas-cli update --branch production --environment production
```

Updates OTA só são aplicados em binários com a mesma `runtimeVersion` (aqui, a `version` do `app.config.ts`); qualquer mudança nativa (plugin, SDK) exige novo `eas build` e bump de `version`.

### Credenciais de push (produção)

O `eas.json` não guarda credenciais de push; elas ficam no EAS/Expo e precisam existir antes do build de preview ou production:

1. **Android (FCM V1):** o `app.config.ts` resolve `android.googleServicesFile` assim:
   - em builds Android EAS de `preview` e `production`, só o secret de arquivo `GOOGLE_SERVICES_JSON` do environment correspondente, e somente se o arquivo existir;
   - fora desses builds, o secret (se o arquivo existir), depois `apps/mobile/google-services.json` local, fora do Git, e por último `apps/mobile/google-services.json.example`, sem credencial real, para o repositório continuar buildável.

   Crie o secret nos dois environments de release:

   ```bash
   npx eas-cli env:set --name GOOGLE_SERVICES_JSON \
     --type file --value ./google-services.json \
     --environment preview --visibility secret
   npx eas-cli env:set --name GOOGLE_SERVICES_JSON \
     --type file --value ./google-services.json \
     --environment production --visibility secret
   ```

   No job, o EAS grava o arquivo fora do projeto e coloca o caminho em `GOOGLE_SERVICES_JSON`. Builds Android de `preview` e `production` falham se esse secret estiver ausente ou apontar para um arquivo inexistente; o `google-services.json` local e o exemplo não entram nesses builds. Não commite o `google-services.json` real nem a service account key. Depois envie a service account pelo EAS:

   ```bash
   npx eas-cli credentials
   # Android > production > Google Service Account > Manage FCM V1
   ```

2. **iOS (APNs):** com conta paga no Apple Developer Program, rode `npx eas-cli credentials` e configure a APNs key em `iOS > production > Push Notifications`. O plugin `expo-notifications` já adiciona o entitlement; o Xcode troca `aps-environment` para production no archive de release.
3. **Projeto:** confirme com `npx eas-cli project:info` que o `projectId` `55c2b0ee-66fc-4f97-8126-66cd87fd3080` é o projeto oficial e que o perfil production tem credenciais de assinatura configuradas.

## Sessão e push

O splash espera apenas o SecureStore. Token e usuário válidos entram na lista de despesas mesmo sem rede; `GET /api/v1/auth/me` revalida em background. Assim, uma sessão em cache continua autenticada offline mesmo com JWT expirado. Ao voltar a chamar a API online, um `401` limpa a sessão e o `queryClient`. A fila offline **não** é apagada no logout: ela fica no AsyncStorage e o drain só processa itens do `userId` da sessão atual.

O push nunca bloqueia o login. Após autenticar, o app registra o token com `PATCH /api/v1/auth/push-token`. Sem `extra.eas.projectId`, sem permissão ou em caso de erro, o registro devolve `null` e apenas loga. No Expo Go, o push remoto não está disponível a partir do SDK 53; essa degradação continua. Com token válido (development build), um push em foreground invalida a lista e o detalhe; o toque abre `/expenses/[id]` quando `data.expenseId` é um UUID, ou a lista quando não é. Sem sessão, a navegação espera a hidratação.

No logout, o app envia `DELETE /api/v1/auth/push-token` de forma best-effort, sem bloquear a limpeza local da sessão. Sem rede, a falha gera apenas um warning. Essa limpeza **não** entra na fila offline: persistir o JWT no AsyncStorage seria pior do que o SecureStore.

## Lista de despesas (rota `/`)

A home provisória deu lugar à lista real de despesas (`ExpensesListScreen`), alimentada por `GET /api/v1/expenses` via `useInfiniteQuery`:

- **Filtros rápidos por status** (Todas, Pendente, Aprovada, Rejeitada, Paga). O filtro vira o parâmetro `status`; em "Todas" o parâmetro é omitido. Trocar de filtro troca a query key, então os resultados nunca se misturam.
- **Scroll infinito**: páginas de 20 itens em `createdAt desc` até `meta.totalPages`, com `loadMore` protegido contra chamadas concorrentes (guardas por ref + estado da query).
- **Pull-to-refresh** pelas props `refreshing`/`onRefresh` da `FlatList`, sem `RefreshControl` customizado.
- Estados de carregamento inicial, lista vazia (geral e por filtro), erro inicial com "Tentar novamente", rodapé "Carregando mais..." e erro de próxima página com retry — o erro de página seguinte nunca apaga os itens já carregados.
- **Banner da fila** (visível também no loading/erro inicial), só para o usuário da sessão: `Sem conexão · N despesa(s) aguardando sincronização`, `Sincronizando N despesa(s)...`, `N despesa(s) aguardando sincronização` e, se houver item `failed`, o `lastError`. Não há card otimista.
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

O botão **Nova despesa** na lista abre o formulário (`CreateExpenseScreen` + `useCreateExpenseViewModel`). Online, o envio segue **validação → upload → create**. Offline (`NetInfo`: só `isConnected === false`; `isInternetReachable === false` sozinho não conta, porque no Android esse flag oscila com a API alcançável; `null` não conta), ou se o upload/create cair em `NETWORK_ERROR`, a despesa entra na fila e a tela volta para a lista.

- **Formulário (`react-hook-form` + `zodResolver`):** título (trim, 3–160), descrição opcional (trim, ≤ 1000, vira `null` no payload), valor em reais convertido para `amountCents` inteiro pelo parser puro `parseBrlToCents` (`85,50`, `1.500,00`, `1500.50`; sem float, limite `INT32_MAX`), categoria em chips (`EXPENSE_CATEGORY_LABEL`, sem pré-seleção), centro de custo em chips `Nome (CÓDIGO)` vindos de `GET /api/v1/cost-centers` (estados loading/erro com "Tentar novamente"/vazio). Depois de um GET bem-sucedido — na própria tela ou no **prefetch da sessão autenticada** (`useCostCenterPrefetch` no layout `(app)`: uma tentativa ao entrar/logar e outra a cada retorno da rede enquanto não gravar) — a lista ativa (`id`, `name`, `code`) fica no AsyncStorage, isolada por `userId` e sem JWT nem `organizationId`. Se a query falhar por rede e esse cache existir, os chips aparecem e o save offline pode enfileirar; sem cache e sem rede, o seletor bloqueia com "Sem conexão e sem centros de custo carregados neste aparelho. Conecte-se à internet uma vez para carregar a lista." e "Tentar novamente" — o fluxo offline exige uma conexão bem-sucedida uma vez. Data da despesa em picker nativo (`@react-native-community/datetimepicker`; diálogo no Android, spinner com "Confirmar"/"Cancelar" e backdrop que fecha no iOS) e comprovante obrigatório. O payload nunca inclui `organizationId`/`userId` — o JWT resolve a identidade na API.
- **Data:** o formulário começa em "hoje" no fuso `America/Sao_Paulo` (`getTodayCivilDate`) e envia `${YYYY-MM-DD}T12:00:00.000Z` (`toExpenseDateUtcNoon`), imune a deriva de fuso. **Datas futuras são bloqueadas só no cliente** (`maximumDate` no picker + regra no schema: "A data da despesa não pode ser futura."). **Lacuna registrada:** a API/`createExpenseSchema` ainda não restringe datas futuras; a restrição deveria ser adicionada ao contrato em um card futuro para valer também no painel web.
- **Captura (`expo-image-picker`):** "Tirar foto" pede `requestCameraPermissionsAsync`; "Escolher da galeria" pede `requestMediaLibraryPermissionsAsync` antes de abrir (`mediaTypes: ['images']`, `quality: 0.6`, sem edição/base64/EXIF; no iOS a galeria usa `preferredAssetRepresentationMode: 'compatible'` para favorecer JPEG). Cancelamento não muda nada; permissão negada exibe mensagem e, quando `canAskAgain === false`, mostra "Abrir configurações" (`Linking.openSettings`). Antes do preview/upload, `resolveReceiptFile` valida MIME (jpeg/png/webp por `mimeType` ou extensão), rejeita vazio e > 5 MB (arquivo sem `fileSize` segue para o servidor, que responde 413) e normaliza o nome (`comprovante.<ext>` quando incoerente).
- **Upload:** `POST /uploads/receipt` em `multipart/form-data` (campo `file`, descritor `{ uri, name, type }`) via `httpClient`, que passa o `FormData` direto ao `fetch` **sem `Content-Type`** — o boundary vem do runtime nativo. O upload usa timeout próprio de **60 s** (`timeoutMs` por requisição), maior que os 10 s padrão das chamadas JSON, para comportar até 5 MB em redes móveis. Resposta validada por `uploadReceiptResponseSchema`.
- **Create + idempotência:** `POST /expenses` com header `Idempotency-Key` (UUID v4 do pacote `expo`). Online, a chave nasce só depois de um upload bem-sucedido e é **reutilizada enquanto o fingerprint do payload final (incluindo o `receiptUrl`) não mudar**; editar qualquer campo ou trocar a foto gera chave nova. Timeout, 4xx e 5xx permanecem no formulário: o retry manual pula o upload e repete a mesma chave. `NETWORK_ERROR` no upload enfileira sem `receiptUrl`; `NETWORK_ERROR` no create enfileira com o `receiptUrl` já salvo e a mesma chave. Offline, a chave nasce na submissão, a foto é copiada para o document directory e não há upload. `isSubmittingRef` impede duplo toque; o botão mostra "Enviando comprovante..." / "Salvando despesa..." / "Salvando offline...".
- **Erros:** 400 `FILE_REQUIRED` pede a foto do comprovante ("Anexe uma foto do comprovante."), `INVALID_FILE_TYPE` e 413 mapeiam mensagens de formato/limite; timeout no upload usa a mensagem do `httpClient`; falha parcial que não é de rede (upload OK, create falhou) mostra "Comprovante enviado, mas não foi possível salvar a despesa..."; 404 (centro inativo) sinaliza só o campo de centro de custo, mantém os chips em cache e invalida/refaz a lista (se o refetch falhar, mostra aviso com retry sem descartar os chips); 409 de idempotência limpa a chave pendente; 400 `INVALID_RECEIPT_URL` força novo upload; 401 limpa a sessão pelo callback global e o layout redireciona ao login.
- **Sucesso online:** limpa foto/chave/formulário, invalida `expenseQueryKeys.lists()` e navega via `router.replace` ao detalhe da despesa criada ("Voltar" devolve à lista, sem voltar ao formulário preenchido).
- **Sucesso offline:** limpa o formulário e faz `router.replace('/')`. A lista mostra o banner até o drain concluir.

### Permissões e plugin

`app.config.ts` registra o plugin `expo-image-picker` com textos pt-BR para `NSCameraUsageDescription`/`NSPhotoLibraryUsageDescription` e `microphonePermission: false` (evita `RECORD_AUDIO` no Android), além do plugin `@react-native-community/datetimepicker` (entrada sem opções; usado para styling Material futuro). Os textos customizados valem em **development build/CNG** (`npx expo prebuild`/`eas build`); no **Expo Go** valem os textos do próprio Expo Go. A câmera não existe no Simulador iOS — valide em aparelho físico.

### Roteiro manual (MOB-03)

1. Suba a API com seed (`docker compose up -d --wait`) e, em aparelho físico, `EXPO_PUBLIC_API_URL=http://IP_DA_LAN:3333`, `API_PUBLIC_URL` coerente na API, `EXPO_PUBLIC_DEMO=true`; reinicie o Metro com `--clear`.
2. Login demo (Ana) → **Nova despesa** → a tela abre com data de hoje, sem categoria e centros de custo carregados.
3. Galeria: negar permissão (mensagem; negação definitiva mostra "Abrir configurações"), cancelar (nada muda), escolher imagem (preview; trocar/remover funcionam). Câmera repete o fluxo em aparelho físico; HEIC da galeria iOS deve virar JPEG (representação compatível).
4. Preencher título/valor (`85,50`)/categoria/centro/data (picker nativo) → salvar → botão desabilita com estágios; toque duplo não duplica.
5. Sucesso: detalhe da despesa com status Pendente e comprovante autenticado; "Voltar" devolve à lista com o novo item.
6. Erros: salvar sem campos mostra erros por campo; timeout preserva o formulário para retry; centro inativado no banco gera 404 com invalidação da lista; imagem > 5 MB/tipo inválido é barrada; token expirado redireciona ao login.

## Fila offline e push (MOB-04)

A fila vive em `src/core/offline/` (`AsyncStorage`, chave `expenseapp.offline-queue`). Cada item `CREATE_EXPENSE` guarda `userId`, rascunho sem `organizationId`, URI persistida do comprovante, `Idempotency-Key` e, só depois de um upload ok, `receiptUrl`. O `OfflineSyncProvider` monta no layout autenticado: ao abrir o app online e a cada reconexão, drena em FIFO um item por vez, só do usuário logado. O mesmo layout roda o **prefetch de centros de custo** (`useCostCenterPrefetch`): um `GET /cost-centers` bem-sucedido na sessão online grava o cache por `userId`, então o roteiro "login → modo avião → Nova despesa" funciona sem abrir a tela antes (o critério de rede é o mesmo do drain: só `isConnected === false` conta como offline).

- Sucesso: remove o item, apaga a cópia local e invalida as listas.
- Rede, timeout ou 5xx no drain: o item volta para `pending` e o loop para. Com pendências, rede ok e sessão atual, o drain retenta com backoff enquanto o app permanece em foreground. Um novo enqueue, a volta da rede, o retorno ao foreground ou **Sincronizar agora** tentam de imediato. Se o upload já tinha gravado `receiptUrl`, o retry não reenvia o arquivo.
- 401: para o loop e mantém o item. A sessão cai pelo `httpClient`.
- 409 de idempotência: o item fica `failed` definitivo, sem retry — a mesma `Idempotency-Key` só repetiria o conflito. A lista oferece apenas **Descartar**; o drain segue para o próximo item.
- Outros 4xx: `failed` + `lastError`, e o drain segue para o próximo item. A lista oferece **Tentar novamente** e **Descartar**.
- Itens que ficaram `syncing` porque o app fechou no meio do drain voltam para `pending` na próxima abertura.
- JSON inválido ou payload que não é array vai para a chave de backup, a fila operacional volta a `[]`, e o raw não é apagado sem essa cópia.

O push da API inclui `data.expenseId`. O app escuta `addNotificationReceivedListener` (invalida lista e detalhe) e o toque, inclusive o cold start (`getLastNotificationResponseAsync`). Push remoto de verdade exige development build e `EXPO_PUBLIC_EAS_PROJECT_ID`/`extra.eas.projectId` (já configurado em `app.config.ts`), além das credenciais de push descritas na seção de EAS acima.

### Roteiro manual (MOB-04)

1. Login demo (Ana) com a API no ar: a sessão autenticada já pré-carrega os centros de custo no cache por usuário (uma tentativa; se o aparelho estiver offline nesse momento, o prefetch refaz quando a rede voltar). Modo avião → **Nova despesa** preenchida → **Salvar**. Os chips continuam disponíveis mesmo depois de matar o app ou de `queryClient.clear()`. O botão mostra "Salvando offline..." e a lista abre com "Sem conexão · 1 despesa aguardando sincronização". A despesa ainda não está no servidor. Sem cache e sem rede (ex.: primeiro uso já em modo avião), o seletor bloqueia com "Sem conexão e sem centros de custo carregados neste aparelho. Conecte-se à internet uma vez para carregar a lista." e "Tentar novamente" — o fluxo offline exige uma conexão bem-sucedida uma vez antes de funcionar.
2. Desligar o modo avião. O banner passa a "Sincronizando..." e a despesa aparece na lista, uma única vez (a mesma `Idempotency-Key`).
3. Com a API fora do ar mas o aparelho "online", salvar de novo: `NETWORK_ERROR` também enfileira. Timeout (pedido que estoura o prazo) permanece no formulário para retry manual.
4. Sair e entrar com outro usuário: a fila da Ana não sincroniza na sessão dele. Voltar como Ana retoma o drain.
5. No painel web publicado em `https://expenseapp-web.onrender.com`, aprovar a despesa da Ana. No development build com token Expo registrado, o push em foreground atualiza a lista; o toque abre o detalhe.

## Fora deste card

Edição, exclusão ou cancelamento de despesa; ações de gestor no app; restrição de datas futuras na API/contrato compartilhado (hoje só no cliente — ver lacuna acima); exclusão de comprovantes órfãos quando a foto é trocada após o upload ou quando um retry de upload gera outro arquivo (não há endpoint de exclusão); enfileirar o `DELETE /auth/push-token` do logout.
