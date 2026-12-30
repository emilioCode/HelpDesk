import { Component, ChangeDetectionStrategy, HostListener } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../../services/api.service';
import { DialogService } from '../../../ui/dialog.service';
import { HdIconComponent } from '../../../ui/hd-icon.component';
import { ShellState } from '../../../ui/shell-state.service';
import { ThemeService } from '../../../ui/theme.service';

@Component({
  selector: 'app-header',
  changeDetection: ChangeDetectionStrategy.Eager,
  templateUrl: './header.component.html',
  styleUrls: ['./header.component.css'],
  imports: [RouterLink, HdIconComponent]
})
export class HeaderComponent {
  menuOpen = false;

  constructor(public service: ApiService, public shell: ShellState, public theme: ThemeService, private dialogs: DialogService) { }

  get initials(): string {
    const name: string = this.service.getUser().nombre || '';
    return name.split(/\s+/).filter(x => x).slice(0, 2).map(x => x[0].toUpperCase()).join('');
  }

  get role(): string {
    const role: string = this.service.getUser().acceso || '';
    // The value of the role has no accent; the name people read does.
    if (role === 'TECNICO') { return 'Técnico'; }
    return role.charAt(0).toUpperCase() + role.slice(1).toLowerCase();
  }

  @HostListener('document:click')
  closeMenu() { this.menuOpen = false; }

  @HostListener('document:keydown.escape')
  closeOnEscape() { this.menuOpen = false; }

  toggleMenu(event: Event) {
    event.stopPropagation();
    this.menuOpen = !this.menuOpen;
  }

  signOut() {
    this.menuOpen = false;
    this.dialogs.confirm({
      title: '¿Cerrar Sesión?',
      message: 'No se guardarán cambios que no han sido guardados previamente.',
      action: 'Cerrar sesión'
    }).then(yes => {
      if (yes) {
        this.service.closeSession();
        this.service.notify('Sesión cerrada', '', 'success');
      }
    });
  }
}
