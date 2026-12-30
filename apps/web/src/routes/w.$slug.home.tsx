import { createFileRoute } from '@tanstack/react-router';

import { HomePage } from '../features/home';

export const Route = createFileRoute('/w/$slug/home')({
  component: function Home() {
    const { slug } = Route.useParams();
    return <HomePage key={slug} />;
  },
});
