# Rede Raízes do Nordeste

API back-end de pedidos por unidade e canal, com persistência SQLite nativa do Node.js (sem dependências npm externas).

- **Repositório:** https://github.com/1kyoxoxo/raizes_backend.git
- **Documentação técnica (requisitos, diagramas e plano de testes):** [docs/documentacao-tecnica.md](docs/documentacao-tecnica.md)
- **DER (imagem):** [docs/der.svg](docs/der.svg)
- **Swagger UI local:** `http://127.0.0.1:3001/docs`
- **OpenAPI JSON local:** `http://127.0.0.1:3001/openapi.json`
- **Coleção Postman:** [tests/Raizes.postman_collection.json](tests/Raizes.postman_collection.json)

## Requisitos

- Node.js 22.16 ou superior (usa apenas módulos nativos: `node:http`, `node:sqlite`, `node:crypto`, `node:test`).
- SQLite integrado ao Node.js (o Node emite um aviso de recurso experimental).
- Nenhuma dependência npm externa: não é preciso rodar `npm install`.

## Variáveis de ambiente

Copie `.env.example` para `.env` e ajuste os valores. O `.env` não vai para o Git.

| Variável | Descrição | Padrão |
| --- | --- | --- |
| `PORT` | Porta do servidor HTTP | `3001` |
| `DATABASE_PATH` | Caminho do arquivo SQLite | `data/raizes.sqlite` |
| `JWT_SECRET` | Segredo HS256 do JWT; obrigatório em produção (em desenvolvimento, se ausente, é gerado um segredo efêmero) | — |
| `JWT_EXPIRES_IN` | Expiração do access token, em segundos | `3600` |
| `REFRESH_TOKEN_EXPIRES_IN` | Expiração do refresh token, em segundos | `604800` |
| `DEMO_SEED_PASSWORD` | Senha das contas de demonstração criadas pelo seed | `Raizes@123` |

## Instalação, banco e execução

Na raiz do projeto:

```bash
cp .env.example .env
npm run db:seed
npm run api
```

1. `cp .env.example .env`: cria o arquivo de variáveis de ambiente. Ajuste `JWT_SECRET` para um segredo forte.
2. `npm run db:seed`: cria o banco SQLite (em `DATABASE_PATH`), aplica as migrações pendentes e insere os dados de demonstração.
3. `npm run api`: inicia a API em `http://127.0.0.1:3001/api`. A inicialização também aplica migrações e seed pendentes, então o passo 2 é opcional.

O banco nasce vazio. As migrações ficam em `server/infrastructure/migrations/` (`001_initial.sql`, `002_auth.sql`, `003_compliance.sql` e `004_tokens_products.sql`) e são aplicadas em ordem pela inicialização. Para recriar o banco, apague o arquivo SQLite e rode `npm run db:seed` de novo. Os valores monetários são inteiros em centavos.

## Requisitos funcionais (RF)

| ID | Requisito | Endpoints principais |
| --- | --- | --- |
| RF01 | Cadastro e autenticação com perfis (`CLIENTE`, `ATENDENTE`, `COZINHA`, `GERENTE`) | `/api/auth/*`, `/api/usuarios` |
| RF02 | Gestão de unidades e cardápio por unidade | `/api/unidades`, `/api/unidades/{unidadeId}/cardapio` |
| RF03 | Catálogo de produtos (CRUD e consulta) | `/api/produtos` |
| RF04 | Pedidos (criar, consultar, filtrar, cancelar) | `/api/pedidos` |
| RF05 | Fluxo de status (`RECEBIDO → EM_PREPARO → PRONTO → ENTREGUE / CANCELADO`) | `PATCH /api/pedidos/{id}/status` |
| RF06 | Estoque por unidade (entrada, saída e bloqueio de venda) | `/api/estoque`, `/api/estoque/movimentos` |
| RF07 | Fidelização com consentimento (50 pontos = R$ 5,00) | `/api/clientes/{id}/fidelidade`, `PATCH /api/clientes/{id}/consentimento` |
| RF08 | Promoções e campanhas (cupons) | `GET /api/promocoes` |
| RF09 | Pagamento externo simulado (mock) com registro | `POST /api/pedidos/{id}/pagamento-mock` |
| RF10 | Multicanalidade (`canalPedido` obrigatório e filtro por canal) | `/api/pedidos?canalPedido=...` |

