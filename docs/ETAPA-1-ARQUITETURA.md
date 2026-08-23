
# ETAPA 1 — ANÁLISE DO SISTEMA

> SaaS Multi-tenant de Gestão e Vendas para Hamburguerias/Restaurantes
> Versão 1.0 — Aguardando aprovação. Este documento é a fonte de verdade arquitetural do projeto.

---

## 1. Resumo da Solução

Plataforma SaaS web multi-tenant onde cada restaurante (tenant) opera de forma isolada: PDV ultrarrápido, caixa, mesas/comandas, KDS em tempo real, cardápio digital público com personalização de hambúrgueres e combos, delivery com taxas por bairro, CRM, estoque com baixa automática via ficha técnica, compras/fornecedores, promoções/cupons, financeiro, dashboard, relatórios, usuários com permissões granulares e auditoria completa. Um único deploy atende centenas de estabelecimentos; valores financeiros são **sempre calculados no backend**; toda operação crítica é auditável.

---

## 2. Requisitos Funcionais

| Módulo | Funcionalidades-chave |
|---|---|
| Autenticação | Login JWT + refresh rotativo, sessões por dispositivo, logout revogando token |
| Usuários/Permissões | CRUD usuários, papéis (owner/admin/gerente/caixa/garçom/cozinha/estoquista/entregador), permissões configuráveis por ação (não por tela) |
| Empresa (Tenant) | Dados cadastrais, logo, horários, moeda/locale/timezone, políticas (estoque estrito, política de caixa), métodos de pagamento on/off |
| PDV | Venda balcão/mesa/comanda/delivery/retirada; busca rápida de produtos; adicionais, remoções e observações; desconto condicionado a permissão; pagamento multi-método com troco; impressão de cupom (via navegador) |
| Caixa | Abertura/fechamento com valor inicial/informado/diferença; sangrias, suprimentos; conferência por forma de pagamento; histórico completo |
| Mesas/Comandas | Mapa visual com status (livre/ocupada/reservada/aguardando pagamento); abrir/adicionar itens/transferir/dividir/unificar/encerrar |
| Pedidos | Numeração sequencial por tenant; ciclo de status com histórico; origem (PDV, cardápio digital, QR mesa, WhatsApp manual); cancelamento com reversão de estoque |
| KDS | Fila em tempo real por status, tempo decorrido colorido, prioridade, avanço Pendente→Preparo→Pronto com propagação automática |
| Cardápio/Produtos | Categorias, produtos com imagem/preço/promoção/SKU/disponibilidade (86), tempo de preparo |
| Personalização | Grupos de opções (obrigatórios/opcionais, escolha única/múltipla): ponto da carne, adicionais, molhos, remoção de ingredientes — cada opção com preço adicional |
| Combos | Produto tipo combo com grupos "escolha seu hambúrguer/batata/bebida", preço calculado automaticamente |
| Ficha técnica | Receita por produto (insumo + quantidade + unidade); baixa automática de estoque na venda; bloqueio de venda quando insumo essencial esgota (configurável) |
| Estoque | Insumos/produtos/embalagens com SKU, unidade, mín/máx, custo, lote/validade; movimentações (entrada, saída, venda, ajuste, perda, vencimento); alertas de mínimo/ruptura/validade |
| Compras/Fornecedores | Cadastro de fornecedores; pedidos de compra; recebimento atualiza estoque e custo médio |
| Delivery | Zonas por bairro com taxa, pedido mínimo, tempo estimado, entrega grátis acima de X; endereços múltiplos por cliente |
| Cardápio digital | Rota pública `/menu/{slug}` mobile-first; carrinho; checkout com entrega/retirada/pagamento; QR Code por mesa pré-identificando a mesa |
| Clientes (CRM) | Cadastro, telefones/endereços, histórico, total gasto, ticket médio, última compra, observações |
| Promoções/Cupons | % / fixo / produto grátis / horário; valor mínimo, vigência, limite de uso, escopo por categoria/produto |
| Dashboard | Vendas dia/mês, pedidos, ticket médio, top produtos/categorias, horas de pico, formas de pagamento, estoque crítico, pedidos abertos |
| Relatórios | Vendas, produtos, estoque, caixa, clientes, delivery, pagamentos, descontos, cancelamentos, compras, lucro/margem; filtros por período; export CSV/PDF |
| Financeiro | Receitas/despesas com categorias, contas a pagar/receber, fluxo de caixa |
| Auditoria | Log imutável de login/logout, alteração de preço, exclusão, cancelamento, ajuste de estoque, sangria, desconto, permissões, fechamento de caixa |

