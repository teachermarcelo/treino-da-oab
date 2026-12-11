import crypto from 'node:crypto';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

interface ApiReq {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
}

interface ApiRes {
  status: (code: number) => ApiRes;
  json: (body: unknown) => void;
}

const ADMIN_EMAIL = 'marcellospropaganda@gmail.com';
const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0776430449';
const SIGNING_SECRET = process.env.MERCADOPAGO_WEBHOOK_SECRET || 'treino-oab-entitlement-key';

const adminAuth = getAuth(getApps().length ? getApp() : initializeApp({ projectId: PROJECT_ID }));

function hasValidPremiumToken(token: string | undefined, expectedUid: string): boolean {
  if (!token || !token.includes('.')) return false;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return false;
  const expectedSig = crypto.createHmac('sha256', SIGNING_SECRET).update(encoded).digest('base64url');
  if (sig.length !== expectedSig.length) return false;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return false;
  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      uid?: string;
      plan?: string;
      endsAt?: string;
    };
    return decoded.uid === expectedUid && decoded.plan === 'premium' && Boolean(decoded.endsAt && new Date(decoded.endsAt).getTime() > Date.now());
  } catch {
    return false;
  }
}

export default async function handler(req: ApiReq, res: ApiRes) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autenticação obrigatória.' });
    return;
  }
  try {
    const user = await adminAuth.verifyIdToken(authHeader.slice(7).trim());
    const configured = Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN?.trim());
    const pToken = typeof req.headers['x-premium-token'] === 'string' ? req.headers['x-premium-token'] : undefined;
    const serverPremiumActive =
      (user.email === ADMIN_EMAIL && user.email_verified === true) || hasValidPremiumToken(pToken, user.uid);
    res.status(200).json({
      configured,
      mode: configured ? 'live' : 'sandbox',
      planPriceBRL: 9.9,
      planName: 'TREINO DA OAB — Plano Premium Mensal',
      serverPremiumActive,
    });
  } catch {
    res.status(401).json({ error: 'Sessão inválida ou expirada.' });
  }
}
