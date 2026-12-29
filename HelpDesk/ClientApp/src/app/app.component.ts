import { Component, OnInit, inject, ChangeDetectionStrategy } from '@angular/core';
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
import { AssistantAccess } from './assistant/assistant-access.service';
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
  // Whether the company of the person has the assistant: asked on every load, never kept, and asked again when it changes.
  assistant = inject(AssistantAccess);

  ngOnInit(){
    if (!this.publicPage) {
      this.returnLink.start();
      this.session.start();
      this.assistant.ask();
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