## 3. Requisitos Não Funcionais

- **Performance:** ação do PDV ≤ 300 ms p95; TTFB do cardápio digital < 500 ms; KDS com latência de evento < 1 s.
- **Escalabilidade:** stateless API horizontal (Socket.IO com adapter Redis); PostgreSQL com índices compostos `(tenant_id, …)`; cache Redis; filas BullMQ para trabalho pesado.
- **Segurança:** OWASP ASVS básico — argon2id, rate limiting, validação Zod dupla (front+back), CORS restrito, secrets só em env, isolamento tenant testado.
- **Confiabilidade:** transações atômicas (pedido+pagamento+estoque), totais recalculados no servidor, snapshots de preço no item.
- **Usabilidade:** operação com 50 pedidos/hora sem fricção; alvos de toque ≥ 44 px; dark mode no KDS; estados loading/vazio/erro em todas as telas.
- **Acessibilidade:** contraste AA, navegação por teclado no PDV, ARIA em componentes.
- **Observabilidade:** logs JSON (pino) com `requestId` + `tenantId`, Sentry para erros, healthcheck `/health`.
- **Internacionalização:** moeda, locale e timezone **configuráveis por tenant** (o exemplo usa valores tipo Kz/MZN; nada é fixo em código).

---

## 4. Stack Recomendada

| Camada | Escolha | Alternativas avaliadas |
|---|---|---|
| Monorepo | pnpm workspaces + Turborepo | Repo único simples |
| Frontend admin | **Next.js 15 (App Router) + TypeScript** | Vue/Nuxt, Flutter Web |
| UI | **Tailwind CSS v4 + shadcn/ui**, Zustand (carrinho PDV), TanStack Query v5 (estado servidor) | Material UI |
| Backend | **NestJS 11 + TypeScript** | Express puro, FastAPI/Django |
| ORM/DB | **Prisma 6 + PostgreSQL 16+** | MySQL, TypeORM |
| Cache/Filas | **Redis 7 + BullMQ** | — |
| Tempo real | **Socket.IO v4** (gateway nativo NestJS + adapter Redis) | WebSocket puro, SSE |
| Auth | **JWT acesso 15 min + refresh rotativo 7 d (cookie httpOnly)**, argon2id | Session server-side, OAuth (futuro p/ Google) |
| Validação | **Zod compartilhado** em `packages/shared` (mesmos schemas no front e no back) | class-validator duplicado |
| Storage imagens | S3-compatível (Cloudflare R2/S3) com upload presigned | Disco local |
| Testes | Vitest (unidade) + Supertest (API e2e) + Playwright (fluxos críticos) | Jest |
| Infra dev | Docker Compose (Postgres, Redis, API, Web) | Instalação manual |
| CI/CD | GitHub Actions → build/test → imagens Docker → deploy | GitLab CI |

### Justificativas técnicas

1. **Next.js**: um único projeto entrega o painel administrativo (SPA-like, rápido para PDV/KDS) **e** o cardápio público com SSR/SEO (`/menu/{slug}` indexável, carrega rápido em 3G/4G). Flutter Web seria mais pesado para SEO e o ecossistema React tem mais componentes prontos de dashboard/data-grid.
2. **NestJS**: módulos, injeção de dependência, guards e interceptors mapeiam diretamente os requisitos de RBAC, multi-tenancy e auditoria — em Express puro isso viraria convenção manual. O gateway Socket.IO nativo elimina um serviço extra de realtime. FastAPI é excelente, mas dividir a stack em duas linguagens aumenta custo de manutenção sem ganho aqui.
3. **PostgreSQL**: transações ACID rigorosas (dinheiro!), `NUMERIC` exato, JSONB para configurações por tenant, índices parciais/compostos, particionamento futuro por `tenant_id`. MySQL seria aceitável, mas PG supera em consultas analíticas dos relatórios.
4. **Prisma**: schema tipado como fonte de verdade, migrations versionadas, client com extensões (usaremos extensão para forçar `tenant_id` automaticamente — camada anti-vazamento).
5. **Redis**: três papéis com um só componente — cache de cardápio público, pub/sub do Socket.IO (permite N instâncias de API) e filas BullMQ.
6. **Socket.IO sobre SSE**: precisamos multiplexar vários canais por página (KDS + mesas + notificações) com salas por tenant, reconexão automática e acks; SSE seria unidirecional e exigiria várias conexões ou protocolo próprio. WebSocket puro exigiria reimplementar reconexão/rooms/fallback que o Socket.IO já traz.
7. **JWT + refresh rotativo**: API stateless escala horizontalmente; refresh token com rotação + hash no banco permite revogação (logout, troca de papel, demissão) mantendo o acesso leve.
8. **Zod compartilhado**: satisfaz "validar no frontend E no backend" **sem duplicar lógica** — um contrato único em `packages/shared`.

