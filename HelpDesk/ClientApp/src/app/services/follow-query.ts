import { ActivatedRoute, NavigationSkipped, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { distinctUntilChanged, filter, map } from 'rxjs/operators';

// Tells a screen what the address asks of it (?name=value), now and each time it changes while the screen stays open.
// A screen that is not asked for anything gets nulls.
export function followQuery(route: ActivatedRoute, router: Router, names: string[], apply: (values: (string | null)[]) => void): Subscription {
  const subscription = route.queryParamMap.pipe(
    map(params => names.map(name => params.get(name))),
    distinctUntilChanged((a, b) => a.every((value, i) => value === b[i]))
  ).subscribe(apply);
  // The same link followed again changes nothing in the address (the person may have typed something else since), so it is applied again.
  subscription.add(router.events.pipe(filter(event => event instanceof NavigationSkipped)).subscribe(() => {
    const values = names.map(name => route.snapshot.queryParamMap.get(name));
    if (values.some(value => value !== null)) { apply(values); }
  }));
  return subscription;
}
