import type { Metadata } from 'next';
import SettingsPageView from '@/components/routing/SettingsPageView';

export const metadata: Metadata = {
  title: 'Settings | SOZO Data Lab',
  description: 'Customize appearance, editor font size, word wrap, and layout locally.',
  robots: { index: false, follow: false },
};

export default function SettingsPage() {
  return <SettingsPageView />;
}
