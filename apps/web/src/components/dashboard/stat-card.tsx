import { cn } from '@/lib/utils';
import type { LucideIcon } from 'lucide-react';

interface StatCardProps {
  title: string;
  value: string;
  hint?: string;
  icon: LucideIcon;
  accent?: boolean;
}

export function StatCard({ title, value, hint, icon: Icon, accent }: StatCardProps) {
  return (
    <div
      className={cn(
        'rounded-xl border bg-card p-5 shadow-sm',
        accent && 'bg-primary text-primary-foreground border-primary',
      )}
    >
      <div className="flex items-center justify-between">
        <p className={cn('text-sm font-medium', accent ? 'text-primary-foreground/80' : 'text-muted-foreground')}>
          {title}
        </p>
        <Icon className={cn('h-4 w-4', accent ? 'text-primary-foreground/70' : 'text-muted-foreground')} />
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight">{value}</p>
      {hint ? (
        <p className={cn('mt-1 text-xs', accent ? 'text-primary-foreground/70' : 'text-muted-foreground')}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
