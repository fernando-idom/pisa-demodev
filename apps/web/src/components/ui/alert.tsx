import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

const alertVariants = cva(
  'flex items-start gap-3 rounded-xl border px-4 py-3 text-sm',
  {
    variants: {
      variant: {
        default: 'bg-card border-border text-card-foreground',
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
  default: Info,
  destructive: AlertCircle,
  warning: AlertTriangle,
  info: Info,
  success: CheckCircle2,
} as const;

export interface AlertProps
  extends React.ComponentProps<'div'>,
    VariantProps<typeof alertVariants> {
  onDismiss?: () => void;
}

function Alert({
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
      data-slot="alert"
      role={resolvedRole}
      className={cn(alertVariants({ variant: resolvedVariant }), className)}
      {...props}
    >
      <Icon className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="flex-1 min-w-0">{children}</div>
      {onDismiss && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onDismiss}
          aria-label="Cerrar aviso"
          className="-my-2 -mr-2 text-current opacity-80 hover:bg-transparent hover:text-current hover:opacity-100"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}

function AlertTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-title"
      className={cn('font-semibold leading-snug', className)}
      {...props}
    />
  );
}

function AlertDescription({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-description"
      className={cn('mt-1 text-sm-pisa leading-relaxed', className)}
      {...props}
    />
  );
}

export { Alert, AlertTitle, AlertDescription };
