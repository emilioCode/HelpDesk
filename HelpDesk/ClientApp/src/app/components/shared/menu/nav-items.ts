export interface NavItem { label: string; route: string; icon: string; see: boolean; }
export interface NavGroup { title: string; items: NavItem[]; }

// What each role sees in the menu: the level of the role against the level each entry asks for.
export function navGroups(level: number): NavGroup[] {
  const groups: NavGroup[] = [
    { title: 'Trabajo', items: [
      { label: 'Inicio', route: '/', icon: 'layout-dashboard', see: true },
      { label: 'Órdenes de servicio', route: '/ticket', icon: 'ticket', see: level > 1 },
      { label: 'Buzón', route: '/inbox', icon: 'inbox', see: level > 0 },
      { label: 'Sin asignar', route: '/waiting', icon: 'hourglass', see: level > 1 },
      { label: 'Completadas', route: '/finished', icon: 'circle-check', see: level > 1 },
      { label: 'Calendario', route: '/calendar', icon: 'calendar', see: true }
    ] },
    { title: 'Gestión', items: [
      { label: 'Clientes', route: '/costumer', icon: 'users', see: level > 0 },
      { label: 'Informes', route: '/report', icon: 'chart-column', see: level > 2 }
    ] },
    { title: 'Configuración', items: [
      { label: 'Empresa', route: '/business', icon: 'building-2', see: level > 2 },
      { label: 'Usuarios', route: '/user', icon: 'users', see: level > 2 },
      { label: 'Mi perfil', route: '/profile', icon: 'user', see: true }
    ] }
  ];
  return groups.map(g => ({ title: g.title, items: g.items.filter(i => i.see) })).filter(g => g.items.length > 0);
}
