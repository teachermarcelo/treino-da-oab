interface ApiReq {
  method?: string;
  headers?: Record<string, string | string[] | undefined>;
}

interface ApiRes {
  status: (code: number) => ApiRes;
  setHeader?: (name: string, value: string) => void;
  json: (body: unknown) => void;
}

function readHeader(
  headers: Record<string, string | string[] | undefined> | undefined,
  keys: string[],
): string {
  if (!headers) return '';
  for (const key of keys) {
    const val = headers[key] ?? headers[key.toLowerCase()];
    const str = Array.isArray(val) ? val[0] : val;
    if (typeof str === 'string' && str.trim()) {
      try {
        return decodeURIComponent(str.trim()).slice(0, 80);
      } catch {
        return str.trim().slice(0, 80);
      }
    }
  }
  return '';
}

export default function handler(req: ApiReq, res: ApiRes) {
  if (req.method && req.method !== 'GET') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const country = readHeader(req.headers, [
    'x-vercel-ip-country',
    'cf-ipcountry',
    'x-appengine-country',
  ]);
  const region = readHeader(req.headers, [
    'x-vercel-ip-country-region',
    'x-appengine-region',
  ]);
  const city = readHeader(req.headers, [
    'x-vercel-ip-city',
    'x-appengine-city',
  ]);

  if (typeof res.setHeader === 'function') {
    res.setHeader('Cache-Control', 'private, max-age=3600');
  }

  res.status(200).json({
    country,
    region,
    city,
  });
}
