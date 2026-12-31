import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase, seed } from '../server/infrastructure/database.js';
import { createHandler } from '../server/api/http.js';
import { signToken } from '../server/infrastructure/security.js';
import { Readable } from 'node:stream';

const TEST_SECRET = 'segredo-apenas-para-testes-automatizados-12345';
const DEMO_PASSWORD = process.env.DEMO_SEED_PASSWORD || 'Raizes@123';

test('Fluxos de negócio, autenticação e autorização da API', async t => {
  const db = openDatabase(':memory:'); seed(db);
  const handler = createHandler(db, { jwtSecret: TEST_SECRET });
  t.after(() => db.close());

  async function request(method, path, body, token) {
    const req = Readable.from(body === undefined ? [] : [JSON.stringify(body)]);
    req.method = method;
    req.url = path;
    req.headers = token ? { authorization: `Bearer ${token}` } : {};
    let status, payload;
    const res = { writeHead(code) { status = code; }, end(data) { payload = data; } };
    await handler(req, res);
    return { status, json: payload ? JSON.parse(payload) : null };
  }
  async function call(method, path, body, expected = 200, token) {
    const res = await request(method, '/api' + path, body, token);
    const json = res.json;
    assert.equal(res.status, expected, JSON.stringify(json));
    if (expected >= 400) {
      for (const key of ['error', 'message', 'details', 'timestamp', 'path']) assert.ok(key in json);
    }
    return json;
  }
  async function login(email, senha = DEMO_PASSWORD) {
    const res = await call('POST', '/auth/login', { email, senha }, 200);
    assert.ok(res.token);
    assert.equal(res.tipo, 'Bearer');
    assert.ok(!('password_hash' in res.usuario));
    assert.ok(!('senha' in res.usuario));
    return res;
  }

  const gerente = await login('gerente@raizes.com');
  const atendente = await login('atendente@raizes.com');
  const cozinha = await login('cozinha@raizes.com');
  const clienteDemo = await login('demo@raizes.com');

  const order = { unidadeId: 'mossoro', canalPedido: 'APP', itens: [{ produtoId: 'x-nordestao', quantidade: 1 }] };

  await t.test('Consulta pública de unidades e cardápio', async () => {
    assert.equal((await call('GET', '/unidades')).length, 3);
    assert.ok((await call('GET', '/unidades/mossoro/cardapio')).length);
  });

  await t.test('Autenticação: sem token (401), token inválido (401) e expirado (401)', async () => {
    await call('GET', '/auth/me', undefined, 401);
    await call('GET', '/pedidos', undefined, 401);
    await call('POST', '/pedidos', order, 401);
    await call('GET', '/pedidos', undefined, 401, 'token.invalido.assinatura');
    const expired = signToken({ id: gerente.usuario.id, role: 'GERENTE' }, TEST_SECRET, -10);
    await call('GET', '/auth/me', undefined, 401, expired);
  });

  await t.test('Autenticação: login inválido (401) e consulta /auth/me', async () => {
    await call('POST', '/auth/login', { email: 'gerente@raizes.com', senha: 'errada' }, 401);
    await call('POST', '/auth/login', { email: 'inexistente@raizes.com', senha: DEMO_PASSWORD }, 401);
    const me = await call('GET', '/auth/me', undefined, 200, clienteDemo.token);
    assert.equal(me.perfil, 'CLIENTE');
    assert.equal(me.consentimento, true);
    assert.ok(!('password_hash' in me));
  });

  let novoCliente;
  await t.test('Autocadastro de cliente, bloqueio de escalação (403) e duplicidade (409)', async () => {
    await call('POST', '/auth/cadastro', {
      nome: 'Tentativa Admin', email: 'escalacao@raizes.com', senha: 'Password@123', perfil: 'GERENTE'
    }, 403);
    const res = await call('POST', '/auth/cadastro', {
      nome: 'Maria Teste', email: 'maria@teste.com', senha: 'Password@123', consentimento: true
    }, 201);
    assert.equal(res.usuario.perfil, 'CLIENTE');
    assert.ok(res.usuario.clienteId > 0);
    assert.ok(!('password_hash' in res.usuario));
    novoCliente = res;
    await call('POST', '/auth/cadastro', {
      nome: 'Maria Duplicada', email: 'MARIA@teste.com', senha: 'Password@123'
    }, 409);
  });

  await t.test('Gerente cadastra e lista usuários sem expor hash', async () => {
    await call('POST', '/usuarios', {
      nome: 'Novo Atendente', email: 'atendente2@raizes.com', senha: 'Password@123', perfil: 'ATENDENTE'
    }, 403, atendente.token);
    const created = await call('POST', '/usuarios', {
      nome: 'Novo Atendente', email: 'atendente2@raizes.com', senha: 'Password@123', perfil: 'ATENDENTE'
    }, 201, gerente.token);
    assert.equal(created.perfil, 'ATENDENTE');
    assert.ok(!('password_hash' in created));
    const list = await call('GET', '/usuarios', undefined, 200, gerente.token);
    assert.ok(list.length >= 5);
    for (const u of list) assert.ok(!('password_hash' in u));
    await call('GET', '/usuarios', undefined, 403, cozinha.token);
  });

  let customer, id;
  await t.test('Cadastro de cliente com consentimento (atendente/gerente)', async () => {
    await call('POST', '/clientes', { consentimento: true }, 403, clienteDemo.token);
    customer = await call('POST', '/clientes', { consentimento: true }, 201, atendente.token);
  });

  await t.test('Entrada de estoque apenas para gerente', async () => {
    await call('POST', '/estoque/movimentos', { unidadeId: 'mossoro', produtoId: 'x-nordestao', quantidade: 2, tipo: 'ENTRADA' }, 403, atendente.token);
    await call('POST', '/estoque/movimentos', { unidadeId: 'mossoro', produtoId: 'x-nordestao', quantidade: 2, tipo: 'ENTRADA' }, 403, cozinha.token);
    await call('POST', '/estoque/movimentos', { unidadeId: 'mossoro', produtoId: 'x-nordestao', quantidade: 2, tipo: 'ENTRADA' }, 201, gerente.token);
  });

  await t.test('Criar pedido e filtrar canal', async () => {
    const created = await call('POST', '/pedidos', { ...order, clienteId: customer.id }, 201, atendente.token);
    id = created.id; assert.equal(created.totalCentavos, 2990);
    assert.equal((await call('GET', '/pedidos?canalPedido=APP', undefined, 200, cozinha.token)).length, 1);
  });

  await t.test('Pagamento aprovado, transições por perfil e auditoria com autor', async () => {
    await call('POST', '/pedidos/' + id + '/pagamento-mock', { resultado: 'APROVADO' }, 200, atendente.token);
    // Atendente e cliente não podem iniciar preparo
    await call('PATCH', '/pedidos/' + id + '/status', { status: 'EM_PREPARO' }, 403, clienteDemo.token);
    await call('PATCH', '/pedidos/' + id + '/status', { status: 'EM_PREPARO' }, 403, atendente.token);
    // Cozinha avança EM_PREPARO e PRONTO
    await call('PATCH', '/pedidos/' + id + '/status', { status: 'EM_PREPARO' }, 200, cozinha.token);
    await call('PATCH', '/pedidos/' + id + '/status', { status: 'PRONTO' }, 200, cozinha.token);
    // Cozinha não pode marcar ENTREGUE
    await call('PATCH', '/pedidos/' + id + '/status', { status: 'ENTREGUE' }, 403, cozinha.token);
    // Atendente conclui entrega
    await call('PATCH', '/pedidos/' + id + '/status', { status: 'ENTREGUE' }, 200, atendente.token);
    assert.equal((await call('GET', '/clientes/' + customer.id, undefined, 200, atendente.token)).points, 29);
    // Apenas gerente consulta auditoria
    await call('GET', '/pedidos/' + id + '/auditoria', undefined, 403, atendente.token);
    const logs = await call('GET', '/pedidos/' + id + '/auditoria', undefined, 200, gerente.token);
    assert.ok(logs.length >= 5);
    assert.equal(logs.find(l => l.value === 'EM_PREPARO').user_id, cozinha.usuario.id);
    assert.equal(logs.find(l => l.value === 'ENTREGUE').user_id, atendente.usuario.id);
  });

  await t.test('Isolamento de dados entre clientes (LGPD)', async () => {
    const own = await call('POST', '/pedidos', order, 201, novoCliente.token);
    assert.equal(own.clienteId, novoCliente.usuario.clienteId);
    // Outro cliente não vê nem acessa pedido ou perfil alheio
    assert.equal((await call('GET', '/pedidos', undefined, 200, clienteDemo.token)).length, 0);
    await call('GET', '/pedidos/' + own.id, undefined, 403, clienteDemo.token);
    await call('GET', '/clientes/' + novoCliente.usuario.clienteId, undefined, 403, clienteDemo.token);
    await call('PATCH', '/clientes/' + novoCliente.usuario.clienteId + '/consentimento', { consentimento: false }, 403, clienteDemo.token);
    await call('POST', '/pedidos', { ...order, clienteId: novoCliente.usuario.clienteId }, 403, clienteDemo.token);
    // Cliente não paga pedido alheio, mas paga o próprio
    await call('POST', '/pedidos/' + own.id + '/pagamento-mock', { resultado: 'APROVADO' }, 403, clienteDemo.token);
    await call('POST', '/pedidos/' + own.id + '/pagamento-mock', { resultado: 'APROVADO' }, 200, novoCliente.token);
    assert.equal((await call('GET', '/pedidos', undefined, 200, novoCliente.token)).length, 1);
  });

  await t.test('Pagamento recusado devolve estoque', async () => {
    const o = await call('POST', '/pedidos', order, 201, atendente.token);
    const result = await call('POST', '/pedidos/' + o.id + '/pagamento-mock', { resultado: 'RECUSADO' }, 200, atendente.token);
    assert.equal(result.status, 'CANCELADO');
  });

  await t.test('Canal ausente', async () => { await call('POST', '/pedidos', { ...order, canalPedido: undefined }, 400, atendente.token); });
  await t.test('Formato inválido', async () => { await call('POST', '/pedidos', { ...order, itens: [{ produtoId: 'x-nordestao', quantidade: '1' }] }, 400, atendente.token); });
  await t.test('Estoque insuficiente', async () => { await call('POST', '/pedidos', { ...order, itens: [{ produtoId: 'x-nordestao', quantidade: 999 }] }, 409, atendente.token); });
  await t.test('Produto inexistente', async () => { await call('POST', '/pedidos', { ...order, itens: [{ produtoId: 'inexistente', quantidade: 1 }] }, 404, atendente.token); });
  await t.test('Resgate sem saldo recusado', async () => { await call('POST', '/pedidos', { ...order, clienteId: customer.id, pontosUsados: 50 }, 409, atendente.token); });

  await t.test('Resgate e devolução de pontos no cancelamento', async () => {
    const earned = await call('POST', '/pedidos', {
      ...order, clienteId: customer.id, itens: [{ produtoId: 'x-nordestao', quantidade: 2 }]
    }, 201, atendente.token);
    await call('POST', '/pedidos/' + earned.id + '/pagamento-mock', { resultado: 'APROVADO' }, 200, atendente.token);
    for (const status of ['EM_PREPARO', 'PRONTO', 'ENTREGUE'])
      await call('PATCH', '/pedidos/' + earned.id + '/status', { status }, 200, gerente.token);
    const balance = (await call('GET', '/clientes/' + customer.id, undefined, 200, atendente.token)).points;
    const redeemed = await call('POST', '/pedidos', { ...order, clienteId: customer.id, pontosUsados: 50 }, 201, atendente.token);
    assert.equal(redeemed.descontoCentavos, 500);
    assert.equal(redeemed.totalCentavos, 2490);
    assert.equal((await call('GET', '/clientes/' + customer.id, undefined, 200, atendente.token)).points, balance - 50);
    await call('PATCH', '/pedidos/' + redeemed.id + '/status', { status: 'CANCELADO' }, 200, atendente.token);
    assert.equal((await call('GET', '/clientes/' + customer.id, undefined, 200, atendente.token)).points, balance);
  });

  await t.test('Falha de estoque desfaz a reserva de todos os itens', async () => {
    const stock = async () => (await call('GET', '/unidades/mossoro/cardapio')).find(p => p.id === 'x-nordestao').estoque;
    const before = await stock();
    await call('POST', '/pedidos', {
      ...order, itens: [...order.itens, { produtoId: 'cheddar-sertao', quantidade: 999 }]
    }, 409, atendente.token);
    assert.equal(await stock(), before);
  });

  await t.test('Recusa devolve a quantidade reservada', async () => {
    const stock = async () => (await call('GET', '/unidades/mossoro/cardapio')).find(p => p.id === 'x-nordestao').estoque;
    const before = await stock();
    const created = await call('POST', '/pedidos', order, 201, atendente.token);
    assert.equal(await stock(), before - 1);
    await call('POST', '/pedidos/' + created.id + '/pagamento-mock', { resultado: 'RECUSADO' }, 200, atendente.token);
    assert.equal(await stock(), before);
    await call('PATCH', '/pedidos/' + created.id + '/status', { status: 'CANCELADO' }, 409, atendente.token);
    assert.equal(await stock(), before);
  });

  await t.test('Revogação de consentimento encerra acúmulo e resgate', async () => {
    await call('PATCH', '/clientes/' + customer.id + '/consentimento', { consentimento: false }, 200, atendente.token);
    assert.equal((await call('GET', '/clientes/' + customer.id, undefined, 200, atendente.token)).points, 0);
    await call('POST', '/pedidos', { ...order, clienteId: customer.id, pontosUsados: 50 }, 409, atendente.token);
    const created = await call('POST', '/pedidos', { ...order, clienteId: customer.id }, 201, atendente.token);
    await call('POST', '/pedidos/' + created.id + '/pagamento-mock', { resultado: 'APROVADO' }, 200, atendente.token);
    for (const status of ['EM_PREPARO', 'PRONTO', 'ENTREGUE'])
      await call('PATCH', '/pedidos/' + created.id + '/status', { status }, 200, gerente.token);
    assert.equal((await call('GET', '/clientes/' + customer.id, undefined, 200, atendente.token)).points, 0);
  });

  await t.test('OpenAPI corresponde às rotas, bearerAuth, schemas e exemplos', async () => {
    const spec = (await request('GET', '/openapi.json')).json;
    assert.ok(spec.components.securitySchemes.bearerAuth);
    assert.ok(spec.components.schemas.ErrorResponse);
    assert.ok(spec.paths['/auth/login'].post.requestBody.content['application/json'].example);
    assert.ok(spec.paths['/auth/cadastro'].post);
    assert.ok(spec.paths['/promocoes'].get);
    assert.ok(spec.paths['/estoque'].get);
    assert.ok(spec.paths['/estoque/movimentos'].get);
    assert.ok(spec.paths['/clientes/{id}/fidelidade'].get);
    assert.ok(spec.paths['/logs-acesso'].get);
    const createOrder = spec.paths['/pedidos'].post;
    assert.deepEqual(createOrder.security, [{ bearerAuth: [] }]);
    assert.ok(createOrder.requestBody.content['application/json'].example);
    assert.ok(createOrder.responses[201].content['application/json'].example);
    assert.ok(createOrder.responses[401].content['application/json'].example);
    assert.ok(createOrder.responses[403].content['application/json'].example);
    assert.ok(createOrder.responses[400].content['application/json'].schema.$ref);
  });

  await t.test('Promoções, estoque, fidelidade, paginação, status e logs de acesso', async () => {
    const promos = await call('GET', '/promocoes');
    assert.ok(promos.cupons.some(c => c.codigo === 'NORDESTE15'));
    assert.ok(promos.cupons.some(c => c.codigo === 'CAJU10'));

    const pageUnits = await call('GET', '/unidades?page=1&limit=2');
    assert.equal(pageUnits.items.length, 2);
    assert.equal(pageUnits.total, 3);
    assert.equal(pageUnits.totalPages, 2);
    await call('GET', '/unidades?page=0&limit=10', undefined, 400);
    await call('GET', '/unidades?page=1&limit=101', undefined, 400);

    await call('GET', '/estoque?unidadeId=mossoro', undefined, 403, clienteDemo.token);
    const inv = await call('GET', '/estoque?unidadeId=mossoro&page=1&limit=5', undefined, 200, cozinha.token);
    assert.equal(inv.items.length, 5);
    await call('GET', '/estoque/movimentos', undefined, 403, atendente.token);
    const movs = await call('GET', '/estoque/movimentos?unidadeId=mossoro&page=1&limit=5', undefined, 200, gerente.token);
    assert.ok(movs.items.length >= 1);

    const created = await call('POST', '/pedidos', { ...order, formaPagamento: 'PIX_MOCK', clienteId: customer.id }, 201, atendente.token);
    assert.equal(created.formaPagamento, 'PIX_MOCK');
    await call('POST', '/pedidos', { ...order, formaPagamento: 'INVALIDA' }, 400, atendente.token);

    const filtered = await call('GET', '/pedidos?canalPedido=APP&status=RECEBIDO&page=1&limit=10', undefined, 200, gerente.token);
    assert.ok(filtered.items.some(o => o.id === created.id));
    await call('GET', '/pedidos?status=INVALIDO', undefined, 400, gerente.token);

    const loyalty = await call('GET', '/clientes/' + customer.id + '/fidelidade', undefined, 200, atendente.token);
    assert.equal(loyalty.clienteId, customer.id);
    assert.ok(Array.isArray(loyalty.historico) && loyalty.historico.length >= 1);
    await call('GET', '/clientes/' + customer.id + '/fidelidade', undefined, 403, clienteDemo.token);

    await call('GET', '/logs-acesso', undefined, 403, atendente.token);
    const accessLogs = await call('GET', '/logs-acesso?page=1&limit=20', undefined, 200, gerente.token);
    assert.ok(accessLogs.total >= 1);
    assert.ok(accessLogs.items.some(l => l.resource === 'loyalty'));
    for (const log of accessLogs.items) {
      assert.ok(!('password_hash' in log));
      assert.ok(!('token' in log));
    }
  });

  await t.test('Refresh token com rotação e logout revogando sessão', async () => {
    const sess = await call('POST', '/auth/login', { email: 'demo@raizes.com', senha: DEMO_PASSWORD }, 200);
    assert.ok(sess.refreshToken);
    const rotated = await call('POST', '/auth/refresh', { refreshToken: sess.refreshToken }, 200);
    assert.ok(rotated.token && rotated.refreshToken);
    assert.notEqual(rotated.refreshToken, sess.refreshToken);
    // Token anterior revogado pela rotação
    await call('POST', '/auth/refresh', { refreshToken: sess.refreshToken }, 401);
    // Logout revoga o token atual (204)
    await call('POST', '/auth/logout', { refreshToken: rotated.refreshToken }, 204, rotated.token);
    await call('POST', '/auth/refresh', { refreshToken: rotated.refreshToken }, 401);
  });

  await t.test('CRUD de produtos com controle de perfil e soft delete (204)', async () => {
    const list = await call('GET', '/produtos?page=1&limit=5');
    assert.equal(list.items.length, 5);
    const oneProd = await call('GET', '/produtos/x-nordestao');
    assert.equal(oneProd.id, 'x-nordestao');

    const newProd = { id: 'tapioca-sol', nome: 'Tapioca de Carne de Sol', categoria: 'Burgers', precoCentavos: 2490, estoqueInicial: 15 };
    await call('POST', '/produtos', newProd, 403, atendente.token);
    const created = await call('POST', '/produtos', newProd, 201, gerente.token);
    assert.equal(created.id, 'tapioca-sol');
    await call('POST', '/produtos', newProd, 409, gerente.token);

    const updated = await call('PATCH', '/produtos/tapioca-sol', { precoCentavos: 2690 }, 200, gerente.token);
    assert.equal(updated.precoCentavos, 2690);
    const menuMossoro = await call('GET', '/unidades/mossoro/cardapio');
    assert.ok(menuMossoro.some(p => p.id === 'tapioca-sol' && p.estoque === 15));

    await call('DELETE', '/produtos/tapioca-sol', undefined, 403, cozinha.token);
    await call('DELETE', '/produtos/tapioca-sol', undefined, 204, gerente.token);
    await call('GET', '/produtos/tapioca-sol', undefined, 404);
    await call('POST', '/pedidos', { unidadeId: 'mossoro', canalPedido: 'APP', itens: [{ produtoId: 'tapioca-sol', quantidade: 1 }] }, 409, atendente.token);
  });

  await t.test('CRUD de unidades com controle de perfil, estoque inicial zero e proteção de exclusão', async () => {
    const nova = { id: 'natal', nome: 'Raízes Natal' };
    await call('POST', '/unidades', nova, 403, atendente.token);
    await call('POST', '/unidades', nova, 403, clienteDemo.token);
    const created = await call('POST', '/unidades', nova, 201, gerente.token);
    assert.deepEqual(created, { id: 'natal', name: 'Raízes Natal' });
    await call('POST', '/unidades', nova, 409, gerente.token);
    await call('POST', '/unidades', { id: 'Natal Centro!', nome: 'Inválida' }, 400, gerente.token);
    await call('POST', '/unidades', { id: 'vazio', nome: '   ' }, 400, gerente.token);

    // Unidade nova nasce com estoque zero em todos os produtos ativos e bloqueia venda
    const menu = await call('GET', '/unidades/natal/cardapio');
    assert.ok(menu.length > 0);
    assert.ok(menu.every(p => p.estoque === 0));
    await call('POST', '/pedidos', { unidadeId: 'natal', canalPedido: 'APP', itens: [{ produtoId: 'x-nordestao', quantidade: 1 }] }, 409, atendente.token);

    const updated = await call('PATCH', '/unidades/natal', { nome: 'Raízes Natal Centro' }, 200, gerente.token);
    assert.equal(updated.name, 'Raízes Natal Centro');
    await call('PATCH', '/unidades/natal', { nome: '' }, 400, gerente.token);
    await call('PATCH', '/unidades/natal', { nome: 'X' }, 403, atendente.token);
    await call('PATCH', '/unidades/inexistente', { nome: 'X' }, 404, gerente.token);
    assert.ok((await call('GET', '/unidades')).some(u => u.id === 'natal' && u.name === 'Raízes Natal Centro'));

    // Unidade com pedidos/movimentações não pode ser excluída
    await call('DELETE', '/unidades/mossoro', undefined, 409, gerente.token);
    await call('DELETE', '/unidades/natal', undefined, 403, cozinha.token);
    await call('DELETE', '/unidades/natal', undefined, 204, gerente.token);
    await call('DELETE', '/unidades/natal', undefined, 404, gerente.token);
    await call('GET', '/unidades/natal/cardapio', undefined, 404);
    assert.equal((await call('GET', '/unidades')).length, 3);
    const logs = await call('GET', '/logs-acesso?page=1&limit=100', undefined, 200, gerente.token);
    assert.ok(logs.items.some(l => l.resource === 'units' && l.action === 'EXCLUSAO_UNIDADE'));
  });
});
