import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/utils';

const inputSizes = {
  default: 'h-10',
  lg: 'h-11',
  xl: 'h-[52px]',
} as const;

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  sizeVariant?: keyof typeof inputSizes;
  error?: boolean;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ className, sizeVariant = 'default', error = false, 'aria-invalid': ariaInvalid, ...props }, ref) => {
    return (
      <input
        ref={ref}
        aria-invalid={error ? true : ariaInvalid}
        className={cn(
          'w-full border bg-card text-foreground rounded-lg px-3.5 text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-background',
          inputSizes[sizeVariant],
          error ? 'border-destructive' : 'border-input-border',
          className,
        )}
        {...props}
      />
    );
  },
);

Input.displayName = 'Input';

export interface FieldErrorProps {
  id?: string;
  children?: ReactNode;
  className?: string;
}

export function FieldError({ id, children, className }: FieldErrorProps) {
  if (!children) return null;

  return (
    <p
      id={id}
      role="alert"
      className={cn('mt-1 text-sm-pisa text-destructive-text font-medium', className)}
    >
      {children}
    </p>
  );
}
