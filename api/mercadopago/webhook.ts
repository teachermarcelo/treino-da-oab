import crypto from 'node:crypto';

interface ApiReq {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
}

interface ApiRes {
  status: (code: number) => ApiRes;
  json: (body: unknown) => void;
  setHeader: (name: string, value: string) => void;
}

export default async function handler(req: ApiReq, res: ApiRes) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Método não permitido.' });
    return;
  }

  const webhookSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET?.trim();
  let body: { type?: string; data?: { id?: string } };
  try {
    body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}) as typeof body;
  } catch {
    res.status(400).json({ error: 'Payload JSON inválido.' });
    return;
  }

  if (webhookSecret) {
    const xSignature = req.headers['x-signature'];
    const xRequestId = String(req.headers['x-request-id'] || '');
    if (typeof xSignature !== 'string') {
      res.status(401).json({ error: 'Assinatura de webhook ausente.' });
      return;
    }
    const sigParts = Object.fromEntries(
      xSignature.split(',').map((part) => {
        const [k, v] = part.trim().split('=');
        return [k, v];
      }),
    );
    const ts = sigParts['ts'];
    const v1 = sigParts['v1'];
    if (!ts || !v1) {
      res.status(401).json({ error: 'Formato de assinatura inválido.' });
      return;
    }
    const qDataId = req.query?.['data.id'];
    const dataId = String(body.data?.id || (Array.isArray(qDataId) ? qDataId[0] : qDataId) || '');
    const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`;
    const expectedHex = crypto.createHmac('sha256', webhookSecret).update(manifest).digest('hex');
    if (
      v1.length !== expectedHex.length ||
      !crypto.timingSafeEqual(Buffer.from(v1, 'utf8'), Buffer.from(expectedHex, 'utf8'))
    ) {
      res.status(401).json({ error: 'Assinatura de webhook inválida.' });
      return;
    }
  }

  res.status(200).json({ received: true });
}
