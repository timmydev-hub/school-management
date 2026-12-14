interface FormSectionProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function FormSection({ title, description, action, children, className }: FormSectionProps) {
  return (
    <section className={`relative rounded-lg border bg-card p-5 md:p-6 ${className ?? ''}`}>
      <header className="mb-4 space-y-1">
        <h3 className="text-base font-semibold text-foreground">{title}</h3>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </header>
      {action ? <div className="absolute right-4 top-4 md:right-6 md:top-6">{action}</div> : null}
      <div className="space-y-4">{children}</div>
    </section>
  );
}
