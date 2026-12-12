import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Globe,
  Link2,
  MapPin,
  Monitor,
  MousePointerClick,
  RefreshCw,
  Search,
  Smartphone,
  Tablet,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ADMIN_EMAIL } from '../../lib/firebase';
import { getBrazilDateKey } from '../../utils/visitorTracker';
import type { SiteVisitEvent, SiteVisitEventType } from '../../types/oab';

interface TrafficAnalyticsTabProps {
  visits: SiteVisitEvent[];
  onRefresh: () => Promise<void>;
  onClearOld: (daysToKeep: number) => Promise<number>;
  onNotify: (type: 'ok' | 'err', text: string) => void;
}

type PeriodDays = 1 | 7 | 14 | 30 | 90 | 0; // 0 = all

const PERIOD_OPTIONS: Array<{ value: PeriodDays; label: string }> = [
  { value: 1, label: 'Hoje' },
  { value: 7, label: '7 dias' },
  { value: 14, label: '14 dias' },
  { value: 30, label: '30 dias' },
  { value: 90, label: '90 dias' },
  { value: 0, label: 'Tudo' },
];

const EVENT_LABELS: Record<SiteVisitEventType, { label: string; color: string }> = {
  visit: { label: 'Entrada', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  click: { label: 'Clique', color: 'bg-slate-100 text-slate-700 border-slate-200' },
  login: { label: 'Login', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  signup_intent: { label: 'Cadastro Grátis', color: 'bg-amber-50 text-amber-800 border-amber-200' },
  checkout_intent: { label: 'Interesse Premium', color: 'bg-purple-50 text-purple-700 border-purple-200' },
};

function getDateKeyOffset(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return getBrazilDateKey(d);
}

function formatDateBrShort(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  return `${parts[2]}/${parts[1]}`;
}

function extractEventTimestamp(ev: SiteVisitEvent): Date | null {
  if (!ev.createdAt) return null;
  if (typeof ev.createdAt === 'object' && 'seconds' in (ev.createdAt as Record<string, unknown>)) {
    const secs = Number((ev.createdAt as { seconds: number }).seconds);
    if (Number.isFinite(secs) && secs > 0) return new Date(secs * 1000);
  }
  if (typeof ev.createdAt === 'string') {
    const d = new Date(ev.createdAt);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
}

function formatEventDateTime(ev: SiteVisitEvent): string {
  const d = extractEventTimestamp(ev);
  if (!d) return formatDateBrShort(ev.dateKey);
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return formatDateBrShort(ev.dateKey);
  }
}

function formatLocationLabel(ev: Pick<SiteVisitEvent, 'city' | 'region' | 'country'>): string {
  const parts = [ev.city, ev.region, ev.country].filter((p) => p && p.trim().length > 0);
  if (parts.length === 0) return 'Não identificado';
  return Array.from(new Set(parts)).join(' · ');
}

interface GroupedVisitor {
  visitorId: string;
  shortCode: string;
  displayName: string;
  email: string;
  isIdentified: boolean;
  isAdminVisitor: boolean;
  source: string;
  utmCampaign: string;
  referrer: string;
  location: string;
  device: SiteVisitEvent['device'];
  browser: string;
  os: string;
  sessionsCount: number;
  clicksCount: number;
  totalEvents: number;
  hasCheckoutIntent: boolean;
  hasSignupIntent: boolean;
  lastEvent: SiteVisitEvent;
  firstDateKey: string;
  lastDateKey: string;
  events: SiteVisitEvent[];
}

export const TrafficAnalyticsTab: React.FC<TrafficAnalyticsTabProps> = ({
  visits,
  onRefresh,
  onClearOld,
  onNotify,
}) => {
  const [periodDays, setPeriodDays] = useState<PeriodDays>(7);
  const [hideAdminSelf, setHideAdminSelf] = useState(false);
  const [viewMode, setViewMode] = useState<'visitors' | 'timeline'>('visitors');
  const [eventFilter, setEventFilter] = useState<'all' | SiteVisitEventType>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [expandedVisitorId, setExpandedVisitorId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmCleanup, setConfirmCleanup] = useState(false);
  const [cleaning, setCleaning] = useState(false);

  // UTM Builder helper
  const [showUtmTool, setShowUtmTool] = useState(false);
  const [utmSource, setUtmSource] = useState('instagram');
  const [utmCampaignInput, setUtmCampaignInput] = useState('campanha_oab');
  const [copiedUtm, setCopiedUtm] = useState(false);

  const generatedUtmUrl = useMemo(() => {
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://treino-da-oab.vercel.app';
    const cleanSource = utmSource.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_') || 'instagram';
    const cleanCampaign = utmCampaignInput.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    const qs = new URLSearchParams({ utm_source: cleanSource });
    if (cleanCampaign) qs.set('utm_campaign', cleanCampaign);
    return `${base}/?${qs.toString()}`;
  }, [utmCampaignInput, utmSource]);

  const handleCopyUtm = async () => {
    try {
      await navigator.clipboard.writeText(generatedUtmUrl);
      setCopiedUtm(true);
      setTimeout(() => setCopiedUtm(false), 2000);
    } catch {
      onNotify('err', 'Não foi possível copiar o link automaticamente.');
    }
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleCleanup = async () => {
    setCleaning(true);
    try {
      const removed = await onClearOld(90);
      setConfirmCleanup(false);
      onNotify(
        'ok',
        removed > 0
          ? `${removed} registro(s) com mais de 90 dias removidos com sucesso.`
          : 'Nenhum registro com mais de 90 dias para remover.',
      );
    } catch {
      onNotify('err', 'Erro ao limpar registros antigos.');
    } finally {
      setCleaning(false);
    }
  };

  // Identify visitorIds that belong to admin email so toggle hides their entire session cleanly
  const adminVisitorIds = useMemo(() => {
    const set = new Set<string>();
    visits.forEach((v) => {
      if (v.userEmail && v.userEmail.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
        set.add(v.visitorId);
      }
    });
    return set;
  }, [visits]);

  // Filter events by date period & hideAdminSelf toggle
  const periodEvents = useMemo(() => {
    const cutoffKey = periodDays === 0 ? '' : getDateKeyOffset(periodDays - 1);
    return visits.filter((ev) => {
      if (cutoffKey && ev.dateKey < cutoffKey) return false;
      if (hideAdminSelf && adminVisitorIds.has(ev.visitorId)) return false;
      return true;
    });
  }, [adminVisitorIds, hideAdminSelf, periodDays, visits]);

  // Core KPIs
  const metrics = useMemo(() => {
    const uniqueVisitors = new Set<string>();
    const uniqueSessions = new Set<string>();
    const identifiedEmails = new Set<string>();
    const identifiedVisitorIds = new Set<string>();

    let entriesCount = 0;
    let loginsCount = 0;
    let clicksCount = 0;
    let signupIntentCount = 0;
    let checkoutIntentCount = 0;

    periodEvents.forEach((ev) => {
      uniqueVisitors.add(ev.visitorId);
      uniqueSessions.add(ev.sessionId);
      if (ev.isAuthenticated && ev.userEmail) {
        identifiedEmails.add(ev.userEmail.toLowerCase());
        identifiedVisitorIds.add(ev.visitorId);
      }
      if (ev.eventType === 'visit') entriesCount += 1;
      else if (ev.eventType === 'login') loginsCount += 1;
      else if (ev.eventType === 'click') clicksCount += 1;
      else if (ev.eventType === 'signup_intent') {
        signupIntentCount += 1;
        clicksCount += 1;
      } else if (ev.eventType === 'checkout_intent') {
        checkoutIntentCount += 1;
        clicksCount += 1;
      }
    });

    const anonymousVisitors = Math.max(0, uniqueVisitors.size - identifiedVisitorIds.size);
    const avgClicks =
      uniqueVisitors.size > 0 ? (clicksCount / uniqueVisitors.size).toFixed(1).replace('.', ',') : '0,0';

    return {
      uniqueVisitors: uniqueVisitors.size,
      uniqueSessions: uniqueSessions.size,
      identifiedCount: identifiedEmails.size,
      anonymousVisitors,
      entriesCount,
      loginsCount,
      clicksCount,
      signupIntentCount,
      checkoutIntentCount,
      totalIntent: signupIntentCount + checkoutIntentCount,
      avgClicks,
    };
  }, [periodEvents]);

  // Daily chart series ("em prazo de dias")
  const dailyChartData = useMemo(() => {
    const dayMap = new Map<
      string,
      { visitors: Set<string>; sessions: Set<string>; clicks: number }
    >();

    const span = periodDays === 0 ? 14 : Math.min(periodDays, 30);
    if (periodDays > 0) {
      for (let i = span - 1; i >= 0; i--) {
        const key = getDateKeyOffset(i);
        dayMap.set(key, { visitors: new Set(), sessions: new Set(), clicks: 0 });
      }
    }

    periodEvents.forEach((ev) => {
      if (!dayMap.has(ev.dateKey)) {
        dayMap.set(ev.dateKey, { visitors: new Set(), sessions: new Set(), clicks: 0 });
      }
      const bucket = dayMap.get(ev.dateKey)!;
      bucket.visitors.add(ev.visitorId);
      bucket.sessions.add(ev.sessionId);
      if (ev.eventType === 'click' || ev.eventType === 'signup_intent' || ev.eventType === 'checkout_intent') {
        bucket.clicks += 1;
      }
    });

    return Array.from(dayMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-30)
      .map(([dateKey, bucket]) => ({
        dateKey,
        day: formatDateBrShort(dateKey),
        unicos: bucket.visitors.size,
        sessoes: bucket.sessions.size,
        cliques: bucket.clicks,
      }));
  }, [periodDays, periodEvents]);

  // Breakdown: Sources / Origins
  const topSources = useMemo(() => {
    const map = new Map<string, Set<string>>();
    periodEvents.forEach((ev) => {
      const label = ev.utmCampaign ? `${ev.source} (${ev.utmCampaign})` : ev.source || 'Direto';
      if (!map.has(label)) map.set(label, new Set());
      map.get(label)!.add(ev.visitorId);
    });
    const total = Math.max(1, metrics.uniqueVisitors);
    return Array.from(map.entries())
      .map(([label, set]) => ({
        label,
        count: set.size,
        pct: Math.round((set.size / total) * 100),
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [metrics.uniqueVisitors, periodEvents]);

  // Breakdown: Locations
  const topLocations = useMemo(() => {
    const map = new Map<string, Set<string>>();
    periodEvents.forEach((ev) => {
      const label = formatLocationLabel(ev);
      if (!map.has(label)) map.set(label, new Set());
      map.get(label)!.add(ev.visitorId);
    });
    const total = Math.max(1, metrics.uniqueVisitors);
    return Array.from(map.entries())
      .map(([label, set]) => ({
        label,
        count: set.size,
        pct: Math.round((set.size / total) * 100),
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [metrics.uniqueVisitors, periodEvents]);

  // Breakdown: Top Clicked Targets & Devices
  const topTargets = useMemo(() => {
    const map = new Map<string, number>();
    periodEvents.forEach((ev) => {
      if (ev.eventType === 'visit') return;
      const key = ev.target || ev.page;
      map.set(key, (map.get(key) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 7);
  }, [periodEvents]);

  const deviceSplit = useMemo(() => {
    const byDevice: Record<'mobile' | 'tablet' | 'desktop', Set<string>> = {
      mobile: new Set(),
      tablet: new Set(),
      desktop: new Set(),
    };
    periodEvents.forEach((ev) => {
      if (byDevice[ev.device]) byDevice[ev.device].add(ev.visitorId);
    });
    const total = Math.max(1, metrics.uniqueVisitors);
    return {
      mobile: { count: byDevice.mobile.size, pct: Math.round((byDevice.mobile.size / total) * 100) },
      desktop: { count: byDevice.desktop.size, pct: Math.round((byDevice.desktop.size / total) * 100) },
      tablet: { count: byDevice.tablet.size, pct: Math.round((byDevice.tablet.size / total) * 100) },
    };
  }, [metrics.uniqueVisitors, periodEvents]);

  // Grouped unique visitors for the "Quem entrou" table
  const groupedVisitors = useMemo<GroupedVisitor[]>(() => {
    const byId = new Map<string, SiteVisitEvent[]>();
    periodEvents.forEach((ev) => {
      const list = byId.get(ev.visitorId) || [];
      list.push(ev);
      byId.set(ev.visitorId, list);
    });

    const list: GroupedVisitor[] = [];
    byId.forEach((events, visitorId) => {
      // events are already sorted newest first
      const newest = events[0];
      const oldest = events[events.length - 1];
      const authEvent = events.find((e) => e.isAuthenticated && e.userEmail);
      const sessions = new Set(events.map((e) => e.sessionId));
      const clicksCount = events.filter(
        (e) => e.eventType === 'click' || e.eventType === 'signup_intent' || e.eventType === 'checkout_intent',
      ).length;

      const cleanShort = visitorId.replace(/^vis_/, '').slice(-6).toUpperCase();
      const email = authEvent?.userEmail || '';
      const displayName = authEvent?.userName || `Visitante #${cleanShort}`;
      const isAdminVisitor = Boolean(email && email.toLowerCase() === ADMIN_EMAIL.toLowerCase());

      // Prefer non-Direto source if visitor came from a campaign earlier in the period
      const attributedEv = events.find((e) => e.source && e.source !== 'Direto') || oldest;

      list.push({
        visitorId,
        shortCode: cleanShort,
        displayName,
        email,
        isIdentified: Boolean(email),
        isAdminVisitor,
        source: attributedEv.source || 'Direto',
        utmCampaign: attributedEv.utmCampaign || '',
        referrer: attributedEv.referrer || '',
        location: formatLocationLabel(newest),
        device: newest.device,
        browser: newest.browser,
        os: newest.os,
        sessionsCount: sessions.size,
        clicksCount,
        totalEvents: events.length,
        hasCheckoutIntent: events.some((e) => e.eventType === 'checkout_intent'),
        hasSignupIntent: events.some((e) => e.eventType === 'signup_intent'),
        lastEvent: newest,
        firstDateKey: oldest.dateKey,
        lastDateKey: newest.dateKey,
        events,
      });
    });

    const q = searchTerm.trim().toLowerCase();
    return list.filter((v) => {
      if (eventFilter !== 'all' && !v.events.some((e) => e.eventType === eventFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        v.displayName.toLowerCase().includes(q) ||
        v.email.toLowerCase().includes(q) ||
        v.location.toLowerCase().includes(q) ||
        v.source.toLowerCase().includes(q) ||
        v.utmCampaign.toLowerCase().includes(q) ||
        v.events.some((e) => e.target.toLowerCase().includes(q))
      );
    });
  }, [eventFilter, periodEvents, searchTerm]);

  // Filtered raw timeline events
  const filteredTimeline = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return periodEvents
      .filter((ev) => {
        if (eventFilter !== 'all' && ev.eventType !== eventFilter) return false;
        if (!q) return true;
        return (
          ev.userName.toLowerCase().includes(q) ||
          ev.userEmail.toLowerCase().includes(q) ||
          ev.visitorId.toLowerCase().includes(q) ||
          ev.source.toLowerCase().includes(q) ||
          ev.target.toLowerCase().includes(q) ||
          formatLocationLabel(ev).toLowerCase().includes(q)
        );
      })
      .slice(0, 150);
  }, [eventFilter, periodEvents, searchTerm]);

  return (
    <div className="space-y-6">
      {/* Top Controls: Period Selector + Admin Self Filter + UTM Helper + Refresh */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#0B1B3A] flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#B45309]" />
              Rastreador de Visitantes Únicos & Cliques
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Acompanhe quem acessa, de onde vêm (origem/localização) e em quais botões ou abas estão clicando por período.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Period pills */}
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-1">
              {PERIOD_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPeriodDays(opt.value)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    periodDays === opt.value
                      ? 'bg-[#0B1B3A] text-white'
                      : 'text-slate-600 hover:text-[#0B1B3A]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowUtmTool((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                showUtmTool
                  ? 'border-[#0B1B3A] bg-[#0B1B3A] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              Gerar Link Rastreável
            </button>

            <button
              type="button"
              disabled={refreshing}
              onClick={() => void handleManualRefresh()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] transition-colors cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
          </div>
        </div>

        {/* Second control line: hide admin + cleanup */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 text-xs">
          <label className="inline-flex items-center gap-2 text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={hideAdminSelf}
              onChange={(e) => setHideAdminSelf(e.target.checked)}
              className="rounded border-slate-300 text-[#0B1B3A] focus:ring-[#0B1B3A]"
            />
            <span>Ocultar meus próprios acessos ({ADMIN_EMAIL})</span>
          </label>

          <div className="flex items-center gap-2">
            {!confirmCleanup ? (
              <button
                type="button"
                onClick={() => setConfirmCleanup(true)}
                className="inline-flex items-center gap-1 text-slate-500 hover:text-red-700 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Limpar registros &gt; 90 dias
              </button>
            ) : (
              <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1">
                <span className="text-red-800 font-medium">Apagar registros anteriores a 90 dias?</span>
                <button
                  type="button"
                  disabled={cleaning}
                  onClick={() => void handleCleanup()}
                  className="px-2 py-0.5 rounded bg-red-700 text-white font-semibold hover:bg-red-800 cursor-pointer disabled:opacity-50"
                >
                  {cleaning ? 'Limpando...' : 'Confirmar'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmCleanup(false)}
                  className="text-slate-600 hover:underline cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Optional UTM Campaign Link Generator */}
        {showUtmTool && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
            <div>
              <p className="text-xs font-bold text-[#0B1B3A]">Gerador de Link Rastreável para Divulgação</p>
              <p className="text-[11px] text-slate-500">
                Use estes links na bio do Instagram, grupos de WhatsApp ou anúncios para saber exatamente de qual canal cada visitante veio.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Canal de origem</label>
                <select
                  value={utmSource}
                  onChange={(e) => setUtmSource(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#0B1B3A]"
                >
                  <option value="instagram">Instagram</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="facebook">Facebook</option>
                  <option value="google">Google</option>
                  <option value="youtube">YouTube</option>
                  <option value="tiktok">TikTok</option>
                  <option value="email">E-mail</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Nome da campanha / local do link</label>
                <input
                  type="text"
                  value={utmCampaignInput}
                  onChange={(e) => setUtmCampaignInput(e.target.value)}
                  placeholder="Ex.: bio_instagram, grupo_oab47, reels_etica"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#0B1B3A]"
                />
              </div>
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <input
                type="text"
                readOnly
                value={generatedUtmUrl}
                className="flex-1 px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 bg-white text-slate-700"
              />
              <button
                type="button"
                onClick={() => void handleCopyUtm()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#EAB308] hover:bg-[#FACC15] text-[#0B1B3A] text-xs font-bold cursor-pointer shrink-0"
              >
                {copiedUtm ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedUtm ? 'Link copiado!' : 'Copiar link'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 4 Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Visitantes Únicos</p>
            <Users className="w-4 h-4 text-[#0B1B3A]" />
          </div>
          <p className="text-2xl font-bold text-[#0B1B3A] mt-1 tabular-nums">{metrics.uniqueVisitors}</p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {metrics.identifiedCount} identificados · {metrics.anonymousVisitors} anônimos
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Entradas / Sessões</p>
            <UserCheck className="w-4 h-4 text-emerald-700" />
          </div>
          <p className="text-2xl font-bold text-[#0B1B3A] mt-1 tabular-nums">{metrics.uniqueSessions}</p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {metrics.entriesCount} na landing · {metrics.loginsCount} logins
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Cliques & Ações</p>
            <MousePointerClick className="w-4 h-4 text-[#B45309]" />
          </div>
          <p className="text-2xl font-bold text-[#0B1B3A] mt-1 tabular-nums">{metrics.clicksCount}</p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Média de {metrics.avgClicks} cliques por visitante
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500">Cliques de Conversão</p>
            <Globe className="w-4 h-4 text-purple-700" />
          </div>
          <p className="text-2xl font-bold text-[#0B1B3A] mt-1 tabular-nums">{metrics.totalIntent}</p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {metrics.signupIntentCount} conta grátis · {metrics.checkoutIntentCount} Premium
          </p>
        </div>
      </div>

      {/* Daily Evolution Chart */}
      <div className="bg-white rounded-xl border border-slate-200 p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[#0B1B3A]">Evolução Diária — Visitantes Únicos e Cliques</h3>
            <p className="text-xs text-slate-500">
              Volume diário de visitantes únicos, sessões e cliques registrados no fuso de Brasília
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {periodEvents.length} evento(s) no período
          </span>
        </div>

        <div className="h-72 mt-4">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dailyChartData} margin={{ top: 10, right: 16, left: -12, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#475569' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="unicos" name="Visitantes Únicos" fill="#0B1B3A" radius={[5, 5, 0, 0]} />
              <Bar dataKey="sessoes" name="Sessões" fill="#3B82F6" radius={[5, 5, 0, 0]} />
              <Bar dataKey="cliques" name="Cliques" fill="#EAB308" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* 3 Breakdown Panels: Origins, Locations, Top Clicks & Devices */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Origins / Sources */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0B1B3A]">De onde vêm (Origens)</h3>
            <Globe className="w-4 h-4 text-slate-400" />
          </div>
          {topSources.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">Sem dados de origem neste período.</p>
          ) : (
            <div className="space-y-2.5">
              {topSources.map((src) => (
                <div key={src.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-slate-700 truncate">{src.label}</span>
                    <span className="font-mono font-semibold text-[#0B1B3A] tabular-nums shrink-0">
                      {src.count} ({src.pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0B1B3A]"
                      style={{ width: `${Math.max(6, Math.min(100, src.pct))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Locations */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#0B1B3A]">Localização (Cidade / Região)</h3>
            <MapPin className="w-4 h-4 text-slate-400" />
          </div>
          {topLocations.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">Sem dados de localização neste período.</p>
          ) : (
            <div className="space-y-2.5">
              {topLocations.map((loc) => (
                <div key={loc.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-slate-700 truncate">{loc.label}</span>
                    <span className="font-mono font-semibold text-[#0B1B3A] tabular-nums shrink-0">
                      {loc.count} ({loc.pct}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-600"
                      style={{ width: `${Math.max(6, Math.min(100, loc.pct))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top Clicked Buttons + Devices */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#0B1B3A]">Mais clicados</h3>
              <MousePointerClick className="w-4 h-4 text-slate-400" />
            </div>
            {topTargets.length === 0 ? (
              <p className="text-xs text-slate-500 py-2 text-center">Nenhum clique registrado neste período.</p>
            ) : (
              <div className="space-y-1.5">
                {topTargets.map((item) => (
                  <div key={item.label} className="flex items-center justify-between text-xs gap-2 py-1 border-b border-slate-100 last:border-0">
                    <span className="text-slate-700 truncate">{item.label}</span>
                    <span className="font-mono font-bold text-[#0B1B3A] tabular-nums shrink-0">
                      {item.count}x
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-2">
            <p className="text-xs font-semibold text-slate-500">Dispositivos (visitantes únicos)</p>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                <Smartphone className="w-3.5 h-3.5 text-[#0B1B3A] mx-auto" />
                <p className="text-xs font-bold text-[#0B1B3A] mt-1 tabular-nums">{deviceSplit.mobile.pct}%</p>
                <p className="text-[10px] text-slate-500">Celular ({deviceSplit.mobile.count})</p>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                <Monitor className="w-3.5 h-3.5 text-[#0B1B3A] mx-auto" />
                <p className="text-xs font-bold text-[#0B1B3A] mt-1 tabular-nums">{deviceSplit.desktop.pct}%</p>
                <p className="text-[10px] text-slate-500">PC ({deviceSplit.desktop.count})</p>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                <Tablet className="w-3.5 h-3.5 text-[#0B1B3A] mx-auto" />
                <p className="text-xs font-bold text-[#0B1B3A] mt-1 tabular-nums">{deviceSplit.tablet.pct}%</p>
                <p className="text-[10px] text-slate-500">Tablet ({deviceSplit.tablet.count})</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Detailed Visitor Table & Live Timeline */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode('visitors')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                viewMode === 'visitors'
                  ? 'bg-[#0B1B3A] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Visitantes Únicos ({groupedVisitors.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('timeline')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                viewMode === 'timeline'
                  ? 'bg-[#0B1B3A] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Linha do Tempo de Cliques ({filteredTimeline.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value as 'all' | SiteVisitEventType)}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-[#0B1B3A]"
            >
              <option value="all">Todos os eventos</option>
              <option value="visit">Apenas entradas</option>
              <option value="login">Apenas logins</option>
              <option value="signup_intent">Cliques em Cadastro Grátis</option>
              <option value="checkout_intent">Cliques em Assinar Premium</option>
              <option value="click">Navegação / outros cliques</option>
            </select>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar nome, e-mail, cidade, origem..."
                className="w-full pl-8 pr-3 py-2 text-xs rounded-lg border border-slate-200 focus:outline-none focus:border-[#0B1B3A]"
              />
            </div>
          </div>
        </div>

        {viewMode === 'visitors' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-4 font-semibold">Quem (Visitante / Usuário)</th>
                  <th className="py-2.5 px-3 font-semibold">De onde (Origem & Local)</th>
                  <th className="py-2.5 px-3 font-semibold">Dispositivo</th>
                  <th className="py-2.5 px-3 font-semibold">Atividade</th>
                  <th className="py-2.5 pl-3 font-semibold text-right">Último acesso</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {groupedVisitors.slice(0, 100).map((visitor) => {
                  const isExpanded = expandedVisitorId === visitor.visitorId;
                  return (
                    <React.Fragment key={visitor.visitorId}>
                      <tr
                        onClick={() =>
                          setExpandedVisitorId(isExpanded ? null : visitor.visitorId)
                        }
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-2">
                            {isExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-semibold text-[#0B1B3A] truncate">
                                  {visitor.displayName}
                                </span>
                                {visitor.isAdminVisitor && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                    Admin
                                  </span>
                                )}
                                {visitor.hasCheckoutIntent && (
                                  <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 text-[10px] font-bold">
                                    Premium
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-500 truncate">
                                {visitor.email || `Anônimo · ID ${visitor.shortCode}`}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-semibold text-slate-700">
                            {visitor.source}
                            {visitor.utmCampaign ? ` · ${visitor.utmCampaign}` : ''}
                          </p>
                          <p className="text-[11px] text-slate-500">{visitor.location}</p>
                        </td>
                        <td className="py-3 px-3 text-slate-600">
                          <p className="capitalize font-medium">
                            {visitor.device === 'mobile'
                              ? 'Celular'
                              : visitor.device === 'tablet'
                              ? 'Tablet'
                              : 'Computador'}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {visitor.os} · {visitor.browser}
                          </p>
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-semibold text-[#0B1B3A] tabular-nums">
                            {visitor.sessionsCount} acesso(s) · {visitor.clicksCount} clique(s)
                          </p>
                          <p className="text-[11px] text-slate-500 truncate max-w-[220px]">
                            Último: {visitor.lastEvent.target}
                          </p>
                        </td>
                        <td className="py-3 pl-3 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                          {formatEventDateTime(visitor.lastEvent)}
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr className="bg-slate-50/80">
                          <td colSpan={5} className="px-4 py-3">
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                                <span>
                                  Histórico de navegação deste visitante ({visitor.events.length} registro(s))
                                  {visitor.referrer ? ` · Referrer: ${visitor.referrer}` : ''}
                                </span>
                                <span className="font-mono">ID: {visitor.visitorId}</span>
                              </div>
                              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                                {visitor.events.map((ev) => {
                                  const meta = EVENT_LABELS[ev.eventType] || EVENT_LABELS.click;
                                  return (
                                    <div
                                      key={ev.id}
                                      className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-lg border border-slate-200 px-3 py-2 text-xs"
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${meta.color}`}>
                                          {meta.label}
                                        </span>
                                        <span className="font-medium text-[#0B1B3A] truncate">{ev.target}</span>
                                        <span className="text-[11px] text-slate-400">({ev.page})</span>
                                      </div>
                                      <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                                        {formatEventDateTime(ev)}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
                {groupedVisitors.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                      Nenhum visitante registrado neste período ainda. Assim que alguém abrir o site ou clicar nos botões, aparecerá aqui automaticamente.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2.5 pr-4 font-semibold">Data / Hora</th>
                  <th className="py-2.5 px-3 font-semibold">Tipo</th>
                  <th className="py-2.5 px-3 font-semibold">Ação / Clique</th>
                  <th className="py-2.5 px-3 font-semibold">Quem</th>
                  <th className="py-2.5 pl-3 font-semibold">Origem & Local</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTimeline.map((ev) => {
                  const meta = EVENT_LABELS[ev.eventType] || EVENT_LABELS.click;
                  const shortId = ev.visitorId.replace(/^vis_/, '').slice(-6).toUpperCase();
                  return (
                    <tr key={ev.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-4 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                        {formatEventDateTime(ev)}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${meta.color}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-medium text-[#0B1B3A]">{ev.target}</p>
                        <p className="text-[11px] text-slate-400">Página: {ev.page}</p>
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-medium text-slate-700">
                          {ev.userName || `Visitante #${shortId}`}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {ev.userEmail || 'Anônimo'}
                        </p>
                      </td>
                      <td className="py-2.5 pl-3">
                        <p className="font-medium text-slate-700">
                          {ev.source}
                          {ev.utmCampaign ? ` (${ev.utmCampaign})` : ''}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatLocationLabel(ev)} · {ev.os}
                        </p>
                      </td>
                    </tr>
                  );
                })}
                {filteredTimeline.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-sm text-slate-500">
                      Nenhum evento encontrado com os filtros selecionados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
