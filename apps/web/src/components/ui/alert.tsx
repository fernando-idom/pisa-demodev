import type { HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '../../lib/utils';

const alertVariants = cva(
  'flex items-start gap-3 rounded-xl border px-4 py-3 text-sm',
  {
    variants: {
      variant: {
        destructive: 'bg-destructive-subtle border-destructive-border text-destructive-text',
        warning: 'bg-warning-subtle border-warning-border text-warning-text',
        info: 'bg-info-subtle border-info-border text-info-text',
        success: 'bg-success-subtle border-success-border text-success-text',
      },
    },
    defaultVariants: {
      variant: 'info',
    },
  },
);

const alertIcons = {
  destructive: AlertCircle,
  warning: AlertTriangle,
  info: Info,
  success: CheckCircle2,
} as const;

export interface AlertProps
  extends HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof alertVariants> {
  onDismiss?: () => void;
}

export function Alert({
  className,
  variant = 'info',
  onDismiss,
  role,
  children,
  ...props
}: AlertProps) {
  const resolvedVariant = variant ?? 'info';
  const Icon = alertIcons[resolvedVariant];
  const resolvedRole =
    role ?? (resolvedVariant === 'destructive' || resolvedVariant === 'warning' ? 'alert' : 'status');

  return (
    <div
      role={resolvedRole}
      className={cn(alertVariants({ variant: resolvedVariant }), className)}
      {...props}
    >
      <Icon className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="flex-1 min-w-0">{children}</div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Cerrar aviso"
          className="-my-2 -mr-2 inline-flex h-11 w-11 min-w-11 min-h-11 shrink-0 items-center justify-center rounded-lg text-current opacity-80 transition-opacity hover:opacity-100 cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function AlertTitle({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('font-semibold leading-snug', className)} {...props} />;
}

export function AlertDescription({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('mt-1 text-sm-pisa leading-relaxed', className)} {...props} />;
}
