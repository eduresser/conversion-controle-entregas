# Plano de execução — delivery-control

> gerado por `onp-spec plano` em 2026-11-26 14:38 — NÃO edite à mão;
> mudou tasks.md ou a config? Regenere: `onp-spec plano delivery-control --sequencial`

## Resumo — o que vai acontecer

- **modo SEQUENCIAL (escolha do usuário)**: 5 tarefa(s) pendente(s), UMA APÓS A OUTRA, na árvore principal
- sem worktrees e sem paralelismo — cada tarefa roda numa janela de contexto limpa, na ordem do tasks.md
- tudo acontece na branch de trabalho `spec/delivery-control`; levar para a main é decisão sua

## Ordem de execução (uma tarefa após a outra)

| tarefa | título | modelo | esforço |
|---|---|---|---|
| T-001 | Infraestrutura Docker, modelos transacionais SQLAlchemy, migrações e views Star Schema | `claude-sonnet-5` | high |
| T-002 | Pipeline de saneamento em Pandas, bootstrap idempotente e diagnóstico de dados | `claude-sonnet-5` | high |
| T-003 | API FastAPI: autenticação, CRUD operacional, máquina de estados de aprovação e KPIs | `claude-sonnet-5` | high |
| T-004 | Aplicação Next.js: painel do analista, portal de aprovação do cliente e timeline | `claude-sonnet-5` | high |
| T-005 | README de produto (até 1 página) e validação integrada de ponta a ponta | `claude-sonnet-5` | medium |

## Gestão de branches e commits

1. branch de trabalho `spec/delivery-control` criada do ponto atual (se ainda não existir)
2. as tarefas rodam nela mesma, na ordem — **1 tarefa = 1 commit** (`T-xxx feature: título`), marcada `[concluida]` só com trabalho feito
3. gate final na branch de trabalho: `onp-spec verify delivery-control` + `onp-spec audit --ci` — **exit 0 ou não está pronto**

## Como executar

### ▶ Execução — Claude Code headless

```bash
bash .spec/features/delivery-control/executar-tarefas.sh
```

Cada tarefa roda `claude -p` com **janela de contexto limpa**, na árvore principal,
uma após a outra, com `--model` e `--effort` já definidos por tarefa e permissões `acceptEdits`.
Os prompts exatos estão embutidos no script.
Logs: `../onp-worktrees/conversion-controle-entregas-delivery-control-logs/`.

### 📣 Acompanhamento — tabela + resumo no chat (a cada 1 min)

O script roda em **background**: o agente AVISA o usuário antes de iniciar e,
enquanto roda, posta no chat a cada ~1 minuto a **tabela de andamento** (qual
tarefa está rodando, qual não está, o que concluiu/falhou) junto com o
**resumo geral de andamento** (escrito por IA; sem IA, o motor resume). Ao
final, o usuário recebe o resumo completo da execução. A qualquer momento:

```bash
onp-spec resumo delivery-control --tabela   # a tabela de andamento
onp-spec resumo delivery-control            # o resumo em texto
```

