import { inject, Injectable } from '@angular/core';
import { BiometricAuth, AndroidBiometryStrength } from '@aparajita/capacitor-biometric-auth';
import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Share } from '@capacitor/share';

import { ApiService } from './api.service';

const discovery = registerPlugin<{ find(): Promise<{ address: string }> }>('BorrowDeskDiscovery');

const contact = registerPlugin<{
  open(options: { number: string; mode: 'tel' | 'sms'; message: string }): Promise<void>;
}>('BorrowDeskContact');

interface Enrollment {
  token: string;
  address: string;
  serverId?: string;
  userId: number;
  email?: string;
  expiresAt?: number;
}

const biometricKey = 'borrowdesk-biometric-session';

@Injectable({ providedIn: 'root' })
export class DeviceService {
  private readonly api = inject(ApiService);
  readonly native = Capacitor.isNativePlatform();

  async savedEnrollments(): Promise<Enrollment[]> {
    if (!this.native) return [];
    const saved = await SecureStorage.get(biometricKey);
    if (typeof saved !== 'string') return [];
    try {
      const parsed = JSON.parse(saved) as Enrollment | Enrollment[];
      return (Array.isArray(parsed) ? parsed : [parsed]).filter(
        (entry) => entry.token && entry.address && entry.userId && (!entry.expiresAt || entry.expiresAt > Date.now()),
      );
    } catch {
      return [];
    }
  }

  async savedEnrollment(email?: string): Promise<Enrollment | undefined> {
    const entries = await this.savedEnrollments();
    return entries.find((entry) => {
      if (email && entry.email !== email.trim().toLowerCase()) return false;
      if (this.api.profile && entry.userId !== this.api.profile.id) return false;
      return entry.serverId && this.api.serverId
        ? entry.serverId === this.api.serverId
        : entry.address === this.api.address;
    });
  }

  private async removeEnrollment(target: Enrollment) {
    const entries = await this.savedEnrollments();
    await SecureStorage.set(biometricKey, JSON.stringify(entries.filter((entry) => entry.token !== target.token)));
  }

  async verifyServer(address: string): Promise<string> {
    const response = await fetch(address + '/api/health', {
      signal: AbortSignal.timeout(5000),
      redirect: 'error',
    }).catch(() => {
      throw new Error(
        'Cannot reach BorrowDesk. Check that the laptop server is running and the HTTPS address is correct.',
      );
    });
    const health = await response.json();
    if (!response.ok || health.service !== 'BorrowDesk' || health.database !== 'connected' || !health.server_id) {
      throw new Error('Could not verify the BorrowDesk server. Check your connection.');
    }
    return health.server_id;
  }

  async biometricsAvailable(): Promise<boolean> {
    if (!this.native) return false;
    const status = await BiometricAuth.checkBiometry();
    return Capacitor.getPlatform() === 'android' ? status.strongBiometryIsAvailable : status.isAvailable;
  }

  async findServer(): Promise<string> {
    const { address } = await discovery.find();
    if (!address.startsWith('https:')) {
      throw new Error('A local BorrowDesk service was discovered. Use its verified HTTPS address or connect by USB.');
    }
    if (address !== this.api.address && address !== (await this.savedEnrollment())?.address) {
      throw new Error('Server found. Confirm its HTTPS address from the laptop in Advanced Connection Settings.');
    }
    const response = await fetch(address + '/api/health', { signal: AbortSignal.timeout(3500) }).catch(() => undefined);
    const health = await response?.json().catch(() => undefined);
    if (!response?.ok || health?.service !== 'BorrowDesk' || health.database !== 'connected') {
      throw new Error('BorrowDesk was found, but its API could not be reached. Check the laptop firewall and MySQL.');
    }
    return address;
  }

  private async authenticateDevice() {
    if (!(await this.biometricsAvailable())) {
      throw new Error(
        'Android has no strong biometric ready. Check your phone�s fingerprint settings or use your password.',
      );
    }
    try {
      await BiometricAuth.authenticate({
        reason: 'Unlock BorrowDesk',
        allowDeviceCredential: false,
        androidBiometryStrength: AndroidBiometryStrength.strong,
      });
    } catch {
      throw new Error('Android did not verify your fingerprint. Try again or sign in with your password.');
    }
  }

