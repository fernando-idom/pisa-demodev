import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { cn } from '../../lib/utils';

interface TabsContextValue {
  value: string;
  onValueChange: (value: string) => void;
}

const TabsContext = createContext<TabsContextValue | null>(null);

function useTabsContext(component: string): TabsContextValue {
  const ctx = useContext(TabsContext);
  if (!ctx) {
    throw new Error(`<${component}> debe usarse dentro de <Tabs>.`);
  }
  return ctx;
}

function assignRef<T>(localRef: RefObject<T | null>, externalRef?: ComponentProps<'div'>['ref']) {
  return (node: T | null) => {
    localRef.current = node;
    if (typeof externalRef === 'function') {
      externalRef(node as never);
    } else if (externalRef && typeof externalRef === 'object') {
      (externalRef as { current: T | null }).current = node;
    }
  };
}

export interface TabsProps<T extends string = string> extends Omit<ComponentProps<'div'>, 'onChange'> {
  value: T;
  onValueChange: (value: T) => void;
  children: ReactNode;
}

export function Tabs<T extends string = string>({
  value,
  onValueChange,
  children,
  className,
  ...props
}: TabsProps<T>) {
  const ctxValue = useMemo(
    () => ({ value, onValueChange: onValueChange as (next: string) => void }),
    [value, onValueChange],
  );

  return (
    <TabsContext.Provider value={ctxValue}>
      <div className={className} {...props}>
        {children}
      </div>
    </TabsContext.Provider>
  );
}

export interface TabsListProps extends ComponentProps<'div'> {
  ariaLabel: string;
}

export function TabsList({ ariaLabel, children, className, onKeyDown, ref, ...props }: TabsListProps) {
  const listRef = useRef<HTMLDivElement>(null);

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    onKeyDown?.(e);
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;

    const container = listRef.current;
    if (!container) return;

    const currentTab = (e.target as HTMLElement).closest('[role="tab"]');
    if (!currentTab || !container.contains(currentTab)) return;

    const tabs = Array.from(
      container.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled):not([aria-disabled="true"])'),
    );
    const currentIndex = tabs.indexOf(currentTab as HTMLButtonElement);
    if (currentIndex === -1 || tabs.length === 0) return;

    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = tabs.length - 1;

    if (nextIndex === null) return;

    e.preventDefault();
    const target = tabs[nextIndex];
    target.focus();
    target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    target.click();
  }

  return (
    <div
      ref={ref ? assignRef(listRef, ref) : listRef}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      className={cn('flex border-b border-border gap-1 overflow-x-auto', className)}
      {...props}
    >
      {children}
    </div>
  );
}

export interface TabsTriggerProps extends Omit<ComponentProps<'button'>, 'role' | 'type'> {
  value: string;
  id: string;
  panelId: string;
}

export function TabsTrigger({
  value,
  id,
  panelId,
  children,
  className,
  onClick,
  ref,
  ...props
}: TabsTriggerProps) {
  const { value: selectedValue, onValueChange } = useTabsContext('TabsTrigger');
  const isSelected = selectedValue === value;
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasSelectedRef = useRef(isSelected);

  useEffect(() => {
    if (isSelected && !wasSelectedRef.current) {
      triggerRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    wasSelectedRef.current = isSelected;
  }, [isSelected]);

  return (
    <button
      ref={ref ? assignRef(triggerRef, ref as ComponentProps<'div'>['ref']) : triggerRef}
      type="button"
      role="tab"
      id={id}
      aria-selected={isSelected}
      aria-controls={panelId}
      tabIndex={isSelected ? 0 : -1}
      onClick={(e) => {
        onClick?.(e);
        if (!e.defaultPrevented) {
          onValueChange(value);
        }
      }}
      className={cn(
        'min-h-11 px-4 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors focus-visible:-outline-offset-2 disabled:opacity-50 disabled:cursor-not-allowed',
        isSelected ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export interface TabsContentProps extends ComponentProps<'div'> {
  value: string;
  id: string;
  labelledBy: string;
}

export function TabsContent({
  value,
  id,
  labelledBy,
  children,
  className,
  ref,
  ...props
}: TabsContentProps) {
  const { value: selectedValue, onValueChange } = useTabsContext('TabsContent');
  const isSelected = selectedValue === value;
  const panelRef = useRef<HTMLDivElement>(null);
  const onValueChangeRef = useRef(onValueChange);
  onValueChangeRef.current = onValueChange;

  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    // Sync selected tab when browser Find-in-Page reveals a match inside hidden="until-found"
    const handleBeforeMatch = () => onValueChangeRef.current(value);
    el.addEventListener('beforematch', handleBeforeMatch);
    return () => el.removeEventListener('beforematch', handleBeforeMatch);
  }, [value]);

  return (
    <div
      ref={ref ? assignRef(panelRef, ref) : panelRef}
      role="tabpanel"
      id={id}
      aria-labelledby={labelledBy}
      hidden={isSelected ? undefined : ('until-found' as unknown as boolean)}
      {...props}
    >
      {/* Keep padding/spacing off the hidden="until-found" element itself so hidden panels collapse to zero */}
      <div className={className}>{children}</div>
    </div>
  );
}
