import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export type StatusTone = 'success' | 'primary' | 'warning' | 'destructive' | 'inactive';

const hexToneClasses: Record<StatusTone, string> = {
  success: 'text-success',
  primary: 'text-primary',
  warning: 'text-warning',
  destructive: 'text-destructive',
  inactive: 'text-muted-foreground',
};

const badgeToneClasses: Record<StatusTone, string> = {
  success: 'bg-success-subtle border-success-border text-success-text',
  primary: 'bg-accent border-info-border text-primary',
  warning: 'bg-warning-subtle border-warning-border text-warning-text',
  destructive: 'bg-destructive-subtle border-destructive-border text-destructive-text',
  inactive: 'bg-secondary border-border text-muted-foreground',
};

export interface StatusHexProps {
  tone: StatusTone;
  size?: number;
  className?: string;
}

export function StatusHex({ tone, size = 10, className }: StatusHexProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0', hexToneClasses[tone], className)}
    >
      <polygon points="8,1 14,4.5 14,11.5 8,15 2,11.5 2,4.5" fill="currentColor" />
    </svg>
  );
}

export interface StatusBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone: StatusTone;
  label: string;
}

export function StatusBadge({ tone, label, className, ...props }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        badgeToneClasses[tone],
        className,
      )}
      {...props}
    >
      <StatusHex tone={tone} size={10} />
      <span>{label}</span>
    </span>
  );
}
