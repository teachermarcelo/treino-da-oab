import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  CreditCard,
  Crown,
  ExternalLink,
  Lock,
  ShieldCheck,
  X,
} from 'lucide-react';

interface CheckoutModalProps {
  open: boolean;
  onClose: () => void;
  onLoginExisting: () => void;
}

interface PublicCheckoutResponse {
  mode: 'live' | 'sandbox';
  preferenceId: string;
  initPoint?: string;
  sandboxInitPoint?: string;
  externalReference?: string;
  amountBRL?: number;
  message?: string;
  error?: string;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({
  open,
  onClose,
  onLoginExisting,
}) => {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkout, setCheckout] = useState<PublicCheckoutResponse | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Informe um e-mail válido para continuar para o checkout.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/mercadopago/public-checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName: fullName.trim(), email: cleanEmail }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        setError(
          `Não foi possível iniciar o checkout neste domínio (HTTP ${res.status}). Aguarde o novo deploy na Vercel ou entre com sua conta.`,
        );
        return;
      }
      const data = (await res.json()) as PublicCheckoutResponse;
      if (!res.ok) {
        setError(data.error || 'Não foi possível gerar o link do Mercado Pago.');
        return;
      }

      setCheckout(data);

      // Redirect straight to Mercado Pago Checkout when running as top-level page
      if (data.mode === 'live' && data.initPoint) {
        let isTopLevel = false;
        try {
          isTopLevel = window.self === window.top;
        } catch {
          isTopLevel = false;
        }
        if (isTopLevel) {
          window.location.assign(data.initPoint);
        }
      }
    } catch {
      setError('Falha ao conectar com o checkout do Mercado Pago. Tente novamente.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#040B1A]/80 backdrop-blur-xs overflow-y-auto">
      <div className="min-h-full flex items-center justify-center p-3 sm:p-4 py-6">
        <div className="relative w-full max-w-md rounded-2xl bg-white dark:bg-[#0B1B3A] border border-slate-200 dark:border-[#E5B84B]/60 shadow-2xl overflow-hidden text-[#0F172A] dark:text-slate-100">
        {/* Top Navy + Gold Header */}
        <div className="bg-gradient-to-r from-[#081530] to-[#122954] px-5 py-4 text-white flex items-start justify-between gap-4 border-b border-[#E5B84B]/30">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#EAB308]/15 border border-[#E5B84B]/60 flex items-center justify-center shrink-0">
              <Crown className="w-4 h-4 text-[#F5C443]" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#F5C443]">
                Checkout Seguro · Mercado Pago
              </p>
              <h2 className="font-editorial text-lg font-bold text-white leading-tight">
                Plano Premium TREINO DA OAB
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar checkout"
            className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-3.5">
          {/* Price Summary */}
          <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#08152C] border border-slate-200 dark:border-[#1E3A6E] p-3.5 flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-[#0B1B3A] dark:text-white">Assinatura Mensal Completa</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Pix, Cartão de Crédito ou Saldo Mercado Pago
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="font-mono text-xl font-extrabold text-[#B8860B] dark:text-[#F5C443] tabular-nums">
                R$ 9,90
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">por mês · cancele quando quiser</p>
            </div>
          </div>

          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-slate-700 dark:text-slate-200">
            {[
              'Banco completo de questões comentadas',
              'Simulados oficiais e personalizados',
              'Provas anteriores comentadas',
              'Plano de 45, 90 e 120 dias + Professor OAB',
            ].map((item) => (
              <li key={item} className="flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 text-[#D4A017] dark:text-[#F5C443] shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>

          {error && (
            <div className="rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-500/40 px-3.5 py-2.5 text-xs text-red-800 dark:text-red-200">
              {error}
            </div>
          )}

          {!checkout ? (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Seu nome completo
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ex.: Maria Clara Silva"
                  required
                  className="w-full rounded-xl border border-slate-300 dark:border-[#24437A] bg-white dark:bg-[#08152C] px-3.5 py-2.5 text-sm text-[#0B1B3A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#E5B84B]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  E-mail da conta Google que usará para estudar
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seuemail@gmail.com"
                  required
                  className="w-full rounded-xl border border-slate-300 dark:border-[#24437A] bg-white dark:bg-[#08152C] px-3.5 py-2.5 text-sm text-[#0B1B3A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#E5B84B]"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3.5 rounded-xl bg-gradient-to-b from-[#FAD04C] to-[#E2AD1E] text-[#07142B] font-extrabold text-sm hover:brightness-105 transition-all inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-md"
              >
                <CreditCard className="w-4 h-4" />
                {busy ? 'Gerando checkout Mercado Pago...' : 'Ir para o Checkout Mercado Pago'}
                {!busy && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>
          ) : checkout.mode === 'live' && checkout.initPoint ? (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-500/40 p-5 space-y-4 text-center">
              <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                Checkout Mercado Pago pronto!
              </p>
              <p className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                Se o redirecionamento automático não abrir em instantes, clique no botão abaixo para pagar com segurança no ambiente oficial do Mercado Pago.
              </p>
              <a
                href={checkout.initPoint}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-b from-[#FAD04C] to-[#E2AD1E] text-[#07142B] font-extrabold text-sm hover:brightness-105 transition-all inline-flex items-center justify-center gap-2 shadow-md"
              >
                Abrir Checkout Mercado Pago (R$ 9,90)
                <ExternalLink className="w-4 h-4" />
              </a>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Após concluir o pagamento, acesse com o e-mail <strong>{email}</strong> para liberar o Plano Premium.
              </p>
            </div>
          ) : (
            <div className="rounded-xl bg-amber-50 dark:bg-[#132952] border border-amber-200 dark:border-[#E5B84B]/40 p-4 space-y-3 text-center">
              <p className="text-xs text-amber-900 dark:text-slate-200 leading-relaxed">
                {checkout.message ||
                  'Ambiente de demonstração ativo. Entre com sua conta para ativar o teste Premium.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLoginExisting();
                }}
                className="w-full py-3 rounded-xl bg-gradient-to-b from-[#FAD04C] to-[#E2AD1E] text-[#07142B] font-extrabold text-xs hover:brightness-105 cursor-pointer"
              >
                Continuar e ativar na minha conta
              </button>
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 dark:border-white/10 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Pagamento criptografado pelo Mercado Pago
            </span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onLoginExisting();
              }}
              className="font-semibold text-[#0B1B3A] dark:text-[#F5C443] hover:underline cursor-pointer inline-flex items-center gap-1"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Já tenho conta · Entrar
            </button>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};
