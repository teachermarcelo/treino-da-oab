import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Ocorreu um erro inesperado na interface.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B1B3A] text-white flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#10254D] border border-white/10 rounded-xl p-8 space-y-5">
            <div className="flex items-center gap-3 text-[#EAB308]">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-xl font-semibold text-white">Algo interrompeu esta tela</h2>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed">
              Identificamos uma falha temporária ao carregar seus dados. Seus registros salvos permanecem protegidos.
            </p>
            <div className="text-xs font-mono bg-[#061024] border border-white/10 rounded-lg p-3 text-slate-400 break-words">
              {this.state.message.slice(0, 280)}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#EAB308] text-[#0B1B3A] font-semibold text-sm hover:bg-[#FACC15] transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              Recarregar plataforma
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
