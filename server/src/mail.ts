import nodemailer, { type Transporter } from 'nodemailer';
import type { Config } from './config.js';
import { Outbox } from './db/models.js';
import { DEMO_DOMAIN } from './seed.js';

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** A plain, accessible email: the message, the code in large type if there is one, and a footer. */
function html(subject: string, body: string, code: string | null): string {
  const paragraphs = body
    .split('\n\n')
    .map((p) => `<p style="margin:0 0 14px;line-height:1.5">${escape(p).replace(/\n/g, '<br>')}</p>`)
    .join('');
  const codeBlock = code
    ? `<p style="font-size:30px;font-weight:700;letter-spacing:8px;margin:8px 0 18px;font-family:monospace">${escape(code)}</p>`
    : '';
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f7f9;font-family:Arial,sans-serif;color:#101828">
<div style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #e4e7ec;border-radius:12px;padding:24px">
<p style="font-weight:800;font-size:18px;margin:0 0 16px;color:#0f8a65">CommuteX</p>
<h1 style="font-size:20px;margin:0 0 14px">${escape(subject)}</h1>${codeBlock}${paragraphs}
<p style="margin:18px 0 0;font-size:12px;color:#667085">You get this email because of your CommuteX account. CommuteX never asks for your password by email.</p>
</div></body></html>`;
}

/**
 * Sends account email. "console" prints messages to the log and keeps a development inbox the website can show (it is
 * refused in production); "smtp" sends real email through any SMTP provider (SMTP_URL).
 */
export class Mailer {
  private readonly transport: Transporter | null;

  constructor(private readonly config: Config) {
    this.transport = config.mailDriver === 'smtp' ? nodemailer.createTransport(config.smtpUrl) : null;
  }

  async send(to: string, subject: string, body: string, code: string | null = null): Promise<void> {
    if (this.transport) {
      await this.transport.sendMail({
        from: this.config.mailFrom,
        to,
        subject,
        text: body,
        html: html(subject, body, code),
      });
    } else if (this.config.env !== 'test') {
      console.log(`[mail] to=${to} subject="${subject}"${code ? ` code=${code}` : ''}`);
    }
    const readable = this.config.env !== 'production' || (this.config.demoSite && to.endsWith(`@${DEMO_DOMAIN}`));
    if (readable && this.config.mailDriver === 'console') await Outbox.create({ to, subject, code });
  }
}
