import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  public state: State = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): State {
    let message = 'Ocurrió un error inesperado en la aplicación.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed?.error) message = `Error de permisos o datos: ${parsed.error}`;
    } catch {
      if (error.message) message = error.message;
    }
    return { hasError: true, message };
  }

  public componentDidCatch(error: Error): void {
    console.error('UI ErrorBoundary:', error);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 text-slate-900">
            <h2 className="text-lg font-bold font-display">No se pudo cargar esta vista</h2>
            <p className="text-sm text-slate-600 mt-2">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 px-4 py-2 text-sm font-medium bg-[#0B192C] text-white rounded-lg hover:bg-[#142b47] transition-colors"
            >
              Recargar aplicación
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
