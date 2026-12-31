import { ROLES, CHANNELS, STATUSES, PAYMENT_METHODS } from '../domain/rules.js';

const string = { type: 'string' };
const integer = { type: 'integer' };
const boolean = { type: 'boolean' };
const object = (properties, required = Object.keys(properties)) => ({ type: 'object', properties, required });
const array = items => ({ type: 'array', items });
const channel = { type: 'string', enum: CHANNELS };
const statusEnum = { type: 'string', enum: STATUSES };
const paymentMethod = { type: 'string', enum: PAYMENT_METHODS };
const role = { type: 'string', enum: ROLES };
const id = { name: 'id', in: 'path', required: true, schema: integer };
const unit = { name: 'unidadeId', in: 'path', required: true, schema: string };
const unitQuery = { name: 'unidadeId', in: 'query', schema: string };
const pageParams = [
  { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 }, description: 'Página (opcional; ativa resposta paginada)' },
  { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 }, description: 'Itens por página (1 a 100; padrão 10)' },
];
const ALL_ROLES = [...ROLES];

const errorSchema = { $ref: '#/components/schemas/ErrorResponse' };
const errorExample = (status, error, message, path) => ({
  error,
  message,
  details: [],
  timestamp: '2026-12-23T18:00:00.000Z',
  path: `/api${path}`,
});

const orderExample = {
  id: 1,
  unidadeId: 'mossoro',
  clienteId: 1,
  canalPedido: 'APP',
  status: 'RECEBIDO',
  pagamento: 'PENDENTE',
  formaPagamento: 'MOCK',
  subtotalCentavos: 2990,
  descontoCentavos: 0,
  totalCentavos: 2990,
  pontosUsados: 0,
  pontosGanhos: 0,
  criadoEm: '2026-12-23T18:00:00.000Z',
  itens: [{ produtoId: 'x-nordestao', quantidade: 1, precoCentavos: 2990 }],
};

const userExample = {
  id: 1,
  nome: 'Cliente Demo',
  email: 'demo@raizes.com',
  perfil: 'CLIENTE',
  clienteId: 1,
  criadoEm: '2026-12-23T18:00:00.000Z',
};

const userSchema = object({
  id: integer,
  nome: string,
  email: { type: 'string', format: 'email' },
  perfil: role,
  clienteId: { type: 'integer', nullable: true },
  criadoEm: { type: 'string', format: 'date-time' },
});

const sessionSchema = object({
  token: string,
  refreshToken: string,
  tipo: string,
  expiraEm: integer,
  refreshExpiraEm: integer,
  usuario: userSchema,
});

const productSchema = object({
  id: string,
  nome: string,
  categoria: string,
  precoCentavos: integer,
});

const productExample = {
  id: 'x-nordestao',
  nome: 'X-Nordestão',
  categoria: 'Burgers',
  precoCentavos: 2990,
};

const sessionExample = {
  token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
  refreshToken: 'rT8kQ2pLmN9vX4wZ1aB3cD5eF6gH7jK8...',
  tipo: 'Bearer',
  expiraEm: 3600,
  refreshExpiraEm: 604800,
  usuario: userExample,
};

const orderSchema = object({
  id: integer,
  unidadeId: string,
  clienteId: { type: 'integer', nullable: true },
  canalPedido: channel,
  status: statusEnum,
  pagamento: { type: 'string', enum: ['PENDENTE', 'APROVADO', 'RECUSADO'] },
  formaPagamento: paymentMethod,
  subtotalCentavos: integer,
  descontoCentavos: integer,
  totalCentavos: integer,
  pontosUsados: integer,
  pontosGanhos: integer,
  criadoEm: { type: 'string', format: 'date-time' },
  itens: array(object({ produtoId: string, quantidade: integer, precoCentavos: integer })),
});

const unitSchema = object({ id: string, name: string });
const unitExample = { id: 'mossoro', name: 'Raízes Mossoró' };

