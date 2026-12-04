import { useState } from 'react';
import { Loader2, Server, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface ColdStartToastProps {
  visible: boolean;
}

const ColdStartToastCard = () => {
  const [dismissed, setDismissed] = useState(false);

  if (dismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-4 bottom-4 sm:inset-x-auto sm:right-6 sm:bottom-6 z-50 sm:w-full sm:max-w-sm animate-in slide-in-from-bottom-4 fade-in duration-300"
    >
      <div className="flex items-start gap-3 rounded-xl bg-popover/95 backdrop-blur-sm p-4 text-popover-foreground ring-1 ring-foreground/10 shadow-lg">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
          <Server className="h-4 w-4" />
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1.5">
            <p className="text-sm font-medium leading-none text-foreground">
              Waking up the server…
            </p>
            <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground shrink-0" />
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            TaskSetter runs on a free-tier backend, so the first request can take 10–15 seconds to
            spin up.
          </p>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss server wake-up notice"
          className="shrink-0 -mr-1 -mt-1 text-muted-foreground hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
};

export const ColdStartToast = ({ visible }: ColdStartToastProps) => {
  if (!visible) return null;
  return <ColdStartToastCard />;
};
