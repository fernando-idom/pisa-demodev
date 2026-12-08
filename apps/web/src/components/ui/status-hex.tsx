import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';

export type StatusTone = 'success' | 'primary' | 'warning' | 'destructive' | 'inactive';

const hexToneClasses: Record<StatusTone, string> = {
  success: 'text-success',
  primary: 'text-primary',
  warning: 'text-warning',
  destructive: 'text-destructive',
  inactive: 'text-muted-foreground',
};

const badgeVariantByTone = {
  success: 'success',
  primary: 'info',
  warning: 'warning',
  destructive: 'destructive',
  inactive: 'secondary',
} as const;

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
    <Badge variant={badgeVariantByTone[tone]} className={className} {...props}>
      <StatusHex tone={tone} size={10} />
      <span>{label}</span>
    </Badge>
  );
}
