import React, { useMemo } from 'react';
import { Award, BarChart3, CheckCircle2, ChevronRight, Lock } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useOabData } from '../../context/OabDataContext';
import { GAMIFICATION_ACHIEVEMENTS, OAB_DISCIPLINES } from '../../data/oabSeedData';

interface PerformanceViewProps {
  onOpenUpgrade: () => void;
  onSelectDiscipline: (discipline: string) => void;
}

export const PerformanceView: React.FC<PerformanceViewProps> = ({
  onOpenUpgrade,
  onSelectDiscipline,
}) => {
  const { answers, mockAttempts, profile, isPremiumActive } = useOabData();

  const disciplineRows = useMemo(() => {
    const map = new Map<string, { total: number; correct: number }>();
    answers.forEach((a) => {
      const cur = map.get(a.discipline) || { total: 0, correct: 0 };
      cur.total += 1;
      if (a.isCorrect) cur.correct += 1;
      map.set(a.discipline, cur);
    });

    return OAB_DISCIPLINES.map((d) => {
      const stat = map.get(d.name) || { total: 0, correct: 0 };
      const pct = stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0;
      return {
        discipline: d.name,
        shortName: d.name.replace('Direito ', '').replace('Processo ', 'Proc. ').slice(0, 14),
        weight: d.editalWeight,
        total: stat.total,
        correct: stat.correct,
        pct,
      };
    });
  }, [answers]);

  const activeChartRows = disciplineRows.filter((r) => r.total > 0);
  const ethicsCorrect = answers.filter((a) => a.discipline === 'Ética Profissional' && a.isCorrect).length;
  const bestMockPercent = mockAttempts.reduce((max, m) => Math.max(max, m.scorePercent), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B1B3A]">
            Meu Desempenho e Estatísticas
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Diagnóstico analítico por disciplina comparado ao peso oficial das 80 questões do edital da OAB.
          </p>
        </div>
        <p className="font-mono text-xs text-slate-500 tabular-nums">
          XP acumulado: <strong className="text-[#0B1B3A]">{profile?.xpPoints ?? 0} XP</strong>
        </p>
      </div>

      {/* Discipline Bar Chart */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-[#0B1B3A] flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#B8860B]" />
            Aproveitamento por disciplina (%)
          </h2>
          {!isPremiumActive && (
            <button
              type="button"
              onClick={onOpenUpgrade}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B8860B] hover:underline cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" /> Liberar relatórios avançados
            </button>
          )}
        </div>

        {activeChartRows.length === 0 ? (
          <p className="text-sm text-slate-500 py-8 text-center">
            Responda questões ou finalize simulados para visualizar o gráfico de desempenho por disciplina.
          </p>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={activeChartRows}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="shortName" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar
                  dataKey="pct"
                  name="Aproveitamento (%)"
                  fill="#0B1B3A"
                  radius={[4, 4, 0, 0]}
                  className="cursor-pointer"
                  onClick={(entry) => {
                    const disc = (entry as { discipline?: string })?.discipline;
                    if (disc) onSelectDiscipline(disc);
                  }}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Full 20-Discipline Matrix Table (Clickable) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[#0B1B3A]">Matriz Completa das 20 Disciplinas da 1ª Fase</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Clique em qualquer disciplina para abrir imediatamente o Banco de Questões filtrado nessa matéria.
            </p>
          </div>
          <span className="text-xs text-slate-500 font-mono shrink-0">Total do edital: 80 questões</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th className="py-3 px-6">Disciplina</th>
                <th className="py-3 px-4 text-right">Peso Edital</th>
                <th className="py-3 px-4 text-right">Respondidas</th>
                <th className="py-3 px-4 text-right">Acertos</th>
                <th className="py-3 px-6 text-right">Status</th>
                <th className="py-3 pr-5 pl-2 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {disciplineRows.map((row) => (
                <tr
                  key={row.discipline}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectDiscipline(row.discipline)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectDiscipline(row.discipline);
                    }
                  }}
                  className="hover:bg-[#FEFCE8]/70 cursor-pointer transition-colors group focus:outline-none focus:bg-[#FEFCE8]"
                >
                  <td className="py-3 px-6 font-medium text-[#0B1B3A] group-hover:text-[#B45309] transition-colors">
                    {row.discipline}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums">
                    {row.weight} q
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums">{row.total}</td>
                  <td className="py-3 px-4 text-right font-mono text-xs text-slate-800 tabular-nums">
                    {row.correct}
                  </td>
                  <td className="py-3 px-6 text-right font-mono text-xs font-semibold tabular-nums">
                    {row.total === 0 ? (
                      <span className="text-slate-400">Sem treino</span>
                    ) : row.pct >= 65 ? (
                      <span className="text-emerald-700">{row.pct}% · Verde</span>
                    ) : row.pct >= 50 ? (
                      <span className="text-amber-700">{row.pct}% · Amarelo</span>
                    ) : (
                      <span className="text-red-700">{row.pct}% · Vermelho</span>
                    )}
                  </td>
                  <td className="py-3 pr-5 pl-2 text-right whitespace-nowrap">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1B3A] group-hover:text-[#B45309]">
                      Treinar
                      <ChevronRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Gamification Achievements */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <h3 className="text-base font-semibold text-[#0B1B3A] flex items-center gap-2">
          <Award className="w-4 h-4 text-[#B8860B]" />
          Quadro de Conquistas e Medalhas
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {GAMIFICATION_ACHIEVEMENTS.map((ach) => {
            const unlocked = ach.check({
              totalAnswered: answers.length > 0 ? answers.length : (profile?.totalAnswered ?? 0),
              totalCorrect:
                answers.length > 0
                  ? answers.filter((a) => a.isCorrect).length
                  : (profile?.totalCorrect ?? 0),
              streakDays: profile?.streakDays ?? 0,
              ethicsCorrect,
              mocksCompleted: mockAttempts.length,
              bestMockPercent,
            });
            return (
              <div
                key={ach.code}
                className={`p-4 rounded-xl border ${
                  unlocked ? 'bg-[#FEFCE8] border-[#EAB308]/60' : 'bg-slate-50 border-slate-200 opacity-75'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#0B1B3A]">{ach.title}</span>
                  {unlocked ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                  ) : (
                    <span className="font-mono text-[11px] text-slate-400">+{ach.xp} XP</span>
                  )}
                </div>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{ach.description}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
