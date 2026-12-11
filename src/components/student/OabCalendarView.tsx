import React, { useMemo, useState } from 'react';
import { Calendar, CheckCircle2, Clock, ExternalLink, Info, RefreshCw } from 'lucide-react';
import { useOabData } from '../../context/OabDataContext';
import { formatBrDate } from '../../utils/oabCalendarParser';

export const OabCalendarView: React.FC = () => {
  const { calendarEditions, featuredEdition } = useOabData();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const activeEdition = useMemo(() => {
    if (selectedId) {
      const found = calendarEditions.find((e) => e.id === selectedId);
      if (found) return found;
    }
    return featuredEdition;
  }, [calendarEditions, featuredEdition, selectedId]);

  const daysRemaining = Math.max(
    0,
    Math.ceil((new Date(`${activeEdition.firstPhaseDate}T13:00:00`).getTime() - Date.now()) / (1000 * 60 * 60 * 24)),
  );

  const formatRegistration = (start?: string, end?: string, note?: string) => {
    if (!start && !end) return note || 'A confirmar no edital';
    const range = start && end ? `${formatBrDate(start)} a ${formatBrDate(end)}` : formatBrDate(start || end);
    return note ? `${range} — ${note}` : range;
  };

  const milestones = [
    {
      label: 'Publicação do Edital',
      date: activeEdition.editalDate
        ? formatBrDate(activeEdition.editalDate)
        : activeEdition.statusNote?.toLowerCase().includes('publicado')
        ? 'Edital já publicado'
        : 'A confirmar no portal OAB/FGV',
    },
    {
      label: 'Período de Inscrições',
      date: formatRegistration(
        activeEdition.registrationStart,
        activeEdition.registrationEnd,
        activeEdition.registrationNote,
      ),
    },
    {
      label: '1ª Fase — Prova Objetiva',
      date: formatBrDate(activeEdition.firstPhaseDate),
      highlight: true,
    },
    ...(activeEdition.secondPhaseDate
      ? [
          {
            label: '2ª Fase — Prova Prático-Profissional',
            date: formatBrDate(activeEdition.secondPhaseDate),
            secondaryHighlight: true,
          },
        ]
      : []),
    {
      label: 'Divulgação do Gabarito Preliminar (1ª Fase)',
      date: activeEdition.gabaritoDate ? `${formatBrDate(activeEdition.gabaritoDate)} (após 22h)` : 'Mesmo dia após 22h',
    },
    ...(activeEdition.preliminaryResultDate
      ? [{ label: 'Resultado Preliminar (1ª Fase)', date: formatBrDate(activeEdition.preliminaryResultDate) }]
      : []),
    ...(activeEdition.appealsDeadline
      ? [{ label: 'Prazo de Recursos (1ª Fase)', date: activeEdition.appealsDeadline }]
      : []),
    ...(activeEdition.finalResultDate
      ? [{ label: 'Resultado Definitivo da 1ª Fase', date: formatBrDate(activeEdition.finalResultDate) }]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B1B3A]">
          Calendário Oficial da OAB
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Acompanhe o cronograma divulgado pelo Conselho Federal da OAB (CFOAB / FGV): edital, inscrições, 1ª fase, 2ª fase e reaproveitamento.
        </p>
      </div>

      {/* Featured / Selected Edition Hero & Countdown */}
      <div className="bg-[#0B1B3A] text-white rounded-xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6 border border-[#E5B84B]/30">
        <div className="space-y-2.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-[#EAB308] flex items-center gap-1.5">
              <Calendar className="w-4 h-4" />
              {activeEdition.isFeatured ? 'PRÓXIMA PROVA EM DESTAQUE' : 'EDIÇÃO SELECIONADA'}
            </span>
            {activeEdition.statusNote && (
              <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-white/10 text-slate-200 border border-white/15">
                {activeEdition.statusNote}
              </span>
            )}
          </div>
          <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">{activeEdition.editionName}</h2>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-300">
            <span>
              1ª Fase (Objetiva):{' '}
              <strong className="font-mono text-white">{formatBrDate(activeEdition.firstPhaseDate)}</strong>
            </span>
            {activeEdition.secondPhaseDate && (
              <span>
                2ª Fase (Prático-Profissional):{' '}
                <strong className="font-mono text-[#F5C443]">{formatBrDate(activeEdition.secondPhaseDate)}</strong>
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 shrink-0">
          <div className="bg-white/10 border border-white/15 rounded-xl px-6 py-4 text-center">
            <p className="text-xs text-slate-300">Faltam para a 1ª Fase</p>
            <p className="font-mono text-3xl font-semibold text-[#EAB308] tabular-nums mt-0.5">
              {daysRemaining} dias
            </p>
          </div>
          {activeEdition.officialSourceUrl.startsWith('https://') && (
            <a
              href={activeEdition.officialSourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-[#EAB308] text-[#0B1B3A] text-xs font-semibold hover:bg-[#FACC15] transition-colors whitespace-nowrap"
            >
              Portal Oficial OAB
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Full Multi-Edition Schedule Grid (48º, 49º, 50º...) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[#0B1B3A]">
              Agenda Oficial dos Próximos Exames ({calendarEditions.length})
            </h3>
            <p className="text-xs text-slate-500">
              Clique em qualquer edição para inspecionar o cronograma detalhado e a contagem regressiva.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {calendarEditions.map((ed) => {
            const isSelected = ed.id === activeEdition.id;
            const isPublished = Boolean(ed.statusNote?.toLowerCase().includes('publicado'));
            return (
              <button
                key={ed.id}
                type="button"
                onClick={() => setSelectedId(ed.id)}
                className={`text-left rounded-xl border p-5 transition-all cursor-pointer flex flex-col justify-between gap-4 ${
                  isSelected
                    ? 'bg-white border-[#E5B84B] ring-2 ring-[#E5B84B]/30 shadow-sm'
                    : 'bg-white border-slate-200 hover:border-[#0B1B3A]/40'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#B45309]">
                        {ed.isFeatured ? 'Próximo Exame' : `${ed.editionNumber}º Exame`}
                      </span>
                      <h4 className="font-editorial text-lg font-bold text-[#0B1B3A] leading-snug mt-0.5">
                        {ed.editionName}
                      </h4>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                        isPublished
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {isPublished ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                      {isPublished ? 'Edital publicado' : 'Previsto'}
                    </span>
                  </div>

                  <div className="space-y-1.5 text-xs">
                    {ed.editalDate && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">Edital:</span>
                        <span className="font-mono font-semibold text-[#0B1B3A]">{formatBrDate(ed.editalDate)}</span>
                      </div>
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-500">Inscrições:</span>
                      <span className="font-mono font-medium text-slate-700 text-right">
                        {formatRegistration(ed.registrationStart, ed.registrationEnd, ed.registrationNote)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100">
                      <span className="font-semibold text-[#0B1B3A]">1ª Fase (Objetiva):</span>
                      <span className="font-mono font-bold text-[#0B1B3A]">{formatBrDate(ed.firstPhaseDate)}</span>
                    </div>
                    {ed.secondPhaseDate && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-600">2ª Fase (Prática):</span>
                        <span className="font-mono font-semibold text-[#B45309]">
                          {formatBrDate(ed.secondPhaseDate)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {ed.reaproveitamentoNotes && (
                  <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-3 py-2 text-[11px] text-slate-600 leading-relaxed flex items-start gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5 text-[#0B1B3A] shrink-0 mt-0.5" />
                    <span>{ed.reaproveitamentoNotes}</span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Edition Detailed Timeline Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-[#0B1B3A]">
            Cronograma Detalhado — {activeEdition.editionName}
          </h3>
          <span className="text-xs text-slate-500">Fonte: Conselho Federal da OAB (oab.org.br)</span>
        </div>
        <div className="divide-y divide-slate-100">
          {milestones.map((m) => (
            <div
              key={m.label}
              className={`px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                m.highlight
                  ? 'bg-[#FEFCE8]'
                  : 'secondaryHighlight' in m && m.secondaryHighlight
                  ? 'bg-slate-50/80'
                  : ''
              }`}
            >
              <span className={`text-sm ${m.highlight ? 'font-semibold text-[#0B1B3A]' : 'text-slate-700'}`}>
                {m.label}
              </span>
              <span className="font-mono text-sm font-semibold text-[#0B1B3A] tabular-nums">{m.date}</span>
            </div>
          ))}
          {activeEdition.reaproveitamentoNotes && (
            <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/50">
              <span className="text-sm font-medium text-slate-700">Reaproveitamento da 1ª Fase</span>
              <span className="text-xs sm:text-sm font-medium text-[#0B1B3A] sm:text-right">
                {activeEdition.reaproveitamentoNotes}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Transparency Notice */}
      <div className="bg-slate-100 border border-slate-200 rounded-xl p-4 flex items-start gap-3 text-xs text-slate-700">
        <Info className="w-4 h-4 text-[#0B1B3A] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          As datas com status <strong>Previsto</strong> foram divulgadas pelo Conselho Federal da OAB e podem sofrer
          retificações até a publicação do respectivo edital. Confira sempre os comunicados oficiais em{' '}
          <a
            href="https://www.oab.org.br"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[#0B1B3A] underline"
          >
            oab.org.br
          </a>{' '}
          e{' '}
          <a
            href="https://oab.fgv.br/"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[#0B1B3A] underline"
          >
            oab.fgv.br
          </a>
          .
        </p>
      </div>
    </div>
  );
};
