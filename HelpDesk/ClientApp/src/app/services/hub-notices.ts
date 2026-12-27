import { HubConnection } from '@microsoft/signalr';

// The notices a screen sends so the others read again ("refresh"), and the closing of its connection. A screen that saves and leaves at
// once ("Guardar y seguir") must not close the connection while its notice is on the way, or the others may never get it.

// How long a screen that has gone waits for the server to answer before closing anyway.
export const NOTICE_WAIT_MS = 5000;

const onTheWay = new WeakMap<HubConnection, Set<Promise<unknown>>>();

export function sendNotice(hub: HubConnection, ...notice: unknown[]): void {
  const pending = onTheWay.get(hub) ?? new Set<Promise<unknown>>();
  onTheWay.set(hub, pending);
  const sent: Promise<unknown> = hub.invoke('refresh', ...notice)
    .catch(err => console.error(String(err)))
    .then(() => pending.delete(sent));
  pending.add(sent);
}

/** Closes the connection of a screen that goes away. Nobody waits for it: the person is already on the next screen. */
export function closeHub(hub: HubConnection): void {
  const close = () => { hub.stop().catch(() => {}); };
  const pending = onTheWay.get(hub);
  if (!pending?.size) { close(); return; }
  // The screen is gone: what arrives from now on is not for it.
  hub.off('refresh');
  let timer: ReturnType<typeof setTimeout>;
  const tooLong = new Promise(resolve => timer = setTimeout(resolve, NOTICE_WAIT_MS));
  Promise.race([Promise.all(pending), tooLong]).then(() => { clearTimeout(timer); close(); });
}
