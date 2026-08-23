export function formatKz(value: number): string {
  const rounded = Math.round(value);
  try {
    return new Intl.NumberFormat('pt-AO', {
      style: 'currency',
      currency: 'AOA',
      maximumFractionDigits: 0,
    }).format(rounded);
  } catch {
    return `${rounded.toLocaleString('pt-PT')} Kz`;
  }
}

export function formatNumber(value: number): string {
  return value.toLocaleString('pt-PT');
}

export function formatTime(date: string | Date): string {
  return new Date(date).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
}

export function formatDate(date: string | null | undefined): string {
  if (!date) return '—';
  return new Date(date).toLocaleDateString('pt-PT', { day: '2-digit', month: '2-digit' });
}
