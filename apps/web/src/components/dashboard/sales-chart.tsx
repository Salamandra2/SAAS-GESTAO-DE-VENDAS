import { formatKz } from '@/lib/format';

interface SalesChartProps {
  data: { date: string; label: string; revenue: number; count: number }[];
}

export function SalesChart({ data }: SalesChartProps) {
  const max = Math.max(...data.map((d) => d.revenue), 1);

  return (
    <div className="flex h-48 items-end gap-3">
      {data.map((point) => {
        const heightPct = Math.max(2, (point.revenue / max) * 100);
        return (
          <div key={point.date} className="flex flex-1 flex-col items-center gap-1.5">
            <span className="text-[10px] font-medium text-muted-foreground">
              {point.count > 0 ? point.count : ''}
            </span>
            <div className="flex w-full items-end justify-center" style={{ height: '100%' }}>
              <div
                className="w-full max-w-10 rounded-t-md bg-primary transition-all"
                style={{ height: `${heightPct}%` }}
                title={`${point.date}: ${formatKz(point.revenue)} (${point.count} pedidos)`}
              />
            </div>
            <span className="text-xs capitalize text-muted-foreground">{point.label}</span>
          </div>
        );
      })}
    </div>
  );
}
