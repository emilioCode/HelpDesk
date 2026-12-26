import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, Router, UrlTree } from '@angular/router';
import { ApiService } from './api.service';

// Keeps a user out of the screens their role does not allow. The route says the minimum level in data.minLevel.
// The server enforces the same rules on the API; this only avoids showing an empty screen.
@Injectable()
export class AuthGuard {
  constructor(private service: ApiService, private router: Router) { }

  canActivate(route: ActivatedRouteSnapshot): boolean | UrlTree {
    const user = this.service.getUser();
    if (!user) {
      return false;   // the login screen is shown instead of the application
    }

    const minLevel = route.data && route.data.minLevel ? route.data.minLevel : 0;
    const role = this.service.levels.filter(x => x.name === user.acceso)[0];
    const level = role ? role.value : 0;

    if (level < minLevel) {
      // A link to one order (?orden=) goes to the list the role does have; that screen opens it, or says it was not found.
      if (route.data.orderFallback && route.queryParamMap.has('orden')) {
        const fallback = this.router.parseUrl(route.data.orderFallback);
        fallback.queryParams = route.queryParams;
        return fallback;
      }
      this.service.swal(this.service.messages.titleAccessDenied, this.service.messages.noPermissionToAccess, 'warning');
      // Sending the user home is the answer of the guard (a navigation started inside a guard is cancelled by the router).
      return this.router.parseUrl('/');
    }
    return true;
  }
}
