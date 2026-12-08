import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RotateCw } from 'lucide-react';
import { PisaLogo } from './PisaLogo';
import { Button } from './ui/button';
import { Card } from './ui/card';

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
        <main role="alert" className="w-full max-w-md">
          <Card className="p-8 gap-5 shadow-sm">
            <div className="flex items-center gap-3">
              <PisaLogo height={36} />
              <div className="min-w-0 border-l border-border pl-3">
                <p className="text-sm font-semibold text-foreground leading-tight">Planta Texcoco</p>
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
              <details className="rounded-lg border border-border bg-card-header px-3.5 py-2.5 text-sm-pisa">
                <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground select-none">
                  Detalles técnicos para soporte
                </summary>
                <p className="mt-2 font-mono-code text-xs text-destructive-text break-words">
                  {this.state.error.message}
                </p>
              </details>
            )}

            <Button size="lg" className="w-full" onClick={() => window.location.reload()}>
              <RotateCw className="h-4 w-4" aria-hidden="true" />
              Recargar aplicación
            </Button>
          </Card>
        </main>
      </div>
    );
  }
}
