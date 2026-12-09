---
trigger: model_decision
description: >-
  Escolha de IDE, modelos econômicos (Haiku/Composer/Fusion) vs escalada para
  OpenCode (Ollama gpt-oss:20b). Use ao planejar fases, bugs ou trocar de ferramenta.
---

# Cadeia de ferramentas IA — expenseapp

## Dois níveis (crédito vs escopo)

### Tier econômico — base do dia (recomendado)

Use **Agent o dia inteiro** com modelos baratos; as regras do repo aplicam em todos:

| IDE | Modelo(s) sugeridos | Bom para |
| --- | --- | --- |
| **Grok Build** | Agent com Haiku 5.5 (thinking **low**) ou **Composer 2.5** | features pequenas/médias, bugs, review de diff, refactors locais |
| **VS Code + Copilot** | Agent **Fusion** (plano estudante) + inline | mesmo perfil; completar e ajustar com baixo consumo |

Priorize **escopo fechado** (1–3 módulos, poucos pacotes), skill/cartão explícito e `expense-app.md` só na seção necessária.

### Escalada — escopo grande ou local grátis

Suba para **OpenCode** (Ghostty) com **`ollama/gpt-oss:20b`** (`build`, `phase`) quando:

- card de **fase inteira** (`expense-app.md` §9): `shared` + `api` + Prisma + testes/CI;
- loop longo de **terminal** (migrate, seed, `pnpm test`, docker);
- vários apps (`web`/`mobile`) no mesmo card;
- quiser **zero crédito** de nuvem em uma sessão agentic pesada.

**OpenCode** é o runtime **local** preferido para esses picos — não substitui o editor econômico do dia a dia.

Evite Agent o dia inteiro com modelos **premium** (Sonnet/Opus/GPT forte): queima crédito sem necessidade.

## Papel de cada ferramenta

| Ferramenta | Papel | Agentes / modelo |
| --- | --- | --- |
| **Grok Build** | Desenvolvimento diário + revisão | Agent Haiku low / Composer 2.5 |
| **VS Code + Copilot** | Desenvolvimento diário em paralelo | Fusion Agent + completion |
| **Antigravity** | Plano, skills (`/implement-phase`) | Gemini flash/pro; sem subagente para fase inteira |
| **OpenCode** | Picos: fase, terminal, multi-pacote | `gpt-oss:20b`; chat leve `qwen3.5:9b-q4_K_M` |

## Tarefa → ferramenta (atalho)

| Tarefa | Primeira escolha | Escalar se |
| --- | --- | --- |
| Feature nova pequena | Grok Build ou Copilot Agent (tier econômico) | fase §9 ou >3 pacotes → OpenCode |
| Revisar commit | Grok Build Ask/Agent ou Copilot **Plan & Review** | — |
| Bug localizado | Grok Build / Copilot Agent | precisa reproduzir testes em loop → OpenCode |

## Economia de contexto

1. **Uma fase por sessão** (ver `expense-app.md` §9).
2. Skills em `.agents/skills/` — sob demanda.
3. Regras `glob` / `model_decision` só quando relevantes.
4. OpenCode: `compaction.auto` ativo.

## OpenCode (só na escalada)

```bash
opencode   # na raiz do repositório
# agente: build ou phase
```

Documentação: `docs/AI-FIRST.md`.