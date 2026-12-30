import type { Permission } from '@socioboard/contracts';
import {
  AtSign,
  CalendarDays,
  ClipboardCheck,
  House,
  Images,
  LayoutList,
  ListChecks,
  ListOrdered,
  Settings,
  type LucideIcon,
} from 'lucide-react';

/**
 * The sidebar, bottom tab bar and command palette all read this list. A page joins it when its
 * route exists (the `to` type checks that); the rest join with their phases. Items the
 * user's role can't use are hidden (docs/frontend/areas/app-shell.md); no `permission` means every
 * member (Settings: anyone can see the members list).
 */
export const NAV_ITEMS = [
  {
    id: 'home',
    to: '/w/$slug/home',
    icon: House,
    label: 'nav.home',
    keywords: 'start dashboard today overview attention activity',
  },
  {
    id: 'calendar',
    to: '/w/$slug/calendar',
    icon: CalendarDays,
    label: 'nav.calendar',
    keywords: 'schedule week month plan',
    permission: 'calendar:read',
  },
  {
    id: 'queue',
    to: '/w/$slug/queue',
    icon: ListOrdered,
    label: 'nav.queue',
    keywords: 'slots posting times next free upcoming',
    permission: 'calendar:read',
  },
  {
    id: 'posts',
    to: '/w/$slug/posts',
    icon: LayoutList,
    label: 'nav.posts',
    keywords: 'drafts published failed history sent list',
    permission: 'posts:read',
  },
  {
    id: 'approvals',
    to: '/w/$slug/approvals',
    icon: ClipboardCheck,
    label: 'nav.approvals',
    keywords: 'review approve submissions waiting changes requested',
    permission: 'posts:create',
  },
  {
    id: 'tasks',
    to: '/w/$slug/tasks',
    icon: ListChecks,
    label: 'nav.tasks',
    keywords: 'todo to-do assigned due checklist work',
    permission: 'posts:read',
  },
  {
    id: 'media',
    to: '/w/$slug/media',
    icon: Images,
    label: 'nav.media',
    keywords: 'images videos photos library upload files',
    permission: 'media:read',
  },
  {
    id: 'accounts',
    to: '/w/$slug/accounts',
    icon: AtSign,
    label: 'nav.accounts',
    keywords: 'social networks connect facebook instagram pages profiles channels',
    permission: 'posts:read',
  },
  {
    id: 'settings',
    to: '/w/$slug/settings',
    icon: Settings,
    label: 'nav.settings',
    keywords: 'workspace members invite team roles logo',
  },
] as const satisfies readonly {
  id: string;
  to: string;
  icon: LucideIcon;
  label: `nav.${string}`;
  keywords: string;
  permission?: Permission;
}[];

export type NavItem = (typeof NAV_ITEMS)[number];
