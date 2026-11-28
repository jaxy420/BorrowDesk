import { DatePipe, NgTemplateOutlet } from '@angular/common';
import type { ElementRef, OnInit, OnDestroy } from '@angular/core';
import { ChangeDetectorRef, Component, inject, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { PluginListenerHandle } from '@capacitor/core';
import { Motion } from '@capacitor/motion';
import {
  IonHeader,
  IonToolbar,
  IonTitle,
  IonButtons,
  IonButton,
  IonIcon,
  IonContent,
  IonInput,
  IonTextarea,
  IonToast,
  IonToggle,
} from '@ionic/angular';
import { arrowBackOutline } from 'ionicons/icons';

import type { Profile } from '../api.service';
import { ApiService } from '../api.service';
import { DeviceService } from '../device.service';
import { NotificationsService, type BorrowDeskNotice } from '../notifications.service';

interface Group {
  id: number;
  owner_id: number;
  name: string;
  description: string;
  photo_path?: string;
  leader_name: string;
  member_count: number;
}
interface Member {
  id: number;
  display_name: string;
  joined_at?: string;
  posted_count?: number;
}
interface Item {
  id: number;
  group_id: number;
  owner_id: number;
  owner_name?: string;
  brand?: string;
  max_hours?: number | null;
  pickup_instructions?: string;
  lending_restrictions?: string;
  unavailable_reason?: string;
  name: string;
  category: string;
  description: string;
  current_condition: string;
  status: string;
  restricted_at?: string;
  has_open_loans?: number;
  my_loan?: { id: number; status: string } | null;
  photo_path?: string;
}
interface Loan {
  id: number;
  item_id: number;
  item_description?: string;
  current_condition?: string;
  group_id: number;
  borrower_id: number;
  owner_id: number;
  item_name: string;
  borrower_name: string;
  owner_name: string;
  group_name: string;
  pickup_instructions?: string;
  borrower_message?: string;
  item_photo?: string;
  created_at: string;
  approved_at?: string;
  handed_over_at?: string;
  return_requested_at?: string;
  completed_at?: string;
  has_pending_proposal?: number;
  status: string;
  requested_start_at: string;
  due_at: string;
  purpose: string;
  overdue: number;
  awaiting_checkin: number;
  unresolved_issue: number;
  handover_description?: string;
  handover_photo: number;
  handover_audio: number;
  return_description?: string;
  return_photo: number;
  return_audio: number;
}

interface Checkin {
  id: number;
  status: string;
  sent_at: string;
  responded_at?: string;
  condition_update?: string;
  explanation?: string;
  estimated_return?: string;
  has_photo?: number;
  has_audio?: number;
}

interface LoanDetails {
  phone: string | null;
  checkins: Checkin[];
  events: { id: number; event_type: string; note?: string; created_at: string; display_name: string }[];
  proposals: {
    id: number;
    proposer_id: number;
    kind: string;
    proposed_start?: string;
    proposed_due: string;
    previous_due: string;
    reason: string;
    status: string;
  }[];
  incidents: {
    id: number;
    reporter_id: number;
    kind: string;
    description: string;
    has_photo: number;
    has_audio: number;
    resolved_at?: string;
    resolution?: string;
  }[];
}

@Component({
  selector: 'app-workspace',
  templateUrl: './workspace.page.html',
  styleUrls: ['./workspace.page.scss', './group-overview.scss'],
  imports: [
    FormsModule,
    NgTemplateOutlet,
    RouterLink,
    DatePipe,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButtons,
    IonButton,
    IonIcon,
    IonContent,
    IonInput,
    IonTextarea,
    IonToast,
    IonToggle,
  ],
})
export class WorkspacePage implements OnInit, OnDestroy {
  readonly api = inject(ApiService);
  readonly device = inject(DeviceService);
  readonly notifications = inject(NotificationsService);
  private readonly changes = inject(ChangeDetectorRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly labels: Record<string, string> = {
    groups: 'Groups',
    'create-group': 'Create group',
    'join-group': 'Join group',
    manage: 'Manage group',
    inventory: 'Inventory',
    add: 'Add equipment',
    'my-items': 'My Items',
    checkin: 'Equipment check-in',
    loans: 'Activity',
    loan: 'Loan details',
    notifications: 'Notifications',
    profile: 'Profile and settings',
  };
  section = '';
  groups: Group[] = [];
  members: Member[] = [];
  items: Item[] = [];
  loans: Loan[] = [];
  groupId = Number(localStorage.getItem('borrowdesk-group'));
  groupName = '';
  newGroupName = '';
  newGroupDescription = '';
  groupImage = '';
  nextLeader = 0;
  groupHealth?: { requests: number; reservations: number; loans: number; returns: number; incidents: number };

  async loadGroupHealth(): Promise<void> {
    this.groupHealth = undefined;
    this.groupHealth = await this.api.request<typeof this.groupHealth>(this.groupPath + '/health');
  }
  returnUnavailable: Record<number, boolean> = {};
  audioDrafts: Record<number, { blob: Blob; url: string }> = {};
  elapsed = 0;
  private timer?: ReturnType<typeof setInterval>;
  shakeEnabled = localStorage.getItem('borrowdesk-shake-refresh') === 'on';
  groupDescription = '';
  code = '';
  invite = '';
  copiedInvite = '';
  readonly categories = ['Electronics', 'Tools', 'Books', 'School supplies', 'Sports', 'Accessories'];
  readonly conditionsList = ['Like new', 'Good', 'Fair', 'Needs repair'];
  categoryChoice = '';
  conditionChoice = 'Good';
  avatars: Record<number, string> = {};
  search = '';
  category = '';
  status = '';
  mine = false;
  loanFilter = 'all';
  activityFrom = '';
  activityTo = '';
  pickupPeriod = 'all';
  readonly activityBackIcon = arrowBackOutline;
  activityEntryFilter?: string;

  get activityBackParams(): { filter?: string } {
    const filter = this.route.snapshot.queryParamMap.get('activityFilter');
    return filter ? { filter } : {};
  }

  get invalidPickupRange(): boolean {
    return (
      this.pickupPeriod === 'custom' && !!this.activityFrom && !!this.activityTo && this.activityFrom > this.activityTo
    );
  }

  clearPickupFilter(): void {
    this.pickupPeriod = 'all';
    this.activityFrom = this.activityTo = '';
  }
  selected?: Item;
  editing = false;
  fields = this.emptyItem();
  borrowerMessage = '';
  draftPhoto?: Blob;
  draftPhotoUrl = '';
  phone = '';
  sharePhone = false;
  vibrationEnabled = localStorage.getItem('borrowdesk-vibration') !== 'off';
  loanDetails?: LoanDetails;
  loanImage = '';
  proposalStart = '';
  proposalDue = '';
  proposalReason = '';
  incidentKind = 'damaged';
  incidentText = '';
  incidentResolution = '';
  conditionChoices: Record<number, string> = {};

  purpose = '';
  requesting = false;
  start = '';
  due = '';
  conditions: Record<number, string> = {};
  currentPassword = '';
  newPassword = '';
  displayName = '';
  busy = false;
  error = '';
  notice = '';
  image = '';
  evidence = '';
  evidenceKind = '';
  fingerprintEnabled = false;
  fingerprintAvailable = false;
  fingerprintPassword = '';
  fingerprintError = '';
  fingerprintPending = false;
  recordingId = 0;
  private recorder?: MediaRecorder;
  private microphone?: MediaStream;
  private equipmentHeading = viewChild<ElementRef<HTMLElement>>('equipmentHeading');
  private itemDetail = viewChild<ElementRef<HTMLElement>>('itemDetail');
  private profileCamera = viewChild<ElementRef<HTMLVideoElement>>('profileCamera');
  private profileStream?: MediaStream;
  profileCameraOpen = false;
  profileCameraReady = false;
  private motion?: PluginListenerHandle;
  private visible = false;
  private lastShake = 0;

  get group(): Group | undefined {
    return this.groups.find((group) => group.id === this.groupId);
  }
  get userId(): number | undefined {
    return this.api.profile?.id;
  }
  readonly isPendingProposal = (proposal: LoanDetails['proposals'][number]): boolean => proposal.status === 'pending';

  groupScope = 0;
  checkinCondition = '';
  checkinExplanation = '';
  estimatedReturn = '';
  checkinPhoto?: Blob;
  checkinPhotoUrl = '';
  readonly checkinConditions = {
    good: 'In my possession - good condition',
    damaged: 'In my possession - damaged',
    lost: 'Lost or missing',
    ready: 'Ready to return',
    need_time: 'Need more time',
  };

  get refreshable(): boolean {
    return ['my-items', 'loans', 'notifications'].includes(this.section);
  }

  async refreshPage(): Promise<void> {
    if (!this.refreshable || this.editing || this.recordingId) return;
    await this.refresh();
    this.notice = 'Refreshed.';
  }

  get attentionLoans(): Loan[] {
    return this.loans.filter(
      (loan) =>
        loan.owner_id === this.userId &&
        (!this.groupScope || loan.group_id === this.groupScope) &&
        (['pending', 'approved', 'return_requested'].includes(loan.status) ||
          loan.overdue ||
          loan.has_pending_proposal ||
          loan.awaiting_checkin ||
          loan.unresolved_issue ||
          (loan.status === 'borrowed' && new Date(loan.due_at).toDateString() === new Date().toDateString())),
    );
  }

  attentionLabel(loan: Loan): string {
    return [
      loan.status === 'pending' && 'New request',
      loan.status === 'approved' && 'Upcoming pickup',
      loan.status === 'return_requested' && 'Pending return',
      loan.overdue && this.dueLabel(loan),
      loan.status === 'borrowed' &&
        !loan.overdue &&
        new Date(loan.due_at).toDateString() === new Date().toDateString() &&
        'Due today',
      loan.awaiting_checkin && 'Awaiting response',
      loan.has_pending_proposal && 'Schedule request',
      loan.unresolved_issue && 'Unresolved issue',
    ]
      .filter(Boolean)
      .join(' - ');
  }

  get latestCheckin(): Checkin | undefined {
    return this.loanDetails?.checkins?.find((entry) => entry.status === 'responded');
  }

  get lastReminder(): string | undefined {
    return this.loanDetails?.events.filter((event) => event.event_type === 'reminder').at(-1)?.created_at;
  }

  get pendingCheckin(): Checkin | undefined {
    return this.loanDetails?.checkins.find((entry) => entry.status === 'pending');
  }

  checkinLabel(condition?: string): string {
    return condition ? this.checkinConditions[condition as keyof typeof this.checkinConditions] : '';
  }

  async requestCheckin(loan: Loan): Promise<void> {
    await this.api.request('borrowings/' + loan.id + '/checkins', 'POST');
    await this.refresh();
    this.notice = 'Item update requested.';
    await this.device.feedback();
  }

  async cancelCheckin(loan: Loan, id: number): Promise<void> {
    await this.api.request('borrowings/' + loan.id + '/checkins/' + id, 'PATCH', { cancel: true });
    await this.refresh();
  }

  async stageCheckinPhoto(file?: File): Promise<void> {
    const photo = file || (await this.device.photo());
    this.clearCheckinPhoto();
    this.checkinPhoto = photo;
    this.checkinPhotoUrl = URL.createObjectURL(photo);
  }

  clearCheckinPhoto(): void {
    if (this.checkinPhotoUrl) URL.revokeObjectURL(this.checkinPhotoUrl);
    this.checkinPhoto = undefined;
    this.checkinPhotoUrl = '';
  }

  async sendCheckin(loan: Loan, entry: Checkin): Promise<void> {
    if (!this.checkinCondition) throw new Error('Choose the current condition.');
    if (['damaged', 'lost', 'need_time'].includes(this.checkinCondition) && !this.checkinExplanation.trim()) {
      throw new Error('Add an explanation for this condition.');
    }
    if (['ready', 'need_time'].includes(this.checkinCondition) && !this.estimatedReturn)
      throw new Error('Enter an estimated return time.');
    const estimated = this.estimatedReturn ? new Date(this.estimatedReturn) : null;
    if (estimated && !(+estimated > Date.now())) throw new Error('Enter a future estimated return time.');
    const path = 'borrowings/' + loan.id + '/checkins/' + entry.id;
    if (this.checkinPhoto) await this.api.request(path + '/photo', 'PUT', this.checkinPhoto);
    if (this.audioDrafts[loan.id]) await this.api.request(path + '/audio', 'PUT', this.audioDrafts[loan.id].blob);
    await this.api.request(path, 'PATCH', {
      condition: this.checkinCondition,
      explanation: this.checkinExplanation,
      estimated_return: estimated,
    });
    this.discardAudio(loan.id);
    this.clearCheckinPhoto();
    this.checkinCondition = this.checkinExplanation = this.estimatedReturn = '';
    await this.router.navigate(['/workspace/loan'], { queryParams: { id: loan.id }, replaceUrl: true });
    await this.device.feedback();
  }

  async readCheckin(loan: Loan, id: number, kind: string): Promise<void> {
    this.clearEvidence();
    this.evidence = URL.createObjectURL(
      await this.api.request<Blob>('borrowings/' + loan.id + '/checkins/' + id + '/' + kind),
    );
    this.evidenceKind = kind;
  }

  get groupPath(): string {
    return 'groups/' + this.groupId;
  }
  get visibleItems(): Item[] {
    const query = this.search.trim().toLowerCase().split(/\s+/);
    return this.items.filter((item) => {
      if (this.mine && this.section !== 'my-items' && item.owner_id !== this.userId) return false;
      if (this.section === 'my-items' && this.groupScope && item.group_id !== this.groupScope) return false;
      if (this.category && item.category !== this.category) return false;
      if (this.status === 'overdue') {
        if (!this.loans.some((loan) => loan.item_id === item.id && loan.overdue)) return false;
      } else if (this.status && (item.status !== this.status || (this.status === 'available' && item.restricted_at)))
        return false;
      const searchable = [
        item.name,
        item.category,
        item.description,
        item.brand,
        item.owner_name,
        this.itemGroupName(item),
      ]
        .join(' ')
        .toLowerCase();
      return query.every((word) => searchable.includes(word));
    });
  }

  get filterCategories(): string[] {
    return [
      ...new Set(
        this.items
          .filter((item) => this.section !== 'my-items' || !this.groupScope || item.group_id === this.groupScope)
          .map((item) => item.category),
      ),
    ].sort();
  }

  itemGroupName(item: Item): string {
    return this.groups.find((group) => group.id === item.group_id)?.name || '';
  }

  resetEquipmentFilters(): void {
    this.search = this.category = this.status = '';
    this.mine = false;
  }

  closeEquipment(): void {
    this.resetBorrowForm();
    this.selected = undefined;
    this.editing = false;
    this.clearImage();
    this.changes.detectChanges();
    this.equipmentHeading()?.nativeElement.focus();
  }
  canArchive(loan: Loan): boolean {
    return ['completed', 'cancelled', 'rejected'].includes(loan.status);
  }

  isArchived(loan: Loan): boolean {
    return this.canArchive(loan) && this.notifications.archivedLoanIds().includes(loan.id);
  }

  async toggleArchive(loan: Loan): Promise<void> {
    if (!this.userId || (loan.owner_id !== this.userId && loan.borrower_id !== this.userId) || !this.canArchive(loan))
      return;
    const restoring = this.isArchived(loan);
    const ids = this.notifications.archivedLoanIds().filter((id) => id !== loan.id);
    if (!restoring) ids.push(loan.id);
    this.notifications.setArchivedLoanIds(ids);
    await this.notifications.sync().catch(() => {});
    this.notice = restoring ? 'Restored to Activity.' : 'Archived on this device.';
  }

  get visibleLoans(): Loan[] {
    if (this.invalidPickupRange) return [];
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + (this.pickupPeriod === 'week' ? 7 : 1));
    if (this.pickupPeriod === 'custom') {
      start.setTime(this.activityFrom ? +new Date(this.activityFrom + 'T00:00:00') : -Infinity);
      end.setTime(this.activityTo ? +new Date(this.activityTo + 'T00:00:00') : Infinity);
      if (this.activityTo) end.setDate(end.getDate() + 1);
    }
    const archivedIds = this.notifications.archivedLoanIds();
    return this.loans.filter((loan) => {
      const archived = this.canArchive(loan) && archivedIds.includes(loan.id);
      if (archived !== (this.loanFilter === 'archived')) return false;
      const pickup = +new Date(loan.requested_start_at);
      if (this.pickupPeriod !== 'all' && ((!isNaN(+start) && pickup < +start) || (!isNaN(+end) && pickup >= +end)))
        return false;

      if (this.loanFilter === 'reserved') return loan.status === 'approved';
      if (this.loanFilter === 'lent') return loan.owner_id === this.userId && loan.status === 'borrowed';
      if (this.loanFilter === 'mine') return loan.borrower_id === this.userId;
      if (this.loanFilter === 'incoming') return loan.owner_id === this.userId && loan.status === 'pending';
      if (this.loanFilter === 'submitted')
        return loan.borrower_id === this.userId && ['pending', 'approved'].includes(loan.status);
      if (this.loanFilter === 'current') return ['approved', 'borrowed'].includes(loan.status);
      if (this.loanFilter === 'extensions') return !!loan.has_pending_proposal;
      if (this.loanFilter === 'overdue') return !!loan.overdue;
      if (this.loanFilter === 'returns') return loan.status === 'return_requested';
      if (this.loanFilter === 'history') return this.canArchive(loan);
      return true;
    });
  }

  ngOnInit(): void {
    this.ionViewWillEnter();
  }

  ionViewWillEnter(): void {
    if (this.visible) return;
    this.visible = true;
    this.section = this.route.snapshot.paramMap.get('section') || 'groups';
    this.displayName = this.api.profile?.display_name || '';
    const selectedGroup = Number(this.route.snapshot.queryParamMap.get('group'));
    if (this.section === 'groups' && selectedGroup) {
      this.groupId = selectedGroup;
      this.invite = '';
    }
    if (['inventory', 'my-items'].includes(this.section)) {
      this.groupScope = selectedGroup;
      if (selectedGroup) this.groupId = selectedGroup;
      this.mine = this.route.snapshot.queryParamMap.get('mine') === 'true';
      this.search = this.route.snapshot.queryParamMap.get('search') || '';
    }
    if (this.section === 'loans') {
      const entryFilter = this.route.snapshot.queryParamMap.get('filter') || 'all';
      if (entryFilter !== this.activityEntryFilter) {
        this.loanFilter = entryFilter;
        this.activityEntryFilter = entryFilter;
        this.clearPickupFilter();
      }
    }
    this.run(async () => {
      await this.refresh();
      if (this.section === 'add') this.startEditing();
    });
    if (this.refreshable && this.device.native && this.shakeEnabled) this.listenForShake();
  }

  ngOnDestroy(): void {
    this.ionViewWillLeave();
  }

  ionViewWillLeave(): void {
    this.visible = false;
    this.closeProfileCamera();
    Object.values(this.avatars)
      .filter(Boolean)
      .forEach((url) => URL.revokeObjectURL(url));
    this.avatars = {};
    void this.motion?.remove();
    this.motion = undefined;
    if (this.recorder?.state === 'recording') {
      this.recorder.onstop = null;
      this.recorder.stop();
    }
    this.microphone?.getTracks().forEach((track) => track.stop());
    this.recordingId = 0;
    clearInterval(this.timer);
    this.clearImage();
    this.clearEvidence();
    this.clearCheckinPhoto();
    this.clearDraftPhoto();
  }

  async run(action: () => Promise<void>): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    this.notice = '';
    try {
      await action();
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Request failed.';
    } finally {
      this.busy = false;
      this.changes.markForCheck();
    }
  }

  async refresh(): Promise<void> {
    if (['create-group', 'join-group'].includes(this.section)) return;
    if (this.section === 'profile') {
      await this.refreshProfile();
      return;
    }
    if (this.section === 'notifications') {
      await this.notifications.sync();
      return;
    }
    if (['loan', 'loans', 'checkin', 'my-items'].includes(this.section)) {
      this.loans = await this.api.request<Loan[]>('borrowings');
      void this.loadAvatars(this.loans.flatMap((loan) => [loan.borrower_id, loan.owner_id]));
      if (this.section === 'my-items') {
        this.groups = await this.api.request<Group[]>('groups');
        this.items = await this.api.request<Item[]>('items/mine');
      }
      if (['loan', 'checkin'].includes(this.section)) {
        const loan = this.loans.find((entry) => entry.id === Number(this.route.snapshot.queryParamMap.get('id')));
        this.loans = loan ? [loan] : [];
        this.loanDetails = loan ? await this.api.request<LoanDetails>('borrowings/' + loan.id + '/details') : undefined;
        if (this.loanImage) URL.revokeObjectURL(this.loanImage);
        this.loanImage = '';
        if (loan?.item_photo) {
          const photo = await this.api.request<Blob>('borrowings/' + loan.id + '/item-photo').catch(() => undefined);
          if (photo) this.loanImage = URL.createObjectURL(photo);
        }
      }
      return;
    }
    this.groups = await this.api.request<Group[]>('groups');
    if (!this.group) this.groupId = this.groups[0]?.id ?? 0;
    await this.loadGroup();
    const pending = this.api.pendingGroupInvite;
    if (this.section === 'groups' && pending?.groupId === this.groupId) {
      this.invite = pending.code;
      this.api.pendingGroupInvite = undefined;
    }
  }

  async loadGroup(): Promise<void> {
    this.groupHealth = undefined;
    this.selected = undefined;
    this.clearImage();
    this.members = [];
    this.items = [];
    if (!this.group) return;
    localStorage.setItem('borrowdesk-group', String(this.groupId));
    this.groupName = this.group.name;
    this.groupDescription = this.group.description || '';
    if (this.groupImage) URL.revokeObjectURL(this.groupImage);
    this.groupImage = '';
    if (['groups', 'manage'].includes(this.section)) {
      this.members = await this.api.request<Member[]>(this.groupPath + '/members');
      void this.loadAvatars(this.members.map((member) => member.id));
      if (this.group.photo_path) {
        const photo = await this.api.request<Blob>(this.groupPath + '/photo').catch(() => undefined);
        if (photo) this.groupImage = URL.createObjectURL(photo);
      }
    }
    if (this.section === 'my-items') await this.refresh();
    else if (['inventory', 'groups', 'manage'].includes(this.section)) await this.filterItems();
    if (this.section === 'manage' && this.group.owner_id === this.userId) await this.loadGroupHealth();
  }

  async filterItems(): Promise<void> {
    this.items = await this.api.request<Item[]>(this.groupPath + '/items');
  }

  async createGroup(): Promise<void> {
    const result = await this.api.request<{ id: number; invite_code: string }>('groups', 'POST', {
      name: this.newGroupName,
      description: this.newGroupDescription,
    });
    this.api.pendingGroupInvite = { groupId: result.id, code: result.invite_code };
    await this.router.navigate(['/workspace/groups'], {
      queryParams: { group: result.id },
      replaceUrl: true,
    });
  }

  async joinGroup(): Promise<void> {
    const result = await this.api.request<{ id: number }>('groups/join', 'POST', { invite_code: this.code });
    await this.router.navigate(['/workspace/groups'], { queryParams: { group: result.id }, replaceUrl: true });
  }

  async editGroup(): Promise<void> {
    await this.api.request(this.groupPath, 'PATCH', { name: this.groupName, description: this.groupDescription });
    await this.refresh();
    this.notice = 'Group updated.';
  }

  async rotateInvite(): Promise<void> {
    this.invite = (
      await this.api.request<{ invite_code: string }>(this.groupPath + '/invitations', 'POST')
    ).invite_code;
    this.copiedInvite = '';
  }

  async copyInvite(): Promise<void> {
    if (!this.invite || this.group?.owner_id !== this.userId) return;
    const code = this.invite;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard API unavailable');
      await navigator.clipboard.writeText(code);
      this.copiedInvite = code;
    } catch {
      const field = document.createElement('textarea');
      field.value = code;
      field.readOnly = true;
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.append(field);
      try {
        field.select();
        if (!document.execCommand('copy')) throw new Error('Select the invitation code to copy it manually.');
        this.copiedInvite = code;
      } finally {
        field.remove();
      }
    }
  }

  async transferGroup(leave = false): Promise<void> {
    const message = leave
      ? 'Transfer leadership and leave? Your listings will be removed from this group.'
      : 'Transfer leadership to the selected member?';
    if (!this.nextLeader || !confirm(message)) return;
    await this.api.request(this.groupPath + '/leader', 'PATCH', { user_id: this.nextLeader, leave });
    this.invite = '';
    this.nextLeader = 0;
    if (leave) {
      await this.router.navigateByUrl('/workspace/groups', { replaceUrl: true });
      return;
    }
    await this.router.navigateByUrl('/workspace/groups', { replaceUrl: true });
  }

  async deleteGroup(): Promise<void> {
    if (!confirm('Delete this group from active listings? Completed loan history will be kept.')) return;
    await this.api.request(this.groupPath, 'DELETE');
    this.invite = '';
    await this.router.navigateByUrl('/workspace/groups', { replaceUrl: true });
  }

  async groupPhoto(file?: File): Promise<void> {
    if (!file) return;
    await this.api.request(this.groupPath + '/photo', 'PUT', await this.circlePhoto(file));
    await this.refresh();
    this.notice = 'Group image updated.';
  }

  async moderate(item: Item, action: string): Promise<void> {
    if (action === 'remove' && !confirm('Remove this listing from the group?')) return;
    await this.api.request(this.itemPath(item) + '/moderation', 'PATCH', { action });
    await this.filterItems();
    this.notice = 'Listing updated.';
  }

  setShake(enabled: boolean): void {
    this.shakeEnabled = enabled;
    localStorage.setItem('borrowdesk-shake-refresh', enabled ? 'on' : 'off');
  }

  discardAudio(id: number): void {
    const draft = this.audioDrafts[id];
    if (draft) URL.revokeObjectURL(draft.url);
    delete this.audioDrafts[id];
  }

  async removeMember(id: number): Promise<void> {
    const leaving = id === this.userId;
    if (
      !confirm(
        leaving
          ? 'Leave ' + this.group?.name + '? Your equipment listings will be removed from this group.'
          : 'Remove this member?',
      )
    )
      return;
    await this.api.request(this.groupPath + '/members/' + id, 'DELETE');
    await this.refresh();
    this.notice = leaving ? 'You left the group.' : 'Member removed.';
  }

  private async loadAvatars(ids: number[]) {
    await Promise.all(
      [...new Set(ids)]
        .filter((id) => !(id in this.avatars))
        .map(async (id) => {
          this.avatars[id] = '';
          const photo = await this.api.request<Blob>('users/' + id + '/avatar').catch(() => undefined);
          if (photo && this.visible) this.avatars[id] = URL.createObjectURL(photo);
        }),
    );
    this.changes.markForCheck();
  }

  private async circlePhoto(photo: Blob): Promise<Blob> {
    const source = await createImageBitmap(photo);
    try {
      const size = Math.min(source.width, source.height);
      const output = Math.min(size, 768);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = output;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Could not crop this image.');
      context.beginPath();
      context.arc(output / 2, output / 2, output / 2, 0, 2 * Math.PI);
      context.clip();
      context.drawImage(
        source,
        (source.width - size) / 2,
        (source.height - size) / 2,
        size,
        size,
        0,
        0,
        output,
        output,
      );
      return await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error('Could not save the cropped image.'))),
          'image/png',
        );
      });
    } finally {
      source.close();
    }
  }

  get descriptionWords(): number {
    const description = this.fields.description?.trim();
    return description ? description.split(/\s+/).length : 0;
  }

  async cancelEditing(): Promise<void> {
    this.clearDraftPhoto();
    this.editing = false;
    if (this.section === 'add' && !this.selected) {
      const from = this.route.snapshot.queryParamMap.get('from');
      await this.router.navigateByUrl(from === 'home' ? '/home' : '/workspace/groups', { replaceUrl: true });
    }
  }

  private emptyItem() {
    return {
      name: '',
      category: '',
      description: '',
      current_condition: 'Good',
      status: 'available',
      brand: '',
      max_hours: null as number | null,
      pickup_instructions: '',
      lending_restrictions: '',
      unavailable_reason: '',
    };
  }

  startEditing(item?: Item): void {
    this.fields = item
      ? {
          ...this.emptyItem(),
          ...item,
          brand: item.brand || '',
          max_hours: item.max_hours ?? null,
          pickup_instructions: item.pickup_instructions || '',
          lending_restrictions: item.lending_restrictions || '',
          unavailable_reason: item.unavailable_reason || '',
        }
      : this.emptyItem();
    this.clearDraftPhoto();
    this.categoryChoice = !item || this.categories.includes(item.category) ? this.fields.category : 'Other';
    this.conditionChoice = this.fields.current_condition;
    this.editing = true;
  }

  private itemPath(item: Item) {
    return 'groups/' + item.group_id + '/items/' + item.id;
  }

  async select(item: Item): Promise<void> {
    if (this.selected?.id !== item.id) this.resetBorrowForm();
    this.editing = false;
    this.clearImage();
    this.selected = await this.api.request<Item>(this.itemPath(item));
    void this.loadAvatars([this.selected.owner_id]);
    this.changes.detectChanges();
    this.itemDetail()?.nativeElement.focus();
    if (this.selected.photo_path)
      this.image = URL.createObjectURL(await this.api.request<Blob>(this.itemPath(item) + '/photo'));
  }

  async stageItemPhoto(file?: File): Promise<void> {
    await this.stagePhoto(file || (await this.device.photo()));
  }

  private async stagePhoto(photo: Blob): Promise<void> {
    const cropped = await this.circlePhoto(photo);
    if (!this.visible) return;
    this.clearDraftPhoto();
    this.draftPhoto = cropped;
    this.draftPhotoUrl = URL.createObjectURL(cropped);
  }

  clearDraftPhoto(): void {
    if (this.draftPhotoUrl) URL.revokeObjectURL(this.draftPhotoUrl);
    this.draftPhotoUrl = '';
    this.draftPhoto = undefined;
  }

  async saveItem(): Promise<void> {
    if (!this.group && !this.selected) throw new Error('Create or join a group first.');
    if (!this.categoryChoice || (this.categoryChoice === 'Other' && !this.fields.category.trim())) {
      throw new Error('Choose a category or specify your own.');
    }
    if (!this.conditionChoice) throw new Error('Choose the condition.');
    if (this.descriptionWords > 100) throw new Error('Use up to 100 words for the description.');
    const fields = {
      ...this.fields,
      brand: this.fields.brand.trim(),
      category: this.categoryChoice === 'Other' ? this.fields.category.trim() : this.categoryChoice,
      current_condition: this.conditionChoice,
    };
    const path = this.groupPath + '/items';
    if (this.selected) {
      await this.api.request(this.itemPath(this.selected), 'PUT', fields);
    } else {
      const result = await this.api.request<Item>(path, 'POST', fields);
      this.selected = { ...result, group_id: this.groupId };
    }
    if (this.draftPhoto) {
      await this.api.request(this.itemPath(this.selected) + '/photo', 'PUT', this.draftPhoto);
      this.clearDraftPhoto();
    }
    await this.select(this.selected);
    if (this.section === 'my-items') await this.refresh();
    else if (['inventory', 'groups', 'manage'].includes(this.section)) await this.filterItems();
    await this.device.feedback();
    this.notice = 'Equipment saved.';
  }

  async toggleAvailability(item: Item): Promise<void> {
    await this.api.request(this.itemPath(item), 'PUT', {
      ...item,
      status: item.status === 'available' ? 'unavailable' : 'available',
    });
    await this.select(item);
    if (this.section === 'my-items') await this.refresh();
    else await this.filterItems();
    this.notice = 'Availability updated.';
  }

  async deleteItem(item: Item): Promise<void> {
    if (!confirm('Remove this equipment listing?')) return;
    await this.api.request(this.itemPath(item), 'DELETE');
    this.selected = undefined;
    this.clearImage();
    if (this.section === 'my-items') await this.refresh();
    else if (['inventory', 'groups', 'manage'].includes(this.section)) await this.filterItems();
    this.notice = 'Equipment removed.';
  }

  async itemPhoto(item: Item, file?: File): Promise<void> {
    await this.api.request(
      this.itemPath(item) + '/photo',
      'PUT',
      await this.circlePhoto(file || (await this.device.photo())),
    );
    await this.select(item);
  }

  private async listenForShake() {
    const handler = await Motion.addListener('accel', (event) => {
      const { x, y, z } = event.acceleration;
      if (!this.visible || this.busy || Math.hypot(x, y, z) < 18 || Date.now() - this.lastShake < 2500) return;
      this.lastShake = Date.now();
      void this.run(() => this.refreshPage());
    }).catch(() => undefined);
    if (this.visible) this.motion = handler;
    else await handler?.remove();
  }

  async requestLoan(item: Item): Promise<void> {
    if (!this.start || !this.due) throw new Error('Choose pickup and return dates.');
    if (this.borrowHours <= 0) throw new Error('Return must be after pickup.');
    if (item.max_hours && this.borrowHours > item.max_hours)
      throw new Error('Choose no more than ' + item.max_hours + ' hours.');
    if (!this.purpose.trim()) throw new Error('Enter why you need this equipment.');
    if (!confirm('Request ' + item.name + ' for ' + this.borrowHours.toFixed(1) + ' hours?')) return;
    await this.api.request(this.itemPath(item) + '/borrowings', 'POST', {
      purpose: this.purpose,
      message: this.borrowerMessage,
      requested_start_at: new Date(this.start).toISOString(),
      due_at: new Date(this.due).toISOString(),
    });
    await this.select(item);
    this.resetBorrowForm();
    await this.device.feedback();
    this.notice = 'Borrowing request submitted.';
  }

  resetBorrowForm(): void {
    this.requesting = false;
    this.purpose = this.borrowerMessage = this.start = this.due = '';
  }

  get borrowHours(): number {
    return this.start && this.due ? (+new Date(this.due) - +new Date(this.start)) / 3600000 : 0;
  }

  dueLabel(loan: Loan): string {
    if (!['borrowed', 'return_requested'].includes(loan.status)) return '';
    if (loan.status === 'return_requested' && !loan.overdue) return 'Awaiting return confirmation';
    const due = new Date(loan.due_at);
    const hours = (+due - Date.now()) / 3600000;
    if (hours < 0)
      return (
        'Overdue by ' +
        (Math.abs(hours) < 1
          ? Math.max(1, Math.floor(Math.abs(hours) * 60)) + ' min'
          : Math.floor(Math.abs(hours)) + ' h')
      );
    if (due.toDateString() === new Date().toDateString()) return 'Due today';
    return hours < 24 ? 'Due within 24 hours' : '';
  }

  async openNotice(notice: BorrowDeskNotice): Promise<void> {
    await this.notifications.read(notice.id);
    if (notice.borrowing_id)
      await this.router.navigate(['/workspace/loan'], { queryParams: { id: notice.borrowing_id } });
    else await this.router.navigate(['/workspace/groups'], { queryParams: { group: notice.group_id } });
  }

  async readAllNotices(): Promise<void> {
    await this.notifications.read();
  }

  setVibration(enabled: boolean): void {
    this.vibrationEnabled = enabled;
    localStorage.setItem('borrowdesk-vibration', enabled ? 'on' : 'off');
  }

  async setReminders(enabled: boolean): Promise<void> {
    await this.notifications.setReminders(enabled);
    this.notice = enabled ? 'Device reminders enabled.' : 'Device reminders off.';
  }

  async propose(loan: Loan, kind: string): Promise<void> {
    if (!this.proposalDue || (kind === 'alternate_pickup' && !this.proposalStart))
      throw new Error('Choose the proposed dates.');
    await this.api.request('borrowings/' + loan.id + '/proposals', 'POST', {
      kind,
      due: new Date(this.proposalDue).toISOString(),
      start: this.proposalStart ? new Date(this.proposalStart).toISOString() : undefined,
      reason: this.proposalReason,
    });
    this.proposalStart = this.proposalDue = this.proposalReason = '';
    await this.refresh();
    this.notice = 'Proposal sent. The existing deadline stays in effect until accepted.';
  }

  async decideProposal(loan: Loan, id: number, accept: boolean): Promise<void> {
    await this.api.request('borrowings/' + loan.id + '/proposals/' + id, 'PATCH', { accept });
    await this.refresh();
    this.notice = accept ? 'Schedule change accepted.' : 'Schedule change declined.';
  }

  async remind(loan: Loan): Promise<void> {
    await this.api.request('borrowings/' + loan.id + '/reminder', 'POST');
    await this.refresh();
    this.notice = 'Reminder sent.';
  }

  async reportIncident(loan: Loan): Promise<void> {
    const result = await this.api.request<{ id: number }>('borrowings/' + loan.id + '/incidents', 'POST', {
      kind: this.incidentKind,
      description: this.incidentText,
    });
    const draft = this.audioDrafts[loan.id];
    if (draft) {
      await this.api.request('borrowings/' + loan.id + '/incidents/' + result.id + '/audio', 'PUT', draft.blob);
      this.discardAudio(loan.id);
    }
    this.incidentText = '';
    await this.refresh();
    this.notice = 'Incident reported.';
  }

  async resolveIncident(loan: Loan, id: number): Promise<void> {
    await this.api.request('borrowings/' + loan.id + '/incidents/' + id, 'PATCH', {
      resolution: this.incidentResolution,
    });
    this.incidentResolution = '';
    await this.refresh();
    this.notice = 'Incident resolved.';
  }

  async incidentPhoto(loan: Loan, id: number): Promise<void> {
    await this.api.request('borrowings/' + loan.id + '/incidents/' + id + '/photo', 'PUT', await this.device.photo());
    await this.refresh();
  }

  async readIncidentPhoto(loan: Loan, id: number, kind = 'photo'): Promise<void> {
    this.clearEvidence();
    this.evidence = URL.createObjectURL(
      await this.api.request<Blob>('borrowings/' + loan.id + '/incidents/' + id + '/' + kind),
    );
    this.evidenceKind = kind;
  }

  loanActions(loan: Loan): string[] {
    if (loan.owner_id === this.userId) {
      if (loan.status === 'pending') return ['approve', 'reject'];
      if (loan.status === 'approved') return ['handover'];
      if (loan.status === 'return_requested') return ['complete'];
    } else if (loan.borrower_id === this.userId) {
      if (['pending', 'approved'].includes(loan.status)) return ['cancel'];
      if (loan.status === 'borrowed') return ['return'];
    }
    return [];
  }

  reports(loan: Loan): { stage: string; description?: string; photo: number; audio: number }[] {
    return [
      {
        stage: 'handover',
        description: loan.handover_description,
        photo: loan.handover_photo,
        audio: loan.handover_audio,
      },
      { stage: 'return', description: loan.return_description, photo: loan.return_photo, audio: loan.return_audio },
    ].filter((report) => report.description || report.photo || report.audio);
  }

  reportStage(loan: Loan): 'handover' | 'return' {
    return loan.status === 'approved' ? 'handover' : 'return';
  }

  async changeLoan(loan: Loan, action: string): Promise<void> {
    const draft = this.audioDrafts[loan.id];
    if (draft && ['complete', 'handover'].includes(action)) {
      await this.uploadEvidence(loan, this.reportStage(loan), 'audio', draft.blob);
    }
    await this.api.request('groups/' + loan.group_id + '/borrowings/' + loan.id + '/' + action, 'POST', {
      description: this.conditions[loan.id],
      condition: this.conditionChoices[loan.id],
      reason: action === 'reject' ? this.conditions[loan.id] : undefined,
      unavailable: this.returnUnavailable[loan.id],
    });
    delete this.conditions[loan.id];
    this.discardAudio(loan.id);
    await this.refresh();
    await this.device.feedback();
    this.notice = 'Borrowing updated.';
    void this.notifications.sync().catch(() => {});
  }

  async reportPhoto(loan: Loan, file?: File): Promise<void> {
    await this.uploadEvidence(loan, this.reportStage(loan), 'photo', file || (await this.device.photo()));
  }

  private async uploadEvidence(loan: Loan, stage: string, kind: string, blob: Blob) {
    await this.api.request('borrowings/' + loan.id + '/reports/' + stage + '/' + kind, 'PUT', blob);
    await this.refresh();
    this.notice = 'Condition evidence saved.';
  }

  async record(loan: Loan): Promise<void> {
    if (this.recordingId === loan.id) {
      this.recorder?.stop();
      return;
    }
    if (this.recordingId) throw new Error('Stop the current recording first.');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
      throw new Error('Microphone recording is unavailable.');

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (!this.visible) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    this.microphone = stream;
    try {
      this.recorder = new MediaRecorder(stream);
    } catch (error) {
      stream.getTracks().forEach((track) => track.stop());
      throw error;
    }
    const chunks: Blob[] = [];
    this.recorder.ondataavailable = (event) => chunks.push(event.data);
    this.recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      this.recordingId = 0;
      clearInterval(this.timer);
      if (this.visible) {
        this.discardAudio(loan.id);
        const blob = new Blob(chunks, { type: this.recorder?.mimeType || 'audio/webm' });
        this.audioDrafts[loan.id] = { blob, url: URL.createObjectURL(blob) };
        this.changes.markForCheck();
      }
    };
    this.elapsed = 0;
    this.timer = setInterval(() => {
      this.elapsed++;
      this.changes.markForCheck();
      if (this.elapsed >= 120 && this.recorder?.state === 'recording') this.recorder.stop();
    }, 1000);
    this.recorder.start();
    this.recordingId = loan.id;
  }

  async readEvidence(loan: Loan, stage: string, kind: string): Promise<void> {
    this.clearEvidence();
    this.evidence = URL.createObjectURL(
      await this.api.request<Blob>('borrowings/' + loan.id + '/reports/' + stage + '/' + kind),
    );
    this.evidenceKind = kind;
  }

  async saveEvidence(): Promise<void> {
    await this.saveMedia(this.evidence, 'borrowdesk-condition');
  }

  async saveMedia(url: string, prefix: string): Promise<void> {
    const blob = await (await fetch(url)).blob();
    const type = blob.type.split(';')[0];
    const extension = (
      {
        'image/webp': 'webp',
        'image/png': 'png',
        'image/jpeg': 'jpg',
        'audio/mp4': 'm4a',
        'audio/ogg': 'ogg',
        'audio/webm': 'webm',
      } as Record<string, string>
    )[type];
    if (!extension) throw new Error('This file type cannot be saved.');
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    this.notice = await this.device.save(prefix + '-' + Date.now() + '.' + extension, data, true, type);
  }

  private clearImage() {
    if (this.image) URL.revokeObjectURL(this.image);
    this.image = '';
  }

  private clearEvidence() {
    if (this.evidence) URL.revokeObjectURL(this.evidence);
    this.evidence = '';
  }

  async shareInvite(): Promise<void> {
    if (this.invite && this.group?.owner_id === this.userId) await this.device.shareInvitation(this.invite);
  }

  get exportableLoans(): Loan[] {
    const id = this.userId;
    if (!id) return [];
    const loans = this.section === 'loans' ? this.visibleLoans : this.loans;
    return loans.filter((loan) => loan.borrower_id === id || loan.owner_id === id);
  }

  async exportCsv(): Promise<void> {
    const loans = this.exportableLoans;
    if (!loans.length) return;
    const quote = (value: unknown) => {
      const text = String(value ?? '');
      return '"' + (/^[\s]*[=+@-]/.test(text) ? "'" + text : text).replaceAll('"', '""') + '"';
    };
    const rows = loans.map((loan) =>
      [loan.id, loan.item_name, loan.borrower_name, loan.status, loan.due_at].map(quote).join(','),
    );
    this.notice = await this.device.save(
      'borrowdesk-borrowings.csv',
      ['ID,Equipment,Borrower,Status,Due UTC', ...rows].join('\r\n'),
    );
  }

  private async refreshFingerprint() {
    const saved = await this.device.savedEnrollment().catch(() => undefined);
    this.fingerprintAvailable = await this.device.biometricsAvailable().catch(() => false);
    this.fingerprintEnabled = !!saved && saved.address === this.api.address && saved.userId === this.userId;
  }

  async refreshProfile(): Promise<void> {
    await this.refreshFingerprint();
    this.api.profile = await this.api.request<Profile>('profile');
    this.displayName = this.api.profile.display_name;
    this.phone = this.api.profile.phone || '';
    this.sharePhone = !!this.api.profile.share_phone;
    this.clearImage();
    if (this.api.profile.profile_photo_path)
      this.image = URL.createObjectURL(await this.api.request<Blob>('profile/photo'));
  }

  async updateProfile(): Promise<void> {
    this.api.profile = await this.api.request<Profile>('profile', 'PATCH', {
      display_name: this.displayName,
      phone: this.phone,
      share_phone: this.sharePhone,
    });
    this.notice = 'Profile updated.';
  }

  async openProfileCamera(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera access is unavailable here. Pick a photo from the gallery.');
    }
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
    if (!this.visible) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    this.profileStream = stream;
    this.profileCameraOpen = true;
    this.changes.detectChanges();
    try {
      const video = this.profileCamera()?.nativeElement;
      if (!video) throw new Error('Could not open the camera preview.');
      video.srcObject = stream;
      void video.play().catch(() => {
        if (this.profileStream !== stream) return;
        this.closeProfileCamera();
        this.error = 'Could not start the camera preview. Try again or pick from gallery.';
        this.changes.markForCheck();
      });
    } catch (error) {
      this.closeProfileCamera();
      throw error;
    }
  }

  closeProfileCamera(): void {
    this.profileStream?.getTracks().forEach((track) => track.stop());
    this.profileStream = undefined;
    this.profileCameraOpen = false;
    this.profileCameraReady = false;
  }

  async captureProfilePhoto(): Promise<void> {
    const video = this.profileCamera()?.nativeElement;
    if (!video?.videoWidth || !video.videoHeight) throw new Error('Wait for the camera preview.');
    const size = Math.min(video.videoWidth, video.videoHeight);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = Math.min(size, 768);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not capture this photo.');
    context.drawImage(
      video,
      (video.videoWidth - size) / 2,
      (video.videoHeight - size) / 2,
      size,
      size,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    const photo = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not capture this photo.'))), 'image/png');
    });
    this.closeProfileCamera();
    await this.stagePhoto(photo);
  }

  async stageProfilePhoto(photo?: Blob): Promise<void> {
    if (photo) await this.stagePhoto(photo);
  }

  async saveProfilePhoto(): Promise<void> {
    if (!this.draftPhoto) return;
    const replacing = !!this.api.profile?.profile_photo_path;
    await this.api.request('profile/photo', 'PUT', this.draftPhoto);
    this.clearImage();
    this.image = this.draftPhotoUrl;
    this.draftPhotoUrl = '';
    this.draftPhoto = undefined;
    this.api.profile = await this.api.request<Profile>('profile');
    this.notice = replacing ? 'Profile picture replaced.' : 'Profile picture saved.';
  }

  async changePassword(): Promise<void> {
    const result = await this.api.request<{ token: string }>('password', 'POST', {
      current_password: this.currentPassword,
      password: this.newPassword,
    });
    this.api.token = result.token;
    await this.device.disableBiometrics();
    await this.refreshFingerprint();
    this.currentPassword = this.newPassword = '';
    this.notice = 'Password changed.';
  }

  async enableBiometrics(): Promise<void> {
    if (this.fingerprintPending) return;
    this.fingerprintError = '';
    this.notice = '';
    if (!this.fingerprintPassword) {
      this.fingerprintError = 'Enter your BorrowDesk password here to enable fingerprint sign-in.';
      return;
    }

    this.fingerprintPending = true;
    try {
      await this.device.enroll(this.fingerprintPassword);
      await this.refreshFingerprint();
      this.fingerprintPassword = '';
      this.notice = 'Fingerprint sign-in enabled.';
    } catch (error) {
      this.fingerprintError = error instanceof Error ? error.message : 'Could not enable fingerprint sign-in.';
    } finally {
      this.fingerprintPending = false;
      this.changes.markForCheck();
    }
  }

  async disableBiometrics(): Promise<void> {
    await this.device.disableBiometrics();
    await this.refreshFingerprint();
    this.notice = 'Fingerprint sign-in disabled.';
  }

  async logout(): Promise<void> {
    await this.api.request('logout', 'POST').catch(() => {});
    this.api.clearSession();
    await this.notifications.reset();
    window.location.replace('/login');
  }
}
