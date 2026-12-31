import { createServer } from 'node:http';
import { routes, openapi } from './routes.js';
import { createService } from '../application/orders.js';
import { createAuthService } from '../application/auth.js';
import { DomainError, authorizeRoles, fail, parsePagination } from '../domain/rules.js';

const docs = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Raízes API</title>
<link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"></head>
<body><div id="swagger-ui"></div><script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({url:'/openapi.json',dom_id:'#swagger-ui'})</script></body></html>`;

export function createHandler(db, options = {}) {
  const s = createService(db);
  const auth = createAuthService(db, options);
  const handlers = {
    units: (_, __, q) => s.units(parsePagination(q)),
    createUnit: (_, b) => s.createUnit(b),
    updateUnit: (p, b) => s.updateUnit(p.unidadeId, b),
    deleteUnit: p => s.deleteUnit(p.unidadeId),
    menu: (p, __, q) => s.menu(p.unidadeId, parsePagination(q)),
    listProducts: (_, __, q) => s.listProducts(q.get('categoria'), parsePagination(q)),
    getProduct: p => s.getProduct(p.produtoId),
    createProduct: (_, b) => s.createProduct(b),
    updateProduct: (p, b) => s.updateProduct(p.produtoId, b),
    deleteProduct: p => s.deleteProduct(p.produtoId),
    promotions: () => s.promotions(),
    register: (_, b) => auth.register(b),
    login: (_, b) => auth.login(b),
    refresh: (_, b) => auth.refresh(b),
    logout: (_, b, __, actor) => auth.logout(actor, b),
    me: (_, __, ___, actor) => auth.me(actor),
    createUser: (_, b) => auth.createUser(b),
    listUsers: (_, __, q) => auth.listUsers(parsePagination(q)),
    customer: (_, b) => s.customer(b),
    getCustomer: (p, _, __, actor) => s.getCustomer(p.id, actor),
    loyalty: (p, _, __, actor) => s.loyalty(p.id, actor),
    consent: (p, b, _, actor) => s.consent(p.id, b, actor),
    inventory: (_, __, q) => s.inventory(q.get('unidadeId'), parsePagination(q)),
    movements: (_, __, q) => s.movements(q.get('unidadeId'), parsePagination(q)),
    move: (_, b) => s.move(b),
    create: (_, b, __, actor) => s.create(b, actor),
    list: (_, b, q, actor) => s.list(q.get('canalPedido'), q.get('status'), actor, parsePagination(q)),
    get: (p, _, __, actor) => s.get(p.id, actor),
    status: (p, b, _, actor) => s.status(p.id, b.status, actor),
    payment: (p, b, _, actor) => s.payment(p.id, b.resultado, actor),
    audit: p => s.audit(p.id),
    accessLogs: (_, __, q) => s.accessLogs(parsePagination(q)),
  };
  return async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const send = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(value));
    };
    try {
      if (req.method === 'GET' && url.pathname === '/openapi.json') return send(200, openapi());
      if (req.method === 'GET' && url.pathname === '/docs') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(docs);
      }
      const parts = url.pathname.split('/');
      let match, params;
      for (const r of routes) {
        const pattern = ('/api' + r.path).split('/');
        if (r.method !== req.method || pattern.length !== parts.length) continue;
        const candidate = {};
        if (pattern.every((part, i) => {
          if (part.startsWith('{')) { candidate[part.slice(1, -1)] = decodeURIComponent(parts[i]); return !!parts[i]; }
          return part === parts[i];
        })) { match = r; params = candidate; break; }
      }
      if (!match) fail(404, 'ROTA_INEXISTENTE', 'Rota não encontrada.');
      let actor = null;
      if (match.auth) {
        actor = auth.authenticate(req.headers?.authorization);
        authorizeRoles(actor, match.roles);
      }
      if (params.id !== undefined) {
        if (!/^\d+$/.test(params.id) || !Number.isSafeInteger(Number(params.id))) fail(400, 'VALIDACAO', 'Identificador inválido.', ['id']);
        params.id = Number(params.id);
      }
      let body = {};
      if (match.body) {
        let raw = '';
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 1000000) fail(400, 'VALIDACAO', 'Corpo muito grande.');
        }
        if (raw.trim() === '' && match.bodyOptional) {
          body = {};
        } else {
          try { body = JSON.parse(raw); } catch { fail(400, 'JSON_INVALIDO', 'JSON inválido.'); }
          if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'VALIDACAO', 'Objeto JSON esperado.');
        }
      }
      const result = handlers[match.operation](params, body, url.searchParams, actor);
      if (match.accessLog) {
        const logActor = actor ?? result?.usuario ?? null;
        const resourceId = params.id ?? params.produtoId ?? result?.id ?? result?.usuario?.id ?? null;
        s.logAccess({
          actor: logActor ? { id: logActor.id, role: logActor.role ?? logActor.perfil } : null,
          action: match.accessLog.action,
          resource: match.accessLog.resource,
          resourceId,
          path: url.pathname,
        });
      }
      const status = match.status ?? 200;
      if (status === 204) {
        res.writeHead(204);
        return res.end();
      }
      return send(status, result);
    } catch (e) {
      const known = e instanceof DomainError;
      return send(known ? e.status : 500, {
        error: known ? e.code : 'ERRO_INTERNO', message: known ? e.message : 'Erro interno.',
        details: known ? e.details : [], timestamp: new Date().toISOString(), path: url.pathname
      });
    }
  };
}
export function createApi(db, options = {}) { return createServer(createHandler(db, options)); }
