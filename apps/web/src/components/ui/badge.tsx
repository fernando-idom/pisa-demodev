import type { HTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

export const badgeVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap transition-colors',
  {
    variants: {
      variant: {
        default: 'bg-secondary text-foreground border-border',
        primary: 'bg-primary text-sidebar-foreground border-primary',
        secondary: 'bg-secondary text-foreground border-border',
        success: 'bg-success-subtle text-success-text border-success-border',
        warning: 'bg-warning-subtle text-warning-text border-warning-border',
        destructive: 'bg-destructive-subtle text-destructive-text border-destructive-border',
        info: 'bg-info-subtle text-info-text border-info-border',
        outline: 'bg-card text-foreground border-border',
        imss: 'bg-info-subtle text-info-text border-info-border',
        bienestar: 'bg-success-subtle text-success-text border-success-border',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
