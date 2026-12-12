import * as React from 'react';
import { SearchIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

interface CommandItemRecord {
  id: string;
  searchText: string;
  disabled: boolean;
  onSelect: () => void;
}

interface CommandContextValue {
  query: string;
  setQuery: (value: string) => void;
  normalizedQuery: string;
  activeId: string | null;
  setActiveId: (id: string | null) => void;
  listId: string;
  registerItem: (record: CommandItemRecord) => () => void;
  matchesQuery: (searchText: string) => boolean;
  visibleCount: number;
  handleKeyDown: (e: React.KeyboardEvent<HTMLElement>) => void;
}

const CommandContext = React.createContext<CommandContextValue | null>(null);

function useCommandContext(): CommandContextValue {
  const ctx = React.useContext(CommandContext);
  if (!ctx) {
    throw new Error('Command components must be used inside <Command>');
  }
  return ctx;
}

function Command({
  className,
  children,
  onKeyDown,
  ...props
}: React.ComponentProps<'div'>) {
  const [query, setQueryState] = React.useState('');
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const itemsRef = React.useRef<CommandItemRecord[]>([]);
  const [, setVersion] = React.useState(0);
  const listId = React.useId();

  const normalizedQuery = React.useMemo(() => normalizeSearchText(query), [query]);

  const matchesQuery = React.useCallback(
    (searchText: string) => {
      if (!normalizedQuery) return true;
      return normalizeSearchText(searchText).includes(normalizedQuery);
    },
    [normalizedQuery],
  );

  const registerItem = React.useCallback((record: CommandItemRecord) => {
    const idx = itemsRef.current.findIndex((item) => item.id === record.id);
    if (idx >= 0) {
      itemsRef.current[idx] = record;
    } else {
      itemsRef.current.push(record);
    }
    setVersion((v) => v + 1);
    return () => {
      itemsRef.current = itemsRef.current.filter((item) => item.id !== record.id);
      setVersion((v) => v + 1);
    };
  }, []);

  const visibleItems = itemsRef.current.filter(
    (item) => !item.disabled && matchesQuery(item.searchText),
  );
  const visibleCount = itemsRef.current.filter((item) => matchesQuery(item.searchText)).length;

  React.useEffect(() => {
    if (visibleItems.length === 0) {
      if (activeId !== null) setActiveId(null);
      return;
    }
    if (!activeId || !visibleItems.some((item) => item.id === activeId)) {
      setActiveId(visibleItems[0].id);
    }
  }, [activeId, visibleItems]);

  const setQuery = React.useCallback((value: string) => {
    setQueryState(value);
  }, []);

  const handleKeyDown = React.useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      if (visibleItems.length === 0) return;
      const currentIdx = visibleItems.findIndex((item) => item.id === activeId);

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % visibleItems.length;
        setActiveId(visibleItems[nextIdx].id);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIdx =
          currentIdx < 0
            ? visibleItems.length - 1
            : (currentIdx - 1 + visibleItems.length) % visibleItems.length;
        setActiveId(visibleItems[prevIdx].id);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setActiveId(visibleItems[0].id);
      } else if (e.key === 'End') {
        e.preventDefault();
        setActiveId(visibleItems[visibleItems.length - 1].id);
      } else if (e.key === 'Enter' && currentIdx >= 0) {
        e.preventDefault();
        visibleItems[currentIdx].onSelect();
      }
    },
    [activeId, visibleItems],
  );

  return (
    <CommandContext.Provider
      value={{
        query,
        setQuery,
        normalizedQuery,
        activeId,
        setActiveId,
        listId,
        registerItem,
        matchesQuery,
        visibleCount,
        handleKeyDown,
      }}
    >
      <div
        data-slot="command"
        className={cn(
          'flex h-full w-full flex-col overflow-hidden rounded-lg bg-popover text-popover-foreground',
          className,
        )}
        onKeyDown={(e) => {
          handleKeyDown(e);
          onKeyDown?.(e);
        }}
        {...props}
      >
        {children}
      </div>
    </CommandContext.Provider>
  );
}

