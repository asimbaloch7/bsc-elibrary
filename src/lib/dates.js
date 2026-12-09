export function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function toDate(value) {
  if (!value) return null;
  if (typeof value.toDate === 'function') return value.toDate();
  if (value instanceof Date) return value;
  return new Date(value);
}

export function formatDate(value) {
  const date = toDate(value);
  if (!date || Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function isPastDue(dueDate, now = new Date()) {
  const date = toDate(dueDate);
  if (!date) return false;
  return date.getTime() < now.getTime();
}

export function getEffectiveStatus(record, now = new Date()) {
  if (!record) return 'returned';
  if (['returned','lost','damaged'].includes(record.status)) return record.status;
  if (isPastDue(record.dueDate, now)) return 'overdue';
  return 'borrowed';
}

export function daysUntil(dueDate, now = new Date()) {
  const date = toDate(dueDate);
  if (!date) return 0;
  const diff = date.getTime() - now.getTime();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}
