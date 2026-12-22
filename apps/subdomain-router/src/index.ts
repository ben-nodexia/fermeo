/**
 * Cloudflare Worker : Routeur multi-fermes (*.ferm-eo.cv)
 *
 * Pourquoi ce Worker existe :
 * Firebase Hosting (classique) ne supporte pas les sous-domaines wildcard (*.ferm-eo.cv).
 * - ferm-eo.cv et app.ferm-eo.cv restent sur Firebase Hosting (DNS only dans Cloudflare).
 * - *.ferm-eo.cv est proxifié par Cloudflare vers ce Worker qui :
 *   1) extrait le slug de ferme (ex: kivu.ferm-eo.cv -> "kivu"),
 *   2) vérifie que la ferme existe dans Cloudflare D1,
 *   3) proxy /api/* vers l'API Cloudflare et sert la SPA depuis app.ferm-eo.cv
 *      en injectant le contexte <meta name="fermeo-tenant" content="kivu">.
 */
export interface Env {
  DB: D1Database;
  BASE_DOMAIN: string;
  FIREBASE_APP_ORIGIN: string;
  API_ORIGIN: string;
}

const RESERVED = new Set(['www', 'app', 'api', 'admin', 'mail', 'cdn']);

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const host = url.hostname.toLowerCase();
    const suffix = `.${env.BASE_DOMAIN.toLowerCase()}`;

    if (!host.endsWith(suffix)) {
      return new Response('Domaine non géré.', { status: 404 });
    }

    const slug = host.slice(0, -suffix.length);
    if (!slug || slug.includes('.') || RESERVED.has(slug)) {
      return Response.redirect(`https://${env.BASE_DOMAIN}`, 302);
    }

    const farm = await env.DB.prepare('SELECT id, name, slug FROM farms WHERE slug = ?')
      .bind(slug)
      .first<{ id: string; name: string; slug: string }>();

    if (!farm) {
      return new Response(
        `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Ferme introuvable — Ferméo</title>
         <body style="font-family:sans-serif;background:#F4F2EC;color:#162118;padding:48px;text-align:center;">
         <h1>Espace de ferme introuvable</h1>
         <p>Aucun compte Ferméo n’est associé au sous-domaine <strong>${slug}.${env.BASE_DOMAIN}</strong>.</p>
         <p><a href="https://${env.BASE_DOMAIN}" style="color:#1A6B3C;font-weight:700;">Retourner sur ferm-eo.cv</a></p>
         </body></html>`,
        { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    }

    // Relayer les appels API en conservant l'en-tête tenant
    if (url.pathname.startsWith('/api/')) {
      const apiUrl = new URL(url.pathname + url.search, env.API_ORIGIN);
      const headers = new Headers(request.headers);
      headers.set('X-Fermeo-Tenant', farm.slug);
      return fetch(new Request(apiUrl.toString(), { method: request.method, headers, body: request.body }));
    }

    // Relayer l'interface web depuis Firebase Hosting (app.ferm-eo.cv)
    const upstreamUrl = new URL(url.pathname + url.search, env.FIREBASE_APP_ORIGIN);
    const upstreamRes = await fetch(upstreamUrl.toString(), {
      headers: { Accept: request.headers.get('Accept') || '*/*' },
    });

    const contentType = upstreamRes.headers.get('Content-Type') || '';
    const newHeaders = new Headers(upstreamRes.headers);
    newHeaders.set('X-Fermeo-Tenant', farm.slug);

    if (contentType.includes('text/html')) {
      const html = await upstreamRes.text();
      const metaTag = `<meta name="fermeo-tenant" content="${farm.slug}" /><meta name="fermeo-farm-name" content="${farm.name.replace(/"/g, '&quot;')}" />`;
      return new Response(html.replace('</head>', `${metaTag}</head>`), {
        status: upstreamRes.status,
        headers: newHeaders,
      });
    }

    return new Response(upstreamRes.body, { status: upstreamRes.status, headers: newHeaders });
  },
};