function CommandInput({
  className,
  value,
  onValueChange,
  onChange,
  ...props
}: Omit<React.ComponentProps<'input'>, 'value'> & {
  value?: string;
  onValueChange?: (value: string) => void;
}) {
  const { query, setQuery, activeId, listId } = useCommandContext();
  const controlledValue = value !== undefined ? value : query;

  return (
    <div
      data-slot="command-input-wrapper"
      className="flex h-10 items-center gap-2 border-b border-border px-3"
    >
      <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <input
        data-slot="command-input"
        type="text"
        role="combobox"
        aria-expanded={true}
        aria-controls={listId}
        aria-activedescendant={activeId ?? undefined}
        autoComplete="off"
        value={controlledValue}
        onChange={(e) => {
          setQuery(e.target.value);
          onValueChange?.(e.target.value);
          onChange?.(e);
        }}
        className={cn(
          'flex h-9 w-full bg-transparent py-2 text-sm text-foreground outline-hidden placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
        {...props}
      />
    </div>
  );
}

function CommandList({ className, children, ...props }: React.ComponentProps<'div'>) {
  const { listId } = useCommandContext();

  return (
    <div
      id={listId}
      role="listbox"
      data-slot="command-list"
      className={cn('max-h-[300px] scroll-py-1 overflow-x-hidden overflow-y-auto p-1', className)}
      {...props}
    >
      {children}
    </div>
  );
}

function CommandEmpty({ className, children, ...props }: React.ComponentProps<'div'>) {
  const { visibleCount } = useCommandContext();
  if (visibleCount > 0) return null;

  return (
    <div
      data-slot="command-empty"
      className={cn('py-6 text-center text-sm text-muted-foreground', className)}
      {...props}
    >
      {children}
    </div>
  );
}

function CommandGroup({
  className,
  heading,
  children,
  ...props
}: React.ComponentProps<'div'> & {
  heading?: React.ReactNode;
}) {
  return (
    <div
      role="group"
      data-slot="command-group"
      className={cn('overflow-hidden text-foreground', className)}
      {...props}
    >
      {heading && (
        <div
          data-slot="command-group-heading"
          className="px-2 py-1.5 text-xs font-semibold text-muted-foreground"
        >
          {heading}
        </div>
      )}
      {children}
    </div>
  );
}

function CommandSeparator({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      role="separator"
      data-slot="command-separator"
      className={cn('-mx-1 my-1 h-px bg-border', className)}
      {...props}
    />
  );
}

function CommandItem({
  className,
  value,
  keywords,
  selected = false,
  disabled = false,
  onSelect,
  children,
  ...props
}: Omit<React.ComponentProps<'button'>, 'onSelect'> & {
  value: string;
  keywords?: string[];
  selected?: boolean;
  disabled?: boolean;
  onSelect?: (value: string) => void;
}) {
  const { activeId, setActiveId, registerItem, matchesQuery } = useCommandContext();
  const id = React.useId();
  const itemRef = React.useRef<HTMLButtonElement>(null);
  const searchText = React.useMemo(
    () => [value, ...(keywords ?? [])].filter(Boolean).join(' '),
    [value, keywords],
  );

  const handleSelect = React.useCallback(() => {
    if (!disabled) onSelect?.(value);
  }, [disabled, onSelect, value]);

  React.useEffect(() => {
    return registerItem({
      id,
      searchText,
      disabled,
      onSelect: handleSelect,
    });
  }, [id, searchText, disabled, handleSelect, registerItem]);

  const isVisible = matchesQuery(searchText);
  const isActive = activeId === id;

  React.useEffect(() => {
    if (isActive && isVisible) {
      itemRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [isActive, isVisible]);

  if (!isVisible) return null;

  return (
    <button
      ref={itemRef}
      id={id}
      type="button"
      role="option"
      aria-selected={selected}
      data-slot="command-item"
      data-selected={isActive || undefined}
      disabled={disabled}
      onMouseMove={() => {
        if (!disabled && activeId !== id) setActiveId(id);
      }}
      onClick={handleSelect}
      className={cn(
        "relative flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm outline-hidden select-none transition-colors data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
};
