import { ReminderLog, RemindersRows } from '../../components/RemindersUI';
import { Header, PAGES } from './common';

export function NotificationsPage() {
  return (
    <div className="screen">
      <Header title={PAGES.notifications} back="/settings" backLabel="Back to Settings" />
      <div className="group">
        <RemindersRows />
      </div>
      <ReminderLog />
    </div>
  );
}
