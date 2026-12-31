# Documentação Técnica — Rede Raízes do Nordeste

Documento complementar ao [README.md](../README.md) cobrindo requisitos, diagramas obrigatórios, descrição de feature crítica, contrato da API e plano de testes exigidos no roteiro de avaliação.

---

## 1. Análise e Requisitos

### 1.1 Requisitos Funcionais (RF)

| ID | Requisito | Implementação na API |
| --- | --- | --- |
| **RF01** | **Cadastro e autenticação com perfis (roles)** (`CLIENTE`, `ATENDENTE`, `COZINHA`, `GERENTE`) | `POST /api/auth/cadastro`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST/GET /api/usuarios` |
| **RF02** | **Gestão de unidades e consulta de cardápio por unidade** | `GET /api/unidades` (público), `POST /api/unidades`, `PATCH /api/unidades/{unidadeId}`, `DELETE /api/unidades/{unidadeId}` (`GERENTE`; unidade nova nasce com estoque zero e exclusão é bloqueada com `409 UNIDADE_EM_USO` se houver pedidos/movimentações), `GET /api/unidades/{unidadeId}/cardapio` (público) |
| **RF03** | **Catálogo de produtos (CRUD e consulta)** | `GET /api/produtos`, `GET /api/produtos/{produtoId}`, `POST /api/produtos`, `PATCH /api/produtos/{produtoId}`, `DELETE /api/produtos/{produtoId}` (soft delete `204`) |
| **RF04** | **Gestão de pedidos (criar, consultar, filtrar e cancelar)** | `POST /api/pedidos`, `GET /api/pedidos`, `GET /api/pedidos/{id}`, `PATCH /api/pedidos/{id}/status` |
| **RF05** | **Fluxo de status por perfil** (`RECEBIDO → EM_PREPARO → PRONTO → ENTREGUE / CANCELADO`) | `PATCH /api/pedidos/{id}/status` (`COZINHA`: `EM_PREPARO`/`PRONTO`; `ATENDENTE`: `ENTREGUE`/`CANCELADO`; `GERENTE`: todas as transições válidas) |
| **RF06** | **Controle de estoque por unidade (entrada, saída e bloqueio de venda)** | `GET /api/estoque`, `GET/POST /api/estoque/movimentos`, bloqueio transacional `409 ESTOQUE_INSUFICIENTE` e estorno automático em recusa/cancelamento |
| **RF07** | **Programa de fidelização com consentimento** | `POST /api/clientes`, `GET /api/clientes/{id}`, `GET /api/clientes/{id}/fidelidade`, `PATCH /api/clientes/{id}/consentimento` (50 pts = R$ 5,00; 1 pt por real inteiro na entrega; revogação zera saldo) |
| **RF08** | **Promoções e campanhas (regras e cupons)** | `GET /api/promocoes` (`NORDESTE15`: 15% acima de R$ 45,00; `CAJU10`: 10% acima de R$ 25,00). Regra: desconto promocional deve incidir antes do resgate de pontos, sem permitir total negativo. |
| **RF09** | **Pagamento externo simulado (mock) + registro** | `POST /api/pedidos/{id}/pagamento-mock` (`APROVADO`/`RECUSADO`), campo `formaPagamento` (`MOCK`, `PIX_MOCK`, `CARTAO_MOCK`), registro em `orders.payment` e `audit` |
| **RF10** | **Multicanalidade obrigatória (`canalPedido`)** | Enum `APP`, `TOTEM`, `BALCAO`, `PICKUP`, `WEB` obrigatório na criação (`400` se ausente/inválido) e filtrável em `GET /api/pedidos?canalPedido=...&status=...` |

### 1.2 Requisitos Não Funcionais (RNF)

| ID | Categoria | Como é atendido |
| --- | --- | --- |
| **RNF01** | **Segurança e LGPD** | Senhas com `scrypt` + salt aleatório por usuário (`timingSafeEqual`); JWT `HS256` com expiração; refresh tokens armazenados apenas como hash SHA-256 com rotação e revogação; RBAC + isolamento por dono; consentimento explícito com timestamp (`consent_at`); nenhum response expõe `password_hash` ou tokens internos. |
| **RNF02** | **Logs e auditoria** | Tabela `audit` (mudanças de status e resultado do pagamento mock com `user_id`) e tabela `access_logs` (leituras e ações sensíveis consultáveis via `GET /api/logs-acesso` por `GERENTE`). |
| **RNF03** | **Desempenho em picos** | Paginação opcional (`?page=&limit=`) em listagens, transações `BEGIN IMMEDIATE` curtas no SQLite e recomendação documentada de PostgreSQL + índices/cache para escala de produção. |
| **RNF04** | **Disponibilidade** | Inicialização idempotente (migrations + seed seguros), encerramento gracioso (`SIGINT`/`SIGTERM`) e endpoint leve de verificação (`GET /api/unidades`). |
| **RNF05** | **Tolerância a falhas no pagamento** | Pagamento mock desacoplado da criação do pedido; recusa (`RECUSADO`) ou erro reverte a transação e devolve o estoque reservado; pagamento duplicado é rejeitado com `409 PAGAMENTO_INVALIDO`. |
| **RNF06** | **Documentação e padronização** | OpenAPI 3.0.3 com `bearerAuth`, schemas e exemplos JSON em `/openapi.json` e Swagger UI em `/docs`; formato único de erro (`error`, `message`, `details`, `timestamp`, `path`). |

---

## 2. Diagramas

### 2.1 Diagrama de Casos de Uso

```mermaid
flowchart LR
  Cliente["Cliente (App/Web/Totem)"]
  Atendente["Atendente (Balcão)"]
  Cozinha["Cozinha"]
  Gerente["Gerente / Administrador"]
  Gateway["Sistema Externo de Pagamento (Gateway Mock)"]

  subgraph API["API Rede Raízes do Nordeste"]
    UC1(["UC01 · Cadastrar-se / Autenticar (JWT + Refresh)"])
    UC2(["UC02 · Consultar unidades, cardápio e promoções"])
    UC3(["UC03 · Gerenciar consentimento e consultar fidelidade"])
    UC4(["UC04 · Criar pedido multicanal (canalPedido)"])
    UC5(["UC05 · Processar pagamento mock"])
    UC6(["UC06 · Atualizar status para EM_PREPARO / PRONTO"])
    UC7(["UC07 · Atualizar status para ENTREGUE / CANCELADO"])
    UC8(["UC08 · Gerenciar produtos (CRUD) e estoque"])
    UC9(["UC09 · Gerenciar usuários"])
    UC10(["UC10 · Consultar auditoria e logs de acesso (LGPD)"])
  end

  Cliente --> UC1
  Cliente --> UC2
  Cliente --> UC3
  Cliente --> UC4
  Cliente --> UC5

  Atendente --> UC1
  Atendente --> UC2
  Atendente --> UC3
  Atendente --> UC4
  Atendente --> UC5
  Atendente --> UC7

  Cozinha --> UC1
  Cozinha --> UC6

  Gerente --> UC1
  Gerente --> UC6
  Gerente --> UC7
  Gerente --> UC8
  Gerente --> UC9
  Gerente --> UC10

  UC5 --> Gateway
