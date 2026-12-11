import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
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

const ADMIN_EMAIL = 'marcellospropaganda@gmail.com';
const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0776430449';
const SIGNING_SECRET = process.env.MERCADOPAGO_WEBHOOK_SECRET || 'treino-oab-entitlement-key';
const adminAuth = getAuth(getApps().length ? getApp() : initializeApp({ projectId: PROJECT_ID }));

const dailyAiUsage = new Map<string, { date: string; count: number }>();

const PROFESSOR_OAB_SYSTEM_PROMPT = `Você é o PROFESSOR OAB, mentor jurídico especialista na Primeira Fase do Exame de Ordem Unificado da OAB/FGV na plataforma TREINO DA OAB.
1. Responda sempre em português brasileiro claro, didático, objetivo e estruturado.
2. Fundamente suas respostas na legislação brasileira vigente (CF/88, CC, CP, CPC, CPP, CLT, CTN, Lei nº 8.906/1994, CED da OAB).
3. Nunca invente artigos, súmulas ou temas; quando houver dúvida sobre numeração exata, recomende conferir no portal oficial do Planalto, STF, STJ ou CFOAB.
4. Diferencie texto legal, jurisprudência consolidada e doutrina.`;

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
    return (
      decoded.uid === expectedUid &&
      decoded.plan === 'premium' &&
      Boolean(decoded.endsAt && new Date(decoded.endsAt).getTime() > Date.now())
    );
  } catch {
    return false;
  }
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
  let premium = false;
  try {
    const user = await adminAuth.verifyIdToken(authHeader.slice(7).trim());
    uid = user.uid;
    const pToken = typeof req.headers['x-premium-token'] === 'string' ? req.headers['x-premium-token'] : undefined;
    premium =
      (user.email === ADMIN_EMAIL && user.email_verified === true) || hasValidPremiumToken(pToken, uid);
  } catch {
    res.status(401).json({ error: 'Sessão inválida ou expirada.' });
    return;
  }

  let body: {
    message?: string;
    history?: Array<{ role: 'user' | 'model'; text: string }>;
    contextQuestion?: string;
  };
  try {
    body = (typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {}) as typeof body;
  } catch {
    res.status(400).json({ error: 'Corpo da requisição JSON inválido.' });
    return;
  }
  const { message, history, contextQuestion } = body;

  if (!message || typeof message !== 'string' || message.trim().length < 2 || message.length > 3000) {
    res.status(400).json({ error: 'Envie uma pergunta jurídica válida (entre 2 e 3000 caracteres).' });
    return;
  }

  const today = new Date().toISOString().slice(0, 10);
  const current = dailyAiUsage.get(uid);
  const usedToday = current && current.date === today ? current.count : 0;
  const dailyLimit = premium ? 50 : 3;

  if (usedToday >= dailyLimit) {
    res.status(403).json({
      error: premium
        ? 'Você atingiu o limite diário de 50 consultas ao Professor OAB hoje.'
        : 'No Plano Gratuito você possui 3 consultas diárias ao Professor OAB. Assine o Plano Premium para liberar 50 consultas por dia.',
      code: 'AI_LIMIT_REACHED',
      aiUsedToday: usedToday,
      aiDailyLimit: dailyLimit,
    });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    res.status(503).json({
      error: 'O serviço do Professor OAB requer GEMINI_API_KEY configurada nas variáveis de ambiente do servidor.',
    });
    return;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const safeHistory = Array.isArray(history)
      ? history
          .slice(-8)
          .filter((h) => (h.role === 'user' || h.role === 'model') && typeof h.text === 'string')
          .map((h) => ({ role: h.role, parts: [{ text: h.text.slice(0, 2000) }] }))
      : [];

    const enrichedPrompt = contextQuestion
      ? `Contexto da questão em estudo:\n${String(contextQuestion).slice(0, 1500)}\n\nPergunta do aluno:\n${message.trim()}`
      : message.trim();

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: [...safeHistory, { role: 'user', parts: [{ text: enrichedPrompt }] }],
      config: { systemInstruction: PROFESSOR_OAB_SYSTEM_PROMPT },
    });

    const answer = response.text?.trim();
    if (!answer) {
      res.status(502).json({ error: 'O Professor OAB não conseguiu formular uma resposta agora.' });
      return;
    }

    dailyAiUsage.set(uid, { date: today, count: usedToday + 1 });
    res.status(200).json({
      answer,
      aiUsedToday: usedToday + 1,
      aiDailyLimit: dailyLimit,
      aiRemainingToday: Math.max(0, dailyLimit - (usedToday + 1)),
    });
  } catch (err) {
    console.error('Professor OAB Vercel error:', err);
    res.status(502).json({
      error: 'Não foi possível consultar o Professor OAB no momento. Tente novamente em instantes.',
    });
  }
}