  async enroll(password: string): Promise<void> {
    const profile = this.api.profile;
    if (!profile || !password) throw new Error('Enter your current BorrowDesk password.');
    const serverId = await this.verifyServer(this.api.address);
    if (this.api.serverId && this.api.serverId !== serverId) throw new Error('Server identity changed. Sign in again.');
    this.api.serverId = serverId;
    await this.authenticateDevice();
    const previous = await this.savedEnrollment(profile.email);
    const entries = await this.savedEnrollments();
    const { token } = await this.api.request<{ token: string }>('biometric-session', 'POST', { password });
    try {
      const enrollment = {
        token,
        address: this.api.address,
        serverId,
        userId: profile.id,
        email: profile.email,
        expiresAt: Date.now() + 30 * 86400000,
      };
      await SecureStorage.set(
        biometricKey,
        JSON.stringify([...entries.filter((entry) => entry.token !== previous?.token), enrollment]),
      );
    } catch (error) {
      await this.api.request('logout', 'POST', undefined, token).catch(() => {});
      throw error;
    }
    if (previous) await this.api.request('logout', 'POST', undefined, previous.token).catch(() => {});
  }

  async disableBiometrics(): Promise<void> {
    if (!this.native) return;
    const saved = await this.savedEnrollment();
    if (!saved) return;
    const serverId = await this.verifyServer(this.api.address);
    if (saved.serverId && saved.serverId !== serverId) throw new Error('Server identity changed. Sign in again.');
    const response = await fetch(this.api.address + '/api/logout', {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + saved.token },
    });
    if (!response.ok && response.status !== 401) throw new Error('Could not revoke fingerprint sign-in. Try again.');
    await this.removeEnrollment(saved);
  }

  async unlock(email?: string): Promise<void> {
    const saved = await this.savedEnrollment(email);
    if (!saved) throw new Error('Choose an enrolled account, or sign in with your password.');
    const address = this.api.address;
    const serverId = await this.verifyServer(address);
    if (saved.serverId ? saved.serverId !== serverId : saved.address !== address) {
      throw new Error('Fingerprint login belongs to a different BorrowDesk server.');
    }
    await this.authenticateDevice();
    const response = await fetch(address + '/api/biometric-unlock', {
      method: 'POST',
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + saved.token },
    });
    if (response.status === 401) {
      await this.removeEnrollment(saved);
      throw new Error('Fingerprint enrollment expired or was revoked. Sign in with your password to enable it again.');
    }
    if (!response.ok)
      throw new Error('Could not verify the enrollment with BorrowDesk. Try again or use your password.');
    const { token } = (await response.json()) as { token: string };
    await this.api.signIn(token);
    if (this.api.profile?.id !== saved.userId) {
      await this.api.request('logout', 'POST').catch(() => {});
      this.api.clearSession();
      throw new Error('Account verification failed. Use your password.');
    }
    if (saved.serverId !== serverId || saved.address !== address) {
      const entries = await this.savedEnrollments();
      await SecureStorage.set(
        biometricKey,
        JSON.stringify(entries.map((entry) => (entry.token === saved.token ? { ...entry, serverId, address } : entry))),
      ).catch(() => {});
    }
  }

  async photo(): Promise<Blob> {
    const result = await Camera.getPhoto({
      quality: 75,
      source: CameraSource.Camera,
      resultType: CameraResultType.Uri,
    });
    if (!result.webPath) throw new Error('No photo selected.');
    return (await fetch(result.webPath)).blob();
  }

  async openContact(number: string, mode: 'tel' | 'sms', message: string): Promise<void> {
    if (this.native) await contact.open({ number, mode, message });
    else
      window.location.href =
        mode === 'tel' ? 'tel:' + number : 'sms:' + number + '?body=' + encodeURIComponent(message);
  }

  async shareInvitation(code: string): Promise<void> {
    await Share.share({ title: 'BorrowDesk group invitation', text: 'Join my BorrowDesk group using code ' + code });
  }

  async feedback(): Promise<void> {
    if (localStorage.getItem('borrowdesk-vibration') === 'off') return;
    if (this.native) await Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
  }

  async save(name: string, data: string, binary = false, mimeType = 'image/png'): Promise<string> {
    if (this.native) {
      const result = await Filesystem.writeFile({
        path: name,
        data,
        directory: Directory.Documents,
        encoding: binary ? undefined : Encoding.UTF8,
      });
      return result.uri;
    }
    const url = binary
      ? 'data:' + mimeType + ';base64,' + data
      : URL.createObjectURL(new Blob([data], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    if (!binary) setTimeout(() => URL.revokeObjectURL(url), 1000);
    return 'Downloads';
  }
}
