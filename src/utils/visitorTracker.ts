import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import type { DeviceCategory, SiteVisitEventType } from '../types/oab';

const VISITOR_STORAGE_KEY = 'oab_visitor_id_v1';
const SESSION_STORAGE_KEY = 'oab_session_id_v1';
const ATTRIBUTION_STORAGE_KEY = 'oab_visit_attr_v1';
const GEO_STORAGE_KEY = 'oab_visit_geo_v1';
const SESSION_COUNT_KEY = 'oab_visit_evt_count_v1';
const MAX_EVENTS_PER_SESSION = 30;

interface GeoInfo {
  country: string;
  region: string;
  city: string;
}

interface AttributionInfo {
  source: string;
  referrer: string;
  utmCampaign: string;
}

const sessionDedupe = new Set<string>();
let geoPromise: Promise<GeoInfo> | null = null;

function randomToken(len = 12): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  try {
    const arr = new Uint8Array(len);
    crypto.getRandomValues(arr);
    for (let i = 0; i < len; i++) {
      out += chars[arr[i] % chars.length];
    }
    return out;
  } catch {
    for (let i = 0; i < len; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  }
}

export function getOrCreateVisitorId(): string {
  try {
    const existing = localStorage.getItem(VISITOR_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const created = `vis_${Date.now().toString(36)}_${randomToken(10)}`;
    localStorage.setItem(VISITOR_STORAGE_KEY, created);
    return created;
  } catch {
    return `vis_${Date.now().toString(36)}_${randomToken(8)}`;
  }
}

function getOrCreateSessionId(): string {
  try {
    const existing = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const created = `ses_${Date.now().toString(36)}_${randomToken(10)}`;
    sessionStorage.setItem(SESSION_STORAGE_KEY, created);
    return created;
  } catch {
    return `ses_${Date.now().toString(36)}_${randomToken(8)}`;
  }
}

export function getBrazilDateKey(date: Date = new Date()): string {
  try {
    const formatted = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
    if (/^\d{4}-\d{2}-\d{2}$/.test(formatted)) {
      return formatted;
    }
  } catch {
    // Fallback below
  }
  return date.toISOString().slice(0, 10);
}

function normalizeSourceName(raw: string): string {
  const lower = raw.trim().toLowerCase();
  if (!lower) return 'Direto';
  if (lower.includes('instagram') || lower === 'ig') return 'Instagram';
  if (lower.includes('facebook') || lower === 'fb' || lower.includes('meta')) return 'Facebook';
  if (lower.includes('whatsapp') || lower === 'wpp' || lower.includes('wa.me')) return 'WhatsApp';
  if (lower.includes('google')) return 'Google';
  if (lower.includes('youtube') || lower.includes('youtu.be')) return 'YouTube';
  if (lower.includes('tiktok')) return 'TikTok';
  if (lower.includes('linkedin')) return 'LinkedIn';
  if (lower === 't.co' || lower.includes('twitter') || lower === 'x.com') return 'X (Twitter)';
  if (lower.includes('bing')) return 'Bing';
  if (lower.includes('telegram') || lower.includes('t.me')) return 'Telegram';
  if (lower.includes('email') || lower.includes('mail')) return 'E-mail';
  return raw.trim().slice(0, 120);
}

function resolveAttribution(): AttributionInfo {
  try {
    const cached = sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached) as AttributionInfo;
      if (parsed && typeof parsed.source === 'string') {
        return parsed;
      }
    }
  } catch {
    // Ignore storage read failure
  }

  let source = 'Direto';
  let referrer = '';
  let utmCampaign = '';

  try {
    const params = new URLSearchParams(window.location.search);
    const utmSource = params.get('utm_source')?.trim() || '';
    const utmMedium = params.get('utm_medium')?.trim() || '';
    utmCampaign = (params.get('utm_campaign')?.trim() || '').slice(0, 120);

    if (utmSource) {
      source = normalizeSourceName(utmSource);
      if (utmMedium && !utmCampaign) {
        utmCampaign = utmMedium.slice(0, 120);
      }
    } else if (params.get('gclid')) {
      source = 'Google Ads';
    } else if (params.get('fbclid')) {
      source = 'Facebook / Instagram';
    } else if (params.get('ttclid')) {
      source = 'TikTok Ads';
    } else if (params.get('igsh')) {
      source = 'Instagram';
    }

    if (document.referrer) {
      try {
        const refUrl = new URL(document.referrer);
        if (refUrl.hostname && refUrl.hostname !== window.location.hostname) {
          referrer = `${refUrl.hostname}${refUrl.pathname}`.slice(0, 300);
          if (source === 'Direto') {
            source = normalizeSourceName(refUrl.hostname);
          }
        }
      } catch {
        referrer = document.referrer.slice(0, 300);
      }
    }
  } catch {
    // Ignore URL errors
  }

  const info: AttributionInfo = {
    source: (source || 'Direto').slice(0, 120),
    referrer: referrer.slice(0, 300),
    utmCampaign: utmCampaign.slice(0, 120),
  };

  try {
    sessionStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(info));
  } catch {
    // Ignore storage write failure
  }

  return info;
}

