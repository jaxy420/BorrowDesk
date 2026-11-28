import { Injectable, inject, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import type { LocalNotificationSchema } from '@capacitor/local-notifications';
import { LocalNotifications } from '@capacitor/local-notifications';

import { ApiService } from './api.service';

export interface BorrowDeskNotice {
  id: number;
  borrowing_id: number | null;
  group_id: number | null;
  title: string;
  message: string;
  created_at: string;
  read_at: string | null;
}

@Injectable({ providedIn: 'root' })
export class NotificationsService {
  private readonly api = inject(ApiService);
  private updating = false;
  private scheduleKey = '';
  readonly unread = signal(0);
  readonly entries = signal<BorrowDeskNotice[]>([]);
  reminders = localStorage.getItem('borrowdesk-reminders') === 'on';
  private archiveVersion = 0;

  private get archiveKey(): string {
    return 'borrowdesk-activity-archive:' + (this.api.address || location.origin) + ':' + this.api.profile?.id;
  }

  archivedLoanIds(): number[] {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(this.archiveKey) || '[]');
      return Array.isArray(stored) ? stored.filter((id) => Number.isSafeInteger(id) && id > 0) : [];
    } catch {
      return [];
    }
  }

  setArchivedLoanIds(ids: number[]): void {
    localStorage.setItem(this.archiveKey, JSON.stringify(ids));
    this.archiveVersion++;
    const hidden = new Set(ids);
    const removedUnread = this.entries().filter(
      (entry) => !entry.read_at && entry.borrowing_id !== null && hidden.has(entry.borrowing_id),
    ).length;
    this.entries.update((entries) =>
      entries.filter((entry) => entry.borrowing_id === null || !hidden.has(entry.borrowing_id)),
    );
    this.unread.update((count) => Math.max(0, count - removedUnread));
  }

  async sync(): Promise<void> {
    const token = this.api.token;
    if (!token || this.updating) return;
    this.updating = true;
    const version = this.archiveVersion;
    try {
      const excluded = this.archivedLoanIds();
      const data = await this.api.request<{ entries: BorrowDeskNotice[]; unread: number }>(
        excluded.length ? 'notifications/view' : 'notifications',
        excluded.length ? 'POST' : 'GET',
        excluded.length ? { excluded } : undefined,
      );
      if (token !== this.api.token || version !== this.archiveVersion) return;
      this.entries.set(data.entries);
      this.unread.set(data.unread);
      if (Capacitor.isNativePlatform() && this.reminders) await this.schedule(token).catch(() => {});
    } finally {
      this.updating = false;
      if (token === this.api.token && version !== this.archiveVersion) void this.sync().catch(() => {});
    }
  }

  async read(id?: number): Promise<void> {
    await this.api.request(
      id ? 'notifications/' + id + '/read' : 'notifications/read',
      'PATCH',
      id ? undefined : { excluded: this.archivedLoanIds() },
    );
    if (id)
      this.entries.update((entries) =>
        entries.map((entry) => (entry.id === id ? { ...entry, read_at: new Date().toISOString() } : entry)),
      );
    else
      this.entries.update((entries) =>
        entries.map((entry) => ({ ...entry, read_at: entry.read_at || new Date().toISOString() })),
      );
    this.unread.set(this.entries().filter((entry) => !entry.read_at).length);
    await this.sync().catch(() => {});
  }

  async setReminders(enabled: boolean): Promise<void> {
    if (enabled && (await LocalNotifications.requestPermissions()).display !== 'granted') {
      throw new Error('Android notification permission is off. Enable it in Android settings to receive reminders.');
    }
    this.reminders = enabled;
    localStorage.setItem('borrowdesk-reminders', enabled ? 'on' : 'off');
    if (enabled) await this.sync();
    else await this.clearScheduled();
  }

  async reset(): Promise<void> {
    this.entries.set([]);
    this.unread.set(0);
    if (Capacitor.isNativePlatform()) await this.clearScheduled().catch(() => {});
  }

  private async clearScheduled() {
    this.scheduleKey = '';
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications });
    await LocalNotifications.removeAllDeliveredNotifications();
  }

  private async schedule(token: string) {
    if ((await LocalNotifications.checkPermissions()).display !== 'granted' || this.api.token !== token) return;
    const loans =
      await this.api.request<{ id: number; borrower_id: number; status: string; due_at: string; item_name: string }[]>(
        'borrowings',
      );
    if (this.api.token !== token) return;
    const borrower = this.api.profile?.id;
    const active = loans.filter((loan) => ['borrowed', 'return_requested'].includes(loan.status));
    const key = String(borrower) + JSON.stringify(active.map((loan) => [loan.id, loan.due_at]));
    if (key === this.scheduleKey) return;
    await this.clearScheduled();
    if (this.api.token !== token || !this.reminders) return;
    const notifications: LocalNotificationSchema[] = [];
    for (const loan of active.slice(0, 20)) {
      [24, 1, 0].forEach((hours, index) => {
        const at = new Date(+new Date(loan.due_at) - hours * 3600000);
        if (+at <= Date.now()) return;
        notifications.push({
          id: (loan.id % 700000000) * 3 + index + 1,
          title: hours ? 'BorrowDesk return reminder' : 'BorrowDesk return deadline',
          body:
            loan.item_name + ' is due ' + (hours ? 'in ' + hours + ' hour' + (hours === 1 ? '' : 's') : 'now') + '.',
          schedule: { at },
          extra: { borrowingId: loan.id, accountId: borrower },
        });
      });
    }
    if (notifications.length) await LocalNotifications.schedule({ notifications });
    if (this.api.token !== token || !this.reminders) await this.clearScheduled();
    else this.scheduleKey = key;
  }
}