Versões exatas serão pinadas no `package.json` na Fase 2/3 após checagem das versões estáveis vigentes.

---

## 6. Arquitetura Geral

```
┌─────────────┐  ┌──────────────┐  ┌─────────────────┐
│ Admin/PDV    │  │ KDS tablet   │  │ Cardápio público │
│ (desktop/    │  │ (cozinha)    │  │ /menu/{slug}     │
│  tablet)     │  │              │  │ (cliente, celular)│
└──────┬───────┘  └──────┬───────┘  └────────┬─────────┘
       │  HTTPS REST      │                  │
       ▼                  ▼ WS (Socket.IO)   ▼
┌───────────────────────────────────────────────────────┐
│            Next.js 15 (Vercel/Nginx) — SSR + SPA       │
└───────────────────────────┬───────────────────────────┘
                            ▼
┌───────────────────────────────────────────────────────┐
│              API NestJS (stateless, N réplicas)        │
│  Guards(tenant/auth) → Services(regras) → Prisma       │
│  Gateway Socket.IO ── rooms: tenant:{id}:kds|pos|...   │
│  BullMQ Workers: relatórios pesados, alertas estoque   │
└───────┬──────────────┬───────────────┬────────────────┘
        ▼              ▼               ▼
   PostgreSQL      Redis          S3-compatível
   (dados)      (cache/pubsub/    (imagens,
                 filas)           presigned)
```

Princípios: API é a única fonte de verdade; frontend nunca calcula totais; regras de negócio centralizadas em services; comunicação interna por eventos de domínio (`order.created`, `stock.low`) que alimentam realtime, notificações e alertas.

---

## 7. Arquitetura Multi-Tenant

**Modelo: banco compartilhado, schema compartilhado, coluna `tenant_id` (pool model).**

Justificativa: menor custo operacional para centenas de tenants pequenos/médios, migrations únicas, backups unificados. Isolamento por banco separado só se justificaria para enterprise — pode ser adicionado depois sem mudar a aplicação (o filtro por tenant já isola).

Camadas de enforcement (defesa em profundidade):

1. **Identidade:** todo usuário pertence a um tenant; o JWT carrega `tenantId` e `permissions`. Rotas públicas resolvem o tenant pelo `slug` (subdomínio `{slug}.dominio.com` também suportado).
2. **Guard:** `TenantGuard` valida coerência entre token, recurso acessado e injeta `tenantId` no request; recursos de outro tenant respondem **404** (nunca 403, para não vazar existência).
3. **Dados:** extensão Prisma aplica `WHERE tenant_id = ?` automaticamente em toda query e preenche `tenant_id` em toda criação — impossível "esquecer" o filtro num service.
4. **Índices:** toda tabela tenante tem índices compostos iniciando por `tenant_id`; constraints UNIQUE sempre escopadas (`UNIQUE(tenant_id, sku)`).
5. **Testes dedicados** de isolamento (usuário A nunca lê/escreve dados do tenant B) rodam no CI.
6. **Crescimento futuro:** particionamento por `tenant_id`, Read Replicas, RLS do Postgres como camada extra, cache por tenant no Redis.

Configurações por tenant ficam em `tenants.settings` (JSONB tipado por Zod): moeda, locale, timezone, modo de estoque estrito, política de caixa (1 sessão por operador ou por terminal), tipos de atendimento habilitados, entrega grátis acima de X, rodapé de cupom, cor do tema.

---

## 8–9. Modelo do Banco de Dados

