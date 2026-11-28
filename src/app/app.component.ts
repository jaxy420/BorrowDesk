import { AsyncPipe } from '@angular/common';
import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { IonApp, IonIcon, IonRouterOutlet } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { homeOutline, peopleOutline, cubeOutline, listOutline, personCircleOutline } from 'ionicons/icons';
import { filter, map, startWith } from 'rxjs';

import { ApiService } from './api.service';
import { NotificationsService } from './notifications.service';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrls: ['app.component.scss'],
  imports: [AsyncPipe, IonApp, IonIcon, IonRouterOutlet, RouterLink, RouterLinkActive],
})
export class AppComponent {
  private readonly router = inject(Router);
  readonly notifications = inject(NotificationsService);
  readonly showNavigation = this.router.events.pipe(
    filter((event) => event instanceof NavigationEnd),
    map((event) => /^\/(home|workspace)(\/|\?|$)/.test(event.urlAfterRedirects)),
    startWith(false),
  );
  readonly links = [
    { url: '/home', label: 'Home', icon: 'home-outline' },
    { url: '/workspace/groups', label: 'Groups', icon: 'people-outline' },
    { url: '/workspace/my-items', label: 'My Items', icon: 'cube-outline' },
    { url: '/workspace/loans', label: 'Activity', icon: 'list-outline' },
    { url: '/workspace/profile', label: 'Profile', icon: 'person-circle-outline' },
  ];

  constructor() {
    const api = inject(ApiService);
    const destroy = inject(DestroyRef);
    const refresh = () => {
      if (api.token && document.visibilityState !== 'hidden') void this.notifications.sync().catch(() => {});
    };
    const poll = setInterval(refresh, 45000);
    destroy.onDestroy(() => clearInterval(poll));
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => {
        if (api.token) refresh();
        else void this.notifications.reset();
      });
    if (Capacitor.isNativePlatform()) {
      const tap = LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
        if (notification.extra?.accountId === api.profile?.id && api.token && notification.extra?.borrowingId) {
          void this.router.navigate(['/workspace/loan'], { queryParams: { id: notification.extra.borrowingId } });
        }
      });
      destroy.onDestroy(() => {
        void tap.then((handle) => handle.remove()).catch(() => {});
      });
      const listener = App.addListener('resume', () => {
        void api.checkSession().then(refresh);
      });
      destroy.onDestroy(() => {
        void listener.then((handle) => handle.remove());
      });
    } else {
      const onVisible = () => {
        if (document.visibilityState === 'visible') void api.checkSession().then(refresh);
      };
      document.addEventListener('visibilitychange', onVisible);
      destroy.onDestroy(() => document.removeEventListener('visibilitychange', onVisible));
    }
    addIcons({ homeOutline, peopleOutline, cubeOutline, listOutline, personCircleOutline });
  }
}