A tabela completa, com regras e exceções de cada requisito, está em [docs/documentacao-tecnica.md](docs/documentacao-tecnica.md).

## Autenticação e autorização por perfil

A API usa JWT (`HS256`) no cabeçalho `Authorization: Bearer <token>` e hash de senha com `scrypt` e salt aleatório por usuário (`node:crypto`). Nenhum response expõe `password_hash`.

Contas de demonstração criadas pelo seed (apenas para uso local/testes, senha padrão `Raizes@123`):

| Perfil | E-mail |
| --- | --- |
| `GERENTE` | `gerente@raizes.com` |
| `ATENDENTE` | `atendente@raizes.com` |
| `COZINHA` | `cozinha@raizes.com` |
| `CLIENTE` | `demo@raizes.com` |

Endpoints de autenticação e usuários:

- `POST /api/auth/cadastro` (público): cria conta exclusivamente com perfil `CLIENTE` (vinculada a um registro de fidelidade com `consentimento`). Tentativa de informar outro `perfil` retorna `403`.
- `POST /api/auth/login` (público): valida credenciais e retorna `token`, `refreshToken`, `tipo`, `expiraEm`, `refreshExpiraEm` e `usuario`.
- `POST /api/auth/refresh` (público): valida e rotaciona o `refreshToken` (armazenado como hash SHA-256 em `refresh_tokens`), emitindo novo par de tokens.
- `POST /api/auth/logout` (autenticado): revoga o `refreshToken` informado (ou todas as sessões ativas do usuário caso omitido), retornando `204`.
- `GET /api/auth/me` (autenticado): retorna dados do usuário autenticado (e pontos/consentimento se for `CLIENTE`).
- `POST /api/usuarios` (`GERENTE`): cadastra usuário de qualquer perfil (`CLIENTE`, `ATENDENTE`, `COZINHA`, `GERENTE`).
- `GET /api/usuarios` (`GERENTE`): lista usuários sem dados sensíveis.

Matriz de acesso das demais rotas:

| Rota | Perfis permitidos | Observação |
| --- | --- | --- |
| `GET /api/unidades`, `GET /api/unidades/{unidadeId}/cardapio` | Público | Consulta aberta; suporta `?page=&limit=` |
| `POST /api/unidades`, `PATCH /api/unidades/{unidadeId}`, `DELETE /api/unidades/{unidadeId}` | `GERENTE` | Gestão de unidades; unidade nova nasce com estoque zero e não pode ser excluída com pedidos/movimentações (`409 UNIDADE_EM_USO`) |
| `GET /api/produtos`, `GET /api/produtos/{produtoId}` | Público | Produtos ativos; suporta `?categoria=&page=&limit=` |
| `POST /api/produtos`, `PATCH /api/produtos/{produtoId}`, `DELETE /api/produtos/{produtoId}` | `GERENTE` | CRUD completo (`DELETE` faz soft delete e retorna `204`) |
| `GET /api/promocoes` | Público | Campanhas e regras de cupons da rede |
| `POST /api/clientes` | `ATENDENTE`, `GERENTE` | Registro de cliente de balcão |
| `GET /api/clientes/{id}`, `GET /api/clientes/{id}/fidelidade`, `PATCH /api/clientes/{id}/consentimento` | `CLIENTE`, `ATENDENTE`, `GERENTE` | `CLIENTE` acessa apenas o próprio registro |
| `GET /api/estoque` | `ATENDENTE`, `COZINHA`, `GERENTE` | Consulta estoque atual (`?unidadeId=&page=&limit=`) |
| `GET /api/estoque/movimentos`, `POST /api/estoque/movimentos` | `GERENTE` | Histórico e entrada/saída manual |
| `POST /api/pedidos` | `CLIENTE`, `ATENDENTE`, `GERENTE` | `CLIENTE` cria apenas para si; aceita `formaPagamento` (`MOCK`, `PIX_MOCK`, `CARTAO_MOCK`) |
| `GET /api/pedidos`, `GET /api/pedidos/{id}` | Todos os perfis autenticados | Filtro `?canalPedido=&status=&page=&limit=`; `CLIENTE` vê apenas os próprios pedidos |
| `POST /api/pedidos/{id}/pagamento-mock` | `CLIENTE`, `ATENDENTE`, `GERENTE` | `CLIENTE` paga apenas o próprio pedido |
| `PATCH /api/pedidos/{id}/status` | `COZINHA`, `ATENDENTE`, `GERENTE` | `COZINHA`: `EM_PREPARO`/`PRONTO`; `ATENDENTE`: `ENTREGUE`/`CANCELADO`; `GERENTE`: todas as transições válidas |
| `GET /api/pedidos/{id}/auditoria` | `GERENTE` | Histórico do pedido com `user_id` do responsável pela ação |
| `GET /api/logs-acesso` | `GERENTE` | Logs de leitura e ações sensíveis (LGPD); suporta `?page=&limit=` |

