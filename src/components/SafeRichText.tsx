import React from 'react';

interface SafeRichTextProps {
  content: string;
  className?: string;
}

function sanitizeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function renderInline(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\[[^\]]+\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()]+))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(<React.Fragment key={key++}>{text.slice(lastIndex, match.index)}</React.Fragment>);
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong key={key++} className="font-semibold text-[#0B1B3A]">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (match[2]) {
      const label = token.slice(1, token.indexOf(']('));
      const safeHref = sanitizeHttpUrl(match[2]);
      if (safeHref) {
        tokens.push(
          <a
            key={key++}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#0B1B3A] font-medium underline decoration-[#D4A017] underline-offset-2 hover:text-[#B8860B] break-words"
          >
            {label}
          </a>,
        );
      } else {
        tokens.push(<React.Fragment key={key++}>{label}</React.Fragment>);
      }
    } else if (match[3]) {
      // Bare URL: peel trailing sentence punctuation safely
      let rawUrl = match[3];
      let trailing = '';
      while (/[.,;:!?]$/.test(rawUrl)) {
        trailing = rawUrl.slice(-1) + trailing;
        rawUrl = rawUrl.slice(0, -1);
      }
      const safeHref = sanitizeHttpUrl(rawUrl);
      if (safeHref) {
        tokens.push(
          <React.Fragment key={key++}>
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#0B1B3A] font-medium underline decoration-[#D4A017] underline-offset-2 hover:text-[#B8860B] break-all"
            >
              {rawUrl}
            </a>
            {trailing}
          </React.Fragment>,
        );
      } else {
        tokens.push(<React.Fragment key={key++}>{token}</React.Fragment>);
      }
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(<React.Fragment key={key++}>{text.slice(lastIndex)}</React.Fragment>);
  }
  return tokens;
}

// Strips raw HTML tags safely when admin previews pasted HTML, preserving safe http(s) links without dangerouslySetInnerHTML
function normalizeInputToLines(raw: string): string[] {
  const cleaned = raw
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(
      /<a\s+[^>]*href=["'](https?:\/\/[^"'\s]+)["'][^>]*>([\s\S]*?)<\/a>/gi,
      (_m, href: string, inner: string) => {
        const text = inner.replace(/<[^>]+>/g, '').trim() || href;
        return `[${text}](${href})`;
      },
    )
    .replace(/<h1[^>]*>(.*?)<\/h1>/gi, '\n# $1\n')
    .replace(/<h2[^>]*>(.*?)<\/h2>/gi, '\n## $1\n')
    .replace(/<h3[^>]*>(.*?)<\/h3>/gi, '\n### $1\n')
    .replace(/<li[^>]*>(.*?)<\/li>/gi, '\n- $1')
    .replace(/<strong[^>]*>(.*?)<\/strong>/gi, '**$1**')
    .replace(/<b[^>]*>(.*?)<\/b>/gi, '**$1**')
    .replace(/<blockquote[^>]*>(.*?)<\/blockquote>/gi, '\n> $1\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  return cleaned.split('\n');
}

export const SafeRichText: React.FC<SafeRichTextProps> = ({ content, className = '' }) => {
  const lines = normalizeInputToLines(content || '');
  const elements: React.ReactNode[] = [];
  let listItems: string[] = [];
  let key = 0;

  const flushList = () => {
    if (listItems.length > 0) {
      elements.push(
        <ul key={key++} className="list-disc list-inside space-y-1.5 text-slate-700 pl-1">
          {listItems.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>,
      );
      listItems = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }
    if (line.startsWith('### ')) {
      flushList();
      elements.push(
        <h4 key={key++} className="text-base font-semibold text-[#0B1B3A] pt-2">
          {renderInline(line.slice(4))}
        </h4>,
      );
    } else if (line.startsWith('## ')) {
      flushList();
      elements.push(
        <h3 key={key++} className="font-editorial text-lg font-semibold text-[#0B1B3A] pt-3">
          {renderInline(line.slice(3))}
        </h3>,
      );
    } else if (line.startsWith('# ')) {
      flushList();
      elements.push(
        <h2 key={key++} className="font-editorial text-xl font-semibold text-[#0B1B3A] pt-3">
          {renderInline(line.slice(2))}
        </h2>,
      );
    } else if (line.startsWith('> ')) {
      flushList();
      elements.push(
        <blockquote
          key={key++}
          className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-sm text-slate-700 italic"
        >
          {renderInline(line.slice(2))}
        </blockquote>,
      );
    } else if (line.startsWith('- ') || line.startsWith('• ')) {
      listItems.push(line.slice(2));
    } else {
      flushList();
      elements.push(
        <p key={key++} className="text-slate-700 leading-relaxed">
          {renderInline(line)}
        </p>,
      );
    }
  }
  flushList();

  return <div className={`space-y-3 text-[15px] ${className}`}>{elements}</div>;
};
