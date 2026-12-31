import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { ROLES, fail } from '../domain/rules.js';

const SCRYPT_KEY_LENGTH = 64;
const DEFAULT_EXPIRES_IN = 3600;
const DEFAULT_REFRESH_EXPIRES_IN = 604800;
let fallbackSecret = null;

export function resolveJwtSecret(provided) {
  if (provided) return provided;
  if (process.env.JWT_SECRET) {
    if (process.env.NODE_ENV === 'production' && process.env.JWT_SECRET.length < 16) {
      throw new Error('JWT_SECRET precisa ter ao menos 16 caracteres em produção.');
    }
    return process.env.JWT_SECRET;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET é obrigatório em produção.');
  }
  // Segredo efêmero apenas para desenvolvimento/testes quando JWT_SECRET não está definido.
  if (!fallbackSecret) fallbackSecret = randomBytes(32).toString('hex');
  return fallbackSecret;
}

export function resolveJwtExpiresIn(provided) {
  const value = Number(provided ?? process.env.JWT_EXPIRES_IN ?? DEFAULT_EXPIRES_IN);
  return Number.isSafeInteger(value) && value > 0 ? value : DEFAULT_EXPIRES_IN;
}

export function resolveRefreshExpiresIn(provided) {
  const value = Number(provided ?? process.env.REFRESH_TOKEN_EXPIRES_IN ?? DEFAULT_REFRESH_EXPIRES_IN);
  return Number.isSafeInteger(value) && value > 0 ? value : DEFAULT_REFRESH_EXPIRES_IN;
}

export function generateRefreshToken() {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, SCRYPT_KEY_LENGTH).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !/^[0-9a-f]+$/i.test(expectedHex)) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const actual = scryptSync(password, salt, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function encodeSegment(data) {
  return Buffer.from(JSON.stringify(data)).toString('base64url');
}

function decodeSegment(segment) {
  try {
    return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

export function signToken(user, secret, expiresIn = DEFAULT_EXPIRES_IN) {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = encodeSegment({ alg: 'HS256', typ: 'JWT' });
  const payload = encodeSegment({ sub: user.id, role: user.role, iat: nowSec, exp: nowSec + expiresIn });
  const signingInput = `${header}.${payload}`;
  const signature = createHmac('sha256', secret).update(signingInput).digest('base64url');
  return `${signingInput}.${signature}`;
}

export function verifyToken(token, secret) {
  if (typeof token !== 'string') fail(401, 'TOKEN_INVALIDO', 'Token inválido.');
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some(p => !p)) fail(401, 'TOKEN_INVALIDO', 'Token inválido.');
  const [headerSeg, payloadSeg, signatureSeg] = parts;
  const header = decodeSegment(headerSeg);
  if (!header || header.alg !== 'HS256' || header.typ !== 'JWT') {
    fail(401, 'TOKEN_INVALIDO', 'Token inválido.');
  }
  const expectedSig = createHmac('sha256', secret).update(`${headerSeg}.${payloadSeg}`).digest();
  let actualSig;
  try {
    actualSig = Buffer.from(signatureSeg, 'base64url');
  } catch {
    fail(401, 'TOKEN_INVALIDO', 'Token inválido.');
  }
  if (expectedSig.length !== actualSig.length || !timingSafeEqual(expectedSig, actualSig)) {
    fail(401, 'TOKEN_INVALIDO', 'Token inválido.');
  }
  const payload = decodeSegment(payloadSeg);
  if (
    !payload ||
    !Number.isSafeInteger(payload.sub) || payload.sub <= 0 ||
    !ROLES.includes(payload.role) ||
    !Number.isSafeInteger(payload.exp)
  ) {
    fail(401, 'TOKEN_INVALIDO', 'Token inválido.');
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.exp <= nowSec) fail(401, 'TOKEN_EXPIRADO', 'Token expirado.');
  return payload;
}

export function extractBearerToken(authorizationHeader) {
  if (!authorizationHeader || typeof authorizationHeader !== 'string') {
    fail(401, 'NAO_AUTENTICADO', 'Token de autenticação ausente.');
  }
  const match = authorizationHeader.trim().match(/^Bearer\s+(\S+)$/i);
  if (!match) fail(401, 'TOKEN_INVALIDO', 'Cabeçalho Authorization deve usar o formato Bearer <token>.');
  return match[1];
}
