import crypto from 'node:crypto';

interface ApiReq {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  socket?: { remoteAddress?: string };
}

interface ApiRes {
  status: (code: number) => ApiRes;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

const rateMap = new Map<string, { windowStart: number; count: number }>();

function parseBody(body: unknown): Record<string, unknown> {
  if (!body) return {};
  if (typeof body === 'string') {
    try {
      return JSON.parse(body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  if (typeof body === 'object') return body as Record<string, unknown>;
  return {};
}

function resolveAppUrl(req: ApiReq): string {
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto =
    typeof forwardedProto === 'string'
      ? forwardedProto.split(',')[0].trim()
      : 'https';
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

  const forwarded = req.headers['x-forwarded-for'];
  const clientIp =
    (typeof forwarded === 'string' ? forwarded.split(',')[0].trim() : undefined) ||
    req.socket?.remoteAddress ||
    'unknown';

  const now = Date.now();
  const rate = rateMap.get(clientIp);
  if (rate && now - rate.windowStart < 60_000 && rate.count >= 12) {
    res.status(429).json({ error: 'Muitas tentativas de checkout. Aguarde um minuto e tente novamente.' });
    return;
  }
  rateMap.set(clientIp, {
    windowStart: rate && now - rate.windowStart < 60_000 ? rate.windowStart : now,
    count: rate && now - rate.windowStart < 60_000 ? rate.count + 1 : 1,
  });

  const body = parseBody(req.body);
  const cleanEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const cleanName = typeof body.fullName === 'string' ? body.fullName.trim().slice(0, 120) : '';

  if (!cleanEmail || cleanEmail.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Informe um e-mail válido para vincular sua assinatura Premium.' });
    return;
  }

  const mpToken = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
  const appUrl = resolveAppUrl(req);
  const emailHash = crypto.createHash('sha256').update(cleanEmail).digest('hex').slice(0, 12);
  const externalReference = `oab_guest_${emailHash}_${Date.now()}`;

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
          payer: {
            email: cleanEmail,
            ...(cleanName ? { name: cleanName } : {}),
          },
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
        console.error('Mercado Pago public preference error:', response.status, errText);
        res.status(502).json({
          error: 'Não foi possível gerar o link de checkout no Mercado Pago. Confira se o Access Token de produção está válido.',
        });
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
      console.error('Mercado Pago public checkout request failed:', err);
      res.status(502).json({ error: 'Falha de comunicação com o Mercado Pago.' });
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
      'Modo de demonstração Mercado Pago ativo. Configure MERCADOPAGO_ACCESS_TOKEN nas variáveis de ambiente e faça Redeploy para abrir o checkout oficial.',
  });
}
