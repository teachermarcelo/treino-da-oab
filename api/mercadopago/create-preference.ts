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
  setHeader: (name: string, value: string) => void;
}

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0776430449';
const adminAuth = getAuth(getApps().length ? getApp() : initializeApp({ projectId: PROJECT_ID }));

function resolveAppUrl(req: ApiReq): string {
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto = typeof forwardedProto === 'string' ? forwardedProto.split(',')[0].trim() : 'https';
  const hostHeader = req.headers['x-forwarded-host'] || req.headers['host'] || 'treino-da-oab.vercel.app';
  const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;
  return `${proto}://${host}`.replace(/\/$/, '');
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
  let email = 'aluno@treinodaoab.com.br';
  try {
    const user = await adminAuth.verifyIdToken(authHeader.slice(7).trim());
    uid = user.uid;
    email = user.email || email;
  } catch {
    res.status(401).json({ error: 'Sessão inválida ou expirada.' });
    return;
  }

  const mpToken = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
  const appUrl = resolveAppUrl(req);
  const externalReference = `oab_premium_${uid}_${Date.now()}`;

  if (mpToken) {
    try {
      const response = await fetch('https://api.mercadopago.com/checkout/preferences', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${mpToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          items: [
            {
              id: 'treino-oab-premium-mensal',
              title: 'TREINO DA OAB — Plano Premium Mensal',
              description:
                'Acesso completo ao banco de questões comentadas, simulados, provas anteriores, plano 45/90/120 dias e Professor OAB.',
              quantity: 1,
              currency_id: 'BRL',
              unit_price: 9.9,
            },
          ],
          payer: { email },
          external_reference: externalReference,
          back_urls: {
            success: `${appUrl}/?mp_status=approved&ref=${encodeURIComponent(externalReference)}`,
            failure: `${appUrl}/?mp_status=failure`,
            pending: `${appUrl}/?mp_status=pending`,
          },
          auto_return: 'approved',
          notification_url: `${appUrl}/api/mercadopago/webhook`,
          statement_descriptor: 'TREINO DA OAB',
        }),
      });

      if (!response.ok) {
        const errText = await response.text();
        console.error('Mercado Pago preference error:', response.status, errText);
        res.status(502).json({ error: 'Não foi possível criar a preferência no Mercado Pago.' });
        return;
      }

      const data = (await response.json()) as {
        id: string;
        init_point: string;
        sandbox_init_point?: string;
      };

      res.status(200).json({
        mode: 'live',
        preferenceId: data.id,
        initPoint: data.init_point,
        sandboxInitPoint: data.sandbox_init_point,
        externalReference,
        amountBRL: 9.9,
      });
      return;
    } catch (err) {
      console.error('Mercado Pago request failed:', err);
      res.status(502).json({ error: 'Falha de comunicação com a API do Mercado Pago.' });
      return;
    }
  }

  const sandboxSessionId = `MP_SANDBOX_${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
  res.status(200).json({
    mode: 'sandbox',
    preferenceId: sandboxSessionId,
    externalReference,
    amountBRL: 9.9,
    message:
      'Ambiente de demonstração Mercado Pago ativo. Configure MERCADOPAGO_ACCESS_TOKEN nas variáveis de ambiente para cobranças reais.',
  });
}
