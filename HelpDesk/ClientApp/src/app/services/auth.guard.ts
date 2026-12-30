import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, Router, UrlTree } from '@angular/router';
import { ApiService } from './api.service';

// Keeps a user out of the screens their role does not allow. The route says the minimum level in data.minLevel.
// The server enforces the same rules on the API; this only avoids showing an empty screen.
@Injectable({ providedIn: 'root' })
export class AuthGuard {
  constructor(private service: ApiService, private router: Router) { }

  canActivate(route: ActivatedRouteSnapshot): boolean | UrlTree {
    if (!this.service.getUser()) {
      return false;   // the login screen is shown instead of the application
    }

    if (!this.allows(route.data)) {
      // A link to one order (?orden=) goes to the list the role does have; that screen opens it, or says it was not found.
      if (route.data.orderFallback && route.queryParamMap.has('orden')) {
        const fallback = this.router.parseUrl(route.data.orderFallback);
        fallback.queryParams = route.queryParams;
        return fallback;
      }
      this.service.notify(this.service.messages.titleAccessDenied, this.service.messages.noPermissionToAccess, 'warning');
      // Sending the user home is the answer of the guard (a navigation started inside a guard is cancelled by the router).
      return this.router.parseUrl('/');
    }
    return true;
  }

  // Whether the person can open the screen at that path ('/report'), by the same rule and without going there.
  canOpen(path: string): boolean {
    const route = this.router.config.find(r => '/' + r.path === path);
    return !!route && !!this.service.getUser() && this.allows(route.data);
  }

  private allows(data: any): boolean {
    const minLevel = data && data.minLevel ? data.minLevel : 0;
    const role = this.service.levels.filter(x => x.name === this.service.getUser().acceso)[0];
    return (role ? role.value : 0) >= minLevel;
  }
}
