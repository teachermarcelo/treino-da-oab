import React, { useState } from 'react';
import { Calendar, CheckCircle2, FileText, Loader2, Sparkles } from 'lucide-react';
import type { OabCalendarEdition } from '../../types/oab';
import { formatBrDate, parseOabCalendarText } from '../../utils/oabCalendarParser';

const SAMPLE_2027_CALENDAR_TEXT = `Aqui está o calendário oficial da OAB para 2027, divulgado pelo Conselho Federal (oab.org.br) — as datas do 49º e 50º são previstas e sujeitas a alterações; as do 48º já estão no edital.

48º Exame de Ordem (edital já publicado)
Inscrições: 28/09 a 05/10/2026 — encerradas
1ª fase (objetiva): 10/01/2027
2ª fase (prático-profissional): 28/02/2027
Reaproveitamento da 1ª fase do 47º: inscrições 23 a 30/11/2026

49º Exame de Ordem
Edital: 22/01/2027
Inscrições: 29/01 a 05/02/2027
1ª fase: 09/05/2027
2ª fase: 04/07/2027
Reaproveitamento da 1ª fase do 47º: edital 22/03/2027, inscrições 30/03 a 06/04/2027

50º Exame de Ordem
Edital: 31/05/2027
Inscrições: 07/06 a 14/06/2027
1ª fase: 12/09/2027
2ª fase: 31/10/2027
Reaproveitamento da 1ª fase do 47º: edital 13/11/2027, inscrições 23 a 30/11/2027`;

interface CalendarTextImporterProps {
  saveCalendarEdition: (c: Omit<OabCalendarEdition, 'updatedAt'>) => Promise<void>;
  onSuccess: (message: string) => void;
  onError: (message: string) => void;
}

export const CalendarTextImporter: React.FC<CalendarTextImporterProps> = ({
  saveCalendarEdition,
  onSuccess,
  onError,
}) => {
  const [rawText, setRawText] = useState('');
  const [preview, setPreview] = useState<Array<Omit<OabCalendarEdition, 'updatedAt'>>>([]);
  const [saving, setSaving] = useState(false);

  const handleAnalyze = (sourceText?: string) => {
    const input = sourceText ?? rawText;
    const editions = parseOabCalendarText(input);
    if (editions.length === 0) {
      setPreview([]);
      onError(
        'Não foi possível identificar edições no texto. Inclua linhas como "48º Exame de Ordem" e "1ª fase: DD/MM/AAAA".',
      );
      return;
    }
    setPreview(editions);
  };

  const handlePublish = async () => {
    if (preview.length === 0) return;
    setSaving(true);
    try {
      for (const ed of preview) {
        await saveCalendarEdition(ed);
      }
      onSuccess(
        `${preview.length} edição(ões) do Calendário OAB publicada(s) e já visível(is) no painel dos alunos!`,
      );
      setPreview([]);
      setRawText('');
    } catch {
      onError('Erro ao salvar as edições do calendário no Firestore.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border-2 border-[#E5B84B]/50 p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#0B1B3A] text-[#F5C443] flex items-center justify-center shrink-0">
            <FileText className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#0B1B3A]">
              Inserir Calendário OAB em Texto (Leitura Automática)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Cole o comunicado oficial do CFOAB/FGV em texto corrido. A plataforma reconhece edições, edital, inscrições, 1ª fase, 2ª fase e reaproveitamento e coloca tudo nos devidos lugares no front-end.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setRawText(SAMPLE_2027_CALENDAR_TEXT);
            handleAnalyze(SAMPLE_2027_CALENDAR_TEXT);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-[#0B1B3A] hover:bg-slate-50 shrink-0 cursor-pointer"
        >
          <Calendar className="w-3.5 h-3.5 text-[#D4A017]" />
          Carregar Calendário 2027 (48º–50º)
        </button>
      </div>

      <textarea
        rows={7}
        value={rawText}
        onChange={(e) => setRawText(e.target.value)}
        placeholder={`Cole aqui o texto do calendário oficial da OAB, por exemplo:\n\n48º Exame de Ordem (edital já publicado)\nInscrições: 28/09 a 05/10/2026 — encerradas\n1ª fase (objetiva): 10/01/2027\n2ª fase (prático-profissional): 28/02/2027\nReaproveitamento da 1ª fase do 47º: inscrições 23 a 30/11/2026`}
        className="w-full rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs leading-relaxed focus:outline-none focus:bg-white focus:border-[#0B1B3A]"
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-slate-500">
          Reconhece múltiplas edições de uma só vez e converte datas brasileiras (DD/MM/AAAA) automaticamente.
        </span>
        <button
          type="button"
          disabled={!rawText.trim() || saving}
          onClick={() => handleAnalyze()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0B1B3A] hover:bg-[#132952] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          <Sparkles className="w-3.5 h-3.5 text-[#F5C443]" />
          Interpretar Texto do Calendário
        </button>
      </div>

      {preview.length > 0 && (
        <div className="border-t border-slate-200 pt-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#0B1B3A]">
              Pré-visualização ({preview.length} edição(ões) identificada(s))
            </h3>
            <span className="text-xs text-slate-500">Confira ou ajuste antes de publicar</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {preview.map((ed, idx) => (
              <div
                key={ed.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-[#0B1B3A]">{ed.editionName}</span>
                  <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#B45309] cursor-pointer">
                    <input
                      type="radio"
                      name="featured_calendar_import"
                      checked={ed.isFeatured}
                      onChange={() =>
                        setPreview((prev) =>
                          prev.map((item, i) => ({ ...item, isFeatured: i === idx })),
                        )
                      }
                    />
                    Destaque
                  </label>
                </div>

                <div className="space-y-1 text-slate-700">
                  {ed.statusNote && (
                    <p className="text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5 inline-block">
                      {ed.statusNote}
                    </p>
                  )}
                  <p>
                    <strong>Edital:</strong> {ed.editalDate ? formatBrDate(ed.editalDate) : '—'}
                  </p>
                  <p>
                    <strong>Inscrições:</strong>{' '}
                    {ed.registrationStart && ed.registrationEnd
                      ? `${formatBrDate(ed.registrationStart)} a ${formatBrDate(ed.registrationEnd)}`
                      : '—'}
                    {ed.registrationNote ? ` (${ed.registrationNote})` : ''}
                  </p>
                  <p>
                    <strong>1ª Fase:</strong>{' '}
                    <span className="font-mono font-bold text-[#0B1B3A]">
                      {formatBrDate(ed.firstPhaseDate)}
                    </span>
                  </p>
                  <p>
                    <strong>2ª Fase:</strong>{' '}
                    <span className="font-mono font-semibold text-[#B45309]">
                      {ed.secondPhaseDate ? formatBrDate(ed.secondPhaseDate) : '—'}
                    </span>
                  </p>
                  {ed.reaproveitamentoNotes && (
                    <p className="text-[11px] text-slate-600 pt-1 border-t border-slate-200">
                      {ed.reaproveitamentoNotes}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setPreview([])}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handlePublish()}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#EAB308] hover:bg-[#FACC15] text-[#0B1B3A] text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Publicando...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Publicar {preview.length} Edição(ões) no Front-end
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
