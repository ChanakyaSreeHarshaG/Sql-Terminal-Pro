import type { Metadata } from 'next';
import SozoTerminalApp from '@/components/workspace/SozoTerminalApp';

export const metadata: Metadata = {
  title: 'Python Hub | SOZO Data Lab',
  description: 'Learn Python from zero, practice fundamentals, interview patterns, and data engineering pipelines in browser-local Pyodide.',
  alternates: { canonical: '/python' },
};

export default function PythonHubPage() {
  return <SozoTerminalApp routeOverride={{ shellView: 'hub', module: 'python' }} />;
}
