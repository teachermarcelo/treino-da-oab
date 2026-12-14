import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import express, { type Express, type Request, type Response, type NextFunction } from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

const ADMIN_EMAIL = 'marcellospropaganda@gmail.com';
const SIGNING_SECRET =
  process.env.MERCADOPAGO_WEBHOOK_SECRET ||
  crypto.randomBytes(32).toString('hex');

function resolveFirebaseProjectId(): string {
  if (process.env.FIREBASE_PROJECT_ID) {
    return process.env.FIREBASE_PROJECT_ID;
  }
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    if (parsed.projectId) return parsed.projectId;
  } catch {
    // Fallback below if running in an isolated bundle
  }
  return 'gen-lang-client-0776430449';
}

// Initialize Firebase Admin strictly for cryptographic ID token verification (zero IAM needed)
const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: resolveFirebaseProjectId() });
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

const dailyAiUsage = new Map<string, { date: string; count: number }>();
const verifiedServerEntitlements = new Map<string, EntitlementPayload>();
const publicCheckoutRate = new Map<string, { windowStart: number; count: number }>();

function emailReferenceHash(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 12);
}

function getTodayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function resolveAppUrl(req: Request): string {
  if (process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL') {
    return process.env.APP_URL.replace(/\/$/, '');
  }
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto = typeof forwardedProto === 'string' ? forwardedProto.split(',')[0].trim() : req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.get('host') || 'localhost:3000';
  const cleanHost = Array.isArray(host) ? host[0] : host;
  return `${proto}://${cleanHost}`.replace(/\/$/, '');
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

export function createApiApp(): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      mercadoPagoConfigured: Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN),
      aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    });
  });

  // Lightweight edge geolocation reader for visitor analytics (zero third-party calls, no IP stored)
  app.get('/api/visitor-geo', (req: Request, res: Response) => {
    const readGeoHeader = (names: string[]): string => {
      for (const name of names) {
        const raw = req.headers[name];
        const str = Array.isArray(raw) ? raw[0] : raw;
        if (typeof str === 'string' && str.trim()) {
          try {
            return decodeURIComponent(str.trim()).slice(0, 80);
          } catch {
            return str.trim().slice(0, 80);
          }
        }
      }
      return '';
    };

    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.json({
      country: readGeoHeader(['x-vercel-ip-country', 'cf-ipcountry', 'x-appengine-country']),
      region: readGeoHeader(['x-vercel-ip-country-region', 'x-appengine-region']),
      city: readGeoHeader(['x-vercel-ip-city', 'x-appengine-city']),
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

  // Authenticated Mercado Pago Checkout Pro Preference (R$ 9,90/mês)
  app.post('/api/mercadopago/create-preference', requireAuth, async (req: AuthRequest, res: Response) => {
    const uid = req.user!.uid;
    const email = req.user!.email || 'aluno@treinodaoab.com.br';
    const mpToken = process.env.MERCADOPAGO_ACCESS_TOKEN;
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

  // Public Checkout Pro Preference (direct checkout from Landing Page before Google login)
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
    const appUrl = resolveAppUrl(req);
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
        'Modo de demonstração Mercado Pago ativo. Configure MERCADOPAGO_ACCESS_TOKEN nas variáveis de ambiente para abrir o checkout oficial.',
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
        error: 'O serviço do Professor OAB requer a chave GEMINI_API_KEY configurada nas variáveis do servidor.',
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

  // ADMIN ONLY: Extract OAB questions from PDF or pasted text using Gemini multimodal structured JSON
  const OAB_STANDARD_DISCIPLINES = [
    'Ética Profissional',
    'Direito Constitucional',
    'Direito Civil',
    'Processo Civil',
    'Direito Penal',
    'Processo Penal',
    'Direito Administrativo',
    'Direito do Trabalho',
    'Processo do Trabalho',
    'Direito Tributário',
    'Direito Empresarial',
    'Direitos Humanos',
    'Direito Internacional',
    'Direito Ambiental',
    'Direito do Consumidor',
    'ECA',
    'Filosofia do Direito',
    'Direito Eleitoral',
    'Direito Previdenciário',
    'Direito Financeiro',
  ] as const;

  const normalizeOabDiscipline = (input: unknown): string => {
    const raw = typeof input === 'string' ? input.trim() : '';
    if (!raw) return 'Direito Civil';
    const lower = raw.toLowerCase();
    const exact = OAB_STANDARD_DISCIPLINES.find((d) => d.toLowerCase() === lower);
    if (exact) return exact;
    if (lower.includes('ética') || lower.includes('etica') || lower.includes('estatuto')) return 'Ética Profissional';
    if (lower.includes('constituc')) return 'Direito Constitucional';
    if (lower.includes('processo civil') || lower.includes('processual civil') || lower.includes('cpc')) return 'Processo Civil';
    if (lower.includes('civil')) return 'Direito Civil';
    if (lower.includes('processo penal') || lower.includes('processual penal') || lower.includes('cpp')) return 'Processo Penal';
    if (lower.includes('penal')) return 'Direito Penal';
    if (lower.includes('administrat')) return 'Direito Administrativo';
    if (lower.includes('processo do trabalho') || lower.includes('processual do trabalho')) return 'Processo do Trabalho';
    if (lower.includes('trabalh')) return 'Direito do Trabalho';
    if (lower.includes('tribut')) return 'Direito Tributário';
    if (lower.includes('empresar') || lower.includes('comercial')) return 'Direito Empresarial';
    if (lower.includes('humanos')) return 'Direitos Humanos';
    if (lower.includes('internacional')) return 'Direito Internacional';
    if (lower.includes('ambiental')) return 'Direito Ambiental';
    if (lower.includes('consumidor') || lower.includes('cdc')) return 'Direito do Consumidor';
    if (lower.includes('eca') || lower.includes('criança') || lower.includes('adolescente')) return 'ECA';
    if (lower.includes('filosofia')) return 'Filosofia do Direito';
    if (lower.includes('eleitoral')) return 'Direito Eleitoral';
    if (lower.includes('previdenci')) return 'Direito Previdenciário';
    if (lower.includes('financeir')) return 'Direito Financeiro';
    return 'Direito Civil';
  };

  app.post('/api/admin/import-pdf', requireAuth, async (req: AuthRequest, res: Response) => {
    if (req.user?.email !== ADMIN_EMAIL || req.user?.email_verified !== true) {
      res.status(403).json({ error: 'Acesso restrito ao Administrador Master.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Configure GEMINI_API_KEY nas variáveis de ambiente do servidor para importar PDFs com IA.',
      });
      return;
    }

    const {
      pdfBase64,
      rawText,
      gabaritoText,
      fileName,
      examEdition,
      year,
      maxQuestions,
      generateComments,
    } = (req.body || {}) as {
      pdfBase64?: string;
      rawText?: string;
      gabaritoText?: string;
      fileName?: string;
      examEdition?: string;
      year?: number;
      maxQuestions?: number;
      generateComments?: boolean;
    };

    const requestedMax = Number(maxQuestions);
    const safeMax = Math.max(1, Math.min(80, requestedMax > 0 ? requestedMax : 60));
    const safeYear = Math.max(2000, Math.min(2035, Number(year) || 2025));
    const safeEdition = typeof examEdition === 'string' ? examEdition.trim().slice(0, 60) : '';
    const safeFileName = typeof fileName === 'string' ? fileName.trim().slice(0, 160) : 'prova-oab.pdf';
    const wantComments = generateComments !== false;
    const cleanGabarito = typeof gabaritoText === 'string' ? gabaritoText.trim().slice(0, 12_000) : '';

    const cleanBase64 =
      typeof pdfBase64 === 'string'
        ? pdfBase64.replace(/^data:application\/pdf;base64,/i, '').replace(/\s+/g, '')
        : '';
    const cleanText = typeof rawText === 'string' ? rawText.trim().slice(0, 250_000) : '';

    if (!cleanBase64 && cleanText.length < 30) {
      res.status(400).json({ error: 'Envie um arquivo PDF válido ou cole o texto das questões (mínimo 30 caracteres).' });
      return;
    }

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];

    if (cleanBase64) {
      const approxBytes = Math.floor((cleanBase64.length * 3) / 4);
      if (approxBytes > 10 * 1024 * 1024) {
        res.status(413).json({
          error: 'PDF escaneado muito grande (limite de 10 MB). Divida o PDF ou use um PDF com texto selecionável.',
        });
        return;
      }
      const headerBuf = Buffer.from(cleanBase64.slice(0, 16), 'base64');
      if (!headerBuf.toString('ascii').startsWith('%PDF')) {
        res.status(400).json({ error: 'O arquivo enviado não possui cabeçalho PDF válido.' });
        return;
      }
      parts.push({ inlineData: { mimeType: 'application/pdf', data: cleanBase64 } });
    }

    const extractionPrompt = `Analise TODO o conteúdo ${cleanBase64 ? `do arquivo PDF "${safeFileName}"` : 'do texto jurídico abaixo'} e extraia TODAS as questões objetivas de múltipla escolha encontradas (até ${safeMax} neste lote, padrão OAB/FGV, 4 alternativas A, B, C e D), sem pular nenhuma questão válida.

INSTRUÇÕES OBRIGATÓRIAS:
1. Preserve o enunciado e as 4 alternativas (A, B, C, D) fielmente ao material original (se houver alternativa E em material misto, ignore apenas a E), removendo apenas numerações de página ou ruído de cabeçalho/rodapé.
2. Classifique cada questão EXATAMENTE em uma das 20 disciplinas oficiais da OAB:
   ${OAB_STANDARD_DISCIPLINES.join(', ')}.
3. Identifique o gabarito correto (A, B, C ou D): priorize o gabarito fornecido/presente no documento; caso contrário, resolva juridicamente com base na legislação brasileira vigente.
4. ${wantComments ? 'Gere explicação jurídica objetiva e clara da resposta correta, análise objetiva de por que as demais alternativas estão incorretas, fundamentação legal (lei/código), artigo de lei principal e dica de memorização.' : 'Preencha explicação concisa, fundamentação legal e artigo aplicável.'}
5. NUNCA invente números de artigos ou súmulas inexistentes. Se não houver certeza do número exato, indique o diploma legal (ex.: "Constituição Federal de 1988" ou "Estatuto da Advocacia — Lei nº 8.906/1994").
6. Metadados sugeridos pelo administrador: Edição="${safeEdition || 'identificar no material'}", Ano=${safeYear}.
${cleanGabarito ? `\n--- GABARITO DE REFERÊNCIA ---\n${cleanGabarito}\n` : ''}${cleanText ? `\n--- TEXTO DAS QUESTÕES ---\n${cleanText}` : ''}`;

    parts.push({ text: extractionPrompt });

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [{ role: 'user', parts }],
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'Você é um editor jurídico sênior especialista em Exame de Ordem da OAB (banca FGV). Extraia TODAS as questões de provas e PDFs jurídicos brasileiros em JSON estrito, rigoroso e didático, sempre em português do Brasil, sem omitir questões.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              examTitle: { type: Type.STRING },
              examEdition: { type: Type.STRING },
              year: { type: Type.INTEGER },
              summary: { type: Type.STRING },
              gabaritoNotes: { type: Type.STRING },
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    discipline: { type: Type.STRING },
                    subject: { type: Type.STRING },
                    board: { type: Type.STRING },
                    examNumber: { type: Type.STRING },
                    year: { type: Type.INTEGER },
                    difficulty: { type: Type.STRING },
                    statement: { type: Type.STRING },
                    optionA: { type: Type.STRING },
                    optionB: { type: Type.STRING },
                    optionC: { type: Type.STRING },
                    optionD: { type: Type.STRING },
                    correctOption: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                    wrongAlternativesAnalysis: { type: Type.STRING },
                    legalBasis: { type: Type.STRING },
                    lawArticle: { type: Type.STRING },
                    jurisprudence: { type: Type.STRING },
                    memoryTip: { type: Type.STRING },
                    originReference: { type: Type.STRING },
                  },
                  required: [
                    'discipline',
                    'subject',
                    'statement',
                    'optionA',
                    'optionB',
                    'optionC',
                    'optionD',
                    'correctOption',
                    'explanation',
                    'legalBasis',
                    'lawArticle',
                  ],
                },
              },
            },
            required: ['examTitle', 'questions'],
          },
        },
      });

      const rawJson = response.text?.trim() || '{}';
      const parsed = JSON.parse(rawJson) as {
        examTitle?: string;
        examEdition?: string;
        year?: number;
        summary?: string;
        gabaritoNotes?: string;
        questions?: Array<Record<string, unknown>>;
      };

      const rawQuestions = Array.isArray(parsed.questions) ? parsed.questions : [];
      const sanitizedQuestions = rawQuestions
        .slice(0, safeMax)
        .map((q) => {
          const optA = String(q.optionA || '').trim().slice(0, 900);
          const optB = String(q.optionB || '').trim().slice(0, 900);
          const optC = String(q.optionC || '').trim().slice(0, 900);
          const optD = String(q.optionD || '').trim().slice(0, 900);
          const statement = String(q.statement || '').trim().slice(0, 3900);
          if (!statement || !optA || !optB || !optC || !optD) return null;

          const rawCorrect = String(q.correctOption || 'A').trim().toUpperCase().slice(0, 1);
          const correctOption: 'A' | 'B' | 'C' | 'D' =
            rawCorrect === 'A' || rawCorrect === 'B' || rawCorrect === 'C' || rawCorrect === 'D'
              ? rawCorrect
              : 'A';

          const rawDiff = String(q.difficulty || 'media').toLowerCase();
          const difficulty: 'facil' | 'media' | 'dificil' =
            rawDiff.includes('fac') || rawDiff.includes('fác')
              ? 'facil'
              : rawDiff.includes('dif')
              ? 'dificil'
              : 'media';

          const qYear = Number(q.year);
          const normalizedYear = Number.isFinite(qYear) && qYear >= 2000 && qYear <= 2035 ? Math.round(qYear) : safeYear;

          return {
            discipline: normalizeOabDiscipline(q.discipline),
            subject: (String(q.subject || 'Tema Geral OAB').trim() || 'Tema Geral OAB').slice(0, 140),
            board: (String(q.board || 'FGV').trim() || 'FGV').slice(0, 40),
            examNumber: (String(q.examNumber || safeEdition || parsed.examEdition || 'Exame OAB').trim()).slice(0, 40),
            year: normalizedYear,
            difficulty,
            statement,
            alternatives: [
              { letter: 'A' as const, text: optA },
              { letter: 'B' as const, text: optB },
              { letter: 'C' as const, text: optC },
              { letter: 'D' as const, text: optD },
            ],
            correctOption,
            explanation: (
              String(q.explanation || 'Comentário gerado a partir do PDF importado.').trim() ||
              'Comentário gerado a partir do PDF importado.'
            ).slice(0, 3900),
            wrongAlternativesAnalysis: String(q.wrongAlternativesAnalysis || '').trim().slice(0, 2900),
            legalBasis: (
              String(q.legalBasis || 'Legislação federal brasileira vigente.').trim() ||
              'Legislação federal brasileira vigente.'
            ).slice(0, 950),
            lawArticle: (
              String(q.lawArticle || 'Conforme legislação aplicável.').trim() ||
              'Conforme legislação aplicável.'
            ).slice(0, 290),
            jurisprudence: String(q.jurisprudence || '').trim().slice(0, 950),
            memoryTip: String(q.memoryTip || '').trim().slice(0, 750),
            originReference: (
              String(q.originReference || `Importado de ${safeFileName}`).trim()
            ).slice(0, 190),
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null);

      if (sanitizedQuestions.length === 0) {
        res.status(422).json({
          error:
            'Não foram encontradas questões de múltipla escolha (A-D) legíveis neste PDF. Se o PDF for uma imagem escaneada, tente enviar páginas menores ou colar o texto.',
        });
        return;
      }

      const detectedEdition = String(parsed.examEdition || safeEdition || 'Exame OAB').trim().slice(0, 60);
      const detectedTitle = String(
        parsed.examTitle || `Simulado — ${detectedEdition} (${safeFileName.replace(/\.pdf$/i, '')})`,
      )
        .trim()
        .slice(0, 180);

      res.json({
        examTitle: detectedTitle,
        examEdition: detectedEdition,
        year: Number(parsed.year) >= 2000 && Number(parsed.year) <= 2035 ? Number(parsed.year) : safeYear,
        summary: String(
          parsed.summary || `${sanitizedQuestions.length} questões extraídas e estruturadas automaticamente via IA.`,
        ).slice(0, 1900),
        gabaritoNotes: String(
          parsed.gabaritoNotes ||
            sanitizedQuestions.map((q, i) => `Q${i + 1}: ${q.correctOption}`).join(' · '),
        ).slice(0, 3900),
        questions: sanitizedQuestions,
      });
    } catch (err: unknown) {
      console.error('Admin PDF import Gemini error:', err);
      res.status(502).json({
        error: 'Não foi possível processar o PDF com IA agora. Tente enviar um lote menor de páginas ou colar o texto.',
      });
    }
  });

  // ADMIN ONLY: Batch-audit OAB questions with Gemini to flag wrong gabaritos or outdated law
  app.post('/api/admin/audit-questions', requireAuth, async (req: AuthRequest, res: Response) => {
    if (req.user?.email !== ADMIN_EMAIL || req.user?.email_verified !== true) {
      res.status(403).json({ error: 'Apenas o administrador pode auditar gabaritos via IA.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Auditoria IA interna indisponível (GEMINI_API_KEY não configurada). Use o botão "Pacote IA Muse" para auditar em lotes com a IA Muse / Claude / ChatGPT.',
      });
      return;
    }

    const rawQuestions = Array.isArray((req.body as { questions?: unknown })?.questions)
      ? ((req.body as { questions: unknown[] }).questions as Array<{
          id?: unknown;
          discipline?: unknown;
          correctOption?: unknown;
          statement?: unknown;
          alternatives?: Array<{ letter?: unknown; text?: unknown }>;
          lawArticle?: unknown;
        }>)
      : [];

    if (rawQuestions.length === 0) {
      res.status(400).json({ error: 'Envie pelo menos 1 questão para auditoria.' });
      return;
    }

    const batch = rawQuestions.slice(0, 15).map((q) => {
      const alts = Array.isArray(q.alternatives) ? q.alternatives : [];
      return {
        id: String(q.id || '').trim().slice(0, 120),
        disciplina: String(q.discipline || '').trim().slice(0, 80),
        gabaritoAtual: String(q.correctOption || 'A').trim().toUpperCase().slice(0, 1),
        enunciado: String(q.statement || '').trim().slice(0, 2400),
        A: String(alts.find((a) => String(a?.letter || '').toUpperCase() === 'A')?.text || '').slice(0, 800),
        B: String(alts.find((a) => String(a?.letter || '').toUpperCase() === 'B')?.text || '').slice(0, 800),
        C: String(alts.find((a) => String(a?.letter || '').toUpperCase() === 'C')?.text || '').slice(0, 800),
        D: String(alts.find((a) => String(a?.letter || '').toUpperCase() === 'D')?.text || '').slice(0, 800),
        artigoAtual: String(q.lawArticle || '').trim().slice(0, 200),
      };
    });

    const validIds = new Set(batch.map((b) => b.id).filter(Boolean));
    const currentById = new Map(batch.map((b) => [b.id, b]));

    const prompt = `Você é um Professor Especialista Sênior em Exame da OAB (FGV) e Auditor Jurídico de Gabaritos.
Analise CADA questão abaixo com extremo rigor segundo a legislação brasileira vigente (CF/88, EAOAB, Código de Ética, CC, CPC, CP, CPP, CLT, CTN, CDC, ECA, Lei 14.133/2021 e Súmulas STF/STJ/TST).

Regras obrigatórias:
1. Resolva a questão de forma independente e compare com "gabaritoAtual".
2. Inclua no array "corrections" APENAS as questões em que:
   - O "gabaritoAtual" esteja ERRADO (neste caso informe o "correctOption" verdadeiro); OU
   - A questão esteja claramente defeituosa/anulada/cortada/desatualizada (neste caso defina "shouldUnpublish": true).
3. Se uma questão estiver correta, NÃO a inclua em "corrections".
4. Preserve exatamente o campo "id" recebido.

QUESTÕES PARA AUDITORIA:
${JSON.stringify(batch)}`;

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              corrections: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING },
                    correctOption: { type: Type.STRING, description: 'A, B, C ou D' },
                    motivo: { type: Type.STRING },
                    lawArticle: { type: Type.STRING },
                    legalBasis: { type: Type.STRING },
                    explanation: { type: Type.STRING },
                    shouldUnpublish: { type: Type.BOOLEAN },
                  },
                  required: ['id', 'correctOption', 'motivo'],
                },
              },
            },
            required: ['corrections'],
          },
        },
      });

      const text = response.text?.trim() || '{"corrections":[]}';
      const parsed = JSON.parse(text) as {
        corrections?: Array<{
          id?: string;
          correctOption?: string;
          motivo?: string;
          lawArticle?: string;
          legalBasis?: string;
          explanation?: string;
          shouldUnpublish?: boolean;
        }>;
      };

      const sanitized = (Array.isArray(parsed.corrections) ? parsed.corrections : [])
        .map((c) => {
          const id = String(c.id || '').trim();
          if (!validIds.has(id)) return null;
          const opt = String(c.correctOption || '').trim().toUpperCase();
          if (!['A', 'B', 'C', 'D'].includes(opt)) return null;
          const orig = currentById.get(id);
          const shouldUnpublish = Boolean(c.shouldUnpublish);
          if (orig && opt === orig.gabaritoAtual && !shouldUnpublish) return null;
          return {
            id,
            correctOption: opt as 'A' | 'B' | 'C' | 'D',
            motivo: String(c.motivo || 'Divergência identificada pela auditoria IA').trim().slice(0, 500),
            lawArticle: String(c.lawArticle || '').trim().slice(0, 280),
            legalBasis: String(c.legalBasis || '').trim().slice(0, 600),
            explanation: String(c.explanation || '').trim().slice(0, 3500),
            published: shouldUnpublish ? false : true,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      res.json({
        checked: batch.length,
        corrections: sanitized,
      });
    } catch (err: unknown) {
      console.error('Admin audit-questions Gemini error:', err);
      res.status(502).json({
        error: 'Não foi possível auditar este lote com IA agora. Tente novamente ou use o Pacote IA Muse.',
      });
    }
  });

  return app;
}