Convenções: PK = `id UUID v7`; `tenant_id UUID FK → tenants(id)` em tudo que é do restaurante; `created_at/updated_at timestamptz`; dinheiro = `NUMERIC(12,2)`; quantidades = `NUMERIC(12,3)`; soft delete (`deleted_at`) em dados mestre; pedidos são imutáveis exceto status/itens antes da finalização.

### Domínio: Plataforma & Acesso

| Entidade | Campos principais | Observações |
|---|---|---|
| `tenants` | slug UNIQUE, name, logo_url, phone, email, endereço, settings JSONB, opening_hours JSONB, status(active/suspended), plan | Raiz do isolamento |
| `users` | tenant_id, name, email, password_hash(argon2id), role_id FK, phone, active, last_login_at | `UNIQUE(tenant_id, email)` |
| `roles` | tenant_id (NULL = papel do sistema), name, permissions TEXT[], limits JSONB (ex.: max_discount_percent) | Owner/Admin/Gerente/Caixa/Garçom/Cozinha/Estoquista/Entregador |
| `sessions` | user_id FK, refresh_token_hash, device, ip, expires_at, revoked_at | Rotação de refresh |
| `audit_logs` | tenant_id, user_id, action, entity_type, entity_id, before JSONB, after JSONB, ip, user_agent | INSERT-only (sem UPDATE/DELETE); índice `(tenant_id, created_at)` |

### Domínio: Cardápio

| Entidade | Campos principais | Observações |
|---|---|---|
| `categories` | tenant_id, name, position, active | `UNIQUE(tenant_id,name)` |
| `products` | tenant_id, category_id FK, type(simple/combo), name, description, image_url, price, promo_price, sku, prep_time_min, active, available(86), track_stock bool | `UNIQUE(tenant_id, sku)`; snapshot de preço ocorre no pedido |
| `option_groups` | tenant_id, product_id FK nullable(NULL=global), name(ponto da carne/adicionais/molhos/remover), selection(single/multi), required, min, max, position | Remover = opções com preço 0 |
| `product_options` | group_id FK, tenant_id, name, extra_price, is_default, active | |
| `combo_groups` | combo_product_id FK→products, name("Escolha seu hambúrguer"), min_select=1, max_select=1 | |
| `combo_group_items` | combo_group_id FK, product_id FK, extra_price | Variação dentro do combo |
| `recipes` | tenant_id, product_id FK UNIQUE, name | Ficha técnica 1:1 com produto |
| `recipe_items` | recipe_id FK, ingredient_id FK→inventory_items, qty, unit | Base da baixa automática |

### Domínio: Estoque & Compras

| Entidade | Campos principais | Observações |
|---|---|---|
| `inventory_items` | tenant_id, name, sku, kind(ingredient/product/package/material), unit(un/kg/g/l/ml/caixa/pacote), current_qty, min_qty, max_qty, unit_cost, supplier_id FK nullable, perishable, shelf_life_days | `UNIQUE(tenant_id, sku)`; índice alerta `(tenant_id, current_qty)` |
| `inventory_movements` | tenant_id, item_id FK, type(in/out/sale/adjustment/loss/expiry/transfer_in/transfer_out), qty(+/-), unit_cost, ref_type/ref_id(order/purchase/manual), reason, user_id | Append-only; saldo recalculado transacionalmente |
| `suppliers` | tenant_id, name, phone, email, address, tax_id(NIF), notes | |
| `purchase_orders` | tenant_id, supplier_id FK, status(draft/sent/received/cancelled), total, notes, created_by | Recebimento → movimentação `in` + atualização de custo |
| `purchase_order_items` | purchase_order_id FK, ingredient_id FK, qty, unit_cost, received_qty | |

### Domínio: Clientes & Delivery

| Entidade | Campos principais | Observações |
|---|---|---|
| `customers` | tenant_id, name, phone, email, notes | `UNIQUE(tenant_id, phone)`; métricas via query/cache, não denormalizadas |
| `customer_addresses` | customer_id FK, tenant_id, street, number, complement, district, reference, delivery_zone_id FK | Múltiplos endereços |
| `delivery_zones` | tenant_id, name(bairro), fee, min_order_value, eta_minutes, active, free_above nullable | Taxa calculada no backend |

### Domínio: Salão & Pedidos

