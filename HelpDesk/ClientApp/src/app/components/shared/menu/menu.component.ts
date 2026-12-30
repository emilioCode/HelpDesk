import { Component, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { ApiService } from '../../../services/api.service';
import { HdIconComponent } from '../../../ui/hd-icon.component';
import { ShellState } from '../../../ui/shell-state.service';
import { NavGroup, navGroups } from './nav-items';

@Component({
  selector: 'app-menu',
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './menu.component.html',
  styleUrls: ['./menu.component.css'],
  imports: [RouterLink, RouterLinkActive, HdIconComponent]
})
export class MenuComponent {
  groups: NavGroup[];

  constructor(public service: ApiService, public shell: ShellState) {
    this.groups = navGroups(this.service.getLevel(this.service.getUser().acceso));
  }
}
