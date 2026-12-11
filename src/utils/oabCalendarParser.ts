import type { OabCalendarEdition } from '../types/oab';

/**
 * Formats an ISO date string (YYYY-MM-DD) to Brazilian format (DD/MM/YYYY).
 * Non-ISO strings are returned untouched so ranges like "2027-04-03 a 2027-04-06" remain readable.
 */
export function formatBrDate(iso?: string): string {
  if (!iso) return '';
  const trimmed = iso.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return trimmed;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function toIsoDate(day: string, month: string, year: string): string {
  const dd = day.padStart(2, '0');
  const mm = month.padStart(2, '0');
  const yyyy = year.length === 2 ? `20${year}` : year;
  return `${yyyy}-${mm}-${dd}`;
}

function parseSingleDate(text: string): string | undefined {
  const br = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text);
  if (br) return toIsoDate(br[1], br[2], br[3]);
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  return undefined;
}

function parseDateRange(text: string): { start?: string; end?: string } {
  // Pattern 1: "28/09/2026 a 05/10/2026"
  const fullRange = /(\d{1,2})\/(\d{1,2})\/(\d{4})\s*(?:a|até|-|–|—)\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(text);
  if (fullRange) {
    return {
      start: toIsoDate(fullRange[1], fullRange[2], fullRange[3]),
      end: toIsoDate(fullRange[4], fullRange[5], fullRange[6]),
    };
  }
  // Pattern 2: "28/09 a 05/10/2026" (year only on end date)
  const shortMonthRange = /(\d{1,2})\/(\d{1,2})\s*(?:a|até|-|–|—)\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(text);
  if (shortMonthRange) {
    const startMonth = Number(shortMonthRange[2]);
    const endMonth = Number(shortMonthRange[4]);
    const endYear = Number(shortMonthRange[5]);
    const startYear = startMonth > endMonth ? endYear - 1 : endYear;
    return {
      start: toIsoDate(shortMonthRange[1], shortMonthRange[2], String(startYear)),
      end: toIsoDate(shortMonthRange[3], shortMonthRange[4], String(endYear)),
    };
  }
  // Pattern 3: "23 a 30/11/2026" (month + year on end date)
  const sameMonthRange = /(\d{1,2})\s*(?:a|até|-|–|—)\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(text);
  if (sameMonthRange) {
    return {
      start: toIsoDate(sameMonthRange[1], sameMonthRange[3], sameMonthRange[4]),
      end: toIsoDate(sameMonthRange[2], sameMonthRange[3], sameMonthRange[4]),
    };
  }
  const single = parseSingleDate(text);
  return single ? { start: single, end: single } : {};
}

/**
 * Parses free-form Portuguese OAB exam calendar text (such as official CFOAB/FGV announcements)
 * into structured OabCalendarEdition records ready for preview & Firestore publication.
 */