| Entidade | Campos principais | Observações |
|---|---|---|
| `dining_tables` | tenant_id, name/número, seats, status(free/occupied/reserved/awaiting_payment), qr_token UNIQUE | QR → `/menu/{slug}?t={qr_token}` |
| `orders` | tenant_id, number(seq diária), type(counter/table/ticket/delivery/takeaway), source(pdpos/digital_menu/qr_table/whatsapp_manual), status, customer_id?, table_id?, ticket_number?, user_id, subtotal, discount, discount_reason, coupon_id?, delivery_fee, total, notes, priority, scheduled_at | Status: pending→confirmed→preparing→ready→out_for_delivery→delivered→completed + cancelled/refused. `number` via tabela `sequences` com lock transacional |
| `order_items` | order_id FK, parent_item_id FK nullable(combo filho), product_id FK, name_snapshot, unit_price_snapshot, qty, notes, total | Snapshot preserva preço histórico |
| `order_item_options` | order_item_id FK, option_id?, name_snapshot, price_delta_snapshot, qty | Adicionais/remoções congelados |
| `order_status_history` | order_id FK, from_status, to_status, user_id, created_at | Trilha completa |
| `payments` | tenant_id, order_id FK, method(cash/card_credit/card_debit/pix/transfer/online/other), amount, received_amount, change_due, cash_session_id FK, paid_at | Pagamento parcial permitido (comanda) |

### Domínio: Caixa, Promoções, Financeiro

| Entidade | Campos principais | Observações |
|---|---|---|
| `cash_sessions` | tenant_id, user_id, opened_at, initial_amount, closed_at, counted_amount, expected_amount, difference, status(open/closed), notes | Regra: 1 sessão aberta por operador (ou terminal, conforme settings) — enforced com unique partial index |
| `cash_movements` | session_id FK, tenant_id, type(suprimento/sangria/sale_refund/adjustment), amount, method, reason, user_id | Sangria exige permissão |
| `promotions` | tenant_id, name, type(percent/fixed/free_product/happy_hour), value, scope(all/category/product/category_id?/product_id?), starts_at, ends_at, days_hours JSONB, min_order_value, usage_limit, used_count, active | Motor de desconto roda no backend |
| `coupons` | promotion_id FK, tenant_id, code, max_uses, uses, per_customer_limit | `UNIQUE(tenant_id, code)` |
| `coupon_redemptions` | coupon_id FK, customer_id?, order_id FK | Controle de limite por cliente |
| `financial_categories` | tenant_id, direction(income/expense), name | Salários, aluguel, energia… |
| `financial_transactions` | tenant_id, direction, category_id FK, description, amount, due_date, paid_at, method, ref_type/ref_id(order/purchase/manual), status | Contas a pagar/receber + fluxo |
| `notifications` | tenant_id, audience_role?, user_id?, type(low_stock/new_order/cash…), payload JSONB, read_at | Centro de notificações |

### Diagrama ER (simplificado)

```
tenants ──< users >── roles
tenants ──< sessions          tenants ──< audit_logs
tenants ──< categories ──< products
products ──< option_groups ──< product_options
products ──< combo_groups ──< combo_group_items >── products
products 1──1 recipes ──< recipe_items >── inventory_items
tenants ──< inventory_items ──< inventory_movements
tenants ──< suppliers ──< purchase_orders ──< purchase_order_items
tenants ──< customers ──< customer_addresses >── delivery_zones
dining_tables ──< orders >── customers, delivery_zones
orders ──< order_items ──< order_item_options
order_items ──< order_items (parent_item_id: filhos de combo)
orders ──< order_status_history
orders ──< payments >── cash_sessions ──< cash_movements
tenants ──< promotions ──< coupons ──< coupon_redemptions >── orders
tenants ──< financial_categories ──< financial_transactions
tenants ──< notifications
```

---

## 10. Estrutura de Pastas

