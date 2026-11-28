import type { Routes } from '@angular/router';

import { authGuard } from './auth.guard';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./account/account.page').then((m) => m.AccountPage) },
  { path: 'register', loadComponent: () => import('./account/account.page').then((m) => m.AccountPage) },
  { path: 'home', canActivate: [authGuard], loadComponent: () => import('./home/home.page').then((m) => m.HomePage) },
  {
    path: 'workspace/:section',
    canActivate: [authGuard],
    loadComponent: () => import('./workspace/workspace.page').then((m) => m.WorkspacePage),
  },
  { path: '', redirectTo: 'home', pathMatch: 'full' },
  { path: '**', redirectTo: 'home' },
];
