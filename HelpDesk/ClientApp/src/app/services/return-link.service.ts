import { Injectable } from '@angular/core';
import { Location } from '@angular/common';
import { NavigationCancel, NavigationError, Router, UrlTree } from '@angular/router';
import { SessionStore } from './session-store.service';

// The address as something the application may take a person to, or null. Only the screens behind the sign-in count: the path has to be,
// letter by letter, the one of a guarded route, so another site, an encoded path or the page of a customer (/t/<token>) never pass.
export function internalLink(router: Router, url: unknown): UrlTree | null {
  // No backslashes or control characters, written or encoded, in any part.
  if (typeof url !== 'string' || /[\u0000-\u001f\u007f\\]|%[01][0-9a-f]|%7f|%5c/i.test(url)) { return null; }
  const path = url.split(/[?#]/)[0];
  if (!router.config.some(route => route.path && route.canActivate?.length && '/' + route.path === path)) { return null; }
  return router.parseUrl(url);   // "/" when the query cannot be read
}

// Takes the person who signs in to the link they opened. The sign-in reloads the page, so the link lives in memory while the sign-in
// screen is shown and in the storage of the tab only during that reload. It is used once.
@Injectable({ providedIn: 'root' })
export class ReturnLink {
  private readonly key = 'returnTo';
  // owner: the only account that may return there; null when it is a link anybody can have opened.
  private link: { url: string, owner: number | null } | null = null;

  constructor(private store: SessionStore, private router: Router, private location: Location) { }

  /** When the application starts, before the router reads the address. */
  start(): void {
    const stored = this.store.retrieve(this.key);
    this.store.clear(this.key);
    if (this.signedOut) {
      this.link = { url: this.location.path(), owner: null };
    } else {
      const target = internalLink(this.router, stored);
      // The guard of the route still decides. The router skips its first navigation when there is already one.
      if (target) { this.router.navigateByUrl(target, { replaceUrl: true }); }
    }
    // Without a session every navigation is refused and the router puts back the last screen it showed. The sign-in screen stays at "/"
    // instead, so that neither a reload nor the back button leaves there the address of the person who left.
    this.router.events.subscribe(event => {
      if ((event instanceof NavigationCancel || event instanceof NavigationError) && this.signedOut) { this.toStart(); }
    });
  }

  /** The session ended by itself: the same account may return to where it was. */
  expired(user: any, url: string): void { this.link = { url, owner: user.id }; }

  /** The person left: whoever signs in next begins at the start page. */
  forget(): void { this.link = null; }

  /** Somebody signed in, and the page is about to be loaded again. */
  signedIn(user: any): void {
    const link = this.link;
    this.link = null;
    if (link && (link.owner === null || link.owner === user.id)) { this.store.store(this.key, link.url); }
    this.toStart();
  }

  private get signedOut(): boolean { return this.store.retrieve('user') === null; }

  private toStart(): void { this.location.replaceState('/', '', this.location.getState()); }
}
