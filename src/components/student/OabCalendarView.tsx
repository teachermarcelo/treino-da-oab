import React from 'react';
import { Calendar, ExternalLink, Info } from 'lucide-react';
import { useOabData } from '../../context/OabDataContext';

export const OabCalendarView: React.FC = () => {
  const { calendarEditions, featuredEdition } = useOabData();

  const daysRemaining = Math.max(
    0,
    Math.ceil((new Date(featuredEdition.firstPhaseDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)),
  );

  const milestones = [
    { label: 'Publicação do Edital', date: featuredEdition.editalDate || 'A confirmar no portal OAB/FGV' },
    {
      label: 'Período de Inscrição',
      date:
        featuredEdition.registrationStart && featuredEdition.registrationEnd
          ? `${featuredEdition.registrationStart} a ${featuredEdition.registrationEnd}`
          : 'A confirmar',
    },
    { label: 'Prova Objetiva — 1ª Fase', date: featuredEdition.firstPhaseDate, highlight: true },
    { label: 'Divulgação do Gabarito Preliminar', date: featuredEdition.gabaritoDate || 'Mesmo dia após 22h' },
    { label: 'Resultado Preliminar', date: featuredEdition.preliminaryResultDate || 'Conforme edital' },
    { label: 'Prazo de Recursos (1ª Fase)', date: featuredEdition.appealsDeadline || 'Conforme edital' },
    { label: 'Resultado Definitivo da 1ª Fase', date: featuredEdition.finalResultDate || 'Conforme edital' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B1B3A]">
          Calendário Oficial da OAB
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Acompanhe prazos oficiais, edital, inscrições, prova objetiva e recursos divulgados pelo CFOAB e pela FGV.
        </p>
      </div>

      {/* Featured Edition & Countdown */}
      <div className="bg-[#0B1B3A] text-white rounded-xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#EAB308] flex items-center gap-1.5">
            <Calendar className="w-4 h-4" />
            EDIÇÃO EM DESTAQUE
          </p>
          <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">{featuredEdition.editionName}</h2>
          <p className="text-xs text-slate-300">
            Data de referência da 1ª Fase: <span className="font-mono text-white">{featuredEdition.firstPhaseDate}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="bg-white/10 border border-white/15 rounded-xl px-6 py-4 text-center">
            <p className="text-xs text-slate-300">Faltam para a 1ª Fase</p>
            <p className="font-mono text-3xl font-semibold text-[#EAB308] tabular-nums mt-0.5">
              {daysRemaining} dias
            </p>
          </div>
          {featuredEdition.officialSourceUrl.startsWith('https://') && (
            <a
              href={featuredEdition.officialSourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-3 rounded-lg bg-[#EAB308] text-[#0B1B3A] text-xs font-semibold hover:bg-[#FACC15] transition-colors whitespace-nowrap"
            >
              Conferir portal OAB/FGV
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Official Timeline Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-base font-semibold text-[#0B1B3A]">Cronograma da Edição</h3>
          <span className="text-xs text-slate-500">Atualizável pelo Painel Administrativo</span>
        </div>
        <div className="divide-y divide-slate-100">
          {milestones.map((m) => (
            <div
              key={m.label}
              className={`px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                m.highlight ? 'bg-[#FEFCE8]' : ''
              }`}
            >
              <span className={`text-sm ${m.highlight ? 'font-semibold text-[#0B1B3A]' : 'text-slate-700'}`}>
                {m.label}
              </span>
              <span className="font-mono text-sm font-semibold text-[#0B1B3A] tabular-nums">{m.date}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Transparency Notice */}
      <div className="bg-slate-100 border border-slate-200 rounded-xl p-4 flex items-start gap-3 text-xs text-slate-700">
        <Info className="w-4 h-4 text-[#0B1B3A] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          As datas exibidas servem como referência de organização e podem ser atualizadas imediatamente pela administração assim que o Conselho Federal da OAB e a FGV publicam novos editais ou retificações em{' '}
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

      {/* Other Editions */}
      {calendarEditions.length > 1 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-semibold text-[#0B1B3A]">Outras edições registradas</h3>
          <div className="divide-y divide-slate-100">
            {calendarEditions
              .filter((e) => e.id !== featuredEdition.id)
              .map((ed) => (
                <div key={ed.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                  <span className="font-medium text-[#0B1B3A]">{ed.editionName}</span>
                  <span className="font-mono text-xs text-slate-600 tabular-nums">
                    1ª Fase: {ed.firstPhaseDate}
                  </span>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};
