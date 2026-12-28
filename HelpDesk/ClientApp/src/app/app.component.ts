import { Component, OnInit, inject, signal, ChangeDetectionStrategy } from '@angular/core';
import { ApiService } from './services/api.service';
import { SessionService } from './services/session.service';
import { ReturnLink } from './services/return-link.service';
import { NgIf } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { HeaderComponent } from './components/shared/header/header.component';
import { MenuComponent } from './components/shared/menu/menu.component';
import { ContentComponent } from './components/shared/content/content.component';
import { FooterComponent } from './components/shared/footer/footer.component';
import { LoginComponent } from './components/shared/login/login.component';
import { AssistantComponent } from './assistant/assistant.component';
import { LeaveQuestionComponent } from './components/shared/leave-question.component';
import { HdToastsComponent } from './ui/hd-toasts.component';

@Component({
    selector: 'app-root',
    templateUrl: './app.component.html',
    changeDetection: ChangeDetectionStrategy.Eager,
    styleUrls: ['./app.component.css'],
    imports: [NgIf, RouterOutlet, HeaderComponent, MenuComponent, ContentComponent, FooterComponent, LoginComponent, HdToastsComponent, AssistantComponent, LeaveQuestionComponent]
})
export class AppComponent implements OnInit {
  constructor(public service: ApiService, private session: SessionService){ }

  // The tracking page of an order (/t/<token>) is open to the customer: no sign in, no menu.
  publicPage = location.pathname.startsWith('/t/');
  private returnLink = inject(ReturnLink);
  // Whether the company of the person has the assistant. Asked on every load and never kept: the sign-in loads the page again, so a
  // change shows on reload or on signing in. While it is not known (asking, or the request failed) there is no chat.
  assistantOn = signal(false);

  ngOnInit(){
    if (!this.publicPage) {
      this.returnLink.start();
      this.session.start();
      if (this.service.getUser()) {
        this.service.get('Business/Assistant').subscribe(
          (res: any) => this.assistantOn.set(res?.asistenteHabilitado === true),
          () => { /* without an answer there is no chat until the next load */ });
      }
    }
    // Any image that fails to load (corrupt data, missing file) shows the default photo instead of a broken icon.
    document.addEventListener('error', (event: any) => {
      const img = event.target;
      if (img && img.tagName === 'IMG' && !img.dataset.fallback) {
        img.dataset.fallback = '1';
        img.src = this.service.baseUrl + 'assets/dist/img/photo_default.png';
      }
    }, true);
  }
  
  title = this.service.aplicationName;
  

}
