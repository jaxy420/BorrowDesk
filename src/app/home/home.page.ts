import type { OnInit } from '@angular/core';
import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonHeader, IonToolbar, IonTitle, IonContent, IonButton, IonIcon, IonButtons, IonInput } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline, notificationsOutline, peopleOutline } from 'ionicons/icons';

import { ApiService } from '../api.service';
import type { Profile } from '../api.service';
import { NotificationsService } from '../notifications.service';

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  imports: [
    IonHeader,
    IonToolbar,
    IonTitle,
    IonContent,
    IonButton,
    IonIcon,
    RouterLink,
    FormsModule,
    IonButtons,
    IonInput,
  ],
})
export class HomePage implements OnInit {
  private readonly changes = inject(ChangeDetectorRef);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  get user(): Profile | undefined {
    return this.api.profile;
  }
  readonly notifications = inject(NotificationsService);
  search = '';
  lent = 0;
  dueToday = 0;
  preview: { id: number; name: string; category: string }[] = [];
  groupName = '';
  groupId?: number;
  loading = true;
  groupCount = 0;
  incoming = 0;
  returns = 0;
  overdue = 0;
  total = 0;
  available = 0;
  borrowed = 0;
  activity: {
    id: number;
    item_name: string;
    status: string;
    owner_id: number;
    borrower_id: number;
    overdue: number;
    due_at: string;
  }[] = [];
  error = '';

  constructor() {
    addIcons({ chevronForwardOutline, notificationsOutline, peopleOutline });
  }

  findEquipment(): void {
    void this.router.navigate(['/workspace/inventory'], {
      queryParams: { group: this.groupId, search: this.search.trim() },
    });
  }

  ngOnInit(): void {
    void this.ionViewWillEnter();
  }

  async ionViewWillEnter(): Promise<void> {
    this.error = '';
    try {
      const groups = await this.api.request<{ id: number; name: string }[]>('groups');
      this.groupCount = groups.length;
      const selected =
        groups.find((group) => group.id === Number(localStorage.getItem('borrowdesk-group'))) || groups[0];
      this.groupName = selected?.name || '';
      this.groupId = selected?.id;
      const items = selected
        ? await this.api.request<
            { id: number; name: string; category: string; status: string; restricted_at?: string }[]
          >('groups/' + selected.id + '/items')
        : [];
      this.total = items.length;
      this.preview = items.filter((item) => item.status === 'available' && !item.restricted_at).slice(0, 4);
      this.available = items.filter((item) => item.status === 'available' && !item.restricted_at).length;
      const loans = await this.api.request<typeof this.activity>('borrowings');
      this.borrowed = loans.filter((loan) => loan.borrower_id === this.user?.id && loan.status === 'borrowed').length;
      this.incoming = loans.filter((loan) => loan.owner_id === this.user?.id && loan.status === 'pending').length;
      this.lent = loans.filter((loan) => loan.owner_id === this.user?.id && loan.status === 'borrowed').length;
      this.dueToday = loans.filter(
        (loan) => loan.status === 'borrowed' && new Date(loan.due_at).toDateString() === new Date().toDateString(),
      ).length;
      this.returns = loans.filter((loan) => loan.status === 'return_requested').length;
      this.overdue = loans.filter((loan) => loan.overdue).length;
      this.activity = loans.slice(0, 4);
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Unable to load overview.';
    } finally {
      this.loading = false;
      this.changes.markForCheck();
    }
  }
}
