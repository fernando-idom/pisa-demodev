import { useState, type SubmitEvent } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import type { AuthUser } from '@pisa/shared';
import { PisaHexCluster, PisaLogo } from '../components/PisaLogo';
import { Alert } from '../components/ui/alert';
import { Button } from '../components/ui/button';
import { Card } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Separator } from '../components/ui/separator';
import { api, notifyAuthSync } from '../lib/api';

export interface LoginPageProps {
  onLogin: (user: AuthUser) => void;
  isMockMode: boolean;
  sessionMessage?: string | null;
}

export function LoginPage({ onLogin, isMockMode, sessionMessage }: LoginPageProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.login(username, password);
      notifyAuthSync('login');
      onLogin(res.user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No fue posible iniciar sesión.');
    } finally {
      setLoading(false);
    }
  }

  const errorId = error ? 'login-error' : undefined;

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-background">
      <div
        data-surface="dark"
        className="hidden lg:flex flex-col justify-between p-12 bg-sidebar text-sidebar-foreground relative overflow-hidden"
      >
        <div className="flex items-center gap-3.5 relative z-10">
          <PisaLogo height={44} onDark />
          <div className="border-l border-white/20 pl-3.5">
            <p className="font-semibold text-sm leading-tight">Planta Texcoco</p>
            <p className="text-xs text-sidebar-muted">Gestor de impresión</p>
          </div>
        </div>

        <div className="max-w-md relative z-10">
          <p className="text-4xl font-bold tracking-tight leading-tight">
            Gestor de impresión de documentos
          </p>
          <p className="mt-4 text-sidebar-muted text-base leading-relaxed">
            Emisión de actas y formatos oficiales desde SAP para entregas de{' '}
            <strong className="font-semibold text-sidebar-foreground">IMSS</strong> e{' '}
            <strong className="font-semibold text-sidebar-foreground">IMSS-Bienestar</strong> operadas en{' '}
            <strong className="font-semibold text-sidebar-foreground">PiSA Texcoco</strong>.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-sidebar-muted relative z-10">
          <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Acceso restringido a personal autorizado. Cada emisión queda registrada en bitácora.</span>
        </div>

        <PisaHexCluster className="pointer-events-none absolute -bottom-6 -right-6 opacity-90" />
      </div>

      <main className="flex items-center justify-center p-4 sm:p-10">
        <Card className="w-full max-w-md p-6 sm:p-8">
          <div className="flex items-center gap-3 lg:hidden mb-6">
            <PisaLogo height={32} />
            <span className="border-l border-border pl-3 font-semibold text-sm text-foreground">
              Planta Texcoco · Gestor de Impresión
            </span>
          </div>

          <h1 className="text-h1 text-foreground">Iniciar sesión</h1>
          <p className="mt-1 text-sm text-muted-foreground text-pretty">
            Ingresa con el usuario asignado para operar en PiSA Texcoco.
          </p>

          {error ? (
            <Alert id="login-error" variant="destructive" className="mt-5">
              {error}
            </Alert>
          ) : sessionMessage ? (
            <Alert variant="warning" className="mt-5">
              {sessionMessage}
            </Alert>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <Label htmlFor="pisa-username" className="mb-1.5">
                Usuario
              </Label>
              <Input
                id="pisa-username"
                name="username"
                type="text"
                sizeVariant="lg"
                autoFocus
                autoComplete="username"
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="none"
                enterKeyHint="next"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ej. operador"
                error={Boolean(error)}
                aria-describedby={errorId}
              />
            </div>

            <div>
              <Label htmlFor="pisa-password" className="mb-1.5">
                Contraseña
              </Label>
              <div className="relative">
                <Input
                  id="pisa-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  sizeVariant="lg"
                  autoComplete="current-password"
                  enterKeyHint="done"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  error={Boolean(error)}
                  aria-describedby={errorId}
                  className="pr-12"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-pressed={showPassword}
                  className="absolute right-0 top-1/2 -translate-y-1/2 hover:bg-transparent"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </Button>
              </div>
            </div>

            <p className="text-sm-pisa text-muted-foreground text-pretty">
              ¿Olvidaste tu contraseña? Pide a un Administrador que la&nbsp;restablezca.
            </p>

            <Button type="submit" size="lg" className="w-full" disabled={loading}>
              {loading ? 'Validando…' : 'Iniciar sesión'}
            </Button>
          </form>

          {isMockMode && (
            <>
              <Separator className="mt-6 mb-4" />
              <div className="text-xs text-muted-foreground">
                <p className="font-semibold text-foreground">Entorno de prueba (SAP simulado)</p>
                <p className="mt-1">Usa la cuenta configurada para este entorno.</p>
              </div>
            </>
          )}
        </Card>
      </main>
    </div>
  );
}
