import React, { useEffect, useState } from 'react';
import { Lock, Send, Sparkles, Trash2 } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { useOabData } from '../../context/OabDataContext';
import { SafeRichText } from '../SafeRichText';

interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

interface ProfessorOabViewProps {
  initialPrompt?: string;
  onClearInitialPrompt?: () => void;
  onOpenUpgrade: () => void;
}

const SUGGESTED_PROMPTS = [
  'Explique o art. 7º do Estatuto da OAB (inviolabilidade do escritório)',
  'Qual a diferença entre incompatibilidade e impedimento na OAB?',
  'Crie uma questão inédita estilo FGV sobre Direito Constitucional',
  'Faça um mapa mental rápido sobre Recursos no CPC',
  'Explique o Tema 1199 do STF sobre Improbidade Administrativa',
  'Monte uma revisão de 7 dias focada em Ética Profissional',
];

export const ProfessorOabView: React.FC<ProfessorOabViewProps> = ({
  initialPrompt,
  onClearInitialPrompt,
  onOpenUpgrade,
}) => {
  const { isPremiumActive } = useOabData();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'model',
      text: 'Olá! Sou o **Professor OAB**, seu mentor jurídico para a 1ª Fase do Exame de Ordem.\n\nVocê pode me pedir para explicar artigos de lei, diferenciar institutos jurídicos, analisar alternativas de questões, resumir jurisprudência do STF/STJ ou montar revisões e mapas mentais.\n\nTodas as respostas diferenciam texto legal vigente, jurisprudência e doutrina.',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [limitHit, setLimitHit] = useState(false);
  const [quota, setQuota] = useState<{ used: number; limit: number } | null>(null);

  useEffect(() => {
    authFetch('/api/premium/verify')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data && typeof data.aiDailyLimit === 'number') {
          setQuota({ used: data.aiUsedToday || 0, limit: data.aiDailyLimit });
        }
      })
      .catch(() => {});
  }, [isPremiumActive]);

  useEffect(() => {
    if (initialPrompt) {
      setInput(initialPrompt);
      onClearInitialPrompt?.();
    }
  }, [initialPrompt, onClearInitialPrompt]);

  const sendMessage = async (textToSend?: string) => {
    const content = (textToSend ?? input).trim();
    if (!content || sending) return;

    setErrorMsg(null);
    setLimitHit(false);
    const nextHistory: ChatMessage[] = [...messages, { role: 'user', text: content }];
    setMessages(nextHistory);
    setInput('');
    setSending(true);

    try {
      const res = await authFetch('/api/professor-oab', {
        method: 'POST',
        body: JSON.stringify({
          message: content,
          history: messages.slice(-6),
        }),
      });
      const data = (await res.json()) as {
        answer?: string;
        error?: string;
        code?: string;
        aiUsedToday?: number;
        aiDailyLimit?: number;
      };

      if (!res.ok) {
        if (data.code === 'AI_LIMIT_REACHED') setLimitHit(true);
        setErrorMsg(data.error || 'Não foi possível consultar o Professor OAB agora.');
        return;
      }

      if (typeof data.aiUsedToday === 'number' && typeof data.aiDailyLimit === 'number') {
        setQuota({ used: data.aiUsedToday, limit: data.aiDailyLimit });
      }
      if (data.answer) {
        setMessages((prev) => [...prev, { role: 'model', text: data.answer! }]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro de conexão com o servidor.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[#B8860B] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" /> INTELIGÊNCIA ARTIFICIAL APLICADA AO EXAME DE ORDEM
          </p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B1B3A]">
            Professor OAB
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Assistente jurídico didático em português brasileiro com rigor legal e citação responsável de fontes.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {quota && (
            <span className="font-mono text-xs text-slate-600 tabular-nums">
              Consultas hoje: <strong className="text-[#0B1B3A]">{quota.used}/{quota.limit}</strong>
            </span>
          )}
          <button
            type="button"
            onClick={() =>
              setMessages([
                {
                  role: 'model',
                  text: 'Conversa reiniciada. Qual tema, artigo de lei ou questão da OAB você deseja estudar agora?',
                },
              ])
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" /> Limpar chat
          </button>
        </div>
      </div>

      {/* Quick Prompt Suggestions */}
      <div className="flex flex-wrap gap-2">
        {SUGGESTED_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => sendMessage(prompt)}
            disabled={sending}
            className="text-left px-3 py-1.5 rounded-lg bg-white border border-slate-200 hover:border-[#0B1B3A] text-xs text-slate-700 hover:text-[#0B1B3A] transition-colors cursor-pointer"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Chat Viewport */}
      <div className="bg-white border border-slate-200 rounded-xl flex flex-col min-h-[460px] max-h-[640px]">
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {messages.map((m, idx) => (
            <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-3xl rounded-xl p-4 sm:p-5 ${
                  m.role === 'user'
                    ? 'bg-[#0B1B3A] text-white text-sm leading-relaxed'
                    : 'bg-[#F8FAFC] border border-slate-200 text-slate-800'
                }`}
              >
                {m.role === 'user' ? (
                  <p className="whitespace-pre-wrap">{m.text}</p>
                ) : (
                  <SafeRichText content={m.text} />
                )}
              </div>
            </div>
          ))}

          {sending && (
            <div className="flex justify-start">
              <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl px-4 py-3 text-xs text-slate-600">
                Professor OAB está consultando a fundamentação jurídica...
              </div>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="mx-6 mb-3 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 flex flex-wrap items-center justify-between gap-3">
            <span>{errorMsg}</span>
            {limitHit && !isPremiumActive && (
              <button
                type="button"
                onClick={onOpenUpgrade}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#EAB308] text-[#0B1B3A] font-semibold cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" /> Assinar Premium (R$ 9,90)
              </button>
            )}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="p-4 border-t border-slate-200 flex items-end gap-3"
        >
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
              }
            }}
            placeholder="Pergunte sobre um artigo, súmula, diferença entre institutos ou peça uma questão estilo FGV..."
            className="flex-1 resize-none border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#0B1B3A]"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="px-4 py-3 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] disabled:opacity-40 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Send className="w-4 h-4" />
            Enviar
          </button>
        </form>
      </div>
    </div>
  );
};
