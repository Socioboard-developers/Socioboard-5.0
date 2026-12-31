import { createFileRoute, redirect } from '@tanstack/react-router';

import { AuditLog, isAuditKind, localDateParam, type AuditSearch } from '../features/settings';
import { canInWorkspace, stringParam } from '../lib/route-guards';

export const Route = createFileRoute('/w/$slug/settings/audit')({
  // Every key is always returned (undefined when absent or invalid), as the router expects.
  validateSearch: (search): AuditSearch => ({
    who: stringParam(search.who, 64),
    kind: isAuditKind(search.kind) ? search.kind : undefined,
    from: localDateParam(search.from),
    to: localDateParam(search.to),
  }),
  // Owners and admins only, as the API (`workspace:update`); others land on Members.
  beforeLoad: async ({ context, params }) => {
    if (!(await canInWorkspace(context.queryClient, params.slug, 'workspace:update'))) {
      throw redirect({ to: '/w/$slug/settings/members', params, replace: true });
    }
  },
  component: function Audit() {
    const navigate = Route.useNavigate();
    return (
      <AuditLog
        search={Route.useSearch()}
        onSearchChange={(patch) =>
          void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true })
        }
      />
    );
  },
});