```

### 2.2 Descrição de Feature Crítica — Realizar Pedido + Solicitar Pagamento Mock

- **Atores:** Cliente (App/Web/Totem) ou Atendente (Balcão); Sistema Externo de Pagamento (Gateway Mock).
- **Pré-condições:**
  1. Usuário autenticado com token JWT válido e perfil `CLIENTE`, `ATENDENTE` ou `GERENTE`.
  2. Unidade existente (`mossoro`, `assu`, `alto-rodrigues`) e produtos ativos (`active = 1`) com saldo em `inventory`.
  3. Se houver `pontosUsados > 0`, o cliente deve possuir `consent = 1` e saldo suficiente.
- **Fluxo principal:**
  1. Cliente/Atendente envia `POST /api/pedidos` com `unidadeId`, `canalPedido`, `formaPagamento` (padrão `MOCK`), `itens` (produto + quantidade) e opcionalmente `clienteId`/`pontosUsados`.
  2. A API valida campos, verifica propriedade do `clienteId` (para `CLIENTE`), calcula subtotal e desconto (50 pontos = R$ 5,00) e abre transação `BEGIN IMMEDIATE`.
  3. A API baixa o estoque reservado em `inventory`, grava `movements` (`PEDIDO`), cria `orders` (`status = RECEBIDO`, `payment = PENDENTE`), `order_items`, debita pontos (se usados) e registra `audit` (`STATUS: RECEBIDO`).
  4. A API retorna `201 Created` com o pedido criado.
  5. Cliente/Atendente solicita a confirmação simulada em `POST /api/pedidos/{id}/pagamento-mock` com `{"resultado": "APROVADO"}`.
  6. A API atualiza `orders.payment = APROVADO`, registra `audit` (`PAGAMENTO_MOCK: APROVADO`) e `access_logs`, liberando o pedido para preparo pela cozinha.
- **Pós-condições:**
  - Pedido persistido com estoque reservado e trilha de auditoria.
  - Quando entregue (`ENTREGUE`), se o cliente tiver consentimento ativo, recebe `floor(totalCentavos / 100)` pontos.
- **Fluxos alternativos e exceções:**
  - `canalPedido` ausente/inválido, `formaPagamento` inválida ou tipo incorreto → `400 VALIDACAO`.
  - Sem token ou token expirado/inválido → `401 NAO_AUTENTICADO` / `TOKEN_INVALIDO` / `TOKEN_EXPIRADO`.
  - `CLIENTE` tentando criar/pagar pedido de outro cliente → `403 SEM_PERMISSAO`.
  - Produto ou unidade inexistente → `404 NAO_ENCONTRADO`.
  - Produto inativo → `409 PRODUTO_INDISPONIVEL`.
  - Estoque insuficiente em qualquer item → `409 ESTOQUE_INSUFICIENTE` com rollback total da reserva dos demais itens.
  - Saldo de pontos insuficiente, sem consentimento ou desconto maior que o subtotal → `409 PONTOS_INSUFICIENTES` / `RESGATE_INVALIDO`.
  - Pagamento recusado (`RECUSADO`) → marca `payment = RECUSADO`, cancela o pedido (`status = CANCELADO`), devolve estoque (`CANCELAMENTO`), estorna pontos usados e registra tudo em `audit`.
  - **Idempotência / pagamento duplicado:** nova tentativa de pagamento em pedido já aprovado/recusado/cancelado é bloqueada com `409 PAGAMENTO_INVALIDO`.
- **Regras de negócio:**
  - Valores monetários são inteiros em centavos.
  - Itens duplicados no mesmo pedido são rejeitados (`400`).
  - Avanço para `EM_PREPARO`/`PRONTO`/`ENTREGUE` exige `payment = APROVADO` (`409 PAGAMENTO_PENDENTE` caso contrário).

### 2.3 DER / Modelo de Dados

O diagrama em imagem está em [docs/der.svg](der.svg) e corresponde exatamente às migrações `001_initial.sql`, `002_auth.sql`, `003_compliance.sql` e `004_tokens_products.sql`.

- **Principais restrições:** `users.email` é `UNIQUE COLLATE NOCASE`; `users.customer_id` é `UNIQUE` (`0..1 : 1` com `customers`); `inventory` possui PK composta `(unit_id, product_id)` e `quantity >= 0`; `products.price >= 0` e `products.active IN (0, 1)`; `refresh_tokens.token_hash` é `UNIQUE`; chaves estrangeiras ativas (`PRAGMA foreign_keys = ON`).

### 2.4 Arquitetura em Camadas

```mermaid
flowchart TB
  Client["Clientes (App / Totem / Balcão / Pickup / Web / Swagger / Postman)"]
  subgraph API["Camada API (server/api)"]
    HTTP["http.js — Servidor HTTP, roteamento, middleware JWT/RBAC, logs de acesso, erros JSON"]
    Routes["routes.js — Contratos e geração OpenAPI 3.0.3"]
  end
  subgraph APP["Camada Application (server/application)"]
    AuthSvc["auth.js — Cadastro, login, refresh, logout, usuários"]
    OrderSvc["orders.js — Unidades, produtos, estoque, pedidos, fidelidade, auditoria"]
  end
  subgraph DOM["Camada Domain (server/domain)"]
    Rules["rules.js — Enums, validações, RBAC de status, paginação, DomainError"]
  end
  subgraph INF["Camada Infrastructure (server/infrastructure)"]
    DB["database.js — SQLite, Repository, transações, migrations, seed"]
    Sec["security.js — scrypt, JWT HS256, refresh tokens SHA-256"]
    Mig["migrations/001..004.sql"]
  end

  Client --> HTTP
  HTTP --> Routes
  HTTP --> AuthSvc
  HTTP --> OrderSvc
  AuthSvc --> Rules
  OrderSvc --> Rules
  AuthSvc --> DB
  AuthSvc --> Sec
  OrderSvc --> DB
  DB --> Mig
