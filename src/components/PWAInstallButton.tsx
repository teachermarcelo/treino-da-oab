import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'navy' | 'gold' | 'subtle' | 'adaptive';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ variant = 'subtle' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const baseClass =
    variant === 'gold'
      ? 'bg-[#EAB308] text-[#0B1B3A] hover:bg-[#FACC15]'
      : variant === 'navy'
      ? 'bg-[#0B1B3A] text-white hover:bg-[#132952]'
      : variant === 'adaptive'
      ? 'bg-slate-100 text-[#0B1B3A] hover:bg-slate-200 border border-slate-200 dark:bg-[#11264D] dark:text-slate-100 dark:hover:bg-[#183366] dark:border-white/15'
      : 'bg-white/10 text-white hover:bg-white/15 border border-white/15';

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${baseClass}`}
      >
        <Download className="w-3.5 h-3.5" />
        Instalar aplicativo
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${baseClass}`}
      >
        <Smartphone className="w-3.5 h-3.5" />
        {isIOS ? 'Instalar no iPhone' : 'App no celular'}
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 bg-[#061024]/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white text-[#0F172A] rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-base font-semibold text-[#0B1B3A]">Instalar TREINO DA OAB no celular</h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="Fechar instruções"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <ol className="text-sm text-slate-600 space-y-2 list-decimal list-inside leading-relaxed">
                <li>Toque no ícone <strong>Compartilhar</strong> na barra do Safari.</li>
                <li>Role para baixo e escolha <strong>Adicionar à Tela de Início</strong>.</li>
                <li>Toque em <strong>Adicionar</strong> para estudar em tela cheia.</li>
              </ol>
            ) : (
              <ol className="text-sm text-slate-600 space-y-2 list-decimal list-inside leading-relaxed">
                <li>Abra o menu do navegador (três pontos no canto superior).</li>
                <li>Selecione <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong>.</li>
                <li>O TREINO DA OAB funcionará como aplicativo dedicado no seu celular ou computador.</li>
              </ol>
            )}
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 rounded-lg bg-[#0B1B3A] text-white text-sm font-semibold hover:bg-[#132952] transition-colors cursor-pointer"
            >
              Entendi
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-[#B45309] text-white px-3.5 py-2 text-xs font-medium shadow-md"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Modo offline — exibindo conteúdo salvo em cache.</span>
    </div>
  );
};
