import type { Metadata } from 'next';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export const metadata: Metadata = {
  title: 'Saved Exercises | SOZO Data Lab',
  description: 'Bookmarked SQL, Python, and Pandas exercises stored locally in your browser.',
  robots: { index: false, follow: false },
};

export default function SavedPage() {
  return <SozoTerminalApp routeOverride={{ shellView: 'saved' }} />;
}
