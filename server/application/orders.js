import { Repository, transaction } from '../infrastructure/database.js';
import { CAMPAIGNS, COUPONS } from '../infrastructure/seed-data.js';
import { CHANNELS, STATUSES, PAYMENT_METHODS, requireValue, positiveInteger, fail, nextStatus, canUpdateStatus, paginate } from '../domain/rules.js';

export function createService(db) {
  const repo = name => new Repository(db, name);
  const one = (name, id) => {
    requireValue((typeof id === 'string' && id.length > 0) || (Number.isSafeInteger(id) && id > 0), 'id');
    return repo(name).find({ id })[0] || fail(404, 'NAO_ENCONTRADO', 'Registro não encontrado.', [name]);
  };
  const now = () => new Date().toISOString();
  const audit = (id, action, value, actor = null) =>
    repo('audit').insert({ order_id: id, action, value, user_id: actor?.id ?? null, created_at: now() });
  const assertCustomerOwner = (customerId, actor) => {
    if (actor?.role === 'CLIENTE' && actor.customer_id !== customerId) {
      fail(403, 'SEM_PERMISSAO', 'Acesso negado ao registro de outro cliente.');
    }
  };
  const assertOrderOwner = (order, actor) => {
    if (actor?.role === 'CLIENTE' && order.customer_id !== actor.customer_id) {
      fail(403, 'SEM_PERMISSAO', 'Acesso negado a este pedido.');
    }
  };
  const stock = (unit, product, delta, reason) => {
    one('units', unit); one('products', product);
    const row = db.prepare('SELECT quantity FROM inventory WHERE unit_id = ? AND product_id = ?').get(unit, product);
    if (!row || row.quantity + delta < 0) fail(409, 'ESTOQUE_INSUFICIENTE', 'Estoque insuficiente.', [product]);
    db.prepare('UPDATE inventory SET quantity = quantity + ? WHERE unit_id = ? AND product_id = ?').run(delta, unit, product);
    repo('movements').insert({ unit_id: unit, product_id: product, delta, reason, created_at: now() });
  };
  const view = id => {
    const o = one('orders', id);
    return {
      id: o.id, unidadeId: o.unit_id, clienteId: o.customer_id, canalPedido: o.channel,
      status: o.status, pagamento: o.payment, formaPagamento: o.payment_method || 'MOCK', subtotalCentavos: o.subtotal,
      descontoCentavos: o.discount, totalCentavos: o.total, pontosUsados: o.points_used,
      pontosGanhos: o.points_earned, criadoEm: o.created_at,
      itens: repo('order_items').find({ order_id: id }).map(i => ({
        produtoId: i.product_id, quantidade: i.quantity, precoCentavos: i.price
      }))
    };
  };
  const cancel = (o, actor = null) => {
    for (const i of repo('order_items').find({ order_id: o.id })) stock(o.unit_id, i.product_id, i.quantity, 'CANCELAMENTO');
    if (o.points_used && o.customer_id) {
      const c = one('customers', o.customer_id);
      if (c.consent) repo('customers').update(c.id, { points: c.points + o.points_used });
    }
    repo('orders').update(o.id, { status: 'CANCELADO' });
    audit(o.id, 'STATUS', 'CANCELADO', actor);
  };
  const productView = p => ({
    id: p.id,
    nome: p.name,
    categoria: p.category,
    precoCentavos: p.price,
  });
  const unitView = u => ({ id: u.id, name: u.name });
  const validUnitId = id => typeof id === 'string' && /^[a-z0-9-]+$/i.test(id) && id.length <= 60;
  const validUnitName = nome => typeof nome === 'string' && nome.trim().length > 0 && nome.trim().length <= 120;
  return {
    units: (pagination = null) => paginate(repo('units').find().map(unitView), pagination),
    createUnit: body => transaction(db, () => {
      requireValue(validUnitId(body.id), 'id');
      requireValue(validUnitName(body.nome), 'nome');
      if (repo('units').find({ id: body.id }).length) {
        fail(409, 'UNIDADE_DUPLICADA', 'Já existe uma unidade com este identificador.', ['id']);
      }
      repo('units').insert({ id: body.id, name: body.nome.trim() });
      const insertInv = db.prepare('INSERT OR IGNORE INTO inventory VALUES (?, ?, 0)');
      for (const p of repo('products').find({ active: 1 })) insertInv.run(body.id, p.id);
      return unitView(one('units', body.id));
    }),
    updateUnit: (unitId, body) => transaction(db, () => {
      const existing = one('units', unitId);
      requireValue(validUnitName(body.nome), 'nome');
      repo('units').update(existing.id, { name: body.nome.trim() });
      return unitView(one('units', existing.id));
    }),
    deleteUnit: unitId => transaction(db, () => {
      const existing = one('units', unitId);
      const hasOrders = repo('orders').find({ unit_id: existing.id }).length > 0;
      const hasMovements = repo('movements').find({ unit_id: existing.id }).length > 0;
      if (hasOrders || hasMovements) {
        fail(409, 'UNIDADE_EM_USO', 'Unidade possui pedidos ou movimentações de estoque.', [existing.id]);
      }
      db.prepare('DELETE FROM inventory WHERE unit_id = ?').run(existing.id);
      repo('units').delete(existing.id);
      return null;
    }),
    menu: (unit, pagination = null) => {
      one('units', unit);
      const rows = db.prepare('SELECT p.id, p.name, p.category, p.price AS precoCentavos, i.quantity AS estoque FROM products p JOIN inventory i ON i.product_id = p.id WHERE i.unit_id = ? AND p.active = 1').all(unit);
      return paginate(rows, pagination);
    },
    listProducts: (categoria, pagination = null) => {
      const where = { active: 1 };
      if (categoria) where.category = categoria;
      return paginate(repo('products').find(where).map(productView), pagination);
    },
    getProduct: productId => {
      requireValue(typeof productId === 'string' && productId.length > 0, 'produtoId');
      const p = repo('products').find({ id: productId, active: 1 })[0];
      if (!p) fail(404, 'NAO_ENCONTRADO', 'Produto não encontrado.', ['products']);
      return productView(p);
    },
    createProduct: body => transaction(db, () => {
      requireValue(typeof body.id === 'string' && /^[a-z0-9-]+$/i.test(body.id) && body.id.length <= 60, 'id');
      requireValue(typeof body.nome === 'string' && body.nome.trim().length > 0 && body.nome.trim().length <= 120, 'nome');
      requireValue(typeof body.categoria === 'string' && body.categoria.trim().length > 0 && body.categoria.trim().length <= 60, 'categoria');
      requireValue(Number.isSafeInteger(body.precoCentavos) && body.precoCentavos >= 0, 'precoCentavos');
      const initialStock = body.estoqueInicial ?? 0;
      requireValue(Number.isSafeInteger(initialStock) && initialStock >= 0 && initialStock <= 100000, 'estoqueInicial');
      if (repo('products').find({ id: body.id }).length) {
        fail(409, 'PRODUTO_DUPLICADO', 'Já existe um produto com este identificador.', ['id']);
      }
      repo('products').insert({
        id: body.id,
        name: body.nome.trim(),
        category: body.categoria.trim(),
        price: body.precoCentavos,
        active: 1,
      });
      const insertInv = db.prepare('INSERT OR IGNORE INTO inventory VALUES (?, ?, ?)');
      for (const u of repo('units').find()) insertInv.run(u.id, body.id, initialStock);
      return productView(one('products', body.id));
    }),
    updateProduct: (productId, body) => transaction(db, () => {
      const existing = repo('products').find({ id: productId, active: 1 })[0];
      if (!existing) fail(404, 'NAO_ENCONTRADO', 'Produto não encontrado.', ['products']);
      const patch = {};
      if (body.nome !== undefined) {
        requireValue(typeof body.nome === 'string' && body.nome.trim().length > 0 && body.nome.trim().length <= 120, 'nome');
        patch.name = body.nome.trim();
      }
      if (body.categoria !== undefined) {
        requireValue(typeof body.categoria === 'string' && body.categoria.trim().length > 0 && body.categoria.trim().length <= 60, 'categoria');
        patch.category = body.categoria.trim();
      }
      if (body.precoCentavos !== undefined) {
        requireValue(Number.isSafeInteger(body.precoCentavos) && body.precoCentavos >= 0, 'precoCentavos');
        patch.price = body.precoCentavos;
      }
      requireValue(Object.keys(patch).length > 0, 'body');
      repo('products').update(productId, patch);
      return productView(one('products', productId));
    }),
    deleteProduct: productId => transaction(db, () => {
      const existing = repo('products').find({ id: productId, active: 1 })[0];
      if (!existing) fail(404, 'NAO_ENCONTRADO', 'Produto não encontrado.', ['products']);
      repo('products').update(productId, { active: 0 });
      return null;
    }),
    promotions: () => ({
      regras: 'Cupons exigem valor mínimo do subtotal e não substituem o consentimento do programa de fidelização. Em caso de integração futura no back-end, o desconto promocional deve ser aplicado antes do resgate de pontos.',
      campanhas: CAMPAIGNS.map(c => ({ id: c.id, tag: c.tag, titulo: c.title, descricao: c.description })),
      cupons: Object.values(COUPONS).map(c => ({
        codigo: c.code,
        percentualDesconto: c.percent,
        minimoCentavos: Math.round(c.min * 100),
        descricao: c.label,
      })),
    }),
    inventory: (unitId, pagination = null) => {
      if (unitId) one('units', unitId);
      const sql = 'SELECT i.unit_id AS unidadeId, p.id AS produtoId, p.name AS nome, p.category AS categoria, p.price AS precoCentavos, i.quantity AS estoque FROM inventory i JOIN products p ON p.id = i.product_id WHERE p.active = 1' + (unitId ? ' AND i.unit_id = ?' : '') + ' ORDER BY i.unit_id, p.id';
      const rows = unitId ? db.prepare(sql).all(unitId) : db.prepare(sql).all();
      return paginate(rows, pagination);
    },
    movements: (unitId, pagination = null) => {
      if (unitId) one('units', unitId);
      const rows = repo('movements').find(unitId ? { unit_id: unitId } : {}).sort((a, b) => b.id - a.id);
      return paginate(rows, pagination);
    },
    customer: body => {
      requireValue(typeof body.consentimento === 'boolean', 'consentimento');
      const id = Number(repo('customers').insert({ consent: Number(body.consentimento), points: 0, consent_at: body.consentimento ? now() : null }));
      return one('customers', id);
    },
    getCustomer: (id, actor) => {
      assertCustomerOwner(id, actor);
      return one('customers', id);
    },
    loyalty: (id, actor) => {
      assertCustomerOwner(id, actor);
      const c = one('customers', id);
      const history = [];
      for (const o of repo('orders').find({ customer_id: id })) {
        if (o.points_used > 0) {
          history.push({ pedidoId: o.id, tipo: 'RESGATE', pontos: -o.points_used, statusPedido: o.status, data: o.created_at });
          if (o.status === 'CANCELADO' && c.consent) {
            history.push({ pedidoId: o.id, tipo: 'ESTORNO_CANCELAMENTO', pontos: o.points_used, statusPedido: o.status, data: o.created_at });
          }
        }
        if (o.points_earned > 0) {
          history.push({ pedidoId: o.id, tipo: 'ACUMULO', pontos: o.points_earned, statusPedido: o.status, data: o.created_at });
        }
      }
      return {
        clienteId: c.id,
        consentimento: Boolean(c.consent),
        consentimentoEm: c.consent_at,
        pontos: c.points,
        historico: history,
      };
    },
    consent: (id, body, actor) => {
      assertCustomerOwner(id, actor);
      one('customers', id);
      requireValue(typeof body.consentimento === 'boolean', 'consentimento');
      repo('customers').update(id, { consent: Number(body.consentimento), consent_at: body.consentimento ? now() : null, ...(!body.consentimento ? { points: 0 } : {}) });
      return one('customers', id);
    },
    move: body => transaction(db, () => {
      requireValue(positiveInteger(body.quantidade), 'quantidade');
      requireValue(['ENTRADA', 'SAIDA'].includes(body.tipo), 'tipo');
      stock(body.unidadeId, body.produtoId, body.tipo === 'ENTRADA' ? body.quantidade : -body.quantidade, body.tipo);
      return { registrado: true };
    }),
    create: (body, actor) => transaction(db, () => {
      requireValue(CHANNELS.includes(body.canalPedido), 'canalPedido');
      const paymentMethod = body.formaPagamento ?? 'MOCK';
      requireValue(PAYMENT_METHODS.includes(paymentMethod), 'formaPagamento');
      requireValue(typeof body.unidadeId === 'string', 'unidadeId');
      one('units', body.unidadeId);
      requireValue(Array.isArray(body.itens) && body.itens.length > 0 && body.itens.length <= 100, 'itens');
      if (actor?.role === 'CLIENTE' && body.clienteId != null && body.clienteId !== actor.customer_id) {
        fail(403, 'SEM_PERMISSAO', 'Cliente só pode criar pedidos para a própria conta.');
      }
      const customerId = actor?.role === 'CLIENTE' ? (body.clienteId ?? actor.customer_id) : (body.clienteId ?? null);
      const customer = customerId == null ? null : one('customers', customerId);
      const used = body.pontosUsados ?? 0;
      requireValue(Number.isSafeInteger(used) && used >= 0 && used % 50 === 0, 'pontosUsados');
      if (used && (!customer?.consent || used > customer.points)) fail(409, 'PONTOS_INSUFICIENTES', 'Resgate indisponível.');
      const seen = new Set();
      const items = body.itens.map(i => {
        requireValue(i && typeof i.produtoId === 'string' && positiveInteger(i.quantidade), 'itens');
        requireValue(!seen.has(i.produtoId), 'produtoId duplicado');
        seen.add(i.produtoId);
        const p = one('products', i.produtoId);
        if (!p.active) fail(409, 'PRODUTO_INDISPONIVEL', 'Produto indisponível para venda.', [i.produtoId]);
        return { product_id: p.id, quantity: i.quantidade, price: p.price };
      });
      const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
      const discount = used / 50 * 500;
      if (discount > subtotal) fail(409, 'RESGATE_INVALIDO', 'Desconto supera o subtotal.');
      const id = Number(repo('orders').insert({
        unit_id: body.unidadeId, customer_id: customer?.id ?? null, channel: body.canalPedido,
        status: 'RECEBIDO', payment: 'PENDENTE', payment_method: paymentMethod, subtotal, discount, total: subtotal - discount,
        points_used: used, created_at: now()
      }));
      for (const i of items) {
        stock(body.unidadeId, i.product_id, -i.quantity, 'PEDIDO');
        repo('order_items').insert({ order_id: id, ...i });
      }
      if (used) repo('customers').update(customer.id, { points: customer.points - used });
      audit(id, 'STATUS', 'RECEBIDO', actor);
      return view(id);
    }),
    get: (id, actor) => {
      const o = one('orders', id);
      assertOrderOwner(o, actor);
      return view(id);
    },
    list: (channel, status, actor, pagination = null) => {
      if (channel && !CHANNELS.includes(channel)) fail(400, 'VALIDACAO', 'Canal inválido.', ['canalPedido']);
      if (status && !STATUSES.includes(status)) fail(400, 'VALIDACAO', 'Status inválido.', ['status']);
      const where = {};
      if (channel) where.channel = channel;
      if (status) where.status = status;
      if (actor?.role === 'CLIENTE') where.customer_id = actor.customer_id;
      return paginate(repo('orders').find(where).map(o => view(o.id)), pagination);
    },
    status: (id, target, actor) => transaction(db, () => {
      requireValue(STATUSES.includes(target), 'status');
      if (actor) canUpdateStatus(actor.role, target);
      const o = one('orders', id);
      nextStatus(o.status, target);
      if (target === 'CANCELADO') cancel(o, actor);
      else {
        if (o.payment !== 'APROVADO') fail(409, 'PAGAMENTO_PENDENTE', 'Pagamento ainda não aprovado.');
        const c = o.customer_id ? one('customers', o.customer_id) : null;
        const earned = target === 'ENTREGUE' && c?.consent ? Math.floor(o.total / 100) : 0;
        if (earned) repo('customers').update(c.id, { points: c.points + earned });
        repo('orders').update(id, { status: target, points_earned: earned });
        audit(id, 'STATUS', target, actor);
      }
      return view(id);
    }),
    payment: (id, result, actor) => transaction(db, () => {
      requireValue(['APROVADO', 'RECUSADO'].includes(result), 'resultado');
      const o = one('orders', id);
      assertOrderOwner(o, actor);
      if (o.payment !== 'PENDENTE' || o.status !== 'RECEBIDO') fail(409, 'PAGAMENTO_INVALIDO', 'Pagamento não pode ser processado.');
      repo('orders').update(id, { payment: result });
      audit(id, 'PAGAMENTO_MOCK', result, actor);
      if (result === 'RECUSADO') cancel(o, actor);
      return view(id);
    }),
    audit: id => { one('orders', id); return repo('audit').find({ order_id: id }); },
    logAccess: ({ actor, action, resource, resourceId = null, path }) => {
      repo('access_logs').insert({
        user_id: actor?.id ?? null,
        user_role: actor?.role ?? null,
        action,
        resource,
        resource_id: resourceId == null ? null : String(resourceId),
        path,
        created_at: now(),
      });
    },
    accessLogs: (pagination = null) => {
      const rows = repo('access_logs').find().sort((a, b) => b.id - a.id);
      return paginate(rows, pagination);
    },
  };
}
