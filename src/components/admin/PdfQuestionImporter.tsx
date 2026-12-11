import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { OAB_DISCIPLINES } from '../../data/oabSeedData';
import type { CommentedExam, MockExam, Question } from '../../types/oab';

interface ExtractedQuestion {
  discipline: string;
  subject: string;
  board: string;
  examNumber: string;
  year: number;
  difficulty: 'facil' | 'media' | 'dificil';
  statement: string;
  alternatives: Array<{ letter: 'A' | 'B' | 'C' | 'D'; text: string }>;
  correctOption: 'A' | 'B' | 'C' | 'D';
  explanation: string;
  wrongAlternativesAnalysis?: string;
  legalBasis: string;
  lawArticle: string;
  jurisprudence?: string;
  memoryTip?: string;
  originReference?: string;
  selected: boolean;
}

interface PdfQuestionImporterProps {
  onClose: () => void;
  onSuccess: (message: string) => void;
  saveQuestion: (q: Omit<Question, 'createdAt' | 'updatedAt'>) => Promise<void>;
  saveMockExam: (m: Omit<MockExam, 'createdAt' | 'updatedAt'>) => Promise<void>;
  saveCommentedExam: (e: Omit<CommentedExam, 'createdAt' | 'updatedAt'>) => Promise<void>;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo PDF.'));
    reader.readAsDataURL(file);
  });
}

