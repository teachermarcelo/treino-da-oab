import React from 'react';
import { Scale } from 'lucide-react';

interface BrandMarkProps {
  variant?: 'light' | 'dark' | 'adaptive';
  layout?: 'horizontal' | 'stacked';
  onClick?: () => void;
}

export const BrandMark: React.FC<BrandMarkProps> = ({
  variant = 'light',
  layout = 'horizontal',
  onClick,
}) => {
  const titleColor =
    variant === 'light'
      ? 'text-white'
      : variant === 'dark'
      ? 'text-[#0B1B3A]'
      : 'text-[#0B1B3A] dark:text-white';

  const subColor =
    variant === 'light'
      ? 'text-slate-200'
      : variant === 'dark'
      ? 'text-[#0B1B3A]'
      : 'text-[#0B1B3A] dark:text-slate-200';

  if (layout === 'stacked') {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`flex flex-col items-center gap-2 text-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F5C443] rounded-lg ${
          onClick ? 'cursor-pointer' : 'cursor-default'
        }`}
      >
        <span className="w-14 h-14 rounded-full bg-gradient-to-b from-[#132C5C] to-[#081633] border-2 border-[#E5B84B] shadow-[0_0_20px_rgba(234,179,8,0.22)] flex items-center justify-center shrink-0">
          <Scale className="w-7 h-7 text-[#F5C443]" strokeWidth={1.8} />
        </span>
        <span className="leading-none">
          <span className={`block text-[11px] font-bold tracking-[0.2em] uppercase ${subColor}`}>
            TREINO DA
          </span>
          <span className={`block text-3xl font-extrabold tracking-tight mt-0.5 ${titleColor}`}>
            OAB
          </span>
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F5C443] rounded-md ${
        onClick ? 'cursor-pointer' : 'cursor-default'
      }`}
    >
      <span className="w-10 h-10 rounded-full bg-gradient-to-b from-[#132C5C] to-[#081633] border-2 border-[#E5B84B] flex items-center justify-center shrink-0">
        <Scale className="w-5 h-5 text-[#F5C443]" strokeWidth={1.9} />
      </span>
      <span className="leading-none">
        <span className={`block text-[10px] font-bold tracking-[0.18em] uppercase ${subColor}`}>
          TREINO DA
        </span>
        <span className={`block text-xl font-extrabold tracking-tight mt-0.5 ${titleColor}`}>
          OAB
        </span>
      </span>
    </button>
  );
};
