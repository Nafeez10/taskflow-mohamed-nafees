import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface PermissionItem<TPerm extends string> {
  key: TPerm;
  label: string;
  description: string;
  locked?: boolean;
}

interface Props<TPerm extends string> {
  items: PermissionItem<TPerm>[];
  selected: readonly TPerm[];
  disabled?: boolean;
  onToggle: (permission: TPerm) => void;
}

const PermissionMatrixEditor = <TPerm extends string>({
  items,
  selected,
  disabled = false,
  onToggle,
}: Props<TPerm>) => {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {items.map((item) => {
        const isChecked = selected.includes(item.key);
        const isItemDisabled = disabled || item.locked;

        return (
          <button
            key={item.key}
            type="button"
            disabled={isItemDisabled}
            onClick={() => onToggle(item.key)}
            className={cn(
              'flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors',
              isChecked
                ? 'border-primary/50 bg-primary/5'
                : 'border-border hover:bg-muted/50',
              isItemDisabled && 'opacity-70 cursor-not-allowed',
              !isItemDisabled && 'cursor-pointer',
            )}
          >
            <div
              className={cn(
                'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                isChecked
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-muted-foreground/40',
              )}
            >
              {isChecked && <Check className="h-3 w-3" />}
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium leading-none">{item.label}</p>
              <p className="text-[11px] text-muted-foreground mt-1 leading-snug">
                {item.description}
              </p>
            </div>
          </button>
        );
      })}
    </div>
  );
};

export default PermissionMatrixEditor;

