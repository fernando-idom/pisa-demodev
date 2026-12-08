import * as React from 'react';
import { cn } from '@/lib/utils';

const inputSizes = {
  default: 'h-10',
  lg: 'h-11',
  xl: 'h-[52px]',
} as const;

export interface InputProps extends React.ComponentProps<'input'> {
  sizeVariant?: keyof typeof inputSizes;
  error?: boolean;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, sizeVariant = 'default', error = false, 'aria-invalid': ariaInvalid, ...props }, ref) => {
    return (
      <input
        ref={ref}
        type={type}
        data-slot="input"
        aria-invalid={error ? true : ariaInvalid}
        className={cn(
          'w-full min-w-0 rounded-lg border bg-card px-3.5 text-sm text-foreground shadow-xs transition-[color,box-shadow] outline-none selection:bg-accent selection:text-foreground file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 disabled:bg-background',
          'focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
          'aria-invalid:border-destructive aria-invalid:ring-destructive/20',
          inputSizes[sizeVariant],
          error ? 'border-destructive' : 'border-input',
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
  children?: React.ReactNode;
  className?: string;
}

function FieldError({ id, children, className }: FieldErrorProps) {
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

export { Input, FieldError };