```

### 2.5 Diagrama de Classes (Visão de Domínio)

```mermaid
classDiagram
  class Unit {
    +string id
    +string name
  }
  class Product {
    +string id
    +string name
    +string category
    +int price
    +boolean active
  }
  class Inventory {
    +string unitId
    +string productId
    +int quantity
  }
  class Customer {
    +int id
    +boolean consent
    +int points
    +string consentAt
  }
  class User {
    +int id
    +string name
    +string email
    +string passwordHash
    +Role role
    +int customerId
    +string createdAt
  }
  class RefreshToken {
    +int id
    +int userId
    +string tokenHash
    +string expiresAt
    +string revokedAt
  }
  class Order {
    +int id
    +string unitId
    +int customerId
    +Channel canalPedido
    +OrderStatus status
    +PaymentStatus payment
    +PaymentMethod formaPagamento
    +int subtotal
    +int discount
    +int total
    +int pointsUsed
    +int pointsEarned
    +string createdAt
  }
  class OrderItem {
    +int orderId
    +string productId
    +int quantity
    +int price
  }
  class Movement {
    +int id
    +string unitId
    +string productId
    +int delta
    +string reason
    +string createdAt
  }
  class AuditLog {
    +int id
    +int orderId
    +int userId
    +string action
    +string value
    +string createdAt
  }
  class AccessLog {
    +int id
    +int userId
    +Role userRole
    +string action
    +string resource
    +string resourceId
    +string path
    +string createdAt
  }

  Unit "1" --> "*" Inventory
  Product "1" --> "*" Inventory
  Unit "1" --> "*" Movement
  Product "1" --> "*" Movement
  Unit "1" --> "*" Order
  Customer "0..1" --> "*" Order
  Customer "0..1" --> "0..1" User
  User "1" --> "*" RefreshToken
  User "0..1" --> "*" AuditLog
  User "0..1" --> "*" AccessLog
  Order "1" *-- "1..*" OrderItem
  Product "1" --> "*" OrderItem
  Order "1" --> "*" AuditLog