const COUNTRY_LABELS: Record<string, string> = {
  BR: 'Brasil',
  PT: 'Portugal',
  US: 'Estados Unidos',
  AR: 'Argentina',
  UY: 'Uruguai',
  PY: 'Paraguai',
  CL: 'Chile',
  ES: 'Espanha',
  GB: 'Reino Unido',
  CA: 'Canadá',
  DE: 'Alemanha',
  FR: 'França',
  IT: 'Itália',
  JP: 'Japão',
};

function inferTimezoneGeo(): GeoInfo {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const map: Record<string, GeoInfo> = {
      'America/Sao_Paulo': { country: 'Brasil', region: 'Sudeste/Sul', city: 'Fuso São Paulo' },
      'America/Fortaleza': { country: 'Brasil', region: 'Nordeste', city: 'Fuso Fortaleza' },
      'America/Recife': { country: 'Brasil', region: 'PE', city: 'Fuso Recife' },
      'America/Bahia': { country: 'Brasil', region: 'BA', city: 'Fuso Salvador' },
      'America/Maceio': { country: 'Brasil', region: 'AL', city: 'Fuso Maceió' },
      'America/Araguaina': { country: 'Brasil', region: 'TO', city: 'Fuso Araguaína' },
      'America/Belem': { country: 'Brasil', region: 'PA', city: 'Fuso Belém' },
      'America/Manaus': { country: 'Brasil', region: 'AM', city: 'Fuso Manaus' },
      'America/Cuiaba': { country: 'Brasil', region: 'MT', city: 'Fuso Cuiabá' },
      'America/Campo_Grande': { country: 'Brasil', region: 'MS', city: 'Fuso Campo Grande' },
      'America/Porto_Velho': { country: 'Brasil', region: 'RO', city: 'Fuso Porto Velho' },
      'America/Boa_Vista': { country: 'Brasil', region: 'RR', city: 'Fuso Boa Vista' },
      'America/Rio_Branco': { country: 'Brasil', region: 'AC', city: 'Fuso Rio Branco' },
      'America/Santarem': { country: 'Brasil', region: 'PA', city: 'Fuso Santarém' },
      'America/Noronha': { country: 'Brasil', region: 'PE', city: 'Fernando de Noronha' },
      'Europe/Lisbon': { country: 'Portugal', region: 'PT', city: 'Fuso Lisboa' },
    };
    if (map[tz]) return map[tz];
    if (tz.startsWith('America/')) {
      return { country: 'Américas', region: '', city: tz.replace('America/', '').replace(/_/g, ' ').slice(0, 80) };
    }
    if (tz) {
      return { country: tz.split('/')[0].slice(0, 80), region: '', city: (tz.split('/')[1] || '').replace(/_/g, ' ').slice(0, 80) };
    }
  } catch {
    // Ignore
  }
  return { country: 'Não identificado', region: '', city: '' };
}

async function resolveGeoInfo(): Promise<GeoInfo> {
  try {
    const cached = sessionStorage.getItem(GEO_STORAGE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached) as GeoInfo;
      if (parsed && typeof parsed.country === 'string') return parsed;
    }
  } catch {
    // Ignore
  }

  if (!geoPromise) {
    geoPromise = (async () => {
      const fallback = inferTimezoneGeo();
      try {
        const res = await fetch('/api/visitor-geo', { method: 'GET' });
        if (res.ok) {
          const data = (await res.json()) as Partial<GeoInfo>;
          const rawCountry = typeof data.country === 'string' ? data.country.trim() : '';
          const rawRegion = typeof data.region === 'string' ? data.region.trim() : '';
          const rawCity = typeof data.city === 'string' ? data.city.trim() : '';
          if (rawCountry || rawCity || rawRegion) {
            const resolved: GeoInfo = {
              country: (COUNTRY_LABELS[rawCountry.toUpperCase()] || rawCountry || fallback.country).slice(0, 80),
              region: rawRegion.slice(0, 80),
              city: rawCity.slice(0, 80),
            };
            try {
              sessionStorage.setItem(GEO_STORAGE_KEY, JSON.stringify(resolved));
            } catch {
              // Ignore
            }
            return resolved;
          }
        }
      } catch {
        // Fallback to timezone
      }
      try {
        sessionStorage.setItem(GEO_STORAGE_KEY, JSON.stringify(fallback));
      } catch {
        // Ignore
      }
      return fallback;
    })();
  }

  return geoPromise;
}

