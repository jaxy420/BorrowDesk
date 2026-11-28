import { ChangeDetectorRef, Component, inject, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { IonContent, IonInput, IonButton, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cubeOutline, fingerPrintOutline } from 'ionicons/icons';

import { ApiService } from '../api.service';
import { DeviceService } from '../device.service';

@Component({
  selector: 'app-account',
  templateUrl: './account.page.html',
  styleUrls: ['./account.page.scss'],
  imports: [FormsModule, RouterLink, IonContent, IonInput, IonButton, IonIcon],
})
export class AccountPage implements OnInit {
  readonly api = inject(ApiService);
  readonly device = inject(DeviceService);
  readonly route = inject(ActivatedRoute);
  readonly registration = this.route.snapshot.routeConfig?.path === 'register';
  private readonly changes = inject(ChangeDetectorRef);
  private readonly router = inject(Router);
  email = '';
  name = '';
  password = '';
  address = this.api.address;
  showServer = false;
  error = '';
  serverMessage = '';
  discovering = false;
  savedAddress = '';
  savedEmail = '';
  fingerprintAccount = '';
  fingerprintAccounts: string[] = [];
  biometricReady = false;
  busy = false;

  constructor() {
    addIcons({ cubeOutline, 'fingerprint-outline': fingerPrintOutline });
  }

  ngOnInit(): void {
    void this.loadFingerprint();
    if (this.device.native) void this.findServer();
  }

  ionViewWillEnter(): void {
    void this.loadFingerprint();
  }

  get fingerprintEnabled(): boolean {
    return (
      this.biometricReady &&
      (!!this.fingerprintAccounts.length ||
        (!!this.savedAddress && this.address.trim().replace(/\/$/, '') === this.savedAddress))
    );
  }

  async loadFingerprint(): Promise<void> {
    const entries = await this.device.savedEnrollments().catch(() => []);
    const matching = entries.filter((entry) =>
      entry.serverId && this.api.serverId ? entry.serverId === this.api.serverId : entry.address === this.address,
    );
    this.fingerprintAccounts = [
      ...new Set(matching.map((entry) => entry.email).filter((email): email is string => !!email)),
    ];
    if (!this.fingerprintAccounts.includes(this.fingerprintAccount))
      this.fingerprintAccount = this.fingerprintAccounts[0] || '';
    const saved = matching.find((entry) => entry.email === this.fingerprintAccount) || entries[0];
    this.savedAddress = saved?.address || '';
    this.savedEmail = saved?.email || '';
    this.biometricReady = await this.device.biometricsAvailable().catch(() => false);
    this.changes.markForCheck();
  }

  async findServer(): Promise<void> {
    if (this.discovering || this.busy) return;
    this.discovering = true;
    this.serverMessage = '';
    const previousAddress = this.address;
    try {
      let address = previousAddress;
      let serverId = address ? await this.device.verifyServer(address).catch(() => '') : '';
      if (!serverId) {
        address = await this.device.findServer();
        serverId = await this.device.verifyServer(address);
      }
      if (this.api.serverId && this.api.serverId !== serverId) throw new Error('The verified server identity changed.');
      if (this.address === previousAddress) this.api.serverId = serverId;
      if (this.address === previousAddress) this.address = address;
      this.serverMessage = 'Connected to BorrowDesk.';
      await this.loadFingerprint();
    } catch (error) {
      this.serverMessage = error instanceof Error ? error.message : 'Enter the laptop address manually.';
    } finally {
      this.discovering = false;
      this.changes.markForCheck();
    }
  }

  async submit(): Promise<void> {
    await this.run(async () => {
      const credentials = { email: this.email, password: this.password, display_name: this.name };
      if (this.registration) await this.api.request('register', 'POST', credentials);
      const { token } = await this.api.request<{ token: string }>('login', 'POST', credentials);
      await this.api.signIn(token);
    });
  }

  async fingerprint(): Promise<void> {
    await this.run(async () => {
      try {
        await this.device.unlock(this.fingerprintAccount || undefined);
      } finally {
        await this.loadFingerprint();
      }
    });
  }

  private async run(action: () => Promise<void>) {
    this.error = '';
    this.busy = true;
    try {
      if (this.device.native && !this.address.trim()) {
        this.showServer = true;
        throw new Error('Connect to BorrowDesk in Advanced Connection Settings first.');
      }
      this.api.setAddress(this.address.trim(), !this.device.native);
      if (this.device.native) {
        const serverId = await this.device.verifyServer(this.api.address);
        if (this.api.serverId && this.api.serverId !== serverId)
          throw new Error('Server identity changed. Verify the connection again.');
        this.api.serverId = serverId;
        this.api.rememberAddress();
      }
      await action();
      this.password = '';
      await this.router.navigateByUrl('/home', { replaceUrl: true });
    } catch (error) {
      this.error = error instanceof Error ? error.message : 'Sign-in failed.';
    } finally {
      this.busy = false;
      this.changes.markForCheck();
    }
  }
}