export const PdfQuestionImporter: React.FC<PdfQuestionImporterProps> = ({
  onClose,
  onSuccess,
  saveQuestion,
  saveMockExam,
  saveCommentedExam,
}) => {
  const [inputMode, setInputMode] = useState<'pdf' | 'text'>('pdf');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [rawText, setRawText] = useState('');
  const [examEdition, setExamEdition] = useState('42º Exame OAB');
  const [year, setYear] = useState(2025);
  const [maxQuestions, setMaxQuestions] = useState(20);
  const [generateComments, setGenerateComments] = useState(true);
  const [isFree, setIsFree] = useState(false);

  // Auto-generate Mock Exam & Commented Exam toggles
  const [createMock, setCreateMock] = useState(true);
  const [mockTitle, setMockTitle] = useState('');
  const [mockDuration, setMockDuration] = useState(60);
  const [createCommented, setCreateCommented] = useState(true);
  const [commentedTitle, setCommentedTitle] = useState('');
  const [commentedExamType, setCommentedExamType] = useState('Prova Tipo 1 — Branca');

  // Extraction state
  const [extracting, setExtracting] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishProgress, setPublishProgress] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [extracted, setExtracted] = useState<ExtractedQuestion[]>([]);
  const [summaryText, setSummaryText] = useState('');
  const [gabaritoNotes, setGabaritoNotes] = useState('');
  const [expandedIdx, setExpandedIdx] = useState<number | null>(0);

  const fileSizeMb = selectedFile ? selectedFile.size / (1024 * 1024) : 0;
  const isVercelHost = typeof window !== 'undefined' && window.location.hostname.includes('vercel.app');

  const handleFileChange = (file: File | null) => {
    setErrorMsg(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('Selecione um arquivo no formato .pdf.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('Arquivo acima de 10 MB. Divida o PDF ou use a aba "Colar texto do PDF".');
      return;
    }
    setSelectedFile(file);
  };

  const handleExtract = async () => {
    setErrorMsg(null);
    if (inputMode === 'pdf' && !selectedFile) {
      setErrorMsg('Selecione um arquivo PDF com questões da OAB antes de extrair.');
      return;
    }
    if (inputMode === 'text' && rawText.trim().length < 30) {
      setErrorMsg('Cole o texto das questões (mínimo 30 caracteres).');
      return;
    }
    if (inputMode === 'pdf' && isVercelHost && fileSizeMb > 3.2) {
      setErrorMsg(
        'Na Vercel, o limite por upload direto de PDF é ~3,2 MB. Divida o PDF em partes menores ou use a aba "Colar texto do PDF".',
      );
      return;
    }

    setExtracting(true);
    try {
      const payload: Record<string, unknown> = {
        examEdition: examEdition.trim(),
        year,
        maxQuestions,
        generateComments,
      };
      if (inputMode === 'pdf' && selectedFile) {
        payload.pdfBase64 = await fileToBase64(selectedFile);
        payload.fileName = selectedFile.name;
      } else {
        payload.rawText = rawText.trim();
        payload.fileName = `${examEdition.trim() || 'prova-oab'}.txt`;
      }

      const res = await authFetch('/api/admin/import-pdf', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(
          res.status === 413
            ? 'Arquivo excedeu o limite de tamanho do servidor. Use a aba "Colar texto do PDF" ou envie menos páginas.'
            : 'O servidor retornou uma resposta inesperada. Verifique se GEMINI_API_KEY está configurada.',
        );
      }

      const data = (await res.json()) as {
        error?: string;
        examTitle?: string;
        examEdition?: string;
        year?: number;
        summary?: string;
        gabaritoNotes?: string;
        questions?: Array<Omit<ExtractedQuestion, 'selected'>>;
      };

      if (!res.ok) {
        throw new Error(data.error || 'Falha ao extrair questões do PDF.');
      }

      const items = (data.questions || []).map((q) => ({ ...q, selected: true }));
      if (items.length === 0) {
        throw new Error('Nenhuma questão de múltipla escolha foi identificada neste material.');
      }

      setExtracted(items);
      setSummaryText(data.summary || '');
      setGabaritoNotes(data.gabaritoNotes || '');
      if (data.examEdition) setExamEdition(data.examEdition);
      if (data.year) setYear(data.year);
      setMockTitle(data.examTitle || `Simulado — ${data.examEdition || examEdition}`);
      setMockDuration(Math.max(15, Math.min(300, items.length * 4)));
      setCommentedTitle(`${data.examEdition || examEdition} — Prova Comentada`);
      setExpandedIdx(0);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao processar PDF com IA.');
    } finally {
      setExtracting(false);
    }
  };

  const selectedCount = extracted.filter((q) => q.selected).length;

  const handlePublishAll = async () => {
    const toSave = extracted.filter((q) => q.selected);
    if (toSave.length === 0) {
      setErrorMsg('Selecione ao menos uma questão para publicar.');
      return;
    }

    setPublishing(true);
    setErrorMsg(null);
    try {
      const batchPrefix = `q_pdf_${Date.now()}`;
      const savedIds: string[] = [];

      for (let i = 0; i < toSave.length; i++) {
        const q = toSave[i];
        setPublishProgress(`Salvando questão ${i + 1} de ${toSave.length} no banco...`);
        const id = `${batchPrefix}_${i + 1}`;
        await saveQuestion({
          id,
          discipline: q.discipline,
          subject: q.subject,
          subsubject: '',
          board: q.board || 'FGV',
          examNumber: q.examNumber || examEdition,
          year: q.year || year,
          difficulty: q.difficulty,
          questionType: 'Caso Concreto',
          reviewStatus: 'revisada',
          isFree,
          isDemo: false,
          published: true,
          statement: q.statement,
          alternatives: q.alternatives,
          correctOption: q.correctOption,
          explanation: q.explanation,
          wrongAlternativesAnalysis: q.wrongAlternativesAnalysis || '',
          legalBasis: q.legalBasis,
          lawArticle: q.lawArticle,
          jurisprudence: q.jurisprudence || '',
          memoryTip: q.memoryTip || '',
          originReference: q.originReference || `Importado via PDF (${examEdition})`,
          version: 1,
        });
        savedIds.push(id);
      }

      const createdArtifacts: string[] = [`${savedIds.length} questão(ões) no Banco`];

      if (createMock && savedIds.length > 0) {
        setPublishProgress('Criando Simulado vinculado às questões...');
        await saveMockExam({
          id: `mock_pdf_${Date.now()}`,
          title: (mockTitle.trim() || `Simulado — ${examEdition}`).slice(0, 180),
          category: 'official',
          examEdition: examEdition.trim().slice(0, 60),
          year,
          durationMinutes: Math.max(10, Math.min(360, Number(mockDuration) || 60)),
          questionIds: savedIds.slice(0, 100),
          isFree,
          published: true,
          version: 1,
        });
        createdArtifacts.push('1 Simulado');
      }

      if (createCommented && savedIds.length > 0) {
        setPublishProgress('Publicando registro em Provas Comentadas...');
        await saveCommentedExam({
          id: `exam_pdf_${Date.now()}`,
          title: (commentedTitle.trim() || `${examEdition} — Prova Comentada`).slice(0, 180),
          examEdition: (examEdition.trim() || 'Exame OAB').slice(0, 60),
          year,
          examType: (commentedExamType.trim() || 'Prova Tipo 1 — Branca').slice(0, 60),
          applicationDate: `${year}-01-01`,
          pdfUrl: 'https://oab.fgv.br',
          sourceAttribution: 'Conselho Federal da OAB / FGV Conhecimento (importado via PDF)',
          licenseNote: 'Conteúdo estruturado e comentado no TREINO DA OAB para fins educacionais.',
          summary:
            summaryText ||
            `${savedIds.length} questões extraídas e comentadas de ${examEdition} (${year}).`,
          gabaritoNotes:
            gabaritoNotes ||
            toSave.map((q, idx) => `Q${idx + 1} (${q.discipline}): ${q.correctOption}`).join(' | '),
          published: true,
          version: 1,
        });
        createdArtifacts.push('1 Prova Comentada');
      }

      onSuccess(`Importação concluída com sucesso: ${createdArtifacts.join(' + ')}!`);
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Erro ao gravar registros importados no Firestore.',
      );
    } finally {
      setPublishing(false);
      setPublishProgress('');
    }
  };

  return (
    <div className="border-2 border-[#E5B84B]/60 rounded-xl p-5 bg-gradient-to-b from-[#FFFDF5] to-white space-y-5 shadow-sm">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0B1B3A] text-[#F5C443] flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#0B1B3A]">
              Importador Inteligente de PDF → Questões, Simulados e Provas Comentadas
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Envie um PDF de prova OAB/FGV (ou cole o texto) e a IA extrai enunciados, alternativas A–D, disciplina, gabarito, artigo de lei e comentários — já pronto para gerar o Simulado.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          aria-label="Fechar importador PDF"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Mode Switcher */}
      <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-100 text-xs">
        <button
          type="button"
          onClick={() => {
            setInputMode('pdf');
            setErrorMsg(null);
          }}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md font-semibold transition-colors cursor-pointer ${
            inputMode === 'pdf' ? 'bg-[#0B1B3A] text-white' : 'text-slate-600 hover:text-[#0B1B3A]'
          }`}
        >
          <Upload className="w-3.5 h-3.5" />
          Enviar arquivo PDF
        </button>
        <button
          type="button"
          onClick={() => {
            setInputMode('text');
            setErrorMsg(null);
          }}
          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md font-semibold transition-colors cursor-pointer ${
            inputMode === 'text' ? 'bg-[#0B1B3A] text-white' : 'text-slate-600 hover:text-[#0B1B3A]'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          Colar texto do PDF (provas longas)
        </button>
      </div>

      {/* Input Area */}
      {inputMode === 'pdf' ? (
        <div className="space-y-2">
          <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-[#0B1B3A] rounded-xl p-6 bg-white transition-colors cursor-pointer text-center">
            <Upload className="w-7 h-7 text-[#0B1B3A] mb-2" />
            <span className="text-sm font-semibold text-[#0B1B3A]">
              {selectedFile ? selectedFile.name : 'Clique para selecionar um arquivo PDF da OAB'}
            </span>
            <span className="text-xs text-slate-500 mt-1">
              {selectedFile
                ? `${fileSizeMb.toFixed(2)} MB selecionado · Pronto para leitura com IA`
                : 'Aceita provas oficiais FGV, cadernos de questões ou apostilas em PDF (até 3,2 MB na Vercel / 10 MB no servidor)'}
            </span>
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
            />
          </label>
          {selectedFile && fileSizeMb > 3.2 && (
            <div className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs text-amber-900 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
              <span>
                Este PDF tem {fileSizeMb.toFixed(1)} MB. Na Vercel, uploads acima de 3,2 MB podem falhar — se precisar, copie o texto do PDF e use a aba <strong>Colar texto do PDF</strong>.
              </span>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-slate-700">
            Cole abaixo o texto copiado do PDF (enunciados, alternativas A-D e gabarito se houver)
          </label>
          <textarea
            rows={7}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Ex.: QUESTÃO 01 — João, advogado regularmente inscrito na OAB... A) ... B) ... C) ... D) ..."
            className="w-full rounded-lg border border-slate-200 bg-white p-3 text-xs font-mono focus:outline-none focus:border-[#0B1B3A]"
          />
          <p className="text-[11px] text-slate-500">
            Ideal para provas completas de 80 questões: cole blocos de 15 a 30 questões por vez para máxima precisão jurídica.
          </p>
        </div>
      )}

      {/* Extraction Settings */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Edição / Origem</label>
          <input
            type="text"
            value={examEdition}
            onChange={(e) => setExamEdition(e.target.value)}
            placeholder="Ex.: 42º Exame OAB"
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Ano</label>
          <input
            type="number"
            min={2000}
            max={2035}
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Questões por lote</label>
          <select
            value={maxQuestions}
            onChange={(e) => setMaxQuestions(Number(e.target.value))}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            <option value={10}>Até 10 questões</option>
            <option value={20}>Até 20 questões (Recomendado)</option>
            <option value={30}>Até 30 questões</option>
            <option value={40}>Até 40 questões</option>
          </select>
        </div>
        <div className="flex flex-col justify-end gap-2 pb-1 text-xs font-medium text-slate-700">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={generateComments}
              onChange={(e) => setGenerateComments(e.target.checked)}
            />
            Gerar comentários e artigos com IA
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={isFree}
              onChange={(e) => setIsFree(e.target.checked)}
            />
            Liberar no Plano Gratuito
          </label>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-900">
          {errorMsg}
        </div>
      )}

      {/* Step 1 CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <span className="text-xs text-slate-500">
          Após extrair, você revisa todas as questões antes de salvar no banco.
        </span>
        <button
          type="button"
          disabled={extracting || publishing}
          onClick={() => void handleExtract()}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B1B3A] hover:bg-[#132952] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
        >
          {extracting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-[#F5C443]" />
              Lendo PDF e estruturando questões...
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 text-[#F5C443]" />
              Extrair e Estruturar com IA
            </>
          )}
        </button>
      </div>

      {/* Step 2: Review & Publish Extracted Questions */}
      {extracted.length > 0 && (
        <div className="border-t border-slate-200 pt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-[#0B1B3A]">
                Pré-visualização ({selectedCount} de {extracted.length} selecionadas)
              </h4>
              <p className="text-xs text-slate-500">
                Revise disciplina e gabarito ou expanda qualquer questão antes de publicar.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setExtracted((prev) => prev.map((q) => ({ ...q, selected: true })))}
                className="px-2.5 py-1 rounded border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Marcar todas
              </button>
              <button
                type="button"
                onClick={() => setExtracted((prev) => prev.map((q) => ({ ...q, selected: false })))}
                className="px-2.5 py-1 rounded border border-slate-200 text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Desmarcar
              </button>
            </div>
          </div>

          {/* Extracted List */}
          <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
            {extracted.map((q, idx) => {
              const isOpen = expandedIdx === idx;
              return (
                <div
                  key={idx}
                  className={`rounded-lg border p-3.5 transition-colors ${
                    q.selected ? 'bg-white border-slate-200' : 'bg-slate-50 border-slate-200/70 opacity-65'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={q.selected}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setExtracted((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, selected: checked } : item)),
                          );
                        }}
                      />
                      <span className="font-mono text-xs font-bold text-[#0B1B3A] shrink-0">
                        Q{idx + 1}
                      </span>
                      <select
                        value={q.discipline}
                        onChange={(e) => {
                          const val = e.target.value;
                          setExtracted((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, discipline: val } : item)),
                          );
                        }}
                        className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold text-[#0B1B3A]"
                      >
                        {OAB_DISCIPLINES.map((d) => (
                          <option key={d.name} value={d.name}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                      <span className="text-xs text-slate-500 truncate">{q.subject}</span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <label className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                        Gabarito:
                        <select
                          value={q.correctOption}
                          onChange={(e) => {
                            const val = e.target.value as 'A' | 'B' | 'C' | 'D';
                            setExtracted((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, correctOption: val } : item)),
                            );
                          }}
                          className="rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-xs font-bold text-emerald-900"
                        >
                          <option value="A">A</option>
                          <option value="B">B</option>
                          <option value="C">C</option>
                          <option value="D">D</option>
                        </select>
                      </label>
                      <button
                        type="button"
                        onClick={() => setExpandedIdx(isOpen ? null : idx)}
                        className="p-1 rounded hover:bg-slate-100 text-slate-600 cursor-pointer"
                        aria-label="Expandir questão"
                      >
                        {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 mt-2 line-clamp-2">{q.statement}</p>

                  {isOpen && (
                    <div className="mt-3 pt-3 border-t border-slate-100 space-y-2.5 text-xs">
                      <p className="text-slate-800 leading-relaxed whitespace-pre-line">{q.statement}</p>
                      <div className="space-y-1.5">
                        {q.alternatives.map((alt) => (
                          <div
                            key={alt.letter}
                            className={`rounded-md px-2.5 py-1.5 border ${
                              alt.letter === q.correctOption
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-950 font-medium'
                                : 'bg-slate-50 border-slate-200 text-slate-700'
                            }`}
                          >
                            <strong>{alt.letter})</strong> {alt.text}
                          </div>
                        ))}
                      </div>
                      <div className="rounded-md bg-[#FEFCE8] border border-amber-200 p-2.5 space-y-1 text-slate-800">
                        <p>
                          <strong>Fundamentação:</strong> {q.legalBasis} · <strong>{q.lawArticle}</strong>
                        </p>
                        <p>
                          <strong>Comentário:</strong> {q.explanation}
                        </p>
                        {q.memoryTip && (
                          <p>
                            <strong>Dica de prova:</strong> {q.memoryTip}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Auto-create Simulado & Prova Comentada */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 rounded-xl bg-slate-50 border border-slate-200 p-4">
            <div className="space-y-2.5">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#0B1B3A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={createMock}
                  onChange={(e) => setCreateMock(e.target.checked)}
                />
                Criar Simulado automático com estas questões
              </label>
              {createMock && (
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={mockTitle}
                    onChange={(e) => setMockTitle(e.target.value)}
                    placeholder="Título do simulado"
                    className="col-span-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    min={10}
                    max={300}
                    value={mockDuration}
                    onChange={(e) => setMockDuration(Number(e.target.value))}
                    placeholder="Min"
                    title="Duração em minutos"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs tabular-nums"
                  />
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#0B1B3A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={createCommented}
                  onChange={(e) => setCreateCommented(e.target.checked)}
                />
                Registrar também em Provas Comentadas
              </label>
              {createCommented && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={commentedTitle}
                    onChange={(e) => setCommentedTitle(e.target.value)}
                    placeholder="Título da prova comentada"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={commentedExamType}
                    onChange={(e) => setCommentedExamType(e.target.value)}
                    placeholder="Tipo (ex.: Branca)"
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Publish Action */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-600">
              {publishProgress || `Pronto para gravar ${selectedCount} questão(ões) no banco oficial.`}
            </span>
            <button
              type="button"
              disabled={publishing || selectedCount === 0}
              onClick={() => void handlePublishAll()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#EAB308] hover:bg-[#FACC15] text-[#0B1B3A] text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              {publishing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Publicando...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  Publicar no Banco
                  {createMock ? ' + Simulado' : ''}
                  {createCommented ? ' + Prova Comentada' : ''}
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