function detectDeviceInfo(): { device: DeviceCategory; browser: string; os: string } {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const lower = ua.toLowerCase();

  let device: DeviceCategory = 'desktop';
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    device = 'tablet';
  } else if (/mobile|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) {
    device = 'mobile';
  }

  let browser = 'Outro';
  if (lower.includes('edg/')) browser = 'Edge';
  else if (lower.includes('opr/') || lower.includes('opera')) browser = 'Opera';
  else if (lower.includes('chrome') && !lower.includes('edg/')) browser = 'Chrome';
  else if (lower.includes('safari') && !lower.includes('chrome')) browser = 'Safari';
  else if (lower.includes('firefox')) browser = 'Firefox';

  let os = 'Outro';
  if (lower.includes('android')) os = 'Android';
  else if (lower.includes('iphone') || lower.includes('ipad') || lower.includes('ipod')) os = 'iOS';
  else if (lower.includes('windows')) os = 'Windows';
  else if (lower.includes('mac os') || lower.includes('macintosh')) os = 'macOS';
  else if (lower.includes('linux')) os = 'Linux';

  return { device, browser, os };
}

function canRecordAnotherEvent(): boolean {
  try {
    const raw = Number(sessionStorage.getItem(SESSION_COUNT_KEY) || '0');
    if (Number.isFinite(raw) && raw >= MAX_EVENTS_PER_SESSION) {
      return false;
    }
    sessionStorage.setItem(SESSION_COUNT_KEY, String((Number.isFinite(raw) ? raw : 0) + 1));
    return true;
  } catch {
    return true;
  }
}

export interface TrackEventOptions {
  eventType: SiteVisitEventType;
  page: string;
  target: string;
  /** Optional dedupe key so repeated clicks on the same item in one session don't flood writes */
  dedupeKey?: string;
}

export async function trackVisitEvent(options: TrackEventOptions): Promise<void> {
  const dedupeId = options.dedupeKey || `${options.eventType}:${options.page}:${options.target}`;
  if (sessionDedupe.has(dedupeId)) {
    return;
  }
  if (!canRecordAnotherEvent()) {
    return;
  }
  sessionDedupe.add(dedupeId);

  try {
    const visitorId = getOrCreateVisitorId();
    const sessionId = getOrCreateSessionId();
    const dateKey = getBrazilDateKey();
    const attribution = resolveAttribution();
    const geo = await resolveGeoInfo();
    const { device, browser, os } = detectDeviceInfo();

    const currentUser = auth.currentUser;
    const hasValidAuth = Boolean(currentUser?.uid && currentUser?.email);

    const visitId = `ev_${Date.now().toString(36)}_${randomToken(8)}`;
    const safePage = (options.page.trim() || 'landing').slice(0, 80);
    const safeTarget = (options.target.trim() || 'Acesso').slice(0, 120);

    await setDoc(doc(db, 'siteVisits', visitId), {
      visitorId: visitorId.slice(0, 64),
      sessionId: sessionId.slice(0, 64),
      dateKey,
      eventType: options.eventType,
      page: safePage,
      target: safeTarget,
      source: (attribution.source || 'Direto').slice(0, 120),
      referrer: (attribution.referrer || '').slice(0, 300),
      utmCampaign: (attribution.utmCampaign || '').slice(0, 120),
      country: (geo.country || 'Não identificado').slice(0, 80),
      region: (geo.region || '').slice(0, 80),
      city: (geo.city || '').slice(0, 80),
      device,
      browser: browser.slice(0, 40),
      os: os.slice(0, 40),
      isAuthenticated: hasValidAuth,
      userId: hasValidAuth ? currentUser!.uid.slice(0, 128) : '',
      userName: hasValidAuth ? (currentUser!.displayName || 'Estudante').slice(0, 120) : '',
      userEmail: hasValidAuth ? (currentUser!.email || '').slice(0, 160) : '',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    // Tracking is best-effort and must never interrupt user navigation
    console.debug('Visitor tracking skipped:', err);
  }
}
