import { forwardRef, type TextareaHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  error?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, error = false, 'aria-invalid': ariaInvalid, ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        aria-invalid={error ? true : ariaInvalid}
        className={cn(
          'w-full min-h-24 border bg-card text-foreground rounded-lg p-3 text-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-background',
          error ? 'border-destructive' : 'border-input-border',
          className,
        )}
        {...props}
      />
    );
  },
);

Textarea.displayName = 'Textarea';