```
saas-gestao-de-vendas/
├── apps/
│   ├── api/                          # Backend NestJS
│   │   ├── src/
│   │   │   ├── main.ts
│   │   │   ├── app.module.ts
│   │   │   ├── config/               # env validada com Zod
│   │   │   ├── common/               # guards, decorators, filters, interceptors, pipes
│   │   │   ├── prisma/               # PrismaService + extensão multi-tenant
│   │   │   ├── realtime/             # Socket.IO gateway (salas por tenant)
│   │   │   └── modules/
│   │   │       ├── auth/             ├── tenants/
│   │   │       ├── users/            ├── products/      # categorias, opções, combos
│   │   │       ├── orders/           ├── tables/        # mesas + comandas
│   │   │       ├── kds/              ├── cash/          # sessões e movimentos
│   │   │       ├── inventory/        ├── purchases/
│   │   │       ├── suppliers/        ├── customers/
│   │   │       ├── delivery/         # zonas de entrega
│   │   │       ├── promotions/       ├── finance/
│   │   │       ├── reports/          ├── dashboard/
│   │   │       ├── notifications/    └── audit/
│   │   ├── prisma/
│   │   │   ├── schema.prisma         # fonte de verdade do banco
│   │   │   ├── migrations/
│   │   │   └── seeds/                # papéis/permissões + tenant demo (mock identificado)
│   │   └── test/                     # e2e Supertest
│   └── web/                          # Frontend Next.js
│       └── src/
│           ├── app/
│           │   ├── (auth)/login/
│           │   ├── (app)/            # área autenticada: dashboard, pdv, mesas,
│           │   │                     # pedidos, kds, caixa, estoque, compras,
│           │   │                     # clientes, delivery, promocoes, financeiro,
│           │   │                     # relatorios, usuarios, configuracoes
│           │   └── menu/[slug]/      # cardápio público (SSR) + checkout
│           ├── components/ui/        # design system (shadcn adaptado)
│           ├── components/{pdv,kds,pedidos,...}/
│           ├── lib/                  # api client, socket client, formatters, utils
│           ├── stores/               # Zustand (carrinho PDV, etc.)
│           └── hooks/
├── packages/shared/                  # contratos únicos: schemas Zod, enums, tipos,
│                                     # cálculos puramente funcionais compartilhados*
├── docker/                           # Dockerfiles + docker-compose.yml (dev)
├── docs/                             # esta documentação
├── .github/workflows/                # CI/CD
├── .env.example
└── README.md
```

*Nota: cálculos financeiros autoritativos vivem **somente** no backend; `packages/shared` contém apenas formatação e schemas — nenhuma regra de negócio decisória duplicada.

---

## 11. Fluxo de Telas

- **Auth:** Login → (refresh silencioso) → Dashboard conforme papel (caixa cai direto no PDV; cozinha no KDS).
- **PDV:** Grid/busca de produtos → clique adiciona ao carrinho → modal de personalização (opções obrigatórias impedem avançar) → carrinho lateral → destino (balcão/mesa/comanda/delivery/retirada) → pagamento (multi-método, troco, desconto com permissão) → Finalizar → cupom/impressão. Teclado numérico + atalhos; tudo ≤ 4 cliques.
- **Mesa:** Mapa de mesas (status em tempo real) → selecionar mesa → adicionar itens (vai à cozinha) → conta parcial/total → pagar → encerrar (libera mesa).
- **Comanda:** Abrir comanda nº → itens acumulam → pagamento parcial → fechar.
- **Delivery:** Novo pedido → buscar/criar cliente por telefone → endereço → zona define taxa automaticamente → pagamento (online na entrega) → confirmado → KDS → pronto → "saiu p/ entrega" (atribui entregador) → entregue.
- **KDS:** Colunas Pendente | Em preparo | Pronto; cartão mostra nº, tempo decorrido colorido, itens+adicionais+observações; toque avança status; novo pedido toca alerta.
- **Caixa:** Sem sessão aberta → tela de abertura (valor inicial). Com sessão → resumo ao vivo + sangria/suprimento. Fechamento → conferência por método → diferença → histórico.
- **Estoque:** Lista com semáforo (ok/baixo/ruptura) → item → movimentação entrada/saída/ajuste → histórico. Ficha técnica: produto → ingredientes+quantidades → teste de custos.
- **Compras:** Novo pedido de compra (fornecedor+itens) → enviar → receber (confirma quantidades) → estoque atualizado.
- **Cardápio digital:** `/menu/{slug}` → categorias/produto → personalizar/combos → carrinho → entrega/retirada (+bairro/taxa) → dados+pagamento → confirmação com nº do pedido (e link wa.me opcional para acompanhar pelo WhatsApp — envio manual, sem integração oficial inventada).
- **Financeiro:** Lançamentos → nova receita/despesa (categoria, vencimento) → contas a pagar/receber → fluxo do período.
- **Relatórios:** Escolher relatório → filtros período → tabela/gráfico → exportar CSV/PDF.

---

## 12. APIs Principais

