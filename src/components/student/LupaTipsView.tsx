import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Eye,
  Filter,
  Lightbulb,
  RefreshCw,
  Scissors,
  Search,
  Sparkles,
  Target,
} from 'lucide-react';
import { useOabData } from '../../context/OabDataContext';
import {
  analyzeQuestionWithLupa,
  highlightTextWithLupa,
  LUPA_NOISE_PATTERNS_GUIDE,
  LUPA_PRIORITY_WORDS,
  LUPA_Q7_47_EXAMPLE,
  LUPA_STEPS,
  LUPA_TRAP_WORDS,
  type LupaHighlightOptions,
} from '../../utils/lupaAnalyzer';

interface LupaTipsViewProps {
  onGoToQuestionBank: () => void;
}

export const LupaHighlightedText: React.FC<{
  text: string;
  options?: LupaHighlightOptions;
  className?: string;
}> = ({ text, options, className }) => {
  const segments = useMemo(() => highlightTextWithLupa(text, options), [text, options]);

  return (
    <span className={className}>
      {segments.map((seg, i) => {
        if (seg.kind === 'command') {
          return (
            <mark
              key={i}
              title={seg.tip}
              className="bg-blue-100 text-blue-950 font-semibold px-1 py-0.5 rounded border-b-2 border-blue-500"
            >
              {seg.text}
            </mark>
          );
        }
        if (seg.kind === 'trap') {
          return (
            <mark
              key={i}
              title={seg.tip}
              className="bg-red-100 text-red-900 font-bold underline decoration-red-600 decoration-2 px-1 py-0.5 rounded"
            >
              {seg.text}
            </mark>
          );
        }
        if (seg.kind === 'noise') {
          return (
            <span
              key={i}
              title={seg.tip}
              className="line-through decoration-slate-400 text-slate-400 bg-slate-100 px-1 rounded"
            >
              {seg.text}
            </span>
          );
        }
        if (seg.kind === 'priority') {
          return (
            <mark
              key={i}
              title={seg.tip}
              className="bg-emerald-100 text-emerald-950 font-semibold px-1 py-0.5 rounded"
            >
              {seg.text}
            </mark>
          );
        }
        return <React.Fragment key={i}>{seg.text}</React.Fragment>;
      })}
    </span>
  );
};

