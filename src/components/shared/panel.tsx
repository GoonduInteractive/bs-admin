import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A white card with a title row. The dashboard's and detail pages' basic unit. */
export function Panel({
  title,
  description,
  action,
  children,
  className,
  bodyClassName,
  id,
}: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** For a link to this card (`#id`). */
  id?: string;
}) {
  return (
    <section id={id} className={cn("flex min-w-0 scroll-mt-20 flex-col rounded-xl bg-card ring-1 ring-foreground/8", className)}>
      {(title || action) && (
        <header className="flex items-start justify-between gap-4 px-5 pt-5">
          <div>
            {title && <h2 className="text-base font-medium">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={cn("flex-1 p-5", bodyClassName)}>{children}</div>
    </section>
  );
}
