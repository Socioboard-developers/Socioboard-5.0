import { createFileRoute, redirect } from '@tanstack/react-router';

// A workspace opens on its Home (docs/frontend/README.md#routes, P4-F8).
export const Route = createFileRoute('/w/$slug/')({
  beforeLoad: ({ params }) => {
    throw redirect({ to: '/w/$slug/home', params, replace: true });
  },
});
