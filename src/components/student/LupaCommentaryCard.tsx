import React from 'react';
import { Search } from 'lucide-react';
import {
  parseStructuredLupaExplanation,
  type StructuredLupaBlocks,
} from '../../utils/lupaMaterialParser';

interface LupaCommentaryCardProps {
  /** Either a raw `question.explanation` string (auto-parsed) OR pre-parsed `StructuredLupaBlocks` */
  explanation?: string | null;
  lupaBlocks?: StructuredLupaBlocks | null;
  /** Optional header strip matching the Treino da OAB LUPA PDF card style */
  headerLabel?: string;
  answerBadge?: string;
  compact?: boolean;
  /** Optional plain fallback prefix label (e.g. "Explicação:") when explanation is NOT LUPA */
  fallbackLabel?: string;
  fallbackSuffix?: string;
}

const LUPA_ROWS: Array<{
  key: 'L' | 'U' | 'P' | 'A';
  title: string;
  badgeBg: string;
  rowBg: string;
  titleColor: string;
  textColor: string;
}> = [
  {
    key: 'L',
    title: 'Localize o comando',
    badgeBg: 'bg-[#2563EB]',
    rowBg: 'bg-[#EFF6FF]',
    titleColor: 'text-[#1D4ED8]',
    textColor: 'text-slate-800',
  },
  {
    key: 'U',
    title: 'Palavras-armadilha',
    badgeBg: 'bg-[#DC2626]',
    rowBg: 'bg-[#FEF2F2]',
    titleColor: 'text-[#B91C1C]',
    textColor: 'text-slate-800',
  },
  {
    key: 'P',
    title: 'Peneire fato x ruído',
    badgeBg: 'bg-[#7C3AED]',
    rowBg: 'bg-[#F5F3FF]',
    titleColor: 'text-[#6D28D9]',
    textColor: 'text-slate-800',
  },
  {
    key: 'A',
    title: 'Aplique a lei e elimine',
    badgeBg: 'bg-[#059669]',
    rowBg: 'bg-[#ECFDF5]',
    titleColor: 'text-[#047857]',
    textColor: 'text-slate-800',
  },
];

/**
 * Renders any structured Método LUPA explanation using the exact 4-color editorial layout
 * (Blue L · Red U · Purple P · Green A) from the Treino da OAB LUPA PDFs.
 * Automatically falls back to clean standard commentary text for non-LUPA questions.
 */
export const LupaCommentaryCard: React.FC<LupaCommentaryCardProps> = ({
  explanation,
  lupaBlocks,
  headerLabel,
  answerBadge,
  compact = false,
  fallbackLabel,
  fallbackSuffix,
}) => {
  const parsed = lupaBlocks || parseStructuredLupaExplanation(explanation);

  if (!parsed) {
    if (!explanation) return null;
    return (
      <p className={`${compact ? 'text-xs' : 'text-sm'} text-slate-700 leading-relaxed`}>
        {fallbackLabel && <strong className="text-[#0B1B3A]">{fallbackLabel} </strong>}
        {explanation}
        {fallbackSuffix ? ` ${fallbackSuffix}` : ''}
      </p>
    );
  }

  return (
    <div className="rounded-xl overflow-hidden border border-slate-200 shadow-xs bg-white">
      {/* Navy & Gold Editorial Header Bar */}
      <div className="flex items-center justify-between gap-2 bg-[#0B1B3A] text-white">
        <div className={`flex items-center gap-2 min-w-0 ${compact ? 'px-3 py-1.5' : 'px-4 py-2'}`}>
          <Search className={`${compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} text-[#EAB308] shrink-0`} />
          <span className={`${compact ? 'text-[11px]' : 'text-xs'} font-bold tracking-wide truncate`}>
            {headerLabel || 'Comentário · Método LUPA'}
          </span>
        </div>
        {answerBadge && (
          <span
            className={`bg-[#EAB308] text-[#0B1B3A] font-extrabold shrink-0 ${
              compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3.5 py-2 text-xs'
            }`}
          >
            {answerBadge}
          </span>
        )}
      </div>

      {/* Optional Theme subtitle */}
      {parsed.theme && (
        <div
          className={`bg-slate-50 border-b border-slate-200/80 italic text-slate-600 ${
            compact ? 'px-3 py-1.5 text-[11px]' : 'px-4 py-2 text-xs'
          }`}
        >
          <span className="font-semibold not-italic text-slate-700">Tema:</span> {parsed.theme}
        </div>
      )}

      {/* 4-Color L-U-P-A Rows */}
      <div className="divide-y divide-white">
        {LUPA_ROWS.map((row) => {
          const content = parsed[row.key];
          if (!content) return null;
          return (
            <div key={row.key} className={`flex items-stretch ${row.rowBg}`}>
              <div
                className={`${row.badgeBg} text-white font-extrabold flex items-center justify-center shrink-0 ${
                  compact ? 'w-8 text-xs' : 'w-11 text-sm'
                }`}
              >
                {row.key}
              </div>
              <div
                className={`flex-1 leading-relaxed ${row.textColor} ${
                  compact ? 'px-3 py-2 text-xs' : 'px-4 py-2.5 text-[13px]'
                }`}
              >
                <span className={`font-bold ${row.titleColor}`}>{row.title}: </span>
                <span>{content}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
