export function PageShell({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-7 sm:px-8 sm:py-10">
      <header className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center sm:gap-4">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight sm:text-[22px]">{title}</h1>
          {description ? (
            <p className="mt-1.5 text-[13.5px] text-fg-muted">{description}</p>
          ) : null}
        </div>
        {actions ? <div className="shrink-0">{actions}</div> : null}
      </header>
      <div className="mt-8">{children}</div>
    </div>
  );
}
