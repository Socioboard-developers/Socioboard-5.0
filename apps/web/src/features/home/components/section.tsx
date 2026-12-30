import { Button, cn, Skeleton } from '@socioboard/ui';
import { Link, type LinkProps } from '@tanstack/react-router';
import { ArrowUpRight, type LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/** The colours an icon is drawn in, by what it's about. */
const TONES = {
  success: 'bg-success/15 text-success border-success/30',
  warning: 'bg-warning-tint text-warning border-warning/30',
  danger: 'bg-danger-tint text-danger border-danger/30',
  violet: 'bg-ring/15 text-ring border-ring/30',
  plain: 'bg-chip text-ink-2 border-hair',
} as const;
export type Tone = keyof typeof TONES;

/** An icon in a tinted circle (a row) or rounded square (a count). */
export function IconBadge({
  icon: Icon,
  tone,
  square = false,
}: {
  icon: LucideIcon;
  tone: Tone;
  square?: boolean;
}) {
  return (
    <span
      className={cn(
        'flex shrink-0 items-center justify-center border',
        square ? 'size-12 rounded-xl' : 'size-10 rounded-full',
        TONES[tone],
      )}
      aria-hidden="true"
    >
      <Icon className={square ? 'size-6' : 'size-5'} />
    </span>
  );
}

/**
 * One of Home's sections: a card with a heading, an optional count beside it and an optional way
 * to the page the rows come from.
 */
export function HomeSection({
  title,
  count,
  more,
  children,
}: {
  title: string;
  /** How many items need the reader, beside the heading. */
  count?: string | undefined;
  /** The page with the whole list, and what the link says. */
  more?: (LinkProps & { label: string }) | undefined;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="glass-chip flex flex-col gap-3 rounded-2xl px-4 py-4 sm:px-5"
    >
      <div className="flex min-h-8 items-center gap-2.5">
        <h2 id={id} className="text-ink text-lg font-semibold tracking-tight">
          {title}
        </h2>
        {count && (
          <span className="bg-danger-solid min-w-6 rounded-full px-2 py-0.5 text-center text-xs font-bold text-white">
            {count}
          </span>
        )}
        {more && <MoreLink {...more} />}
      </div>
      {children}
    </section>
  );
}

function MoreLink({ label, ...link }: LinkProps & { label: string }) {
  return (
    <Link
      {...link}
      className={cn(
        'text-accent ml-auto inline-flex cursor-pointer items-center gap-1 rounded-md text-sm font-semibold',
        'hover:underline focus-visible:outline-ring focus-visible:outline-2',
      )}
    >
      {label}
      <ArrowUpRight className="size-4" aria-hidden="true" />
    </Link>
  );
}

/** A section's shape while it loads. */
export function SectionSkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-14 rounded-xl" />
      ))}
    </div>
  );
}

/** A section whose source failed: says so, with another try. */
export function SectionError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation('home');
  return (
    <div className="bg-chip rounded-control flex items-center gap-3 px-3 py-2.5">
      <span className="text-ink-3 flex-1 text-[13px]">{t('loadError')}</span>
      <Button size="sm" variant="ghost" onClick={onRetry}>
        {t('retry')}
      </Button>
    </div>
  );
}

/** A calm line for a section with nothing in it, and what to do next. */
export function SectionEmpty({
  icon,
  tone = 'plain',
  title,
  hint,
  action,
}: {
  icon: LucideIcon;
  tone?: Tone;
  title: string;
  hint: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 py-1">
      <IconBadge icon={icon} tone={tone} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-ink text-[15px] font-semibold">{title}</span>
        <span className="text-ink-3 text-[13px]">{hint}</span>
      </span>
      {action}
    </div>
  );
}

/** A row in a card's list: an icon, what it is, and a button that deals with it. */
export function ActionRow({
  icon,
  title,
  detail,
  action,
}: {
  icon: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <li className="border-hair flex items-center gap-3.5 border-b py-2.5 last:border-b-0 sm:gap-4">
      {icon}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-ink truncate text-[15px] font-semibold">{title}</span>
        {detail && <span className="text-ink-3 truncate text-[13px]">{detail}</span>}
      </span>
      {action && <span className="shrink-0">{action}</span>}
    </li>
  );
}