Padrão: prefixo `/api`, JSON, autenticação Bearer (exceto rotas `public`). Resposta de sucesso: `{ "data": ..., "meta": { page, perPage, total } }`. Erro:

```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [] }, "requestId": "uuid" }
```

Status codes: 200/201/204 ok · 400 validação · 401 não autenticado · 403 sem permissão · **404 recurso inexistente ou de outro tenant** · 409 conflito (ex.: caixa já aberto) · 422 regra de negócio violada · 429 rate limit · 500 interno.

| Grupo | Endpoint | Método |
|---|---|---|
| Auth | `/api/auth/login` · `/api/auth/refresh` · `/api/auth/logout` · `/api/auth/me` | POST·POST·POST·GET |
| Público | `/api/public/menu/:slug` · `/api/public/menu/:slug/orders` · `/api/public/menu/:slug/delivery-fee?district=` | GET·POST·GET |
| Produtos | `/api/categories`(CRUD) · `/api/products`(CRUD) · `/api/products/:id/options` · `/api/products/:id/availability` | REST |
| Pedidos | `/api/orders`(list/create) · `/api/orders/:id` · `/api/orders/:id/items` · `/api/orders/:id/items/:itemId` · `/api/orders/:id/discount` · `/api/orders/:id/payments` · `/api/orders/:id/status` · `/api/orders/:id/cancel` | REST |
| Mesas | `/api/tables`(CRUD) · `/api/tables/:id/transfer` · `/api/tables/:id/split` · `/api/tables/:id/merge` | REST |
| KDS | `/api/kds/orders?status=` · `/api/kds/orders/:id/status` | GET·PATCH |
| Caixa | `/api/cash/sessions/current` · `/api/cash/sessions`(abrir/listar) · `/api/cash/sessions/:id/close` · `/api/cash/movements` | GET·POST·POST·POST |
| Estoque | `/api/inventory/items`(CRUD) · `/api/inventory/movements` · `/api/inventory/alerts` · `/api/products/:id/recipe`(PUT) | REST |
| Compras | `/api/suppliers`(CRUD) · `/api/purchase-orders`(CRUD) · `/api/purchase-orders/:id/receive` | REST |
| Clientes | `/api/customers`(CRUD) · `/api/customers/:id/summary` · `/api/customers/:id/addresses` | REST |
| Delivery | `/api/delivery-zones`(CRUD) · `/api/delivery-zones/fee-lookup` | REST |
| Promoções | `/api/promotions`(CRUD) · `/api/coupons`(CRUD) · `/api/coupons/validate` | REST |
| Financeiro | `/api/finance/categories` · `/api/finance/transactions`(CRUD) · `/api/finance/cashflow` | REST |
| Dashboard/Relatórios | `/api/dashboard/summary` · `/api/reports/{sales,products,stock,cash,customers,payments,purchases,profit}?from&to&format=csv` | GET |
| Admin | `/api/users` · `/api/roles` · `/api/settings` · `/api/payment-methods` · `/api/qr-codes` · `/api/notifications` · `/api/audit-logs` | REST |

Tempo real (eventos Socket.IO, sala `tenant:{id}:{canal}`): `order.created`, `order.status_changed`, `table.updated`, `cash.updated`, `stock.low`, `notification.new`.

---

## 13. Estratégia de Autenticação

1. `POST /auth/login` valida credenciais (argon2id), retorna **access token JWT (15 min)** + seta **refresh token opaco (7 d)** em cookie `httpOnly; Secure; SameSite=Lax`; hash do refresh é persistido em `sessions`.
2. Refresh é **rotativo a cada uso** (token antigo invalidado; reuso detectado revoga a sessão inteira).
3. Payload do access: `sub, tenantId, role, permissions[], sessionId`. Permissões vão no token para evitar lookup por request; mudança de papel força relogin no próximo refresh.
4. Logout revoga a sessão; endpoint admin pode revogar sessões de um usuário (demissão).
5. Rate limit no login (5 tentativas/min/IP + backoff), mensagens genéricas, lockout temporário progressivo.
6. Senha mínima 8 caracteres com verificação contra lista de senhas vazadas comuns; redefinição por token de uso único com expiração curta.

---

## 14. Estratégia de Segurança

