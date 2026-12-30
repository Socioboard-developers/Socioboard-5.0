import { apiRoutes, type Task } from '@socioboard/contracts';
import { Checkbox, cn, toast } from '@socioboard/ui';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ListChecks, Plus } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '../../../lib/api';
import { errorMessage } from '../../../lib/i18n';
import { useCan } from '../../../lib/permissions';
import { useNow } from '../../../lib/use-now';
import { useWorkspaceTime } from '../../../lib/use-workspace-time';
import { useWorkspace } from '../../../lib/workspace';
import { taskKeys } from '../../tasks';
import { useMyTasks } from '../data';
import { HOME_LIST_MAX } from '../model';
import { HomeSection, SectionEmpty, SectionError, SectionSkeleton } from './section';

/** One task: a box to tick it done, its title (opens it on the Tasks page) and when it's due. */
function TaskRow({ task }: { task: Task }) {
  const { t } = useTranslation('home');
  const { workspace } = useWorkspace();
  const time = useWorkspaceTime();
  const queryClient = useQueryClient();
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const overdue = task.dueAt !== null && Date.parse(task.dueAt) < now;
  const due = task.dueAt
    ? t(overdue ? 'tasks.overdue' : 'tasks.due', { when: time.format(task.dueAt, 'dateTime') })
    : t('tasks.noDue');

  const tick = async () => {
    setBusy(true);
    try {
      await api(apiRoutes.tasks.updateTask, {
        params: { workspaceId: workspace.id, taskId: task.id },
        body: { status: 'done' },
      });
      toast.success(t('tasks.ticked', { title: task.title }));
      await queryClient.invalidateQueries({ queryKey: taskKeys.all(workspace.id) });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="flex items-center gap-3.5 py-2">
      <Checkbox
        checked={false}
        disabled={busy}
        onCheckedChange={() => void tick()}
        label={<span className="sr-only">{t('tasks.markDone', { title: task.title })}</span>}
      />
      <Link
        to="/w/$slug/tasks"
        params={{ slug: workspace.slug }}
        search={{ task: task.id }}
        className="flex min-w-0 flex-1 cursor-pointer flex-col gap-0.5 rounded-md focus-visible:outline-ring focus-visible:outline-2"
      >
        <span className="text-ink truncate text-[15px] font-semibold hover:underline">
          {task.title}
        </span>
        <span className={cn('text-[13px]', overdue ? 'text-danger' : 'text-ink-3')}>{due}</span>
      </Link>
    </li>
  );
}

/**
 * Tasks assigned to the reader and not done yet, the soonest due first (the list's order), to tick
 * off here; Add a task for whoever may create them.
 */
export function MyTasks() {
  const { t } = useTranslation('home');
  const { workspace } = useWorkspace();
  const can = useCan();
  const { tasks, items } = useMyTasks();
  const adds = can('tasks:manage');
  const more = {
    to: '/w/$slug/tasks',
    params: { slug: workspace.slug },
    label: t('seeAll'),
  } as const;

  if (tasks.isPending) {
    return (
      <HomeSection title={t('tasks.title')}>
        <SectionSkeleton />
      </HomeSection>
    );
  }
  const shown = items.slice(0, HOME_LIST_MAX);
  // Nothing to tick off and nothing to add: the section has nothing for the reader.
  if (shown.length === 0 && !tasks.isError && !adds) return null;

  return (
    <HomeSection title={t('tasks.title')} more={shown.length > 0 ? more : undefined}>
      {tasks.isError ? (
        <SectionError onRetry={() => void tasks.refetch()} />
      ) : shown.length === 0 ? (
        <SectionEmpty icon={ListChecks} title={t('tasks.none')} hint={t('tasks.noneHint')} />
      ) : (
        <ul className="flex flex-col">
          {shown.map((task) => (
            <TaskRow key={task.id} task={task} />
          ))}
        </ul>
      )}
      {adds && (
        <Link
          to="/w/$slug/tasks"
          params={{ slug: workspace.slug }}
          search={{ new: true }}
          className={cn(
            'border-hair text-ink-2 hover:text-ink -mx-1 flex cursor-pointer items-center gap-3 rounded-lg border-t px-1 pt-3 text-sm font-medium',
            'focus-visible:outline-ring focus-visible:outline-2',
          )}
        >
          <Plus className="size-5" aria-hidden="true" />
          {t('tasks.add')}
        </Link>
      )}
    </HomeSection>
  );
}
