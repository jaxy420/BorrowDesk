import { inject } from '@angular/core';
import type { CanActivateFn } from '@angular/router';
import { Router } from '@angular/router';

import { ApiService } from './api.service';

export const authGuard: CanActivateFn = () => {
  return !!inject(ApiService).profile || inject(Router).createUrlTree(['/login']);
};
