import { Injectable, NgZone } from '@angular/core';
import * as signalR from '@microsoft/signalr';
import { AssistantAccess } from '../assistant/assistant-access.service';
import { DialogService } from '../ui/dialog.service';
import { ApiService } from './api.service';

// How long to wait before each new try of the notice connection. After the last one it goes on trying once a minute, for as long as the
// session lasts: a few requests while the server is away, and it comes back by itself.
const RECONNECT_MS = [0, 2000, 10000, 30000];
const RECONNECT_EVERY_MS = 60000;
const waitBefore = (retry: number) => RECONNECT_MS[retry] ?? RECONNECT_EVERY_MS;

// Keeps the session alive while the user works, and warns them before it ends if they stop.
//  - When less than half of the token's life is left and the user has been active recently, it asks for a new token.
//  - When the user is idle and the token is about to expire, it asks whether to continue.
//  - When the token has expired the session is ended (the interceptor does the same if the API answers 401).
@Injectable()
export class SessionService {
  private lastActivity = Date.now();
  private warned = false;
  private refreshing = false;
  private notices: signalR.HubConnection;
  private noticesRetry: ReturnType<typeof setTimeout>;

  constructor(private service: ApiService, private zone: NgZone, private dialogs: DialogService, private assistant: AssistantAccess) { }

  start(): void {
    // Outside Angular's zone, so moving the mouse does not trigger change detection.
    this.zone.runOutsideAngular(() => {
      ['click', 'keydown', 'mousemove', 'touchstart', 'scroll'].forEach(name =>
        document.addEventListener(name, () => { this.lastActivity = Date.now(); }, true));
      document.addEventListener('visibilitychange', () => { if (!document.hidden) { this.check(); } });
      setInterval(() => this.check(), 15000);
      // Cheap, so the notice connection closes right after signing out instead of up to 15 seconds later.
      setInterval(() => this.syncNotices(), 2000);
    });
    this.syncNotices();
  }

  // One connection for the whole session, whatever screen is open, to receive the notices that the user was disabled
  // (idOther 0) or that their role or company changed (idOther 2), and that the assistant of their company was switched on or off.
  // It exists only while someone is signed in.
  private syncNotices(): void {
    const signedIn = !!this.service.getToken();
    if (signedIn && !this.notices) {
      const hub = new signalR.HubConnectionBuilder()
        .withUrl(this.service.baseUrl + 'hub', { accessTokenFactory: () => this.service.getToken() })
        .withAutomaticReconnect({ nextRetryDelayInMilliseconds: context => waitBefore(context.previousRetryCount) })
        .build();
      this.notices = hub;
      // The notice carries nothing: the server is asked, as on loading.
      hub.on('assistantChanged', () => this.zone.run(() => this.assistant.ask()));
      // What was said while there was no connection is lost, so it is asked again.
      hub.onreconnected(() => this.zone.run(() => this.assistant.ask()));
      // Closed by the server, not by a sign-out: the automatic reconnection does not cover it.
      hub.onclose(() => this.connectLater(hub, 1));
      hub.on('refresh', (component, idEmpresa, idUsuario, idOther) => {
        const user = this.service.getUser();
        if (component === 'session' && user && idEmpresa == user.idEmpresa && idUsuario == user.id) {
          // Screens that handle the disabled notice themselves act first; this covers the ones that do not.
          if (idOther == 0) {
            setTimeout(() => this.zone.run(() => this.endSession(this.service.messages.userDisabled)), 1000);
          } else if (idOther == 2) {
            this.zone.run(() => this.endSession(this.service.messages.accessChanged));
          }
        }
      });
      this.connect(hub, 0);
    } else if (!signedIn && this.notices) {
      const hub = this.notices;
      this.notices = null;
      clearTimeout(this.noticesRetry);
      hub.stop().catch(() => {});
    }
  }

  // The automatic reconnection starts after a first connection, so a failed start is tried again here.
  private connect(hub: signalR.HubConnection, tries: number): void {
    hub.start().then(
      // Also the first time: the setting may have changed between its first answer and this connection.
      () => { if (this.notices === hub) { this.zone.run(() => this.assistant.ask()); } },
      err => {
        console.error(err.toString());
        this.connectLater(hub, tries + 1);
      });
  }

  private connectLater(hub: signalR.HubConnection, tries: number): void {
    if (this.notices !== hub) { return; }
    clearTimeout(this.noticesRetry);
    this.noticesRetry = setTimeout(() => { if (this.notices === hub) { this.connect(hub, tries); } }, waitBefore(tries));
  }

  private endSession(message: string): void {
    if (!this.service.getUser()) {
      return;
    }
    this.service.closeSession();
    this.service.sessionEnded(message);
  }

  check(): void {
    this.syncNotices();
    const user = this.service.getUser();
    const expiry = this.service.getTokenExpiry();
    if (!user || !user.token || !expiry) {
      this.warned = false;
      return;
    }

    const remaining = expiry.getTime() - Date.now();
    if (remaining <= 0) {
      this.zone.run(() => this.service.expireSession());
      return;
    }

    const lifetime = user.tokenLifetimeMs || 3600000;
    const activeWindow = Math.min(10 * 60 * 1000, lifetime / 2);
    const idleFor = Date.now() - this.lastActivity;

    if (remaining < lifetime / 2 && idleFor < activeWindow) {
      this.refresh();
    } else if (remaining < Math.max(lifetime / 10, 20000) && !this.warned) {
      this.warned = true;
      this.zone.run(() => this.warn());
    }
  }

  private warn(): void {
    this.dialogs.alert({
      title: this.service.messages.titleSessionExpiring,
      message: this.service.messages.sessionExpiring,
      button: this.service.messages.continueSession,
      tone: 'warn',
      passing: true   // it goes when the session ends
    }).then(accepted => {
      if (accepted) {
        this.refresh();
      }
    });
  }

  refresh(): void {
    if (this.refreshing) {
      return;
    }
    this.refreshing = true;
    this.zone.run(() => {
      this.service.post('Login/Refresh', {}).subscribe(res => {
        this.service.setToken(res.token, res.expiresAt);
        this.warned = false;
        this.refreshing = false;
      }, () => {
        // A 401 means the session is over, and the interceptor has already ended it.
        this.refreshing = false;
      });
    });
  }
}