```

### 2.6 Diagrama de Sequência (Pedido → Pagamento Mock → Status)

```mermaid
sequenceDiagram
  autonumber
  actor Cli as Cliente / Atendente
  participant API as API (http.js)
  participant Ord as OrderService
  participant DB as SQLite
  participant Pay as Pagamento Mock
  actor Coz as Cozinha
  actor Atd as Atendente

  Cli->>API: POST /api/pedidos (Bearer JWT, canalPedido, itens)
  API->>Ord: create(body, actor)
  Ord->>DB: BEGIN IMMEDIATE; reserva estoque; cria pedido RECEBIDO; audit
  DB-->>Ord: commit
  Ord-->>API: 201 Created (pedido PENDENTE)
  API-->>Cli: 201 Created

  Cli->>API: POST /api/pedidos/{id}/pagamento-mock { resultado }
  API->>Pay: Simula retorno do gateway
  Pay-->>API: APROVADO / RECUSADO
  API->>Ord: payment(id, resultado, actor)
  alt APROVADO
    Ord->>DB: Atualiza payment=APROVADO; audit; access_logs
    Ord-->>Cli: 200 OK (pagamento APROVADO)
    Coz->>API: PATCH /api/pedidos/{id}/status { EM_PREPARO -> PRONTO }
    API->>DB: Atualiza status; audit(user_id)
    Atd->>API: PATCH /api/pedidos/{id}/status { ENTREGUE }
    API->>DB: Atualiza status; credita pontos (se consent=1); audit
  else RECUSADO
    Ord->>DB: payment=RECUSADO; status=CANCELADO; estorna estoque/pontos; audit
    Ord-->>Cli: 200 OK (status CANCELADO)
  end