export const LupaTipsView: React.FC<LupaTipsViewProps> = ({ onGoToQuestionBank }) => {
  const { questions } = useOabData();

  const [guideTab, setGuideTab] = useState<'armadilhas' | 'prioridades' | 'anular'>('armadilhas');
  const [labText, setLabText] = useState(LUPA_Q7_47_EXAMPLE.statement);
  const [sampleCursor, setSampleCursor] = useState(0);
  const [lenses, setLenses] = useState({
    showCommand: true,
    showTraps: true,
    showNoise: true,
    showPriority: true,
  });

  const labAnalysis = useMemo(() => analyzeQuestionWithLupa(labText), [labText]);

  const handleLoadRealQuestion = () => {
    if (questions.length === 0) {
      setLabText(LUPA_Q7_47_EXAMPLE.statement);
      return;
    }
    const nextIdx = sampleCursor % questions.length;
    const q = questions[nextIdx];
    const combined = `${q.statement}\n\n${q.alternatives.map((a) => `${a.letter}) ${a.text}`).join('\n')}`;
    setLabText(combined);
    setSampleCursor(nextIdx + 1);
  };

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="bg-[#0B1B3A] text-white rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2.5 max-w-3xl">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F5C443]">
            <Search className="w-4 h-4" />
            Técnica de Leitura FGV · 1ª Fase OAB
          </div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-white">
            Dicas de Prova &amp; Método LUPA — Leia a questão do jeito certo
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Aprenda a localizar o comando primeiro, sublinhar palavras-armadilha que vêm para enganar, riscar o enfeite do enunciado e priorizar os termos jurídicos que entregam o gabarito.
          </p>
        </div>
        <button
          type="button"
          onClick={onGoToQuestionBank}
          className="px-5 py-3 rounded-xl bg-[#EAB308] hover:bg-[#FACC15] text-[#0B1B3A] text-xs font-extrabold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
        >
          <BookOpen className="w-4 h-4" />
          Praticar com Modo LUPA no Banco
        </button>
      </div>

      {/* 4 LUPA Step Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {LUPA_STEPS.map((step) => (
          <div
            key={step.letter}
            className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-3"
          >
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <div
                  className={`w-11 h-11 rounded-xl border ${step.accentBg} ${step.accentBorder} ${step.accentText} font-editorial text-2xl font-bold flex items-center justify-center shrink-0`}
                >
                  {step.letter}
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#0B1B3A]">{step.title}</h2>
                  <p className="text-xs font-medium text-slate-500">{step.subtitle}</p>
                </div>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">{step.description}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Worked Example: Q7 do 47º Exame */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#B8860B]">Exemplo Real Aplicado</p>
            <h2 className="font-editorial text-xl font-semibold text-[#0B1B3A] mt-0.5">
              {LUPA_Q7_47_EXAMPLE.title}
            </h2>
          </div>
          <span className="px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-900">
            Gabarito: B · EAOAB, art. 35
          </span>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 text-sm text-slate-800 leading-relaxed">
          <LupaHighlightedText text={LUPA_Q7_47_EXAMPLE.statement} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {LUPA_Q7_47_EXAMPLE.steps.map((st) => (
            <div key={st.letter} className="rounded-lg border border-slate-200 p-3.5 bg-white flex items-start gap-3">
              <span className="w-7 h-7 rounded-lg bg-[#0B1B3A] text-[#F5C443] font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                {st.letter}
              </span>
              <div className="space-y-0.5 text-xs">
                <p className="font-bold text-[#0B1B3A]">{st.label}</p>
                <p className="text-slate-700 leading-relaxed">{st.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 3 Practical Dictionaries: Armadilhas / Prioritárias / O que Anular */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0B1B3A] flex items-center gap-2">
              <Lightbulb className="w-4 h-4 text-[#D4A017]" />
              Mapa de Palavras da Banca FGV
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Saiba exatamente o que circular como armadilha, o que priorizar e o que anular do enunciado.
            </p>
          </div>
          <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setGuideTab('armadilhas')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                guideTab === 'armadilhas' ? 'bg-red-700 text-white' : 'text-slate-700 hover:bg-white'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Palavras-Armadilha
            </button>
            <button
              type="button"
              onClick={() => setGuideTab('prioridades')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                guideTab === 'prioridades' ? 'bg-emerald-700 text-white' : 'text-slate-700 hover:bg-white'
              }`}
            >
              <Target className="w-3.5 h-3.5" />
              Palavras Prioritárias
            </button>
            <button
              type="button"
              onClick={() => setGuideTab('anular')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                guideTab === 'anular' ? 'bg-[#0B1B3A] text-white' : 'text-slate-700 hover:bg-white'
              }`}
            >
              <Scissors className="w-3.5 h-3.5" />
              O que Anular (Ruído)
            </button>
          </div>
        </div>

        {guideTab === 'armadilhas' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {LUPA_TRAP_WORDS.map((item) => (
              <div key={item.word} className="rounded-xl border border-red-200 bg-red-50/40 p-4 space-y-1.5">
                <p className="text-xs font-extrabold text-red-900">{item.word}</p>
                <p className="text-xs text-slate-700 leading-relaxed">{item.danger}</p>
                <p className="text-[11px] text-red-800/90 font-medium pt-1 border-t border-red-200/60">
                  {item.example}
                </p>
              </div>
            ))}
          </div>
        )}

        {guideTab === 'prioridades' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {LUPA_PRIORITY_WORDS.map((item) => (
              <div key={item.category} className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-1.5">
                <p className="text-xs font-extrabold text-emerald-950">{item.category}</p>
                <p className="text-xs font-mono font-semibold text-emerald-900 bg-white/80 rounded px-2 py-1 border border-emerald-200/70">
                  {item.terms}
                </p>
                <p className="text-xs text-slate-700 leading-relaxed">{item.why}</p>
              </div>
            ))}
          </div>
        )}

        {guideTab === 'anular' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {LUPA_NOISE_PATTERNS_GUIDE.map((item) => (
              <div key={item.item} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-1.5">
                <p className="text-xs font-bold text-[#0B1B3A] line-through decoration-slate-400">
                  {item.item}
                </p>
                <p className="text-xs text-slate-700 leading-relaxed flex items-start gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                  <span>{item.action}</span>
                </p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Interactive Live Raio-X LUPA Lab */}
      <div className="bg-white border-2 border-[#EAB308]/60 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0B1B3A] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#D4A017]" />
              Raio-X LUPA Interativo — Teste em Qualquer Questão
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Cole qualquer enunciado abaixo ou carregue uma questão real do banco para ver o método LUPA em ação.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLoadRealQuestion}
              className="px-3.5 py-2 rounded-lg bg-[#0B1B3A] hover:bg-[#132952] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#F5C443]" />
              Carregar questão real do Banco
            </button>
            <button
              type="button"
              onClick={() => setLabText(LUPA_Q7_47_EXAMPLE.statement)}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Exemplo Q7 (47º)
            </button>
          </div>
        </div>

        {/* Lens Toggles */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-600 inline-flex items-center gap-1 mr-1">
            <Filter className="w-3.5 h-3.5" />
            Lentes ativas:
          </span>
          <button
            type="button"
            onClick={() => setLenses((p) => ({ ...p, showCommand: !p.showCommand }))}
            className={`px-2.5 py-1 rounded-md border font-semibold cursor-pointer ${
              lenses.showCommand
                ? 'bg-blue-100 border-blue-400 text-blue-950'
                : 'bg-white border-slate-200 text-slate-500'
            }`}
          >
            L · Comando
          </button>
          <button
            type="button"
            onClick={() => setLenses((p) => ({ ...p, showTraps: !p.showTraps }))}
            className={`px-2.5 py-1 rounded-md border font-semibold cursor-pointer ${
              lenses.showTraps
                ? 'bg-red-100 border-red-400 text-red-900'
                : 'bg-white border-slate-200 text-slate-500'
            }`}
          >
            U · Armadilhas
          </button>
          <button
            type="button"
            onClick={() => setLenses((p) => ({ ...p, showNoise: !p.showNoise }))}
            className={`px-2.5 py-1 rounded-md border font-semibold cursor-pointer ${
              lenses.showNoise
                ? 'bg-slate-200 border-slate-400 text-slate-800 line-through'
                : 'bg-white border-slate-200 text-slate-500'
            }`}
          >
            P · Ruído (Anular)
          </button>
          <button
            type="button"
            onClick={() => setLenses((p) => ({ ...p, showPriority: !p.showPriority }))}
            className={`px-2.5 py-1 rounded-md border font-semibold cursor-pointer ${
              lenses.showPriority
                ? 'bg-emerald-100 border-emerald-400 text-emerald-950'
                : 'bg-white border-slate-200 text-slate-500'
            }`}
          >
            A · Núcleo Prioritário
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Texto original da questão (editável)
            </label>
            <textarea
              rows={7}
              value={labText}
              onChange={(e) => setLabText(e.target.value)}
              placeholder="Cole aqui qualquer enunciado e alternativas da OAB..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs leading-relaxed focus:outline-none focus:bg-white focus:border-[#0B1B3A]"
            />
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#0B1B3A] flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5 text-[#D4A017]" />
              Leitura com Raio-X LUPA
            </p>
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs leading-relaxed min-h-[168px] whitespace-pre-line">
              <LupaHighlightedText text={labText} options={lenses} />
            </div>
          </div>
        </div>

        {/* Instant LUPA Summary Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
          <div className="rounded-lg bg-blue-50 border border-blue-200 p-3 space-y-1">
            <p className="font-bold text-blue-950">L · Comando detectado</p>
            <p className="text-blue-900">
              {labAnalysis.commandSentence
                ? labAnalysis.commandSentence
                : 'Leia sempre a última frase do enunciado.'}
            </p>
            {labAnalysis.commandType === 'incorreta' && (
              <p className="text-[11px] font-bold text-red-700">
                Alerta: comando pede a INCORRETA / EXCEÇÃO!
              </p>
            )}
          </div>
          <div className="rounded-lg bg-red-50 border border-red-200 p-3 space-y-1">
            <p className="font-bold text-red-900">
              U · Armadilhas encontradas ({labAnalysis.trapsFound.length})
            </p>
            <p className="text-red-800">
              {labAnalysis.trapsFound.length > 0
                ? labAnalysis.trapsFound.join(' · ')
                : 'Nenhuma palavra-armadilha clássica detectada no trecho.'}
            </p>
          </div>
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 space-y-1">
            <p className="font-bold text-emerald-950">
              A · Palavras prioritárias ({labAnalysis.prioritiesFound.length})
            </p>
            <p className="text-emerald-900">
              {labAnalysis.prioritiesFound.length > 0
                ? labAnalysis.prioritiesFound.join(' · ')
                : 'Foque nos fatos jurídicos e na lei seca aplicável.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
