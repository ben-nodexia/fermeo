import type { Env } from './types';

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Gabarit HTML élégant et texturé Ferméo (palette forêt #122213 / crème #F3EDE4 / lime #56E048)
 */
export function buildBrandedEmailHtml(opts: {
  eyebrow: string;
  title: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}): string {
  const ctaBlock = opts.ctaLabel && opts.ctaUrl
    ? `<div style="margin:28px 0 8px;">
         <a href="${escapeHtml(opts.ctaUrl)}" style="display:inline-block;background:#56E048;color:#122213;font-weight:700;font-size:15px;text-decoration:none;padding:13px 26px;border-radius:999px;">
           ${escapeHtml(opts.ctaLabel)}
         </a>
       </div>`
    : '';

  return `<!doctype html>
<html lang="fr">
  <body style="margin:0;padding:24px 12px;background:#F3EDE4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#122213;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;margin:0 auto;background:#FFFFFF;border-radius:20px;overflow:hidden;border:1px solid #DFD7C9;">
      <tr>
        <td style="background:#122213;padding:28px 32px;color:#F3EDE4;">
          <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#56E048;font-weight:700;margin-bottom:8px;">
            ${escapeHtml(opts.eyebrow)}
          </div>
          <div style="font-size:24px;font-weight:700;line-height:1.2;letter-spacing:-0.02em;">
            Ferméo · ${escapeHtml(opts.title)}
          </div>
        </td>
      </tr>
      <tr>
        <td style="padding:30px 32px;font-size:15px;line-height:1.65;color:#223324;">
          ${opts.bodyHtml}
          ${ctaBlock}
        </td>
      </tr>
      <tr>
        <td style="background:#FAF7F1;padding:20px 32px;border-top:1px solid #EBE3D6;font-size:12.5px;color:#5A6B5C;">
          ${escapeHtml(opts.footerNote || 'Ferméo — Logiciel de gestion agricole par Nodexia (nodexia.cv) · ferm-eo.cv')}
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export async function sendResendEmail(
  env: Env,
  params: { to: string | string[]; subject: string; html: string; replyTo?: string }
): Promise<{ sent: boolean; reason?: string }> {
  if (!env.RESEND_API_KEY) {
    return { sent: false, reason: 'RESEND_API_KEY non configurée' };
  }
  const from = env.RESEND_FROM || 'Ferméo <contact@ferm-eo.cv>';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: Array.isArray(params.to) ? params.to : [params.to],
        subject: params.subject,
        html: params.html,
        ...(params.replyTo ? { reply_to: params.replyTo } : {}),
      }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      return { sent: false, reason: `Resend HTTP ${res.status}: ${txt.slice(0, 140)}` };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, reason: err instanceof Error ? err.message : 'Erreur réseau Resend' };
  }
}

export function getSuperAdminEmails(env: Env): string[] {
  return (env.SUPER_ADMIN_EMAILS || 'benedictmirindi243@gmail.com')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isSuperAdminEmail(env: Env, email: string): boolean {
  return getSuperAdminEmails(env).includes(email.trim().toLowerCase());
}
