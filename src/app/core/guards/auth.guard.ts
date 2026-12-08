import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);

  // Wait briefly if initial auth state is still resolving
  let tries = 0;
  while (!auth.authReady() && tries < 40) {
    await new Promise((res) => setTimeout(res, 50));
    tries++;
  }

  if (auth.isAuthenticated()) {
    return true;
  }
  return router.createUrlTree(['/login']);
};