Falhas de autenticação retornam `401` (`NAO_AUTENTICADO`, `CREDENCIAIS_INVALIDAS`, `TOKEN_INVALIDO`, `TOKEN_EXPIRADO`) e falhas de autorização retornam `403` (`SEM_PERMISSAO`), sempre no formato padronizado (`error`, `message`, `details`, `timestamp`, `path`).

## Documentação da API

Com a API em execução, abra [Swagger UI](http://127.0.0.1:3001/docs) ou consulte [OpenAPI JSON](http://127.0.0.1:3001/openapi.json). A interface Swagger carrega seus arquivos visuais pela internet. A especificação JSON é servida localmente.

Exemplo de criação de pedido

```json
{
  "unidadeId": "mossoro",
  "canalPedido": "APP",
  "formaPagamento": "MOCK",
  "itens": [{ "produtoId": "x-nordestao", "quantidade": 1 }]
}
```

Os canais aceitos são `APP`, `TOTEM`, `BALCAO`, `PICKUP` e `WEB`. As formas de pagamento simuladas são `MOCK` (padrão), `PIX_MOCK` e `CARTAO_MOCK`. Use `GET /api/pedidos?canalPedido=APP&status=ENTREGUE` para filtrar. Listagens aceitam paginação opcional via `?page=1&limit=10` (quando omitida, retornam o array diretamente; quando informada, retornam `{ items, page, limit, total, totalPages }`). Após criar, envie `{"resultado":"APROVADO"}` a `POST /api/pedidos/{id}/pagamento-mock`. A recusa simulada cancela o pedido e devolve o estoque. Nenhum pagamento real é realizado.

## Promoções e campanhas

As campanhas e cupons vigentes são expostos em `GET /api/promocoes` (definidos em `server/infrastructure/seed-data.js`):

- `NORDESTE15`: 15% de desconto para pedidos com subtotal mínimo de R$ 45,00 (`4500` centavos).
- `CAJU10`: 10% de desconto para pedidos com subtotal mínimo de R$ 25,00 (`2500` centavos).
- **Regra de combinação:** na aplicação futura de cupons diretamente no cálculo do pedido no back-end, o desconto promocional deve incidir antes do resgate de pontos de fidelidade, nunca permitindo total negativo.

## LGPD e proteção de dados

| Dado pessoal | Finalidade | Base legal (LGPD) |
| --- | --- | --- |
| Nome e e-mail (`users.name`, `users.email`) | Identificação da conta e autenticação | Execução de contrato (art. 7º, V) |
| Hash de senha (`users.password_hash`) | Autenticação segura | Execução de contrato / segurança (art. 7º, V) |
| Consentimento e timestamp (`customers.consent`, `customers.consent_at`) | Participação no programa de fidelidade (acúmulo/resgate) | Consentimento explícito do titular (art. 7º, I) |
| Saldo de pontos e histórico de pedidos | Cumprimento do pedido e concessão de pontos | Execução de contrato e consentimento |
| Registros de acesso/auditoria (`audit`, `access_logs`) | Rastreabilidade de ações e acessos a dados sensíveis | Legítimo interesse e cumprimento de obrigação legal (art. 7º, II e IX) |

Controles implementados:

- **Hash e transporte de credenciais:** `scrypt` com salt aleatório por usuário e comparação em tempo constante; `password_hash` nunca é exposto nos responses.
- **Autenticação e autorização:** JWT (`HS256`) com expiração, RBAC por perfil e isolamento de dados para `CLIENTE` (só acessa os próprios pedidos, saldo e consentimento).
- **Consentimento revogável:** `PATCH /api/clientes/{id}/consentimento` registra `consent_at` e, na revogação (`false`), zera pontos e encerra acúmulo/resgate.
- **Logs de acesso e auditoria:** operações sensíveis (autenticação, leitura de `/auth/me`, `/usuarios`, `/clientes/{id}`, `/clientes/{id}/fidelidade`, `/pedidos/{id}/auditoria`, alteração de consentimento, status, pagamento, estoque e unidades) são gravadas em `access_logs` sem registrar senhas, hashes ou tokens.
- **Retenção e anonimização (estratégia):** contas inativas/solicitantes de exclusão devem ter `name`/`email` anonimizados e `password_hash` invalidado, preservando apenas dados agregados de pedidos e logs obrigatórios pelo prazo legal/fiscal aplicável (em produção, automatizado via rotina periódica).

## Requisitos não funcionais (RNFs)

- **Desempenho em horários de pico:** consultas filtradas/paginadas (`?page=&limit=`) evitam retorno ilimitado de registros; reserva de estoque usa transação `BEGIN IMMEDIATE` curta no SQLite. Em produção com alta concorrência, recomenda-se PostgreSQL com índices em `orders(channel, status, customer_id)`, pool de conexões e cache de leitura de cardápio.
- **Disponibilidade:** encerramento gracioso por `SIGINT`/`SIGTERM`, migrações idempotentes na inicialização e saúde básica verificável via `GET /api/unidades`.
- **Tolerância a falhas na integração de pagamento:** pagamento simulado (`pagamento-mock`) é isolado da criação do pedido; em caso de recusa (`RECUSADO`) ou falha na atualização, a transação reverte integralmente o estado e devolve o estoque reservado. Em integração real, recomenda-se timeout curto, retry com idempotência por chave de pedido e fila assíncrona de confirmação.
- **Documentação:** especificação OpenAPI 3.0.3 com `bearerAuth`, schemas e exemplos de request, response e erro padronizado em `/openapi.json` e Swagger UI em `/docs`.

O fluxo aprovado avança por PATCH em `/api/pedidos/{id}/status`, com o corpo `{"status":"EM_PREPARO"}`, seguido de PRONTO e ENTREGUE. O cancelamento é permitido antes da entrega. A criação reserva o estoque em uma transação. Movimentos manuais aceitam ENTRADA e SAIDA.

Clientes de demonstração são registrados em `POST /api/clientes` com `{"consentimento":true}`. O pedido pode informar `clienteId` e `pontosUsados`. Cada bloco de 50 pontos concede R$ 5 de desconto. Na entrega, clientes com consentimento recebem um ponto por real inteiro do total. O consentimento pode ser atualizado em `PATCH /api/clientes/{id}/consentimento`.

As falhas retornam `error`, `message`, `details`, `timestamp` e `path`. Alterações de status e resultados do pagamento ficam no histórico de auditoria do pedido.

## Estrutura e persistência

- `server/domain` contém regras de negócio, perfis e erros padronizados.
- `server/application` coordena autenticação/usuários, pedidos, estoque e pontos.
- `server/infrastructure` contém o mapeamento objeto-relacional por repositórios, utilitários de segurança (`scrypt`/JWT), a conexão SQLite e as migrações SQL.
- `server/api` contém as rotas HTTP, middleware de autenticação/RBAC e a descrição OpenAPI compartilhada (`bearerAuth`).
- `tests` contém os testes automatizados e a coleção Postman.

O modelo está em `server/infrastructure/migrations/001_initial.sql`, `002_auth.sql`, `003_compliance.sql` e `004_tokens_products.sql`. O diagrama em imagem está disponível em [docs/der.svg](docs/der.svg).

```mermaid
erDiagram
  UNITS ||--o{ INVENTORY : possui
  PRODUCTS ||--o{ INVENTORY : compoe
  UNITS ||--o{ ORDERS : recebe
  CUSTOMERS o|--o{ ORDERS : associa
  CUSTOMERS ||--o| USERS : autentica
  USERS ||--o{ REFRESH_TOKENS : possui
  USERS o|--o{ AUDIT : registra
  USERS o|--o{ ACCESS_LOGS : gera
  ORDERS ||--|{ ORDER_ITEMS : contem
  PRODUCTS ||--o{ ORDER_ITEMS : identifica
  UNITS ||--o{ MOVEMENTS : registra
  PRODUCTS ||--o{ MOVEMENTS : movimenta
  ORDERS ||--o{ AUDIT : registra
```

## Diagramas

Os diagramas obrigatórios estão em [docs/documentacao-tecnica.md](docs/documentacao-tecnica.md) (em Mermaid) e o DER também em imagem:

- Casos de uso: [seção 2.1](docs/documentacao-tecnica.md#21-diagrama-de-casos-de-uso)
- Descrição da feature crítica (Realizar Pedido + Pagamento Mock): [seção 2.2](docs/documentacao-tecnica.md#22-descrição-de-feature-crítica--realizar-pedido--solicitar-pagamento-mock)
- DER: [seção 2.3](docs/documentacao-tecnica.md#23-der--modelo-de-dados) e [docs/der.svg](docs/der.svg)
- Arquitetura em camadas: [seção 2.4](docs/documentacao-tecnica.md#24-arquitetura-em-camadas)
- Diagrama de classes: [seção 2.5](docs/documentacao-tecnica.md#25-diagrama-de-classes-visão-de-domínio)
- Diagrama de sequência: [seção 2.6](docs/documentacao-tecnica.md#26-diagrama-de-sequência-pedido--pagamento-mock--status)

## Testes

O plano de testes completo está em [docs/documentacao-tecnica.md](docs/documentacao-tecnica.md). Ele lista 23 cenários (T01 a T23), cada um com ID, endpoint, pré-condição, entrada, saída esperada e o nome da requisição na coleção Postman. A coleção executa 48 requisições, e a evidência da última execução está em `tests/evidence/collection.txt`.

Cobertura mínima exigida:

- Autenticação e autorização: login válido (T01), acesso sem token `401` (T03), perfil sem permissão `403` (T04, T05, T09, T22).
- Validação de dados: campo obrigatório ausente (T13) e formato inválido (T14).
- Regras do fluxo: pedido criado `201` (T06), produto inexistente `404` (T16), estoque insuficiente `409` (T15).
- Pagamento mock: aprovado (T07) e recusado (T12), com mudança de status.
- Logs e auditoria: ação sensível registrada (T11, T18).

```bash
npm test
npm run test:collection
```

O teste usa um banco SQLite temporário em memória e executa os manipuladores da API. Para testar via HTTP com Postman:

1. Execute `npm run db:seed` e `npm run api` (garante banco migrado e contas demo disponíveis).
2. Importe `tests/Raizes.postman_collection.json` no Postman.
3. Confira as variáveis da coleção: `baseUrl` (`http://127.0.0.1:3001/api`) e `demoPassword` (`Raizes@123`, ou o valor configurado em `DEMO_SEED_PASSWORD`).
4. Execute as pastas **na ordem apresentada** (`Autenticação e perfis` → `Fluxos positivos e pagamento recusado` → `Regras e validações` → `Conformidade, filtros e paginação` → `Refresh, logout e CRUD de produtos` → `Gestão de unidades`): os logins salvam automaticamente `tokenGerente`, `tokenAtendente`, `tokenCozinha`, `tokenCliente`, `clienteId`, `pedidoId` e `pedidoRecusaId`.

O comando `test:collection` executa as requisições e as verificações da coleção em um executor local, com suporte aos comandos Postman usados neste arquivo. Os resultados estão em `tests/evidence/business.tap` e `tests/evidence/collection.txt`. Essa execução usa os manipuladores diretamente, sem abrir uma conexão HTTP. O executor não substitui o Postman para outros scripts.

Os cenários cobrem autenticação (cadastro, login, `/auth/me`, `401` sem token/token inválido/expirado), autorização por perfil e isolamento de dados (`403`), consultas com paginação, filtro combinado por canal e status, `formaPagamento`, promoções, estoque e movimentações, histórico de fidelidade, consentimento, aprovação, recusa, entrega, pontos, auditoria com autor, logs de acesso LGPD, campos ausentes, formato inválido, estoque insuficiente, produto inexistente e gestão de unidades (criar, renomear, excluir, `403` de perfil e `409` de unidade em uso).

## Ressalvas

 Os dados de produtos, unidades e campanhas iniciais residem em `server/infrastructure/seed-data.js` e são inseridos no SQLite pelo seed.
