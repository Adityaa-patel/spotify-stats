interface EmptyStateProps {
  title: string;
  hint?: string;
}

export function EmptyState({ title, hint }: EmptyStateProps) {
  return (
    <div className="panel-soft flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <p className="font-serif text-2xl text-paper">{title}</p>
      {hint && <p className="max-w-sm text-sm leading-relaxed text-muted">{hint}</p>}
    </div>
  );
}
