export const CHANNELS = ['APP', 'TOTEM', 'BALCAO', 'PICKUP', 'WEB'];
export const STATUSES = ['RECEBIDO', 'EM_PREPARO', 'PRONTO', 'ENTREGUE', 'CANCELADO'];
export const PAYMENT_METHODS = ['MOCK', 'PIX_MOCK', 'CARTAO_MOCK'];
export const ROLES = ['CLIENTE', 'ATENDENTE', 'COZINHA', 'GERENTE'];
export const STATUS_ROLE_PERMISSIONS = {
  EM_PREPARO: ['COZINHA', 'GERENTE'],
  PRONTO: ['COZINHA', 'GERENTE'],
  ENTREGUE: ['ATENDENTE', 'GERENTE'],
  CANCELADO: ['ATENDENTE', 'GERENTE'],
};
export class DomainError extends Error {
  constructor(status, code, message, details = []) {
    super(message);
    Object.assign(this, { status, code, details });
  }
}
export function fail(status, code, message, details) {
  throw new DomainError(status, code, message, details);
}
export function requireValue(condition, field) {
  if (!condition) fail(400, 'VALIDACAO', 'Dados inválidos.', [field]);
}
export function positiveInteger(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= 100000;
}
export function validEmail(value) {
  return typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}
export function validPassword(value) {
  return typeof value === 'string' && value.length >= 6 && value.length <= 128;
}
export function normalizeEmail(value) {
  return value.trim().toLowerCase();
}
export function authorizeRoles(user, allowedRoles) {
  if (!user) fail(401, 'NAO_AUTENTICADO', 'Autenticação necessária.');
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    fail(403, 'SEM_PERMISSAO', 'Acesso negado para este perfil.');
  }
}
export function canUpdateStatus(role, target) {
  const allowed = STATUS_ROLE_PERMISSIONS[target];
  if (!allowed || !allowed.includes(role)) {
    fail(403, 'SEM_PERMISSAO', 'Perfil sem permissão para alterar para este status.', [target]);
  }
}
export function nextStatus(current, target) {
  if (!STATUSES.includes(target)) fail(400, 'VALIDACAO', 'Status inválido.', ['status']);
  if (target === 'CANCELADO' && ['RECEBIDO', 'EM_PREPARO', 'PRONTO'].includes(current)) return;
  if (STATUSES.indexOf(target) !== STATUSES.indexOf(current) + 1 || target === 'CANCELADO')
    fail(409, 'TRANSICAO_INVALIDA', 'Transição de status não permitida.');
}
export function parsePagination(searchParams) {
  const rawPage = searchParams?.get('page');
  const rawLimit = searchParams?.get('limit');
  if ((rawPage === null || rawPage === undefined || rawPage === '') &&
      (rawLimit === null || rawLimit === undefined || rawLimit === '')) {
    return null;
  }
  const page = rawPage ? Number(rawPage) : 1;
  const limit = rawLimit ? Number(rawLimit) : 10;
  if (!Number.isSafeInteger(page) || page < 1) {
    fail(400, 'VALIDACAO', 'Parâmetro page inválido.', ['page']);
  }
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    fail(400, 'VALIDACAO', 'Parâmetro limit inválido (1 a 100).', ['limit']);
  }
  return { page, limit };
}
export function paginate(items, pagination) {
  if (!pagination) return items;
  const total = items.length;
  const start = (pagination.page - 1) * pagination.limit;
  return {
    items: items.slice(start, start + pagination.limit),
    page: pagination.page,
    limit: pagination.limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / pagination.limit)),
  };
}
