import crypto from 'node:crypto';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

interface ApiReq {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
}

interface ApiRes {
  status: (code: number) => ApiRes;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0776430449';
const SIGNING_SECRET = process.env.MERCADOPAGO_WEBHOOK_SECRET || 'treino-oab-entitlement-key';
const adminAuth = getAuth(getApps().length ? getApp() : initializeApp({ projectId: PROJECT_ID }));

function signEntitlement(payload: Record<string, unknown>): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export default async function handler(req: ApiReq, res: ApiRes) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Método não permitido.' });
    return;
  }

  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autenticação obrigatória.' });
    return;
  }

  let uid = '';
  let userEmail = '';
  try {
    const user = await adminAuth.verifyIdToken(authHeader.slice(7).trim());
    uid = user.uid;
    userEmail = (user.email || '').trim().toLowerCase();
  } catch {
    res.status(401).json({ error: 'Sessão inválida ou expirada.' });
    return;
  }

  let body: { paymentId?: string; mode?: string };
  try {
    body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}) as typeof body;
  } catch {
    res.status(400).json({ error: 'Corpo da requisição JSON inválido.' });
    return;
  }
  const { paymentId, mode } = body;

  if (!paymentId || typeof paymentId !== 'string' || paymentId.length > 120) {
    res.status(400).json({ error: 'Identificador de pagamento inválido.' });
    return;
  }

  const mpToken = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();

  if (mpToken && mode !== 'sandbox') {
    if (!/^[0-9]+$/.test(paymentId)) {
      res.status(400).json({ error: 'Código numérico de pagamento Mercado Pago inválido.' });
      return;
    }
    try {
      const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
        headers: { Authorization: `Bearer ${mpToken}` },
      });
      if (!mpRes.ok) {
        res.status(402).json({ error: 'Pagamento não confirmado no Mercado Pago.' });
        return;
      }
      const payment = (await mpRes.json()) as {
        status?: string;
        transaction_amount?: number;
        external_reference?: string;
        payer?: { email?: string };
      };
      const emailHash = userEmail
        ? crypto.createHash('sha256').update(userEmail).digest('hex').slice(0, 12)
        : '';
      const matchesUserUid = Boolean(payment.external_reference?.startsWith(`oab_premium_${uid}_`));
      const matchesGuestEmail = Boolean(
        userEmail &&
          (payment.external_reference?.startsWith(`oab_guest_${emailHash}_`) ||
            payment.payer?.email?.trim().toLowerCase() === userEmail),
      );
      if (
        payment.status !== 'approved' ||
        (payment.transaction_amount ?? 0) < 9.9 ||
        (!matchesUserUid && !matchesGuestEmail)
      ) {
        res.status(402).json({ error: `Pagamento não confirmado para esta conta (${payment.status || 'pendente'}).` });
        return;
      }
      const endsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      const payload = { uid, plan: 'premium', endsAt, paymentId, mode: 'live' };
      res.status(200).json({
        verified: true,
        mode: 'live',
        paymentId,
        startsAt: new Date().toISOString(),
        endsAt,
        amountBRL: 9.9,
        entitlementToken: signEntitlement(payload),
      });
      return;
    } catch (err) {
      console.error('Mercado Pago verify failed:', err);
      res.status(502).json({ error: 'Erro ao validar pagamento junto ao Mercado Pago.' });
      return;
    }
  }

  if (!mpToken && paymentId.startsWith('MP_SANDBOX_')) {
    const endsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const payload = { uid, plan: 'premium', endsAt, paymentId, mode: 'sandbox' };
    res.status(200).json({
      verified: true,
      mode: 'sandbox',
      paymentId,
      startsAt: new Date().toISOString(),
      endsAt,
      amountBRL: 9.9,
      entitlementToken: signEntitlement(payload),
    });
    return;
  }

  res.status(403).json({ error: 'Pagamento não autorizado para este ambiente.' });
}
