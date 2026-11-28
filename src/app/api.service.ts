import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';

export interface Profile {
  id: number;
  display_name: string;
  email: string;
  profile_photo_path?: string;
  phone?: string | null;
  share_phone?: boolean;
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly router = inject(Router);
  address = localStorage.getItem('borrowdesk-api') || '';
  token = '';
  serverId = '';
  profile?: Profile;
  pendingGroupInvite?: { groupId: number; code: string };

  setAddress(value: string, remember = true): void {
    if (value) {
      const url = new URL(value);
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.pathname !== '/' ||
        url.search ||
        url.hash
      ) {
        throw new Error('Enter a server address such as http://192.168.1.20:3000.');
      }
      if (Capacitor.isNativePlatform() && url.protocol !== 'https:' && url.hostname !== '127.0.0.1') {
        throw new Error('Use the trusted HTTPS server address, or the USB connection for a local demo.');
      }
      value = url.origin;
    }
    if (value !== this.address) {
      this.clearSession();
      this.serverId = '';
    }
    this.address = value;
    if (remember) this.rememberAddress();
  }

  rememberAddress(): void {
    localStorage.setItem('borrowdesk-api', this.address);
  }

  async request<T = unknown>(path: string, method = 'GET', body?: unknown, token = this.token): Promise<T> {
    if (!this.address && Capacitor.isNativePlatform()) throw new Error('Enter the API address for your laptop.');
    if (
      Capacitor.isNativePlatform() &&
      this.address.startsWith('http:') &&
      new URL(this.address).hostname !== '127.0.0.1'
    ) {
      throw new Error('Confirm the HTTPS server in Advanced Connection Settings before signing in.');
    }
    const headers = new Headers();
    if (token) headers.set('Authorization', 'Bearer ' + token);
    if (body && !(body instanceof Blob)) headers.set('Content-Type', 'application/json');
    if (body instanceof Blob) headers.set('Content-Type', body.type);
    const response = await fetch(this.address + '/api/' + path, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
      headers,
      body: body instanceof Blob ? body : body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 401 && token && token === this.token && this.profile) {
      this.clearSession();
      void this.router.navigateByUrl('/login?expired=1', { replaceUrl: true });
      throw new Error('Your session ended. Sign in again.');
    }
    if (!response.ok) {
      const failure = await response.json().catch(() => ({}));
      if (response.status === 404 && !failure.error) {
        throw new Error('API server not found. On this laptop, open http://127.0.0.1:3000 or set it under API server.');
      }
      throw new Error(failure.error || 'Request failed (' + response.status + ').');
    }
    if (response.status === 204) return undefined as T;
    if (response.headers.get('content-type')?.includes('application/json')) return response.json();
    return (await response.blob()) as T;
  }

  async signIn(token: string): Promise<void> {
    this.token = token;
    try {
      this.profile = await this.request<Profile>('profile');
    } catch (error) {
      this.clearSession();
      throw error;
    }
  }

  async checkSession(): Promise<void> {
    if (!this.token || !this.profile) return;
    // The request handles rejected sessions. Keep the session on temporary network errors.
    await this.request('profile').catch(() => {});
  }

  clearSession(): void {
    this.pendingGroupInvite = undefined;
    this.token = '';
    this.profile = undefined;
  }
}
