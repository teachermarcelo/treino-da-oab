import 'dotenv/config';
import crypto from 'crypto';
import http from 'http';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ADMIN_EMAIL = 'marcellospropaganda@gmail.com';
const PORT = 3000;
const SIGNING_SECRET =
  process.env.MERCADOPAGO_WEBHOOK_SECRET ||
  crypto.randomBytes(32).toString('hex');

// Initialize Firebase Admin strictly for cryptographic ID token verification (zero IAM needed)
const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

// Initialize Gemini API client server-side with required User-Agent
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

async function requireAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autenticação obrigatória. Faça login para continuar.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Token de autenticação ausente.' });
    return;
  }
  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
  } catch (err) {
    console.error('Firebase token verification error:', err);
    res.status(401).json({ error: 'Sessão inválida ou expirada. Faça login novamente.' });
  }
}

// Server-side entitlement token signing & verification (HMAC-SHA256)
interface EntitlementPayload {
  uid: string;
  plan: 'premium';
  endsAt: string;
  paymentId: string;
  mode: 'live' | 'sandbox';
}

function signEntitlement(payload: EntitlementPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyEntitlement(token: string | undefined, expectedUid: string): EntitlementPayload | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SIGNING_SECRET).update(encoded).digest('base64url');
  if (sig.length !== expectedSig.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null;
  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as EntitlementPayload;
    if (decoded.uid !== expectedUid || decoded.plan !== 'premium') return null;
    if (new Date(decoded.endsAt).getTime() <= Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

// In-memory daily rate limits for Professor OAB (per UID per day)
const dailyAiUsage = new Map<string, { date: string; count: number }>();
const verifiedServerEntitlements = new Map<string, EntitlementPayload>();
const publicCheckoutRate = new Map<string, { windowStart: number; count: number }>();

function emailReferenceHash(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 12);
}

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function isUserPremiumOnServer(req: AuthRequest): boolean {
  const uid = req.user?.uid;
  const email = req.user?.email;
  const verified = req.user?.email_verified;
  if (email === ADMIN_EMAIL && verified) return true;
  if (!uid) return false;
  const headerToken = req.headers['x-premium-token'];
  if (typeof headerToken === 'string' && verifyEntitlement(headerToken, uid)) {
    return true;
  }
  const cached = verifiedServerEntitlements.get(uid);
  if (cached && new Date(cached.endsAt).getTime() > Date.now()) {
    return true;
  }
  return false;
}

const PROFESSOR_OAB_SYSTEM_PROMPT = `Você é o PROFESSOR OAB, mentor jurídico especialista na Primeira Fase do Exame de Ordem Unificado da OAB/FGV na plataforma TREINO DA OAB.

REGRAS ABSOLUTAS E INVIOLÁVEIS:
1. Responda sempre em português brasileiro claro, didático, objetivo e estruturado.
2. Fundamente suas respostas indicando a legislação brasileira vigente (Constituição Federal, Código Civil, Código Penal, CPC, CPP, CLT, CTN, Estatuto da Advocacia — Lei nº 8.906/1994, Código de Ética e Disciplina da OAB, Regulamento Geral e leis extravagantes).
3. NUNCA invente números de artigos, súmulas, temas de repercussão geral, recursos repetitivos ou decisões judiciais. Se não tiver certeza absoluta de um número exato de artigo ou súmula, diga explicitamente que recomenda conferir o texto atualizado no portal oficial do Planalto, STF, STJ ou CFOAB.
4. Diferencie sempre com clareza:
   - Texto legal vigente (lei seca)
   - Entendimento jurisprudencial consolidado (STF/STJ/TST)
   - Entendimento doutrinário
5. Quando o aluno pedir para criar questão inédita, entregue no padrão FGV/OAB com caso concreto, 4 alternativas (A, B, C, D), gabarito comentado e explicação de por que cada distrator está incorreto.
6. Quando o aluno pedir mapa mental ou plano de revisão, organize em tópicos hierárquicos fáceis de memorizar e inclua uma "Dica de Prova FGV".
7. Se não houver segurança suficiente sobre alteração legislativa muito recente, informe transparentemente essa limitação.`;

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      mercadoPagoConfigured: Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN),
      aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    });
  });

  // Mercado Pago configuration status (no secrets leaked)
  app.get('/api/mercadopago/status', requireAuth, (req: AuthRequest, res: Response) => {
    const configured = Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN);
    const serverPremium = isUserPremiumOnServer(req);
    res.json({
      configured,
      mode: configured ? 'live' : 'sandbox',
      planPriceBRL: 9.9,
      planName: 'TREINO DA OAB — Plano Premium Mensal',
      serverPremiumActive: serverPremium,
    });
  });

  // Create Mercado Pago Checkout Pro Preference (R$ 9,90/mês)
  app.post('/api/mercadopago/create-preference', requireAuth, async (req: AuthRequest, res: Response) => {
    const uid = req.user!.uid;
    const email = req.user!.email || 'aluno@treinodaoab.com.br';
    const mpToken = process.env.MERCADOPAGO_ACCESS_TOKEN;
    const appUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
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
          res.status(502).json({
            error: 'Não foi possível criar a preferência de pagamento no Mercado Pago.',
          });
          return;
        }

        const data = (await response.json()) as {
          id: string;
          init_point: string;
          sandbox_init_point?: string;
        };

        res.json({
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

    // Preview / Sandbox Checkout when MERCADOPAGO_ACCESS_TOKEN is not yet configured in Secrets
    const sandboxSessionId = `MP_SANDBOX_${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
    res.json({
      mode: 'sandbox',
      preferenceId: sandboxSessionId,
      externalReference,
      amountBRL: 9.9,
      message:
        'Ambiente de demonstração Mercado Pago ativo. Para cobranças reais em produção, configure MERCADOPAGO_ACCESS_TOKEN nos Segredos do servidor.',
    });
  });

  // Public Checkout Pro Preference (allows direct checkout from Landing Page before Google login)
  app.post('/api/mercadopago/public-checkout', async (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    const now = Date.now();
    const rate = publicCheckoutRate.get(clientIp);
    if (rate && now - rate.windowStart < 60_000 && rate.count >= 12) {
      res.status(429).json({ error: 'Muitas tentativas de checkout. Aguarde um minuto e tente novamente.' });
      return;
    }
    publicCheckoutRate.set(clientIp, {
      windowStart: rate && now - rate.windowStart < 60_000 ? rate.windowStart : now,
      count: rate && now - rate.windowStart < 60_000 ? rate.count + 1 : 1,
    });

    const { email, fullName } = (req.body || {}) as { email?: string; fullName?: string };
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const cleanName = typeof fullName === 'string' ? fullName.trim().slice(0, 120) : '';
    if (!cleanEmail || cleanEmail.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Informe um e-mail válido para vincular sua assinatura Premium.' });
      return;
    }

    const mpToken = process.env.MERCADOPAGO_ACCESS_TOKEN;
    const appUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    const externalReference = `oab_guest_${emailReferenceHash(cleanEmail)}_${Date.now()}`;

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
            error: 'Não foi possível gerar o link de checkout no Mercado Pago agora.',
          });
          return;
        }

        const data = (await response.json()) as {
          id: string;
          init_point: string;
          sandbox_init_point?: string;
        };

        res.json({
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
    res.json({
      mode: 'sandbox',
      preferenceId: sandboxSessionId,
      externalReference,
      amountBRL: 9.9,
      message:
        'Modo de demonstração Mercado Pago ativo. Configure MERCADOPAGO_ACCESS_TOKEN nos Segredos para abrir o checkout oficial.',
    });
  });

  // Verify Mercado Pago Payment & issue server-signed Premium entitlement
  app.post('/api/mercadopago/verify-payment', requireAuth, async (req: AuthRequest, res: Response) => {
    const uid = req.user!.uid;
    const { paymentId, mode } = req.body as { paymentId?: string; mode?: string };
    if (!paymentId || typeof paymentId !== 'string' || paymentId.length > 120) {
      res.status(400).json({ error: 'Identificador de pagamento inválido.' });
      return;
    }

    const mpToken = process.env.MERCADOPAGO_ACCESS_TOKEN;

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
        const userEmail = (req.user?.email || '').trim().toLowerCase();
        const matchesUserUid = Boolean(payment.external_reference?.startsWith(`oab_premium_${uid}_`));
        const matchesGuestEmail = Boolean(
          userEmail &&
            (payment.external_reference?.startsWith(`oab_guest_${emailReferenceHash(userEmail)}_`) ||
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
        const payload: EntitlementPayload = { uid, plan: 'premium', endsAt, paymentId, mode: 'live' };
        verifiedServerEntitlements.set(uid, payload);
        res.json({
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

    // Sandbox verification ONLY when live token is absent
    if (!mpToken && paymentId.startsWith('MP_SANDBOX_')) {
      const endsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
      const payload: EntitlementPayload = { uid, plan: 'premium', endsAt, paymentId, mode: 'sandbox' };
      verifiedServerEntitlements.set(uid, payload);
      res.json({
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
  });

  // Mercado Pago Webhook endpoint (cryptographic HMAC-SHA256 verification when configured)
  app.post('/api/mercadopago/webhook', async (req: Request, res: Response) => {
    const webhookSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
    const { type, data } = req.body as { type?: string; data?: { id?: string } };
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
      const dataId = String(data?.id || req.query['data.id'] || '');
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
    if (type === 'payment' && data?.id && process.env.MERCADOPAGO_ACCESS_TOKEN) {
      try {
        const mpRes = await fetch(
          `https://api.mercadopago.com/v1/payments/${encodeURIComponent(String(data.id))}`,
          { headers: { Authorization: `Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}` } },
        );
        if (mpRes.ok) {
          const payment = (await mpRes.json()) as {
            status?: string;
            external_reference?: string;
          };
          if (payment.status === 'approved' && payment.external_reference?.startsWith('oab_premium_')) {
            const parts = payment.external_reference.split('_');
            const uid = parts[2];
            if (uid) {
              const endsAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
              verifiedServerEntitlements.set(uid, {
                uid,
                plan: 'premium',
                endsAt,
                paymentId: String(data.id),
                mode: 'live',
              });
            }
          }
        }
      } catch (err) {
        console.error('Webhook payment lookup failed:', err);
      }
    }
    res.status(200).json({ received: true });
  });

  // Server-side Premium verification endpoint
  app.get('/api/premium/verify', requireAuth, (req: AuthRequest, res: Response) => {
    const uid = req.user!.uid;
    const premium = isUserPremiumOnServer(req);
    const usage = dailyAiUsage.get(uid);
    const today = getTodayKey();
    const usedToday = usage && usage.date === today ? usage.count : 0;
    const dailyLimit = premium ? 50 : 3;
    res.json({
      premium,
      aiUsedToday: usedToday,
      aiDailyLimit: dailyLimit,
      aiRemainingToday: Math.max(0, dailyLimit - usedToday),
    });
  });

  // PROFESSOR OAB — Server-side Gemini API endpoint with plan-based quota enforcement
  app.post('/api/professor-oab', requireAuth, async (req: AuthRequest, res: Response) => {
    const uid = req.user!.uid;
    const { message, history, contextQuestion } = req.body as {
      message?: string;
      history?: Array<{ role: 'user' | 'model'; text: string }>;
      contextQuestion?: string;
    };

    if (!message || typeof message !== 'string' || message.trim().length < 2 || message.length > 3000) {
      res.status(400).json({ error: 'Envie uma pergunta jurídica válida (entre 2 e 3000 caracteres).' });
      return;
    }

    const premium = isUserPremiumOnServer(req);
    const today = getTodayKey();
    const current = dailyAiUsage.get(uid);
    const usedToday = current && current.date === today ? current.count : 0;
    const dailyLimit = premium ? 50 : 3;

    if (usedToday >= dailyLimit) {
      res.status(403).json({
        error: premium
          ? 'Você atingiu o limite diário de 50 consultas ao Professor OAB hoje.'
          : 'No Plano Gratuito você possui 3 consultas diárias ao Professor OAB. Assine o Plano Premium (R$ 9,90/mês) para liberar 50 consultas por dia.',
        code: 'AI_LIMIT_REACHED',
        aiUsedToday: usedToday,
        aiDailyLimit: dailyLimit,
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'O serviço do Professor OAB requer a chave GEMINI_API_KEY configurada nos Segredos do servidor.',
      });
      return;
    }

    try {
      const safeHistory = Array.isArray(history)
        ? history
            .slice(-8)
            .filter((h) => (h.role === 'user' || h.role === 'model') && typeof h.text === 'string')
            .map((h) => ({
              role: h.role,
              parts: [{ text: h.text.slice(0, 2000) }],
            }))
        : [];

      const enrichedPrompt = contextQuestion
        ? `Contexto da questão em estudo:\n${String(contextQuestion).slice(0, 1500)}\n\nPergunta do aluno:\n${message.trim()}`
        : message.trim();

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          ...safeHistory,
          {
            role: 'user',
            parts: [{ text: enrichedPrompt }],
          },
        ],
        config: {
          systemInstruction: PROFESSOR_OAB_SYSTEM_PROMPT,
        },
      });

      const answer = response.text?.trim();
      if (!answer) {
        res.status(502).json({ error: 'O Professor OAB não conseguiu formular uma resposta agora. Tente novamente.' });
        return;
      }

      dailyAiUsage.set(uid, { date: today, count: usedToday + 1 });

      res.json({
        answer,
        aiUsedToday: usedToday + 1,
        aiDailyLimit: dailyLimit,
        aiRemainingToday: Math.max(0, dailyLimit - (usedToday + 1)),
      });
    } catch (err: unknown) {
      console.error('Professor OAB Gemini error:', err);
      res.status(502).json({
        error: 'Não foi possível consultar o Professor OAB no momento. Tente novamente em instantes.',
      });
    }
  });

  // Mount Vite middleware in development or static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`TREINO DA OAB server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