export const routes = [
  {
    method: 'GET', path: '/unidades', operation: 'units',
    summary: 'Listar unidades', params: [...pageParams],
    responseSchema: array(unitSchema),
    responseExample: [unitExample],
  },
  {
    method: 'POST', path: '/unidades', operation: 'createUnit',
    summary: 'Cadastrar unidade da rede',
    auth: true, roles: ['GERENTE'],
    body: object({ id: string, nome: string }),
    bodyExample: { id: 'natal', nome: 'Raízes Natal' },
    responseSchema: unitSchema,
    responseExample: { id: 'natal', name: 'Raízes Natal' },
    status: 201,
    accessLog: { action: 'CRIACAO_UNIDADE', resource: 'units' },
  },
  {
    method: 'PATCH', path: '/unidades/{unidadeId}', operation: 'updateUnit',
    summary: 'Atualizar dados da unidade',
    auth: true, roles: ['GERENTE'],
    params: [unit],
    body: object({ nome: string }),
    bodyExample: { nome: 'Raízes Mossoró Centro' },
    responseSchema: unitSchema,
    responseExample: { id: 'mossoro', name: 'Raízes Mossoró Centro' },
    accessLog: { action: 'ALTERACAO_UNIDADE', resource: 'units' },
  },
  {
    method: 'DELETE', path: '/unidades/{unidadeId}', operation: 'deleteUnit',
    summary: 'Excluir unidade sem pedidos nem movimentações',
    description: 'Unidades com pedidos ou movimentações de estoque não podem ser excluídas (409 UNIDADE_EM_USO).',
    auth: true, roles: ['GERENTE'],
    params: [unit],
    status: 204,
    accessLog: { action: 'EXCLUSAO_UNIDADE', resource: 'units' },
  },
  {
    method: 'GET', path: '/unidades/{unidadeId}/cardapio', operation: 'menu',
    summary: 'Consultar cardápio por unidade', params: [unit, ...pageParams],
    responseSchema: array(object({ id: string, name: string, category: string, precoCentavos: integer, estoque: integer })),
    responseExample: [{ id: 'x-nordestao', name: 'X-Nordestão', category: 'Burgers', precoCentavos: 2990, estoque: 50 }],
  },
  {
    method: 'GET', path: '/promocoes', operation: 'promotions',
    summary: 'Consultar campanhas e regras de cupons',
    responseSchema: object({
      regras: string,
      campanhas: array(object({ id: string, tag: string, titulo: string, descricao: string })),
      cupons: array(object({ codigo: string, percentualDesconto: integer, minimoCentavos: integer, descricao: string })),
    }),
    responseExample: {
      regras: 'Cupons exigem valor mínimo do subtotal e são aplicados antes do resgate de pontos.',
      campanhas: [{ id: 'nordeste15', tag: 'Cupom NORDESTE15', titulo: 'Arretado de bom', descricao: '15% OFF em pedidos acima de R$ 45,00.' }],
      cupons: [{ codigo: 'NORDESTE15', percentualDesconto: 15, minimoCentavos: 4500, descricao: '15% OFF acima de R$ 45' }],
    },
  },
  {
    method: 'POST', path: '/auth/cadastro', operation: 'register',
    summary: 'Cadastrar conta de cliente',
    body: object({ nome: string, email: { type: 'string', format: 'email' }, senha: { type: 'string', minLength: 6 }, consentimento: boolean }, ['nome', 'email', 'senha']),
    bodyExample: { nome: 'Maria Silva', email: 'maria@exemplo.com', senha: 'Password@123', consentimento: true },
    responseSchema: sessionSchema,
    responseExample: sessionExample,
    status: 201,
    accessLog: { action: 'CADASTRO', resource: 'users' },
  },
  {
    method: 'POST', path: '/auth/login', operation: 'login',
    summary: 'Autenticar usuário e emitir JWT e refresh token',
    body: object({ email: { type: 'string', format: 'email' }, senha: string }),
    bodyExample: { email: 'demo@raizes.com', senha: 'Raizes@123' },
    responseSchema: sessionSchema,
    responseExample: sessionExample,
    accessLog: { action: 'LOGIN', resource: 'auth' },
  },
  {
    method: 'POST', path: '/auth/refresh', operation: 'refresh',
    summary: 'Renovar JWT com rotação de refresh token',
    body: object({ refreshToken: string }),
    bodyExample: { refreshToken: 'rT8kQ2pLmN9vX4wZ1aB3cD5eF6gH7jK8...' },
    responseSchema: sessionSchema,
    responseExample: sessionExample,
    accessLog: { action: 'REFRESH_TOKEN', resource: 'auth' },
  },
  {
    method: 'POST', path: '/auth/logout', operation: 'logout',
    summary: 'Revogar refresh token (sessão atual ou todas)',
    auth: true, roles: ALL_ROLES,
    bodyOptional: true,
    body: object({ refreshToken: string }, []),
    bodyExample: { refreshToken: 'rT8kQ2pLmN9vX4wZ1aB3cD5eF6gH7jK8...' },
    status: 204,
    accessLog: { action: 'LOGOUT', resource: 'auth' },
  },
  {
    method: 'GET', path: '/produtos', operation: 'listProducts',
    summary: 'Listar produtos ativos',
    params: [{ name: 'categoria', in: 'query', schema: string }, ...pageParams],
    responseSchema: array(productSchema),
    responseExample: [productExample],
  },
  {
    method: 'GET', path: '/produtos/{produtoId}', operation: 'getProduct',
    summary: 'Consultar produto por identificador',
    params: [{ name: 'produtoId', in: 'path', required: true, schema: string }],
    responseSchema: productSchema,
    responseExample: productExample,
  },
  {
    method: 'POST', path: '/produtos', operation: 'createProduct',
    summary: 'Cadastrar produto no catálogo da rede',
    auth: true, roles: ['GERENTE'],
    body: object({ id: string, nome: string, categoria: string, precoCentavos: integer, estoqueInicial: integer }, ['id', 'nome', 'categoria', 'precoCentavos']),
    bodyExample: { id: 'tapioca-sol', nome: 'Tapioca de Carne de Sol', categoria: 'Burgers', precoCentavos: 2490, estoqueInicial: 20 },
    responseSchema: productSchema,
    responseExample: { id: 'tapioca-sol', nome: 'Tapioca de Carne de Sol', categoria: 'Burgers', precoCentavos: 2490 },
    status: 201,
    accessLog: { action: 'CRIACAO_PRODUTO', resource: 'products' },
  },
  {
    method: 'PATCH', path: '/produtos/{produtoId}', operation: 'updateProduct',
    summary: 'Atualizar produto do catálogo',
    auth: true, roles: ['GERENTE'],
    params: [{ name: 'produtoId', in: 'path', required: true, schema: string }],
    body: object({ nome: string, categoria: string, precoCentavos: integer }, []),
    bodyExample: { precoCentavos: 2690 },
    responseSchema: productSchema,
    responseExample: { ...productExample, precoCentavos: 2690 },
    accessLog: { action: 'ALTERACAO_PRODUTO', resource: 'products' },
  },
  {
    method: 'DELETE', path: '/produtos/{produtoId}', operation: 'deleteProduct',
    summary: 'Inativar produto do catálogo (soft delete)',
    auth: true, roles: ['GERENTE'],
    params: [{ name: 'produtoId', in: 'path', required: true, schema: string }],
    status: 204,
    accessLog: { action: 'EXCLUSAO_PRODUTO', resource: 'products' },
  },
  {
    method: 'GET', path: '/auth/me', operation: 'me',
    summary: 'Consultar perfil autenticado', auth: true, roles: ALL_ROLES,
    responseSchema: object({ ...userSchema.properties, consentimento: boolean, pontos: integer }, ['id', 'nome', 'email', 'perfil', 'clienteId', 'criadoEm']),
    responseExample: { ...userExample, consentimento: true, pontos: 29 },
    accessLog: { action: 'LEITURA_SENSIVEL', resource: 'auth' },
  },
  {
    method: 'POST', path: '/usuarios', operation: 'createUser',
    summary: 'Cadastrar usuário (equipe ou cliente)',
    auth: true, roles: ['GERENTE'],
    body: object({ nome: string, email: { type: 'string', format: 'email' }, senha: { type: 'string', minLength: 6 }, perfil: role, consentimento: boolean }, ['nome', 'email', 'senha', 'perfil']),
    bodyExample: { nome: 'João Atendente', email: 'joao@raizes.com', senha: 'Password@123', perfil: 'ATENDENTE' },
    responseSchema: userSchema,
    responseExample: { ...userExample, nome: 'João Atendente', email: 'joao@raizes.com', perfil: 'ATENDENTE', clienteId: null },
    status: 201,
    accessLog: { action: 'CRIACAO_USUARIO', resource: 'users' },
  },
  {
    method: 'GET', path: '/usuarios', operation: 'listUsers',
    summary: 'Listar usuários sem dados sensíveis', auth: true, roles: ['GERENTE'], params: [...pageParams],
    responseSchema: array(userSchema),
    responseExample: [userExample],
    accessLog: { action: 'LEITURA_SENSIVEL', resource: 'users' },
  },
  {
    method: 'POST', path: '/clientes', operation: 'customer',
    summary: 'Registrar cliente e consentimento',
    auth: true, roles: ['ATENDENTE', 'GERENTE'],
    body: object({ consentimento: boolean }),
    bodyExample: { consentimento: true },
    responseSchema: object({ id: integer, consent: integer, points: integer, consent_at: { type: 'string', nullable: true } }),
    responseExample: { id: 1, consent: 1, points: 0, consent_at: '2026-12-23T18:00:00.000Z' },
    status: 201,
    accessLog: { action: 'CRIACAO_CLIENTE', resource: 'customers' },
  },
  {
    method: 'GET', path: '/clientes/{id}', operation: 'getCustomer',
    summary: 'Consultar pontos', auth: true, roles: ['CLIENTE', 'ATENDENTE', 'GERENTE'], params: [id],
    responseSchema: object({ id: integer, consent: integer, points: integer, consent_at: { type: 'string', nullable: true } }),
    responseExample: { id: 1, consent: 1, points: 29, consent_at: '2026-12-23T18:00:00.000Z' },
    accessLog: { action: 'LEITURA_SENSIVEL', resource: 'customers' },
  },
  {
    method: 'GET', path: '/clientes/{id}/fidelidade', operation: 'loyalty',
    summary: 'Consultar saldo e histórico de pontos', auth: true, roles: ['CLIENTE', 'ATENDENTE', 'GERENTE'], params: [id],
    responseSchema: object({
      clienteId: integer, consentimento: boolean, consentimentoEm: { type: 'string', nullable: true }, pontos: integer,
      historico: array(object({ pedidoId: integer, tipo: string, pontos: integer, statusPedido: statusEnum, data: string })),
    }),
    responseExample: {
      clienteId: 1, consentimento: true, consentimentoEm: '2026-12-23T18:00:00.000Z', pontos: 29,
      historico: [{ pedidoId: 1, tipo: 'ACUMULO', pontos: 29, statusPedido: 'ENTREGUE', data: '2026-12-23T18:00:00.000Z' }],
    },
    accessLog: { action: 'LEITURA_SENSIVEL', resource: 'loyalty' },
  },
  {
    method: 'PATCH', path: '/clientes/{id}/consentimento', operation: 'consent',
    summary: 'Atualizar consentimento',
    auth: true, roles: ['CLIENTE', 'ATENDENTE', 'GERENTE'],
    params: [id], body: object({ consentimento: boolean }),
    bodyExample: { consentimento: false },
    responseSchema: object({ id: integer, consent: integer, points: integer, consent_at: { type: 'string', nullable: true } }),
    responseExample: { id: 1, consent: 0, points: 0, consent_at: null },
    accessLog: { action: 'ALTERACAO_CONSENTIMENTO', resource: 'customers' },
  },
  {
    method: 'GET', path: '/estoque', operation: 'inventory',
    summary: 'Consultar estoque por unidade',
    auth: true, roles: ['ATENDENTE', 'COZINHA', 'GERENTE'], params: [unitQuery, ...pageParams],
    responseSchema: array(object({ unidadeId: string, produtoId: string, nome: string, categoria: string, precoCentavos: integer, estoque: integer })),
    responseExample: [{ unidadeId: 'mossoro', produtoId: 'x-nordestao', nome: 'X-Nordestão', categoria: 'Burgers', precoCentavos: 2990, estoque: 50 }],
  },
  {
    method: 'GET', path: '/estoque/movimentos', operation: 'movements',
    summary: 'Listar movimentações de estoque',
    auth: true, roles: ['GERENTE'], params: [unitQuery, ...pageParams],
    responseSchema: array(object({ id: integer, unit_id: string, product_id: string, delta: integer, reason: string, created_at: string })),
    responseExample: [{ id: 1, unit_id: 'mossoro', product_id: 'x-nordestao', delta: 2, reason: 'ENTRADA', created_at: '2026-12-23T18:00:00.000Z' }],
  },
  {
    method: 'POST', path: '/estoque/movimentos', operation: 'move',
    summary: 'Registrar entrada ou saída',
    auth: true, roles: ['GERENTE'],
    body: object({ unidadeId: string, produtoId: string, quantidade: integer, tipo: { type: 'string', enum: ['ENTRADA', 'SAIDA'] } }),
    bodyExample: { unidadeId: 'mossoro', produtoId: 'x-nordestao', quantidade: 10, tipo: 'ENTRADA' },
    responseSchema: object({ registrado: boolean }),
    responseExample: { registrado: true },
    status: 201,
    accessLog: { action: 'MOVIMENTO_ESTOQUE', resource: 'inventory' },
  },
  {
    method: 'POST', path: '/pedidos', operation: 'create',
    summary: 'Criar pedido e reservar estoque',
    auth: true, roles: ['CLIENTE', 'ATENDENTE', 'GERENTE'],
    body: object(
      {
        unidadeId: string,
        canalPedido: channel,
        formaPagamento: paymentMethod,
        clienteId: integer,
        pontosUsados: integer,
        itens: array(object({ produtoId: string, quantidade: integer })),
      },
      ['unidadeId', 'canalPedido', 'itens'],
    ),
    bodyExample: { unidadeId: 'mossoro', canalPedido: 'APP', formaPagamento: 'MOCK', clienteId: 1, itens: [{ produtoId: 'x-nordestao', quantidade: 1 }] },
    responseSchema: orderSchema,
    responseExample: orderExample,
    status: 201,
  },
  {
    method: 'GET', path: '/pedidos', operation: 'list',
    summary: 'Listar pedidos com filtro por canal, status e paginação',
    auth: true, roles: ALL_ROLES,
    params: [{ name: 'canalPedido', in: 'query', schema: channel }, { name: 'status', in: 'query', schema: statusEnum }, ...pageParams],
    responseSchema: array(orderSchema),
    responseExample: [orderExample],
  },
  {
    method: 'GET', path: '/pedidos/{id}', operation: 'get',
    summary: 'Consultar pedido', auth: true, roles: ALL_ROLES, params: [id],
    responseSchema: orderSchema,
    responseExample: orderExample,
  },
  {
    method: 'PATCH', path: '/pedidos/{id}/status', operation: 'status',
    summary: 'Atualizar status ou cancelar',
    description: 'COZINHA: EM_PREPARO e PRONTO. ATENDENTE: ENTREGUE e CANCELADO. GERENTE: todas as transições válidas.',
    auth: true, roles: ['ATENDENTE', 'COZINHA', 'GERENTE'],
    params: [id], body: object({ status: { type: 'string', enum: ['EM_PREPARO', 'PRONTO', 'ENTREGUE', 'CANCELADO'] } }),
    bodyExample: { status: 'EM_PREPARO' },
    responseSchema: orderSchema,
    responseExample: { ...orderExample, pagamento: 'APROVADO', status: 'EM_PREPARO' },
    accessLog: { action: 'ALTERACAO_STATUS', resource: 'orders' },
  },
  {
    method: 'POST', path: '/pedidos/{id}/pagamento-mock', operation: 'payment',
    summary: 'Simular retorno do gateway',
    auth: true, roles: ['CLIENTE', 'ATENDENTE', 'GERENTE'],
    params: [id], body: object({ resultado: { type: 'string', enum: ['APROVADO', 'RECUSADO'] } }),
    bodyExample: { resultado: 'APROVADO' },
    responseSchema: orderSchema,
    responseExample: { ...orderExample, pagamento: 'APROVADO' },
    accessLog: { action: 'PAGAMENTO_MOCK', resource: 'orders' },
  },
  {
    method: 'GET', path: '/pedidos/{id}/auditoria', operation: 'audit',
    summary: 'Consultar histórico do pedido', auth: true, roles: ['GERENTE'], params: [id],
    responseSchema: array(object({ id: integer, order_id: integer, action: string, value: string, user_id: { type: 'integer', nullable: true }, created_at: string })),
    responseExample: [{ id: 1, order_id: 1, action: 'STATUS', value: 'RECEBIDO', user_id: 1, created_at: '2026-12-23T18:00:00.000Z' }],
    accessLog: { action: 'LEITURA_SENSIVEL', resource: 'audit' },
  },
  {
    method: 'GET', path: '/logs-acesso', operation: 'accessLogs',
    summary: 'Consultar logs de acesso e ações sensíveis (LGPD)', auth: true, roles: ['GERENTE'], params: [...pageParams],
    responseSchema: array(object({ id: integer, user_id: { type: 'integer', nullable: true }, user_role: { type: 'string', nullable: true }, action: string, resource: string, resource_id: { type: 'string', nullable: true }, path: string, created_at: string })),
    responseExample: [{ id: 1, user_id: 1, user_role: 'GERENTE', action: 'LEITURA_SENSIVEL', resource: 'users', resource_id: null, path: '/api/usuarios', created_at: '2026-12-23T18:00:00.000Z' }],
  },
];

