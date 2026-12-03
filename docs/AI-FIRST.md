# Desenvolvimento IA-first — expenseapp

Configuração para uso concomitante de **VS Code (Copilot)**, **Antigravity**, **Grok Build (Cursor)** e **OpenCode (Ghostty + Ollama)** em máquina local.

## Princípio central: tier econômico + escalada

### Base do dia (baixo consumo de crédito)

| IDE | Configuração sugerida | Uso |
| --- | --- | --- |
| **Grok Build** | Agent **Haiku 5.5**, thinking **low**, ou **Composer 2.5** | feature, bug, refactor, review — o dia inteiro |
| **VS Code + Copilot** | Agent **Fusion** (estudante) + inline | mesmo perfil em paralelo |

Regras compartilhadas: `AGENTS.md`, `.agents/rules/`, skills. Evite modelos **premium** em Agent contínuo.

### Escalada (escopo grande ou local grátis)

| Situação | Onde | Modelo |
| --- | --- | --- |
| Card de **fase** §9, vários pacotes, loop de testes/migrate | **OpenCode** (Ghostty) | **`ollama/gpt-oss:20b`** (`build` / `phase`) |
| Plano antes da fase (opcional) | Antigravity ou Grok Build Plan | Gemini / tier econômico |

Chat leve no OpenCode (fora do agente): **`ollama/qwen3.5:9b-q4_K_M`** (`opencode.jsonc`).

### Atalho mental

```
Dia:     Grok Build Agent (Haiku/Composer)  ↔  Copilot Fusion Agent
Pico:    opencode + gpt-oss:20b  (ou Agent econômico se escopo ainda couber)
```

## Fonte única de verdade (compartilhada)

```text
AGENTS.md                    # mapa do monorepo + comandos (Cursor, Copilot, OpenCode)
.agents/rules/architecture.md   # regras inegociáveis (Antigravity trigger always_on)
.agents/rules/*.md           # regras por contexto (glob / model_decision)
.agents/skills/*/SKILL.md    # fluxos (NestJS, Prisma, verify-phase, implement-phase)
expense-app.md               # blueprint e fases
```

Espelhos por ferramenta (evitam duplicar texto):

- **Grok Build:** `.cursor/rules/architecture.mdc` (`alwaysApply`)
- **VS Code:** `.github/copilot-instructions.md`
- **OpenCode:** `opencode.jsonc` → `instructions` + `.opencode/agents/`

## OpenCode (Ghostty) — agentes locais

Config **não vai para o Git** (máquina local). Na primeira vez (ou em clone novo):

```bash
cp opencode.jsonc.example opencode.jsonc
mkdir -p .opencode/agents
# opcional: agente phase — copie de um backup local ou recrie .opencode/agents/phase.md
```

Arquivos locais:

- `opencode.jsonc` — provider Ollama, overrides `build` / `plan` / `general` / `explore` → `gpt-oss:20b`
- `.opencode/agents/phase.md` — agente primário “uma fase por sessão”

Pré-requisitos:

```bash
ollama serve   # ou app Ollama
ollama pull gpt-oss:20b
ollama pull qwen3.5:9b-q4_K_M
```

### Atenção: não use o tag `qwen3.5:9b` sem sufixo

O projeto já está configurado com **`qwen3.5:9b-q4_K_M`** (GGUF). Se você rodar `ollama pull qwen3.5:9b` ou apontar o OpenCode para esse tag “curto”, o Ollama **0.40.x** tende a servir **NVFP4 + MLX** e pode falhar com:

`mlx runner failed: layer ... missing dense mlp projections`

Isso é incompatibilidade do runner MLX com o checkpoint MoE do Qwen 3.5 — **não é bug do OpenCode**. Mantenha o sufixo **`-q4_K_M`** (ou outro tag GGUF explícito).

- **Menos RAM:** `qwen2.5:7b-instruct` e ajuste `model` no `opencode.jsonc`.
- **16 GB:** evite dois modelos grandes carregados ao mesmo tempo (ex.: chat Qwen 9B + agente `gpt-oss:20b`).
- **Qwen “travado” sem texto:** o 3.5 vem com *thinking* ativo; o `opencode.jsonc` força `reasoningEffort: none` nesse modelo. Reinicie o OpenCode após mudar config. No modo **Plan**, o agente também lê arquivos (pode demorar alguns segundos mesmo com thinking off).

Uso:

```bash
opencode   # na raiz do repositório
# Agente: build (default) ou phase
```

Skills do projeto são descobertas automaticamente em `.agents/skills/` (compatibilidade OpenCode).

## Antigravity

Descobre automaticamente `.agents/` (rules, skills). **Não** versionamos custom agents em `.agents/agents/` para implementação — evita loops agentic em Gemini quando a política do projeto é agente local.

- Regras com `trigger: model_decision` e `glob` reduzem tokens (ver `ai-toolchain.md`, `nestjs-api.md`).
- Skill `/implement-phase` prepara o card; codificação no **tier econômico** ou **OpenCode** se for fase inteira.
- Fases: `expense-app.md` §9 — **uma fase por conversa**.

Opcional global (fora do repo): em Customizations, limitar subagentes ou usar modelo flash para chat leve.

## VS Code + Copilot

- `.github/copilot-instructions.md` — escopo do harness Copilot.
- `.github/agents/plan-review.agent.md` — revisão só leitura.
- **Fusion Agent** no dia a dia; fase §9 → preferir **OpenCode** ou Agent com escopo explícito fechado.

## Grok Build (Cursor)

- `AGENTS.md` + `.cursor/rules/` — contexto persistente.
- Regra `ai-toolchain` — **Haiku low / Composer 2.5** como base; escalar escopo → OpenCode.
- Skills em `.agents/skills/` (não duplicar em `.cursor/skills`).

## Ollama e memória (16 GB)

- Evite **duas** sessões `gpt-oss:20b` simultâneas (OpenCode + outro cliente).
- Feche sessões agentic pesadas antes de subir outro modelo 20B.
- `compaction.auto: true` no OpenCode ajuda em chats longos.

## Checklist ao começar uma fase

1. Grok Build (Agent econômico) ou Antigravity: skill `implement-phase` → plano aprovado.
2. Implementar: **Agent econômico** se a fase couber em poucos pacotes; senão **OpenCode** `phase` + número da fase.
3. Skill `verify-phase` → comandos verdes.
4. Commit manual (você controla git).

## Manutenção

Ao mudar arquitetura: atualize **`.agents/rules/architecture.md`** e sincronize `.cursor/rules/architecture.mdc` (conteúdo equivalente).