import React from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface ThemeToggleProps {
  compact?: boolean;
  tone?: 'dark-surface' | 'adaptive';
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({ compact = false, tone = 'adaptive' }) => {
  const { isDark, toggleTheme } = useTheme();

  const surfaceClass =
    tone === 'dark-surface'
      ? 'bg-white/10 hover:bg-white/15 border-white/15 text-slate-100'
      : 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-[#0B1B3A] dark:bg-[#11264D] dark:hover:bg-[#183366] dark:border-white/15 dark:text-slate-100';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={isDark ? 'Alternar para Modo Claro' : 'Alternar para Modo Escuro'}
      aria-label={isDark ? 'Alternar para Modo Claro' : 'Alternar para Modo Escuro'}
      className={`inline-flex items-center gap-1.5 rounded-lg border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
        compact ? 'p-2' : 'px-3 py-1.5 text-xs font-semibold'
      } ${surfaceClass}`}
    >
      {isDark ? (
        <>
          <Sun className="w-4 h-4 text-[#F5C443]" />
          {!compact && <span>Claro</span>}
        </>
      ) : (
        <>
          <Moon className="w-4 h-4 text-[#0B1B3A] dark:text-[#F5C443]" />
          {!compact && <span>Escuro</span>}
        </>
      )}
    </button>
  );
};