| Ameaça | Controle |
|---|---|
| Vazamento entre tenants | Extensão Prisma + guard + testes de isolamento + 404 cross-tenant |
| SQL Injection | Prisma (queries parametrizadas); zero concatenação de SQL |
| XSS | React escapa por padrão; sanitização de rich-text; CSP headers |
| CSRF | Refresh em cookie SameSite=Lax + header custom exigido; access vai em header |
| Força bruta / abuso | Rate limit global e por rota (Redis); captcha no pedido público anônimo |
| Secrets | `.env` validada por Zod na inicialização; nunca em código/git; `.env.example` documentado |
| Elevação de privilégio | Permissões verificadas **no backend** por decorator/guard em toda rota; front apenas esconde UI |
| Manipulação de valores | Totais, descontos e taxas recalculados no servidor; front nunca é fonte de confiança |
| Dados sensíveis | Hash argon2id; logs sem PII de cartão; TLS obrigatório |
| Auditoria | Interceptor grava mutations em entidades sensíveis com before/after |

---

## 15. Estratégia de Testes

- **Unidade (Vitest):** motor de cálculo de pedido (subtotal/desconto/taxa/troco), motor de combos e opções, aplicação de promoções/cupons, conversão unidades na baixa de estoque (g/kg, ml/l), validade de sessão de caixa.
- **Integração/e2e API (Supertest + DB de teste):**
  - criar pedido → baixa automática de estoque pela ficha técnica (quantidades exatas);
  - cancelamento reverte movimentações;
  - bloqueio de venda com insumo esgotado em modo estrito;
  - desconto acima do limite do papel → 403;
  - fechamento de caixa com diferença esperada;
  - numeração sequencial concorrente de pedidos (sem duplicar);
  - **isolamento multi-tenant** (suite dedicada);
  - fluxo completo de status com histórico.
- **E2E Web (Playwright, fase 11):** login, venda PDV completa, avanço KDS, checkout do cardápio digital.
- Meta inicial: cobertura ≥ 80% nos services de regras críticas; testes rodam no CI antes de qualquer merge.

---

## 16. Estratégia de Deploy

**Variáveis de ambiente (`.env.example`):** `DATABASE_URL`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ACCESS_TTL`, `REFRESH_TTL`, `S3_ENDPOINT/S3_BUCKET/S3_ACCESS_KEY/S3_SECRET_KEY`, `APP_URL`, `API_URL`, `SENTRY_DSN`, `RATE_LIMIT_*`, `NODE_ENV`.

**Dev:** `docker compose up` sobe Postgres + Redis + API + Web com hot-reload; `prisma migrate dev` + seeds.

**Opções de hospedagem:**

| Nível | Stack estimada | Custo aprox. |
|---|---|---|
| Início (validação) | Vercel (web) + Railway/Fly.io (API) + Neon/Supabase (PG) + Upstash (Redis) + Cloudflare R2 | US$ 0–60/mês |
| Crescimento (dezenas de tenants) | VPS Hetzner/Contabo + Docker Compose + Caddy (TLS auto) + backup pg_dump off-site | US$ 25–80/mês |
| Escala (milhares) | AWS ECS Fargate + RDS Multi-AZ + ElastiCache + S3/CloudFront | US$ 300+/mês |

**CI/CD (GitHub Actions):** lint → typecheck → testes unitários → testes e2e → build → publicar imagem → migrate → deploy (staging automático; produção manual aprovado).

**Operação:** backups automáticos do PG (PITR + dump diário off-site, restore testado), `/health` para uptime, pino logs JSON agregados, Sentry para erros, alertas (estoque crítico, caixa divergente) via centro de notificações.

---

## Decisões que você pode ajustar antes da aprovação

1. **Moeda/locale padrão** dos seeds (Kz? MZN? BRL?) — o sistema aceita qualquer uma por tenant.
2. **Impressão** na fase inicial via diálogo do navegador (cupom 80 mm CSS); integração ESC/POS direta fica para depois.
3. **WhatsApp** na fase inicial = botão/link `wa.me` com mensagem pronta (envio manual). Integração oficial entra quando houver provedor contratado — a arquitetura já prevê webhook + fila.
4. **Domínio/subdomínio** do cardápio digital: `dominio.com/menu/{slug}` agora; `{slug}.dominio.com` suportado depois.

---

**Próxima etapa após aprovação (Fase 2):** schema Prisma completo (~36 entidades), migrations iniciais, seeds de papéis/permissões e um tenant de demonstração, com instruções de execução e teste.

Aguardando sua aprovação ou ajustes.