export function parseOabCalendarText(rawText: string): Array<Omit<OabCalendarEdition, 'updatedAt'>> {
  const text = rawText.replace(/\r\n/g, '\n').trim();
  if (!text) return [];

  // Extract a global official source URL if present
  const urlMatch = /(https?:\/\/[^\s)]+)/i.exec(text);
  let defaultSourceUrl = 'https://www.oab.org.br';
  if (urlMatch && urlMatch[1].startsWith('https://')) {
    defaultSourceUrl = urlMatch[1].replace(/[.,;]+$/, '');
  } else if (/oab\.fgv\.br/i.test(text)) {
    defaultSourceUrl = 'https://oab.fgv.br';
  } else if (/oab\.org\.br/i.test(text)) {
    defaultSourceUrl = 'https://www.oab.org.br';
  }

  // Detect global caveat (e.g. "previstas e sujeitas a alterações")
  const hasGlobalForecastNote = /previst[ao]s?|sujeit[ao]s?\s+a\s+altera/i.test(text);

  // Split text into sections starting with "<N>º Exame de Ordem..."
  const headerRegex = /(?:^|\n)\s*(?:[-•*#]+\s*)?(\d{1,3})\s*[º°o]\s*Exame(?:\s+de\s+Ordem(?:\s+Unificado)?)?([^\n]*)/gi;
  const matches: Array<{ index: number; editionNumber: number; headerRest: string }> = [];
  let match: RegExpExecArray | null;
  while ((match = headerRegex.exec(text)) !== null) {
    matches.push({
      index: match.index,
      editionNumber: Number(match[1]),
      headerRest: (match[2] || '').trim(),
    });
  }

  if (matches.length === 0) return [];

  const todayIso = new Date().toISOString().slice(0, 10);
  const parsed: Array<Omit<OabCalendarEdition, 'updatedAt'>> = [];

  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const block = text.slice(cur.index, nextStart);
    const lines = block
      .split('\n')
      .map((l) => l.replace(/^[-•*▪●]+\s*/, '').trim())
      .filter(Boolean);

    let editalDate: string | undefined;
    let registrationStart: string | undefined;
    let registrationEnd: string | undefined;
    let registrationNote: string | undefined;
    let firstPhaseDate: string | undefined;
    let secondPhaseDate: string | undefined;
    let gabaritoDate: string | undefined;
    let preliminaryResultDate: string | undefined;
    let appealsDeadline: string | undefined;
    let finalResultDate: string | undefined;
    let reaproveitamentoNotes: string | undefined;
    let statusNote = '';

    // Inspect header parenthetical e.g. "(edital já publicado)"
    const parenMatch = /\(([^)]+)\)/.exec(cur.headerRest);
    if (parenMatch) {
      statusNote = parenMatch[1].trim();
    } else if (/edital\s+j[áa]\s+publicado/i.test(cur.headerRest)) {
      statusNote = 'Edital já publicado';
    } else if (/previst/i.test(cur.headerRest)) {
      statusNote = 'Datas previstas — sujeitas a alterações';
    } else if (hasGlobalForecastNote) {
      statusNote = 'Datas previstas pelo CFOAB — sujeitas a alterações';
    }

    for (const line of lines.slice(1)) {
      const lower = line.toLowerCase();

      if (/^reaproveitamento/i.test(lower)) {
        reaproveitamentoNotes = line.slice(0, 240);
        continue;
      }

      if (/^fonte\s+oficial/i.test(lower)) {
        continue;
      }

      if (/^(?:publica[çc][ãa]o\s+do\s+)?edital\b/i.test(lower)) {
        const d = parseSingleDate(line);
        if (d) editalDate = d;
        continue;
      }

      if (/^inscri[çc][õo]es\b/i.test(lower)) {
        const range = parseDateRange(line);
        if (range.start) registrationStart = range.start;
        if (range.end) registrationEnd = range.end;
        if (/encerrad[ao]s?/i.test(line)) {
          registrationNote = 'Encerradas';
        } else if (/abert[ao]s?/i.test(line)) {
          registrationNote = 'Abertas';
        } else if (/previst[ao]s?/i.test(line)) {
          registrationNote = 'Previstas';
        }
        continue;
      }

      if (/^(?:prova\s+(?:objetiva\s*[-–—]?\s*)?)?1[ªa°º]\s*fase\b/i.test(lower)) {
        const d = parseSingleDate(line);
        if (d) firstPhaseDate = d;
        continue;
      }

      if (/^(?:prova\s+(?:pr[áa]tico[- ]profissional\s*[-–—]?\s*)?)?2[ªa°º]\s*fase\b/i.test(lower)) {
        const d = parseSingleDate(line);
        if (d) secondPhaseDate = d;
        continue;
      }

      if (/gabarito/i.test(lower)) {
        const d = parseSingleDate(line);
        if (d) gabaritoDate = d;
        continue;
      }

      if (/resultado\s+preliminar/i.test(lower)) {
        const d = parseSingleDate(line);
        if (d) preliminaryResultDate = d;
        continue;
      }

      if (/recurso/i.test(lower)) {
        const range = parseDateRange(line);
        if (range.start && range.end && range.start !== range.end) {
          appealsDeadline = `${formatBrDate(range.start)} a ${formatBrDate(range.end)}`;
        } else if (range.start) {
          appealsDeadline = formatBrDate(range.start);
        }
        continue;
      }

      if (/resultado\s+(?:final|definitivo)/i.test(lower)) {
        const d = parseSingleDate(line);
        if (d) finalResultDate = d;
        continue;
      }
    }

    if (!firstPhaseDate) continue;

    // Clean edition name
    const cleanName = `${cur.editionNumber}º Exame de Ordem Unificado`;

    parsed.push({
      id: `oab_${cur.editionNumber}`,
      editionName: cleanName,
      editionNumber: cur.editionNumber,
      editalDate: editalDate || '',
      registrationStart: registrationStart || '',
      registrationEnd: registrationEnd || '',
      registrationNote: registrationNote || '',
      firstPhaseDate,
      secondPhaseDate: secondPhaseDate || '',
      gabaritoDate: gabaritoDate || firstPhaseDate,
      preliminaryResultDate: preliminaryResultDate || '',
      appealsDeadline: appealsDeadline || '',
      finalResultDate: finalResultDate || '',
      reaproveitamentoNotes: reaproveitamentoNotes || '',
      statusNote: statusNote || '',
      officialSourceUrl: defaultSourceUrl,
      isFeatured: false,
    });
  }

  // Mark the nearest upcoming edition as featured (fallback to the first parsed)
  const upcoming = parsed
    .filter((ed) => ed.firstPhaseDate >= todayIso)
    .sort((a, b) => a.firstPhaseDate.localeCompare(b.firstPhaseDate));
  if (upcoming.length > 0) {
    upcoming[0].isFeatured = true;
  } else if (parsed.length > 0) {
    parsed[0].isFeatured = true;
  }

  return parsed;
}
