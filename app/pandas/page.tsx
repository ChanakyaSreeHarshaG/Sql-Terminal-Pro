import type { Metadata } from 'next';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export const metadata: Metadata = {
  title: 'Pandas Hub | SOZO Data Lab',
  description: 'Practice 100 DataFrame challenges across cleaning, grouping, merges, windows, time series, and business analytics.',
  alternates: { canonical: '/pandas' },
};

export default function PandasHubPage() {
  return <SozoTerminalApp routeOverride={{ shellView: 'hub', module: 'pandas' }} />;
}
