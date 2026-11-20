import { forwardRef, useEffect, useRef, type InputHTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  indeterminate?: boolean;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, indeterminate = false, disabled, ...props }, forwardedRef) => {
    const innerRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
      if (innerRef.current) {
        innerRef.current.indeterminate = Boolean(indeterminate);
      }
    }, [indeterminate]);

    function setRefs(node: HTMLInputElement | null) {
      innerRef.current = node;
      if (typeof forwardedRef === 'function') {
        forwardedRef(node);
      } else if (forwardedRef) {
        forwardedRef.current = node;
      }
    }

    return (
      <label
        className={cn(
          'inline-flex items-center justify-center min-w-11 min-h-11 -m-2.5 shrink-0',
          disabled ? 'cursor-not-allowed' : 'cursor-pointer',
        )}
      >
        <input
          ref={setRefs}
          type="checkbox"
          disabled={disabled}
          className={cn(
            'h-4 w-4 rounded border border-input-border accent-primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-50',
            className,
          )}
          {...props}
        />
      </label>
    );
  },
);

Checkbox.displayName = 'Checkbox';
