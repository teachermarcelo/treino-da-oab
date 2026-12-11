import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  LogOut,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { useOabData } from '../../context/OabDataContext';
import { PWAInstallButton } from '../PWAInstallButton';

export const SubscriptionView: React.FC = () => {
  const {
    profile,
    isPremiumActive,
    isAdmin,
    activatePremiumSubscription,
    cancelPremiumSubscription,
  } = useOabData();

  const [mpStatus, setMpStatus] = useState<{ mode: 'live' | 'sandbox'; configured: boolean } | null>(null);
  const [checkoutData, setCheckoutData] = useState<{
    mode: 'live' | 'sandbox';
    preferenceId: string;
    initPoint?: string;
    message?: string;
  } | null>(null);
  const [livePaymentId, setLivePaymentId] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  useEffect(() => {
    authFetch('/api/mercadopago/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setMpStatus({ mode: d.mode, configured: d.configured });
      })
      .catch(() => {});

    // Auto-verify payment returned by Mercado Pago back_urls
    const params = new URLSearchParams(window.location.search);
    const returnedPaymentId = params.get('payment_id') || params.get('collection_id');
    const mpStatusParam = params.get('mp_status') || params.get('status') || params.get('collection_status');
    if (returnedPaymentId && mpStatusParam === 'approved' && !isPremiumActive) {
      setLivePaymentId(returnedPaymentId);
      void activatePremiumSubscription(returnedPaymentId, 'live').then((res) => {
        if (res.ok) {
          setNotice({
            type: 'ok',
            text: 'Pagamento aprovado pelo Mercado Pago! Seu Plano Premium já está ativo por 30 dias.',
          });
          window.history.replaceState({}, '', window.location.pathname);
        } else if (res.error) {
          setNotice({ type: 'err', text: res.error });
        }
      });
    }
  }, [activatePremiumSubscription, isPremiumActive]);

  const handleCreateCheckout = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await authFetch('/api/mercadopago/create-preference', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setNotice({ type: 'err', text: data.error || 'Erro ao iniciar checkout Mercado Pago.' });
        return;
      }
      setCheckoutData(data);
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
      setNotice({ type: 'err', text: 'Falha de comunicação ao iniciar o pagamento.' });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPayment = async (paymentId: string, mode: 'live' | 'sandbox') => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await activatePremiumSubscription(paymentId, mode);
      if (res.ok) {
        setCheckoutData(null);
        setLivePaymentId('');
        setNotice({
          type: 'ok',
          text: 'Assinatura Premium ativada com sucesso! Todos os recursos completos foram liberados por 30 dias.',
        });
      } else {
        setNotice({ type: 'err', text: res.error || 'Não foi possível confirmar o pagamento.' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    try {
      await cancelPremiumSubscription();
      setConfirmCancel(false);
      setNotice({
        type: 'ok',
        text: 'Renovação automática cancelada. Seu acesso Premium continua liberado até o final do período já pago.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B1B3A]">
          Minha Assinatura & Mercado Pago
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Gerencie seu plano, renovação, pagamento recorrente via Mercado Pago e histórico de acesso.
        </p>
      </div>

      {notice && (
        <div
          className={`rounded-xl px-5 py-3.5 text-sm border ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Current Plan Status */}
      <div className="bg-[#0B1B3A] text-white rounded-xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#EAB308]">STATUS DA ASSINATURA</p>
          <h2 className="font-editorial text-2xl font-semibold">
            {isAdmin
              ? 'Acesso Administrativo Master (Ilimitado)'
              : isPremiumActive
              ? 'Plano Premium — R$ 9,90/mês'
              : 'Plano Gratuito — R$ 0,00'}
          </h2>
          <p className="text-xs text-slate-300">
            {isAdmin
              ? 'Conta administradora com controle total da plataforma.'
              : isPremiumActive
              ? `Status: ${
                  profile?.subscriptionStatus === 'canceled'
                    ? 'Cancelamento agendado (acesso preservado até o vencimento)'
                    : 'Ativa'
                }${profile?.subscriptionEndsAt ? ` · Válida até ${profile.subscriptionEndsAt.slice(0, 10)}` : ''}`
              : 'Faça o upgrade pelo Mercado Pago para liberar banco completo, simulados personalizados, provas comentadas e plano inteligente.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {!isPremiumActive && !isAdmin && (
            <button
              type="button"
              disabled={busy}
              onClick={handleCreateCheckout}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#EAB308] text-[#0B1B3A] text-xs font-semibold hover:bg-[#FACC15] transition-colors cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              {busy ? 'Conectando Mercado Pago...' : 'Assinar Premium com Mercado Pago (R$ 9,90)'}
            </button>
          )}
          {isPremiumActive && !isAdmin && profile?.subscriptionStatus === 'active' && (
            <button
              type="button"
              onClick={() => setConfirmCancel(true)}
              className="px-4 py-2.5 rounded-lg border border-white/25 text-xs font-semibold text-white hover:bg-white/10 cursor-pointer"
            >
              Cancelar renovação
            </button>
          )}
        </div>
      </div>

      {/* Cancel confirmation inline */}
      {confirmCancel && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-amber-950">Confirmar cancelamento da renovação?</p>
            <p className="text-xs text-amber-900">
              Você manterá acesso completo aos recursos Premium até o término do período já contratado, sem novas cobranças.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setConfirmCancel(false)}
              className="px-3.5 py-2 rounded-lg border border-amber-400 text-xs font-semibold text-amber-950 cursor-pointer"
            >
              Manter Premium
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleCancel}
              className="px-3.5 py-2 rounded-lg bg-red-700 text-white text-xs font-semibold hover:bg-red-800 cursor-pointer"
            >
              Confirmar cancelamento
            </button>
          </div>
        </div>
      )}

      {/* Mercado Pago Checkout Panel */}
      {checkoutData && (
        <div className="bg-white border-2 border-[#0B1B3A] rounded-xl p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-[#009EE3]">CHECKOUT MERCADO PAGO · PIX / CARTÃO</p>
              <h3 className="font-editorial text-xl font-semibold text-[#0B1B3A]">
                TREINO DA OAB — Plano Premium Mensal (R$ 9,90)
              </h3>
              <p className="text-xs font-mono text-slate-500">Sessão: {checkoutData.preferenceId}</p>
            </div>
            <span className="font-mono text-xl font-semibold text-[#0B1B3A] tabular-nums">R$ 9,90</span>
          </div>

          {checkoutData.mode === 'live' && checkoutData.initPoint ? (
            <div className="space-y-4">
              <p className="text-sm text-slate-700">
                Clique abaixo para concluir o pagamento diretamente no ambiente seguro do Mercado Pago (Checkout Pro). Após o pagamento aprovado, informe o número do comprovante ou aguarde o webhook automático:
              </p>
              <div className="flex flex-wrap gap-3">
                <a
                  href={checkoutData.initPoint}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#009EE3] text-white text-xs font-semibold hover:bg-[#0089C7]"
                >
                  Pagar no Mercado Pago
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
              <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={livePaymentId}
                  onChange={(e) => setLivePaymentId(e.target.value)}
                  placeholder="Número do pagamento aprovado (ex: 1234567890)"
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
                <button
                  type="button"
                  disabled={busy || !livePaymentId.trim()}
                  onClick={() => handleConfirmPayment(livePaymentId.trim(), 'live')}
                  className="px-4 py-2 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
                >
                  Validar pagamento
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-4 text-xs text-slate-700 space-y-1.5">
                <p className="font-semibold text-[#0B1B3A]">Modo Demonstração Mercado Pago (Sandbox)</p>
                <p>
                  {checkoutData.message ||
                    'Configure MERCADOPAGO_ACCESS_TOKEN nos Segredos do servidor para cobrar via Checkout Pro em produção. Enquanto isso, você pode testar a ativação completa de 30 dias com validação no servidor.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleConfirmPayment(checkoutData.preferenceId, 'sandbox')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#009EE3] text-white text-xs font-semibold hover:bg-[#0089C7] cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {busy ? 'Validando no servidor...' : 'Confirmar pagamento demonstrativo (R$ 9,90)'}
                </button>
                <button
                  type="button"
                  onClick={() => setCheckoutData(null)}
                  className="px-4 py-2.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Benefits Summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-base font-semibold text-[#0B1B3A]">Recursos incluídos no Plano Premium</h3>
          <span className="text-xs text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            Gateway: Mercado Pago {mpStatus?.configured ? '(Produção)' : '(Sandbox pronto p/ produção)'}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-slate-700">
          {[
            'Banco completo de questões comentadas + análise dos distratores',
            'Simulados completos (80q / 5h) e personalizados por filtro',
            'Provas anteriores comentadas com fundamentação atualizada',
            'Plano de estudos inteligente de 45, 90 e 120 dias',
            'Caderno de erros com revisão espaçada (1, 7, 15 e 30 dias)',
            '50 consultas diárias ao Professor OAB com IA',
          ].map((b) => (
            <div key={b} className="flex items-start gap-2">
              <Check className="w-4 h-4 text-[#B8860B] shrink-0 mt-0.5" />
              <span>{b}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const ProfileView: React.FC = () => {
  const { profile, updateProfileSettings, logout, isPremiumActive } = useOabData();
  const [name, setName] = useState(profile?.displayName || '');
  const [dailyGoal, setDailyGoal] = useState(profile?.dailyGoal || 20);
  const [examDate, setExamDate] = useState(profile?.examTargetDate || '2027-03-14');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      await updateProfileSettings({ displayName: name, dailyGoal, examTargetDate: examDate });
      setSavedMsg('Configurações salvas com sucesso no seu perfil.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B1B3A]">Meu Perfil</h1>
        <p className="text-sm text-slate-600 mt-1">
          Personalize seu nome de exibição, meta diária de questões e data-alvo da prova.
        </p>
      </div>

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-4 pb-4 border-b border-slate-100">
          {profile?.photoURL ? (
            <img
              src={profile.photoURL}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-full object-cover border border-slate-300"
            />
          ) : (
            <div className="w-12 h-12 rounded-full bg-[#0B1B3A] text-[#EAB308] flex items-center justify-center">
              <UserIcon className="w-5 h-5" />
            </div>
          )}
          <div>
            <p className="text-sm font-semibold text-[#0B1B3A]">{profile?.email}</p>
            <p className="text-xs text-slate-500">
              Plano atual: {isPremiumActive ? 'Premium' : 'Gratuito'}
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Nome completo</label>
            <input
              type="text"
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1B3A]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Meta diária de questões
              </label>
              <input
                type="number"
                min={5}
                max={200}
                value={dailyGoal}
                onChange={(e) => setDailyGoal(Number(e.target.value))}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Data-alvo da 1ª Fase OAB
              </label>
              <input
                type="date"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>
        </div>

        {savedMsg && (
          <p className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5">
            {savedMsg}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] cursor-pointer"
          >
            {saving ? 'Salvando...' : 'Salvar alterações'}
          </button>

          <div className="flex items-center gap-3">
            <PWAInstallButton variant="navy" />
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sair da conta
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
