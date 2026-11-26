import { createHash, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { jwtVerify, SignJWT } from 'jose';
import type { Canal } from '../../contracts/index.js';

/** Parâmetros OWASP para argon2id. */
const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export const hashSenha = (senha: string) => hash(senha, ARGON);
export const verificarSenha = async (hashArmazenado: string, senha: string) => {
  try {
    return await verify(hashArmazenado, senha);
  } catch {
    return false;
  }
};

/** Hash fixo para igualar o tempo de resposta quando o e-mail não existe (evita enumeração). */
let hashFicticio: Promise<string> | null = null;
export const hashParaComparacaoCega = () => (hashFicticio ??= hashSenha('senha-ficticia-123'));

export const tokenAleatorio = () => randomBytes(32).toString('base64url');
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export interface ClaimsAcesso {
  sub: string;
  sid: string;
  canal: Canal;
}

const chave = (segredo: string) => new TextEncoder().encode(segredo);

export async function emitirAccessToken(segredo: string, claims: ClaimsAcesso, ttlMin: number): Promise<{ token: string; expiraEm: Date }> {
  const expiraEm = new Date(Date.now() + ttlMin * 60_000);
  const token = await new SignJWT({ sid: claims.sid, canal: claims.canal })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setIssuer('letra-miuda')
    .setAudience('letra-miuda-api')
    .setExpirationTime(Math.floor(expiraEm.getTime() / 1000))
    .sign(chave(segredo));
  return { token, expiraEm };
}

export async function verificarAccessToken(segredo: string, token: string): Promise<ClaimsAcesso | null> {
  try {
    const { payload } = await jwtVerify(token, chave(segredo), {
      issuer: 'letra-miuda',
      audience: 'letra-miuda-api',
      algorithms: ['HS256'],
    });
    if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') return null;
    if (payload.canal !== 'app' && payload.canal !== 'web') return null;
    return { sub: payload.sub, sid: payload.sid, canal: payload.canal };
  } catch {
    return null;
  }
}
