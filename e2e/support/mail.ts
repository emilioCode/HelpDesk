import { APIRequestContext, expect } from '@playwright/test';
import { readSettings } from './settings.mjs';

const mailUrl = readSettings().E2E_MAIL_URL;

// Reads the mail catcher (Mailpit) until the message is there. Nothing leaves this computer.
export async function waitForMail(request: APIRequestContext, to: string, subject: string): Promise<{ HTML: string }> {
  let id = '';
  await expect.poll(async () => {
    const response = await request.get(`${mailUrl}/api/v1/search`, { params: { query: `to:"${to}" subject:"${subject}"` } });
    const { messages } = await response.json();
    id = messages.find((m: any) => m.Subject === subject)?.ID ?? '';
    return id;
  }, { message: `e-mail "${subject}" to ${to}` }).not.toBe('');
  return (await request.get(`${mailUrl}/api/v1/message/${id}`)).json();
}
