import { Repository, transaction } from '../infrastructure/database.js';
import {
  extractBearerToken,
  generateRefreshToken,
  hashPassword,
  hashToken,
  resolveJwtExpiresIn,
  resolveJwtSecret,
  resolveRefreshExpiresIn,
  signToken,
  verifyPassword,
  verifyToken,
} from '../infrastructure/security.js';
import {
  ROLES,
  fail,
  normalizeEmail,
  paginate,
  requireValue,
  validEmail,
  validPassword,
} from '../domain/rules.js';

export function sanitizeUser(user) {
  return {
    id: user.id,
    nome: user.name,
    email: user.email,
    perfil: user.role,
    clienteId: user.customer_id ?? null,
    criadoEm: user.created_at,
  };
}

export function createAuthService(db, options = {}) {
  const secret = resolveJwtSecret(options.jwtSecret);
  const expiresIn = resolveJwtExpiresIn(options.jwtExpiresIn);
  const refreshExpiresIn = resolveRefreshExpiresIn(options.refreshExpiresIn);
  const repo = name => new Repository(db, name);
  const now = () => new Date().toISOString();

  const issueSession = user => {
    const refreshToken = generateRefreshToken();
    const createdAt = now();
    const expiresAt = new Date(Date.now() + refreshExpiresIn * 1000).toISOString();
    repo('refresh_tokens').insert({
      user_id: user.id,
      token_hash: hashToken(refreshToken),
      expires_at: expiresAt,
      revoked_at: null,
      created_at: createdAt,
    });
    return {
      token: signToken(user, secret, expiresIn),
      refreshToken,
      tipo: 'Bearer',
      expiraEm: expiresIn,
      refreshExpiraEm: refreshExpiresIn,
      usuario: sanitizeUser(user),
    };
  };

  const createUserInternal = ({ nome, email, senha, perfil, consentimento }) => {
    requireValue(typeof nome === 'string' && nome.trim().length > 0 && nome.trim().length <= 120, 'nome');
    requireValue(validEmail(email), 'email');
    requireValue(validPassword(senha), 'senha');
    requireValue(ROLES.includes(perfil), 'perfil');
    requireValue(consentimento === undefined || typeof consentimento === 'boolean', 'consentimento');

    const cleanName = nome.trim();
    const cleanEmail = normalizeEmail(email);
    const consent = Boolean(consentimento);

    if (repo('users').find({ email: cleanEmail }).length) {
      fail(409, 'EMAIL_DUPLICADO', 'E-mail já cadastrado.', ['email']);
    }

    return transaction(db, () => {
      const customerId = perfil === 'CLIENTE'
        ? Number(repo('customers').insert({ consent: Number(consent), points: 0, consent_at: consent ? now() : null }))
        : null;
      const id = Number(repo('users').insert({
        name: cleanName,
        email: cleanEmail,
        password_hash: hashPassword(senha),
        role: perfil,
        customer_id: customerId,
        created_at: now(),
      }));
      return repo('users').find({ id })[0];
    });
  };

  return {
    register(body) {
      if (body.perfil !== undefined && body.perfil !== 'CLIENTE') {
        fail(403, 'SEM_PERMISSAO', 'Autocadastro permitido apenas para o perfil CLIENTE.', ['perfil']);
      }
      const user = createUserInternal({
        nome: body.nome,
        email: body.email,
        senha: body.senha,
        perfil: 'CLIENTE',
        consentimento: body.consentimento,
      });
      return issueSession(user);
    },
    login(body) {
      requireValue(validEmail(body.email), 'email');
      requireValue(typeof body.senha === 'string' && body.senha.length > 0 && body.senha.length <= 128, 'senha');
      const user = repo('users').find({ email: normalizeEmail(body.email) })[0];
      if (!user || !verifyPassword(body.senha, user.password_hash)) {
        fail(401, 'CREDENCIAIS_INVALIDAS', 'E-mail ou senha inválidos.');
      }
      return issueSession(user);
    },
    refresh(body) {
      requireValue(typeof body.refreshToken === 'string' && body.refreshToken.trim().length > 0, 'refreshToken');
      const tokenHash = hashToken(body.refreshToken.trim());
      return transaction(db, () => {
        const stored = repo('refresh_tokens').find({ token_hash: tokenHash })[0];
        if (!stored || stored.revoked_at) {
          fail(401, 'TOKEN_INVALIDO', 'Refresh token inválido ou revogado.');
        }
        if (new Date(stored.expires_at).getTime() <= Date.now()) {
          fail(401, 'TOKEN_EXPIRADO', 'Refresh token expirado.');
        }
        const user = repo('users').find({ id: stored.user_id })[0];
        if (!user) fail(401, 'TOKEN_INVALIDO', 'Sessão inválida.');
        repo('refresh_tokens').update(stored.id, { revoked_at: now() });
        return issueSession(user);
      });
    },
    logout(actor, body = {}) {
      const revokedAt = now();
      if (body.refreshToken !== undefined) {
        requireValue(typeof body.refreshToken === 'string' && body.refreshToken.trim().length > 0, 'refreshToken');
        db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND token_hash = ? AND revoked_at IS NULL')
          .run(revokedAt, actor.id, hashToken(body.refreshToken.trim()));
      } else {
        db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL')
          .run(revokedAt, actor.id);
      }
      return null;
    },
    authenticate(authorizationHeader) {
      const token = extractBearerToken(authorizationHeader);
      const payload = verifyToken(token, secret);
      const user = repo('users').find({ id: payload.sub })[0];
      if (!user) fail(401, 'TOKEN_INVALIDO', 'Sessão inválida.');
      return user;
    },
    me(actor) {
      const base = sanitizeUser(actor);
      if (!actor.customer_id) return base;
      const customer = repo('customers').find({ id: actor.customer_id })[0];
      return {
        ...base,
        consentimento: Boolean(customer?.consent),
        pontos: customer?.points ?? 0,
      };
    },
    createUser(body) {
      return sanitizeUser(createUserInternal({
        nome: body.nome,
        email: body.email,
        senha: body.senha,
        perfil: body.perfil,
        consentimento: body.consentimento,
      }));
    },
    listUsers(pagination = null) {
      return paginate(repo('users').find().map(sanitizeUser), pagination);
    },
  };
}
