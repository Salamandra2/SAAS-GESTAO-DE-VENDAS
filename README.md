# SaaS Gestão de Vendas — Hamburgueria/Restaurante

SaaS multi-tenant de gestão e vendas para restaurantes: PDV, caixa, mesas/comandas,
KDS em tempo real, cardápio digital, delivery, estoque com ficha técnica, financeiro e relatórios.

> Arquitetura completa: [`docs/ETAPA-1-ARQUITETURA.md`](docs/ETAPA-1-ARQUITETURA.md)

## Stack

| Camada | Tecnologia |
|---|---|
| Frontend | Next.js 15 + TypeScript + Tailwind + shadcn/ui |
| Backend | NestJS 11 + Prisma 6 |
| Banco | PostgreSQL 16 |
| Infra dev | Docker Compose (Postgres + Redis) |

## Quickstart

```powershell
# 1. Dependências
pnpm install

# 2. Subir PostgreSQL (:5433) e Redis (:6380)
pnpm infra:up

# 3. Migrations + seed de demonstração
pnpm db:migrate
pnpm db:seed
```

Credenciais de desenvolvimento (MOCK — nunca usar em produção):
`owner@demo.local` / `Trocar@123`

## Scripts

| Comando | Ação |
|---|---|
| `pnpm infra:up` / `infra:down` | Sobe/derruba PostgreSQL + Redis via Docker |
| `pnpm db:migrate` | Cria/aplica migrations em desenvolvimento |
| `pnpm db:deploy` | Aplica migrations em produção (sem reset) |
| `pnpm db:seed` | Popula dados de demonstração (idempotente) |
| `pnpm db:studio` | Abre Prisma Studio |
| `pnpm db:reset` | **Apaga** tudo e recria o banco |

## Estrutura

```
apps/api      → API NestJS (fase 3) + schema Prisma do banco
apps/web      → Painel + cardápio digital (fase 4)
packages/shared → Contratos Zod compartilhados (fase 3)
docker/       → docker-compose.yml do ambiente local
docs/         → Documentação da arquitetura
```

## Portas locais

PostgreSQL nativo/Redis nativos podem ocupar 5432/6379; por isso o Docker usa **5433** e **6380**.
