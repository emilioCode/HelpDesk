import { digits, fold } from '../services/text';

// What the person asked for, understood with fixed rules: no language model and no outside service.
// Only text goes in and only a description comes out; who may open what is decided by the route guard (see AssistantChat).
export type Intent =
  | { kind: 'help' }
  | { kind: 'say', text: string }
  | { kind: 'unknown' }
  // The first of the links that the role can open.
  | { kind: 'go', links: string[], done: string }
  | { kind: 'order', number: string }
  // A telephone or an RNC (digits), or part of a name (text).
  | { kind: 'customer', digits: string }
  | { kind: 'customer', text: string };

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const TYPES = { taller: '/waiting2', domicilio: '/waiting3' };
const STATES = {
  abiertas: { q: 'Abierto', done: 'Abrí las órdenes abiertas.' },
  'en proceso': { q: 'en Proceso', done: 'Abrí las órdenes en proceso.' }
};

const link = (path: string, params: Record<string, string>) =>
  path + '?' + Object.entries(params).map(([name, value]) => name + '=' + encodeURIComponent(value)).join('&');

export function understand(question: string, today = new Date()): Intent {
  const said = question.trim().replace(/\s+/g, ' ');
  const q = fold(said);
  const type = (q.match(/\b(taller|domicilio)\b/) || [])[1] as keyof typeof TYPES | undefined;

  if (/^(ayuda|\?)$/.test(q)) { return { kind: 'help' }; }

  if (/^(mis (pendientes|ordenes)|(mi )?buzon)$/.test(q)) { return { kind: 'go', links: ['/inbox'], done: 'Abrí su buzón.' }; }

  if (/^sin asignar( (de |a )?(taller|domicilio))?$/.test(q)) {
    return { kind: 'go', links: [type ? TYPES[type] : '/waiting'], done: 'Abrí las órdenes sin asignar' + (type ? ' de ' + type : '') + '.' };
  }

  if (/^(por aprobar|completadas)$/.test(q)) {
    return { kind: 'go', links: ['/finished'], done: 'Abrí las completadas que esperan aprobación.' };
  }

  const state = STATES[q.replace(/^ordenes /, '') as keyof typeof STATES];
  if (state) { return { kind: 'go', links: [link('/ticket', { q: state.q }), link('/inbox', { q: state.q })], done: state.done }; }

  if (/^informes?\b/.test(q)) { return report(q, type, today); }

  if (/^usuarios?\b/.test(q)) {
    const who = said.replace(/^\S+\s*/, '');
    return who ? { kind: 'go', links: [link('/user', { q: who })], done: 'Abrí Usuarios buscando «' + who + '».' }
      : { kind: 'go', links: ['/user'], done: 'Abrí Usuarios.' };
  }

  const order = q.match(/^(?:orden(?: no\.?)?|#|no\.?)? ?#?(\d{1,6})$/);
  if (order) { return { kind: 'order', number: String(Number(order[1])) }; }

  const wanted = said.replace(/^(cliente|rnc|tel(e|é)fono)\s+/i, '');
  if (/^[\d\s\-()+.]+$/.test(wanted) && digits(wanted).length >= 7) { return { kind: 'customer', digits: digits(wanted) }; }
  // Something to search by: a sign or two letters would match half of the list.
  return /[a-z0-9]{2}/.test(fold(wanted)) && wanted.length >= 3 ? { kind: 'customer', text: wanted } : { kind: 'unknown' };
}

// "informe de diciembre": the last December there has been (or the one that is going on), unless a year is given.
function report(q: string, type: string | undefined, today: Date): Intent {
  const month = MONTHS.findIndex(name => new RegExp('\\b' + name + '\\b').test(q));
  if (month < 0) { return { kind: 'say', text: 'Dígame el mes: «informe de diciembre», y si quiere «taller» o «domicilio».' }; }
  const given = q.match(/\b20\d\d\b/);
  const year = given ? Number(given[0]) : today.getFullYear() - (month > today.getMonth() ? 1 : 0);
  const day = (n: number) => `${year}-${String(month + 1).padStart(2, '0')}-${String(n).padStart(2, '0')}`;
  const dates = { desde: day(1), hasta: day(new Date(year, month + 1, 0).getDate()) };
  return {
    kind: 'go',
    links: [link('/report', type ? { tipo: type, ...dates } : dates)],
    done: `Abrí el informe de ${MONTHS[month]} de ${year}${type ? ', ' + type : ''}.`
  };
}

export const monthName = (date: Date) => MONTHS[date.getMonth()];