export function openapi() {
  const paths = {};
  for (const r of routes) {
    const errResp = (description, code, msg) => ({
      description,
      content: { 'application/json': { schema: errorSchema, example: errorExample(0, code, msg, r.path) } },
    });
    const okResp = r.status === 204
      ? { description: 'Sem conteúdo' }
      : {
          description: 'Sucesso',
          content: {
            'application/json': {
              schema: r.responseSchema ?? {},
              ...(r.responseExample !== undefined ? { example: r.responseExample } : {}),
            },
          },
        };
    const accessNote = r.auth ? `Perfis permitidos: ${r.roles.join(', ')}.` : 'Rota pública.';
    const description = r.description ? `${r.description} ${accessNote}` : accessNote;
    (paths[r.path] ??= {})[r.method.toLowerCase()] = {
      summary: r.summary,
      description,
      operationId: r.operation,
      parameters: r.params ?? [],
      ...(r.auth ? { security: [{ bearerAuth: [] }] } : {}),
      ...(r.body ? {
        requestBody: {
          required: !r.bodyOptional,
          content: {
            'application/json': {
              schema: r.body,
              ...(r.bodyExample !== undefined ? { example: r.bodyExample } : {}),
            },
          },
        },
      } : {}),
      responses: {
        [r.status ?? 200]: okResp,
        400: errResp('Dados inválidos', 'VALIDACAO', 'Dados inválidos.'),
        ...(r.auth || r.operation === 'login' || r.operation === 'refresh' ? { 401: errResp('Não autenticado ou credenciais inválidas', 'NAO_AUTENTICADO', 'Token de autenticação ausente.') } : {}),
        ...(r.auth || r.operation === 'register' ? { 403: errResp('Sem permissão para esta operação', 'SEM_PERMISSAO', 'Acesso negado para este perfil.') } : {}),
        404: errResp('Registro inexistente', 'NAO_ENCONTRADO', 'Registro não encontrado.'),
        409: errResp('Conflito de negócio', 'ESTOQUE_INSUFICIENTE', 'Conflito com regra de negócio.'),
        500: errResp('Erro interno', 'ERRO_INTERNO', 'Erro interno.'),
      },
    };
  }
  return {
    openapi: '3.0.3',
    info: { title: 'Rede Raízes do Nordeste', version: '1.3.0' },
    servers: [{ url: '/api' }],
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      },
      schemas: {
        ErrorResponse: object({
          error: string,
          message: string,
          details: array(string),
          timestamp: { type: 'string', format: 'date-time' },
          path: string,
        }),
      },
    },
    paths,
  };
}
