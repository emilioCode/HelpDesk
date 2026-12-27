import { test as base } from '@playwright/test';
import { Api } from './api.ts';

// Both people signed in to the API, to prepare the orders of each test.
export const test = base.extend<{ admin: Api; technician: Api }>({
  admin: async ({ request }, use) => use(await Api.signIn(request, 'admin')),
  technician: async ({ request }, use) => use(await Api.signIn(request, 'technician'))
});
export { expect } from '@playwright/test';