```

---

## 3. Contrato da API

O contrato executável e interativo completo (método, rota, autenticação/perfis, path/query params, schemas e exemplos JSON de request, response e erros padronizados) está publicado em:

- **Swagger UI:** `http://127.0.0.1:3001/docs`
- **OpenAPI JSON:** `http://127.0.0.1:3001/openapi.json` (gerado diretamente de `server/api/routes.js`)

Padrão único de erro para qualquer falha (`400`, `401`, `403`, `404`, `409`, `500`):

```json
{
  "error": "VALIDACAO",
  "message": "Dados inválidos.",
  "details": ["canalPedido"],
  "timestamp": "2026-12-23T18:00:00.000Z",
  "path": "/api/pedidos"
}
```

---

## 4. Plano de Testes (Evidenciado na Coleção Postman)

A coleção completa [tests/Raizes.postman_collection.json](../tests/Raizes.postman_collection.json) executa **48 cenários** organizados em 6 pastas (evidência de execução em [tests/evidence/collection.txt](../tests/evidence/collection.txt) e testes automatizados em [tests/evidence/business.tap](../tests/evidence/business.tap)).

Abaixo está o recorte dos cenários principais cobrindo todos os critérios obrigatórios (mínimo 6 positivos e 4 negativos):

| ID | Cenário | Endpoint + Método | Pré-condição | Entrada (path/query/body) | Esperado (status + trechos do response) | Evidência (nome na coleção Postman) |
| --- | --- | --- | --- | --- | --- | --- |
| **T01** | Login válido (gerente) | `POST /api/auth/login` | Seed aplicado | `{email: "gerente@raizes.com", senha}` | `200` + `token`, `refreshToken`, `usuario.perfil = "GERENTE"` | `01 · Login gerente` |
| **T02** | Autocadastro de cliente com consentimento | `POST /api/auth/cadastro` | E-mail inédito | `{nome, email, senha, consentimento: true}` | `201` + `usuario.perfil = "CLIENTE"`, `token`, `refreshToken` | `04 · Autocadastro cliente` |
| **T03** | Acesso sem token | `GET /api/pedidos` | — | Sem header `Authorization` | `401` + erro padronizado (`NAO_AUTENTICADO`) | `06 · Sem token retorna 401` |
| **T04** | Escalada de perfil no autocadastro | `POST /api/auth/cadastro` | — | `{..., perfil: "GERENTE"}` | `403` + erro padronizado (`SEM_PERMISSAO`) | `08 · Escalada de perfil no cadastro (403)` |
| **T05** | Cliente tentando alterar estoque | `POST /api/estoque/movimentos` | Token `CLIENTE` | `{unidadeId, produtoId, quantidade: 1, tipo: "ENTRADA"}` | `403` + erro padronizado (`SEM_PERMISSAO`) | `09 · Cliente sem permissão no estoque (403)` |
| **T06** | Pedido válido (`canalPedido=APP`) | `POST /api/pedidos` | Token `CLIENTE`, estoque disponível | `{unidadeId: "mossoro", canalPedido: "APP", clienteId, itens}` | `201` + `canalPedido = "APP"`, `status = "RECEBIDO"` | `13 · Criar pedido APP (cliente)` |
| **T07** | Pagamento mock aprovado | `POST /api/pedidos/{id}/pagamento-mock` | Pedido `RECEBIDO` | `{resultado: "APROVADO"}` | `200` + `pagamento = "APROVADO"` | `15 · Aprovar pagamento (cliente)` |
| **T08** | Avanço de status pela cozinha | `PATCH /api/pedidos/{id}/status` | Token `COZINHA`, pago | `{status: "EM_PREPARO"}` / `{status: "PRONTO"}` | `200` + status atualizado | `16 · EM_PREPARO (cozinha)` / `17 · PRONTO (cozinha)` |
| **T09** | Cozinha tentando entregar (sem permissão) | `PATCH /api/pedidos/{id}/status` | Token `COZINHA`, pedido `PRONTO` | `{status: "ENTREGUE"}` | `403` + erro padronizado (`SEM_PERMISSAO`) | `18 · Cozinha não entrega pedido (403)` |
| **T10** | Entrega pelo atendente | `PATCH /api/pedidos/{id}/status` | Token `ATENDENTE`, pedido `PRONTO` | `{status: "ENTREGUE"}` | `200` + `status = "ENTREGUE"` e pontos acumulados | `19 · ENTREGUE (atendente)` |
| **T11** | Auditoria do pedido (ação sensível) | `GET /api/pedidos/{id}/auditoria` | Token `GERENTE` | Path `pedidoId` | `200` + array não vazio com histórico e `user_id` | `21 · Auditoria (gerente)` |
| **T12** | Pagamento mock recusado | `POST /api/pedidos/{id}/pagamento-mock` | Novo pedido `RECEBIDO` | `{resultado: "RECUSADO"}` | `200` + `pagamento = "RECUSADO"`, `status = "CANCELADO"` | `23 · Recusar pagamento` |
| **T13** | Campo obrigatório ausente (`canalPedido`) | `POST /api/pedidos` | Token `ATENDENTE` | `{unidadeId: "mossoro", itens}` | `400` + erro padronizado (`VALIDACAO`) | `24 · Canal obrigatório` |
| **T14** | Tipo/formato inválido (`quantidade`) | `POST /api/pedidos` | Token `ATENDENTE` | `{..., itens: [{produtoId, quantidade: "um"}]}` | `400` + erro padronizado (`VALIDACAO`) | `25 · Quantidade com formato inválido` |
| **T15** | Estoque insuficiente | `POST /api/pedidos` | Token `ATENDENTE` | `{..., itens: [{produtoId, quantidade: 99999}]}` | `409` + erro padronizado (`ESTOQUE_INSUFICIENTE`) | `26 · Estoque insuficiente` |
| **T16** | Produto inexistente | `POST /api/pedidos` | Token `ATENDENTE` | `{..., itens: [{produtoId: "inexistente", quantidade: 1}]}` | `404` + erro padronizado (`NAO_ENCONTRADO`) | `27 · Produto inexistente` |
| **T17** | Filtro combinado canal + status + paginação | `GET /api/pedidos` | Token `GERENTE` | `?canalPedido=APP&status=ENTREGUE&page=1&limit=10` | `200` + objeto paginado | `32 · Filtrar pedidos por canal e status` |
| **T18** | Logs de acesso LGPD | `GET /api/logs-acesso` | Token `GERENTE` | `?page=1&limit=10` | `200` + `total > 0` e `items` não vazio | `35 · Consultar logs de acesso LGPD (gerente)` |
| **T19** | CRUD de produtos e soft delete | `POST/PATCH/DELETE /api/produtos` | Token `GERENTE` | `{id: "tapioca-postman", ...}` | `201` → `200` → `204` | `38..40` (pasta `Refresh, logout e CRUD de produtos`) |
| **T20** | Refresh token, logout e reuso bloqueado | `POST /api/auth/refresh` / `logout` | `refreshCliente` válido | `{refreshToken}` | `200` → `204` → `401` | `41..43` (pasta `Refresh, logout e CRUD de produtos`) |
| **T21** | Criar e renomear unidade | `POST /api/unidades` + `PATCH /api/unidades/{unidadeId}` | Token `GERENTE` | `{id: "natal-postman", nome: "Raízes Natal"}` → `{nome: "Raízes Natal Centro"}` | `201` + `{id, name}` → `200` + `name = "Raízes Natal Centro"` | `44 · Criar unidade (gerente)` / `45 · Renomear unidade (gerente)` |
| **T22** | Atendente sem permissão em unidades | `POST /api/unidades` | Token `ATENDENTE` | `{id: "proibida", nome: "Unidade Proibida"}` | `403` + erro padronizado (`SEM_PERMISSAO`) | `46 · Atendente sem permissão em unidades (403)` |
| **T23** | Excluir unidade em uso e unidade sem uso | `DELETE /api/unidades/{unidadeId}` | Token `GERENTE`; `mossoro` com pedidos/movimentações; `natal-postman` sem uso | Path `unidadeId` | `409` (`UNIDADE_EM_USO`) → `204` | `47 · Excluir unidade em uso (409)` / `48 · Excluir unidade sem uso (204)` |
