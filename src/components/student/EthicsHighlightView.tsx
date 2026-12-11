import React, { useState } from 'react';
import { ArrowRight, BookOpen, CheckCircle2, Scale, Sparkles } from 'lucide-react';
import { ETHICS_MODULES } from '../../data/oabSeedData';
import { useOabData } from '../../context/OabDataContext';

interface EthicsHighlightViewProps {
  onGoToEthicsQuestions: () => void;
  onGoToMocks: () => void;
  onAskProfessor: (prompt: string) => void;
}

export const EthicsHighlightView: React.FC<EthicsHighlightViewProps> = ({
  onGoToEthicsQuestions,
  onGoToMocks,
  onAskProfessor,
}) => {
  const { answers } = useOabData();
  const [activeId, setActiveId] = useState(ETHICS_MODULES[0].id);
  const [completedModules, setCompletedModules] = useState<Record<string, boolean>>({});

  const activeModule = ETHICS_MODULES.find((m) => m.id === activeId) || ETHICS_MODULES[0];
  const ethicsAnswers = answers.filter((a) => a.discipline === 'Ética Profissional');
  const ethicsCorrect = ethicsAnswers.filter((a) => a.isCorrect).length;
  const ethicsPct = ethicsAnswers.length > 0 ? Math.round((ethicsCorrect / ethicsAnswers.length) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Hero Header */}
      <div className="bg-[#0B1B3A] text-white rounded-xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <p className="text-xs font-semibold text-[#EAB308] flex items-center gap-1.5">
            <Scale className="w-4 h-4" />
            DESTAQUE DA 1ª FASE · 8 QUESTÕES NO EDITAL (20% DA NOTA DE CORTE)
          </p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold">
            Trilha Mestre da Ética Profissional
          </h1>
          <p className="text-sm text-slate-300 leading-relaxed">
            Domine o Estatuto da Advocacia (Lei nº 8.906/1994), Regulamento Geral e Código de Ética com trilhas objetivas, mapas mentais e baterias exclusivas.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="bg-white/10 border border-white/15 rounded-lg px-4 py-3 text-center">
            <p className="text-[11px] text-slate-300">Seu acerto em Ética</p>
            <p className="font-mono text-2xl font-semibold text-[#EAB308] tabular-nums">
              {ethicsAnswers.length > 0 ? `${ethicsPct}%` : '—'}
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToEthicsQuestions}
            className="px-4 py-3 rounded-lg bg-[#EAB308] text-[#0B1B3A] text-xs font-semibold hover:bg-[#FACC15] transition-colors inline-flex items-center gap-1.5 cursor-pointer"
          >
            Resolver questões de Ética
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive Split: Study Track List + Mind Map & Key Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-1.5">
          <p className="text-xs font-semibold text-slate-500 px-2 pb-2">
            Trilhas do Estatuto & Código de Ética ({ETHICS_MODULES.length} módulos)
          </p>
          {ETHICS_MODULES.map((mod, idx) => {
            const isSelected = mod.id === activeModule.id;
            const isDone = Boolean(completedModules[mod.id]);
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => setActiveId(mod.id)}
                className={`w-full text-left p-3 rounded-lg transition-colors flex items-start justify-between gap-2 cursor-pointer ${
                  isSelected
                    ? 'bg-[#0B1B3A] text-white'
                    : 'hover:bg-slate-50 text-[#0F172A]'
                }`}
              >
                <div className="space-y-0.5">
                  <p className={`text-xs font-semibold ${isSelected ? 'text-[#EAB308]' : 'text-slate-400'}`}>
                    {String(idx + 1).padStart(2, '0')}. {mod.weight}
                  </p>
                  <p className="text-sm font-semibold leading-snug">{mod.title}</p>
                </div>
                {isDone && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-1" />}
              </button>
            );
          })}
        </div>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 sm:p-7 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="space-y-1">
              <p className="text-xs font-mono text-[#B8860B] font-semibold">{activeModule.lawRef}</p>
              <h2 className="font-editorial text-2xl font-semibold text-[#0B1B3A]">{activeModule.title}</h2>
              <p className="text-sm text-slate-600">{activeModule.summary}</p>
            </div>
            <button
              type="button"
              onClick={() =>
                setCompletedModules((prev) => ({ ...prev, [activeModule.id]: !prev[activeModule.id] }))
              }
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                completedModules[activeModule.id]
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : 'border-slate-300 text-[#0B1B3A] hover:bg-slate-50'
              }`}
            >
              {completedModules[activeModule.id] ? 'Módulo revisado' : 'Marcar como revisado'}
            </button>
          </div>

          {/* Interactive Mind Map Visual */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-[#0B1B3A]">Mapa Mental Rápido — Pontos-Chave</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {activeModule.mindMapNodes.map((node) => (
                <div
                  key={node.label}
                  className="bg-[#F8FAFC] border border-slate-200 rounded-lg p-4 space-y-1.5"
                >
                  <p className="text-xs font-semibold text-[#0B1B3A]">{node.label}</p>
                  <p className="text-xs text-slate-600 leading-relaxed">{node.detail}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Core Legal Rules */}
          <div className="space-y-3">
            <p className="text-xs font-semibold text-[#0B1B3A] flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-[#B8860B]" />
              Regras de Ouro cobradas pela FGV
            </p>
            <ul className="space-y-2.5">
              {activeModule.keyPoints.map((pt) => (
                <li
                  key={pt}
                  className="text-sm text-slate-700 leading-relaxed bg-white border border-slate-200 rounded-lg p-3.5"
                >
                  {pt}
                </li>
              ))}
            </ul>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onGoToMocks}
              className="px-4 py-2.5 rounded-lg bg-[#0B1B3A] text-white text-xs font-semibold hover:bg-[#132952] cursor-pointer"
            >
              Fazer Simulado Exclusivo de Ética
            </button>
            <button
              type="button"
              onClick={() =>
                onAskProfessor(
                  `Faça uma revisão rápida em tópicos e crie 1 questão inédita estilo FGV sobre "${activeModule.title}" (${activeModule.lawRef}).`,
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-[#EAB308] bg-[#FEFCE8] text-[#0B1B3A] text-xs font-semibold hover:bg-[#FEF9C3] cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#B8860B]" />
              Revisar este tópico com o Professor OAB
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
