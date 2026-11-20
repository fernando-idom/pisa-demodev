import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RotateCw } from 'lucide-react';
import { PisaHexMark } from './PisaLogo';
import { Button } from './ui/button';

export interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    error: null,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary capturó un error:', error, errorInfo);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        <main
          role="alert"
          className="w-full max-w-md bg-card border border-border rounded-xl p-8 shadow-sm space-y-5"
        >
          <div className="flex items-center gap-3">
            <PisaHexMark size={32} />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground leading-tight">PiSA Texcoco</p>
              <p className="text-sm-pisa text-muted-foreground leading-tight">
                Gestor de documentos
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <h1 className="text-h2 text-foreground">Ocurrió un error inesperado</h1>
            <p className="text-sm text-muted-foreground">
              Se produjo una falla en la interfaz. Recarga la aplicación para continuar.
            </p>
          </div>

          {this.state.error?.message && (
            <p className="rounded-lg border border-destructive-border bg-destructive-subtle px-3.5 py-2.5 text-sm-pisa font-mono-code text-destructive-text break-words">
              {this.state.error.message}
            </p>
          )}

          <Button size="lg" className="w-full" onClick={() => window.location.reload()}>
            <RotateCw className="h-4 w-4" aria-hidden="true" />
            Recargar aplicación
          </Button>
        </main>
      </div>
    );
  }
}
