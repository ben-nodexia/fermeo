import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { z } from 'zod';
import { hashSecret, signSessionJwt, verifyFirebaseIdToken, verifySecret, verifySessionJwt } from './auth';
import { runDailyBackup } from './backup';
import { buildBrandedEmailHtml, getSuperAdminEmails, isSuperAdminEmail, sendResendEmail } from './mailer';
import { serveFarmPhoto, uploadFarmPhoto } from './media';
import { handleSyncPull, handleSyncPush } from './sync';
import { getLatestReleaseManifest, serveUpdateArtifact } from './updates';
import type { Env, SessionClaims } from './types';

type AppVariables = { session: SessionClaims };
const app = new Hono<{ Bindings: Env; Variables: AppVariables }>();

function slugifyFarm(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 28);
  return base.length >= 3 ? base : `ferme-${crypto.randomUUID().slice(0, 6)}`;
}

app.use('*', async (c, next) => {
  const allowed = (c.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim());
  const middleware = cors({
    origin: (origin) => {
      if (!origin) return '*';
      if (allowed.includes(origin)) return origin;
      if (origin.endsWith(`.${c.env.APP_BASE_DOMAIN}`)) return origin;
      return '';
    },
    allowHeaders: ['Authorization', 'Content-Type', 'X-Fermeo-Tenant'],
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  });
  return middleware(c, next);
});

app.get('/api/health', (c) =>
  c.json({
    ok: true,
    service: 'fermeo-api',
    resendConfigured: Boolean(c.env.RESEND_API_KEY),
    timestamp: new Date().toISOString(),
  })
);

// Mises à jour à distance (Windows & Android APK)
app.get('/api/updates/latest', async (c) => {
  const platform = (c.req.query('platform') || 'android').toLowerCase();
  const manifest = await getLatestReleaseManifest(c.env, platform);
  if (!manifest) {
    return c.json({ available: false, platform, message: 'Aucune mise à jour publiée pour le moment.' });
  }
  return c.json({ available: true, platform, ...manifest });
});

app.get('/updates/:platform/:filename', async (c) => {
  return serveUpdateArtifact(c.env, c.req.param('platform'), c.req.param('filename'));
});

app.get('/api/media/:farmId/:filename', async (c) => {
  return serveFarmPhoto(c.env, c.req.param('farmId'), c.req.param('filename'));
});

// Formulaire de contact public (site vitrine /contact) -> D1 + E-mail Resend
app.post('/api/contact', async (c) => {
  const body = z
    .object({
      name: z.string().min(2).max(100),
      email: z.string().email(),
      subject: z.string().min(2).max(140),
      message: z.string().min(5).max(3000),
    })
    .parse(await c.req.json());

  const id = `msg_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO support_messages (id, sender_name, sender_email, subject, message, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'nouveau', ?)`
  )
    .bind(id, body.name.trim(), body.email.trim().toLowerCase(), body.subject.trim(), body.message.trim(), now)
    .run();

  const admins = getSuperAdminEmails(c.env);
  await Promise.allSettled([
    sendResendEmail(c.env, {
      to: admins,
      replyTo: body.email.trim(),
      subject: `[Ferméo Contact] ${body.subject.trim()}`,
      html: buildBrandedEmailHtml({
        eyebrow: 'Nouveau message depuis ferm-eo.cv',
        title: body.subject.trim(),
        bodyHtml: `<p><strong>Expéditeur :</strong> ${body.name} (${body.email})</p><p style="white-space:pre-line;background:#FAF7F1;padding:16px;border-radius:12px;border:1px solid #EBE3D6;">${body.message}</p>`,
        ctaLabel: 'Ouvrir la console Nodexia',
        ctaUrl: 'https://app.ferm-eo.cv',
      }),
    }),
    sendResendEmail(c.env, {
      to: body.email.trim(),
      subject: `Nous avons bien reçu votre message — Ferméo`,
      html: buildBrandedEmailHtml({
        eyebrow: 'Assistance Ferméo',
        title: 'Message bien reçu',
        bodyHtml: `<p>Bonjour ${body.name},</p><p>Merci de nous avoir écrit au sujet de <strong>« ${body.subject.trim()} »</strong>. L’équipe Nodexia vous répondra très rapidement à cette adresse.</p>`,
        ctaLabel: 'Accéder à Ferméo',
        ctaUrl: 'https://ferm-eo.cv',
      }),
    }),
  ]);

  return c.json({ ok: true, id }, 201);
});

app.get('/api/tenants/:slug', async (c) => {
  const slug = c.req.param('slug').toLowerCase().replace(/[^a-z0-9-]/g, '');
  const farm = await c.env.DB.prepare('SELECT id, slug, name, currency_code, currency_symbol FROM farms WHERE slug = ?')
    .bind(slug)
    .first();
  if (!farm) return c.json({ exists: false }, 404);
  return c.json({ exists: true, farm });
});

// Inscription e-mail + mot de passe (création ferme OU jonction via code d'invitation)
const RegisterSchema = z.object({
  farmName: z.string().min(2).max(80).optional(),
  farmSlug: z.string().min(3).max(40).regex(/^[a-z0-9-]+$/).optional(),
  inviteCode: z.string().min(4).max(32).optional(),
  email: z.string().email(),
  password: z.string().min(6).max(128),
  displayName: z.string().min(2).max(80),
  currencyCode: z.string().min(2).max(5).default('USD'),
  currencySymbol: z.string().min(1).max(4).default('$'),
});

app.post('/api/auth/register', async (c) => {
  const body = RegisterSchema.parse(await c.req.json());
  const now = new Date().toISOString();
  const cleanEmail = body.email.trim().toLowerCase();
  const passwordHash = await hashSecret(body.password);
  const userId = crypto.randomUUID();

  let farmId = '';
  let farmSlug = '';
  let farmName = '';
  let role: 'admin' | 'employe' | 'lecteur' = 'admin';
  let needsOnboarding = false;

  if (body.inviteCode) {
    const inv = await c.env.DB.prepare(
      `SELECT i.id, i.farm_id, i.role, f.slug, f.name
       FROM farm_invitations i JOIN farms f ON f.id = i.farm_id
       WHERE UPPER(i.invite_code) = ? AND i.status = 'pending' LIMIT 1`
    )
      .bind(body.inviteCode.trim().toUpperCase())
      .first<{ id: string; farm_id: string; role: 'admin' | 'employe' | 'lecteur'; slug: string; name: string }>();
    if (!inv) return c.json({ error: 'Code d’invitation invalide ou déjà utilisé.' }, 400);

    farmId = inv.farm_id;
    farmSlug = inv.slug;
    farmName = inv.name;
    role = inv.role;

    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO users (id, farm_id, email, password_hash, display_name, role, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
      ).bind(userId, farmId, cleanEmail, passwordHash, body.displayName.trim(), role, now),
      c.env.DB.prepare(`UPDATE farm_invitations SET status = 'accepted' WHERE id = ?`).bind(inv.id),
    ]);
  } else {
    farmId = crypto.randomUUID();
    farmName = (body.farmName || `Ferme de ${body.displayName}`).trim();
    const desiredSlug = body.farmSlug || slugifyFarm(farmName);
    const existsSlug = await c.env.DB.prepare('SELECT id FROM farms WHERE slug = ?').bind(desiredSlug).first();
    farmSlug = existsSlug ? `${desiredSlug}-${farmId.slice(0, 4)}` : desiredSlug;

    await c.env.DB.batch([
      c.env.DB.prepare(
        `INSERT INTO farms (id, slug, name, owner_user_id, currency_code, currency_symbol, enabled_modules_json, onboarding_completed, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, '[]', 1, ?, ?)`
      ).bind(farmId, farmSlug, farmName, userId, body.currencyCode, body.currencySymbol, now, now),
      c.env.DB.prepare(
        `INSERT INTO users (id, farm_id, email, password_hash, display_name, role, active, created_at)
         VALUES (?, ?, ?, ?, ?, 'admin', 1, ?)`
      ).bind(userId, farmId, cleanEmail, passwordHash, body.displayName.trim(), now),
    ]);
  }

  // Envoi d'un e-mail de bienvenue Resend (non bloquant)
  void sendResendEmail(c.env, {
    to: cleanEmail,
    subject: `Bienvenue sur Ferméo — ${farmName}`,
    html: buildBrandedEmailHtml({
      eyebrow: 'Votre espace ferme est prêt',
      title: `Bienvenue, ${body.displayName.trim()}`,
      bodyHtml: `<p>Votre espace <strong>${farmName}</strong> est désormais actif sur Ferméo.</p><p>Vous pouvez saisir vos ventes, stocks, soins vétérinaires et photos même sans Internet, et inviter votre équipe depuis l’onglet <strong>Équipe & rôles</strong>.</p>`,
      ctaLabel: 'Ouvrir mon espace',
      ctaUrl: 'https://app.ferm-eo.cv',
    }),
  });

  const claims: SessionClaims = {
    sub: userId,
    farmId,
    farmSlug,
    farmName,
    email: cleanEmail,
    displayName: body.displayName.trim(),
    role,
    isSuperAdmin: isSuperAdminEmail(c.env, cleanEmail),
    needsOnboarding,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 14,
  };
  const token = await signSessionJwt(claims, c.env.JWT_SECRET);
  return c.json({ token, session: claims }, 201);
});

// Connexion E-mail + Mot de passe
app.post('/api/auth/login', async (c) => {
  const { email, password } = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(await c.req.json());
  const row = await c.env.DB.prepare(
    `SELECT u.id, u.farm_id, u.email, u.password_hash, u.display_name, u.role, u.active, f.slug, f.name AS farm_name, f.onboarding_completed
     FROM users u JOIN farms f ON f.id = u.farm_id
     WHERE u.email = ? LIMIT 1`
  )
    .bind(email.trim().toLowerCase())
    .first<{
      id: string; farm_id: string; email: string; password_hash: string; display_name: string;
      role: 'admin' | 'employe' | 'lecteur'; active: number; slug: string; farm_name: string; onboarding_completed: number;
    }>();

  if (!row || !row.active || !row.password_hash) {
    return c.json({ error: 'Adresse e-mail ou mot de passe incorrect.' }, 401);
  }
  const ok = await verifySecret(password, row.password_hash);
  if (!ok) return c.json({ error: 'Adresse e-mail ou mot de passe incorrect.' }, 401);

  const claims: SessionClaims = {
    sub: row.id,
    farmId: row.farm_id,
    farmSlug: row.slug,
    farmName: row.farm_name,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    isSuperAdmin: isSuperAdminEmail(c.env, row.email),
    needsOnboarding: row.onboarding_completed === 0,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 14,
  };
  const token = await signSessionJwt(claims, c.env.JWT_SECRET);
  return c.json({ token, session: claims });
});

// Connexion Google (Firebase Auth) -> détecte invitation en attente OU déclenche l'écran d'onboarding Ferme
app.post('/api/auth/firebase', async (c) => {
  const { idToken } = z.object({ idToken: z.string().min(20) }).parse(await c.req.json());
  const fb = await verifyFirebaseIdToken(idToken, c.env);
  if (!fb) return c.json({ error: 'Jeton Google invalide ou expiré.' }, 401);

  const cleanEmail = fb.email.toLowerCase();
  let row = await c.env.DB.prepare(
    `SELECT u.id, u.farm_id, u.email, u.display_name, u.role, f.slug, f.name AS farm_name, f.onboarding_completed
     FROM users u JOIN farms f ON f.id = u.farm_id
     WHERE u.firebase_uid = ? OR u.email = ? LIMIT 1`
  )
    .bind(fb.uid, cleanEmail)
    .first<{
      id: string; farm_id: string; email: string; display_name: string;
      role: 'admin' | 'employe' | 'lecteur'; slug: string; farm_name: string; onboarding_completed: number;
    }>();

  let needsOnboarding = false;

  if (!row) {
    const now = new Date().toISOString();
    const newUserId = crypto.randomUUID();

    // 1) Vérifier si cet e-mail a déjà une invitation d'équipe en attente
    const pendingInv = await c.env.DB.prepare(
      `SELECT i.id, i.farm_id, i.role, f.slug, f.name AS farm_name
       FROM farm_invitations i JOIN farms f ON f.id = i.farm_id
       WHERE LOWER(i.email) = ? AND i.status = 'pending' LIMIT 1`
    )
      .bind(cleanEmail)
      .first<{ id: string; farm_id: string; role: 'admin' | 'employe' | 'lecteur'; slug: string; farm_name: string }>();

    if (pendingInv) {
      await c.env.DB.batch([
        c.env.DB.prepare(
          `INSERT INTO users (id, farm_id, firebase_uid, email, display_name, role, active, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
        ).bind(newUserId, pendingInv.farm_id, fb.uid, cleanEmail, fb.name, pendingInv.role, now),
        c.env.DB.prepare(`UPDATE farm_invitations SET status = 'accepted' WHERE id = ?`).bind(pendingInv.id),
      ]);
      row = {
        id: newUserId,
        farm_id: pendingInv.farm_id,
        email: cleanEmail,
        display_name: fb.name,
        role: pendingInv.role,
        slug: pendingInv.slug,
        farm_name: pendingInv.farm_name,
        onboarding_completed: 1,
      };
    } else {
      // 2) Nouveau compte Google : crée une ferme provisoire et affiche l'écran "Nom de votre ferme / Rejoindre une ferme"
      const newFarmId = crypto.randomUUID();
      const slug = `ferme-${newFarmId.slice(0, 6)}`;
      const name = `Ferme de ${fb.name}`;
      await c.env.DB.batch([
        c.env.DB.prepare(
          `INSERT INTO farms (id, slug, name, owner_user_id, currency_code, currency_symbol, enabled_modules_json, onboarding_completed, created_at, updated_at)
           VALUES (?, ?, ?, ?, 'USD', '$', '[]', 0, ?, ?)`
        ).bind(newFarmId, slug, name, newUserId, now, now),
        c.env.DB.prepare(
          `INSERT INTO users (id, farm_id, firebase_uid, email, display_name, role, active, created_at)
           VALUES (?, ?, ?, ?, ?, 'admin', 1, ?)`
        ).bind(newUserId, newFarmId, fb.uid, cleanEmail, fb.name, now),
      ]);
      row = {
        id: newUserId,
        farm_id: newFarmId,
        email: cleanEmail,
        display_name: fb.name,
        role: 'admin',
        slug,
        farm_name: name,
        onboarding_completed: 0,
      };
      needsOnboarding = true;
    }
  } else {
    needsOnboarding = row.onboarding_completed === 0;
  }

  const claims: SessionClaims = {
    sub: row.id,
    farmId: row.farm_id,
    farmSlug: row.slug,
    farmName: row.farm_name,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    isSuperAdmin: isSuperAdminEmail(c.env, row.email),
    needsOnboarding,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 14,
  };
  const token = await signSessionJwt(claims, c.env.JWT_SECRET);
  return c.json({ token, session: claims });
});

// Middleware d'authentification strict (routes utilisateur connecté)
app.use('/api/protected/*', async (c, next) => {
  const auth = c.req.header('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const session = await verifySessionJwt(token, c.env.JWT_SECRET);
  if (!session) return c.json({ error: 'Authentification requise.' }, 401);
  c.set('session', session);
  await next();
});

// Finaliser la configuration de la ferme après connexion Google (Nom + Devise)
app.post('/api/protected/farm/onboarding', async (c) => {
  const session = c.get('session');
  const body = z
    .object({
      farmName: z.string().min(2).max(80),
      currencyCode: z.string().min(2).max(5).default('USD'),
      currencySymbol: z.string().min(1).max(4).default('$'),
    })
    .parse(await c.req.json());

  const desiredSlug = slugifyFarm(body.farmName);
  const conflict = await c.env.DB.prepare('SELECT id FROM farms WHERE slug = ? AND id != ?')
    .bind(desiredSlug, session.farmId)
    .first();
  const finalSlug = conflict ? `${desiredSlug}-${session.farmId.slice(0, 4)}` : desiredSlug;

  await c.env.DB.prepare(
    `UPDATE farms SET name = ?, slug = ?, currency_code = ?, currency_symbol = ?, onboarding_completed = 1, updated_at = ?
     WHERE id = ?`
  )
    .bind(body.farmName.trim(), finalSlug, body.currencyCode, body.currencySymbol, new Date().toISOString(), session.farmId)
    .run();

  void sendResendEmail(c.env, {
    to: session.email,
    subject: `Votre ferme « ${body.farmName.trim()} » est prête sur Ferméo`,
    html: buildBrandedEmailHtml({
      eyebrow: 'Espace ferme configuré',
      title: body.farmName.trim(),
      bodyHtml: `<p>Bonjour ${session.displayName},</p><p>Votre exploitation <strong>${body.farmName.trim()}</strong> est prête. Vous pouvez maintenant ajouter vos produits, votre cheptel et inviter votre équipe.</p>`,
      ctaLabel: 'Ouvrir mon tableau de bord',
      ctaUrl: 'https://app.ferm-eo.cv',
    }),
  });

  const nextClaims: SessionClaims = {
    ...session,
    farmName: body.farmName.trim(),
    farmSlug: finalSlug,
    needsOnboarding: false,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 14,
  };
  const token = await signSessionJwt(nextClaims, c.env.JWT_SECRET);
  return c.json({ ok: true, token, session: nextClaims });
});

// Rejoindre une ferme existante grâce au code d'invitation (FRM-XXXX)
app.post('/api/protected/farm/join', async (c) => {
  const session = c.get('session');
  const { inviteCode } = z.object({ inviteCode: z.string().min(4).max(32) }).parse(await c.req.json());

  const inv = await c.env.DB.prepare(
    `SELECT i.id, i.farm_id, i.role, f.slug, f.name AS farm_name
     FROM farm_invitations i JOIN farms f ON f.id = i.farm_id
     WHERE UPPER(i.invite_code) = ? AND i.status = 'pending' LIMIT 1`
  )
    .bind(inviteCode.trim().toUpperCase())
    .first<{ id: string; farm_id: string; role: 'admin' | 'employe' | 'lecteur'; slug: string; farm_name: string }>();

  if (!inv) return c.json({ error: 'Code d’invitation introuvable ou déjà utilisé.' }, 404);

  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET farm_id = ?, role = ? WHERE id = ?').bind(inv.farm_id, inv.role, session.sub),
    c.env.DB.prepare(`UPDATE farm_invitations SET status = 'accepted' WHERE id = ?`).bind(inv.id),
  ]);

  const nextClaims: SessionClaims = {
    ...session,
    farmId: inv.farm_id,
    farmSlug: inv.slug,
    farmName: inv.farm_name,
    role: inv.role,
    needsOnboarding: false,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 14,
  };
  const token = await signSessionJwt(nextClaims, c.env.JWT_SECRET);
  return c.json({ ok: true, token, session: nextClaims });
});

// Équipe & rôles de la ferme
app.get('/api/protected/farm/members', async (c) => {
  const session = c.get('session');
  const members = await c.env.DB.prepare(
    `SELECT id, email, display_name, role, active, created_at FROM users WHERE farm_id = ? ORDER BY created_at ASC`
  )
    .bind(session.farmId)
    .all();
  const invitations = await c.env.DB.prepare(
    `SELECT id, email, role, invite_code, status, created_at FROM farm_invitations WHERE farm_id = ? ORDER BY created_at DESC LIMIT 30`
  )
    .bind(session.farmId)
    .all();
  return c.json({ members: members.results || [], invitations: invitations.results || [] });
});

app.post('/api/protected/farm/invite', async (c) => {
  const session = c.get('session');
  if (session.role !== 'admin') return c.json({ error: 'Seul l’administrateur peut inviter des membres.' }, 403);
  const body = z
    .object({
      email: z.string().email(),
      role: z.enum(['admin', 'employe', 'lecteur']).default('employe'),
    })
    .parse(await c.req.json());

  const id = `inv_${crypto.randomUUID().slice(0, 10)}`;
  const code = `FRM-${Math.random().toString(36).slice(2, 6).toUpperCase()}${Math.floor(10 + Math.random() * 89)}`;
  const now = new Date().toISOString();
  const cleanEmail = body.email.trim().toLowerCase();

  await c.env.DB.prepare(
    `INSERT INTO farm_invitations (id, farm_id, email, role, invite_code, invited_by, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)`
  )
    .bind(id, session.farmId, cleanEmail, body.role, code, session.displayName, now)
    .run();

  const mailRes = await sendResendEmail(c.env, {
    to: cleanEmail,
    subject: `${session.displayName} vous invite à rejoindre ${session.farmName} sur Ferméo`,
    html: buildBrandedEmailHtml({
      eyebrow: 'Invitation d’équipe',
      title: `Rejoignez ${session.farmName}`,
      bodyHtml: `<p>${session.displayName} vous a invité(e) sur Ferméo avec le rôle <strong>${body.role}</strong>.</p>
                 <p>Connectez-vous avec cette adresse e-mail (ou utilisez le code ci-dessous) :</p>
                 <div style="font-size:24px;font-weight:800;letter-spacing:0.1em;background:#FAF7F1;border:1px solid #DFD7C9;border-radius:12px;padding:14px 20px;text-align:center;color:#122213;">${code}</div>`,
      ctaLabel: 'Rejoindre la ferme',
      ctaUrl: 'https://app.ferm-eo.cv',
    }),
  });

  return c.json({ ok: true, id, inviteCode: code, emailSent: mailRes.sent }, 201);
});

app.put('/api/protected/farm/members/:userId/role', async (c) => {
  const session = c.get('session');
  if (session.role !== 'admin') return c.json({ error: 'Réservé à l’administrateur.' }, 403);
  const { role } = z.object({ role: z.enum(['admin', 'employe', 'lecteur']) }).parse(await c.req.json());
  const targetId = c.req.param('userId');
  await c.env.DB.prepare('UPDATE users SET role = ? WHERE id = ? AND farm_id = ?')
    .bind(role, targetId, session.farmId)
    .run();
  return c.json({ ok: true });
});

// Messagerie Support depuis l'application -> visible dans la Console Nodexia + e-mail Resend
app.get('/api/protected/support', async (c) => {
  const session = c.get('session');
  const rows = await c.env.DB.prepare(
    `SELECT id, subject, message, status, admin_reply, replied_at, created_at
     FROM support_messages WHERE farm_id = ? OR LOWER(sender_email) = ?
     ORDER BY created_at DESC LIMIT 30`
  )
    .bind(session.farmId, session.email.toLowerCase())
    .all();
  return c.json({ messages: rows.results || [] });
});

app.post('/api/protected/support', async (c) => {
  const session = c.get('session');
  const body = z
    .object({
      subject: z.string().min(2).max(140),
      message: z.string().min(4).max(3000),
    })
    .parse(await c.req.json());

  const id = `msg_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO support_messages (id, farm_id, farm_name, sender_name, sender_email, subject, message, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'nouveau', ?)`
  )
    .bind(id, session.farmId, session.farmName, session.displayName, session.email, body.subject.trim(), body.message.trim(), now)
    .run();

  void sendResendEmail(c.env, {
    to: getSuperAdminEmails(c.env),
    replyTo: session.email,
    subject: `[Support Ferméo] ${session.farmName} — ${body.subject.trim()}`,
    html: buildBrandedEmailHtml({
      eyebrow: `Ticket client · ${session.farmName}`,
      title: body.subject.trim(),
      bodyHtml: `<p><strong>Utilisateur :</strong> ${session.displayName} (${session.email})</p><p style="white-space:pre-line;background:#FAF7F1;padding:16px;border-radius:12px;border:1px solid #EBE3D6;">${body.message}</p>`,
      ctaLabel: 'Répondre dans Console Nodexia',
      ctaUrl: 'https://app.ferm-eo.cv',
    }),
  });

  return c.json({ ok: true, id }, 201);
});

app.post('/api/protected/media/upload', async (c) => {
  const session = c.get('session');
  try {
    const contentType = c.req.header('content-type') || 'image/jpeg';
    const buf = await c.req.arrayBuffer();
    const res = await uploadFarmPhoto(c.env, session.farmId, contentType, buf);
    return c.json({ ok: true, ...res });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Erreur upload image.' }, 400);
  }
});

app.post('/api/protected/sync/push', async (c) => {
  const session = c.get('session');
  if (session.role === 'lecteur') return c.json({ error: 'Rôle lecture seule.' }, 403);
  const res = await handleSyncPush(c.env, session, await c.req.json());
  return c.json(res);
});

app.get('/api/protected/sync/pull', async (c) => {
  const session = c.get('session');
  const cursor = Number(c.req.query('cursor') ?? '0');
  const res = await handleSyncPull(c.env, session, Number.isFinite(cursor) ? cursor : 0);
  return c.json(res);
});

app.get('/api/protected/farm/settings', async (c) => {
  const session = c.get('session');
  const farm = await c.env.DB.prepare(
    'SELECT id, slug, name, currency_code, currency_symbol, enabled_modules_json FROM farms WHERE id = ?'
  )
    .bind(session.farmId)
    .first<{
      id: string;
      slug: string;
      name: string;
      currency_code: string;
      currency_symbol: string;
      enabled_modules_json: string;
    }>();
  if (!farm) return c.json({ error: 'Exploitation introuvable.' }, 404);
  let enabledModules: string[] = [];
  try {
    enabledModules = JSON.parse(farm.enabled_modules_json || '[]') as string[];
  } catch {
    enabledModules = [];
  }
  return c.json({
    name: farm.name,
    slug: farm.slug,
    currencyCode: farm.currency_code,
    currencySymbol: farm.currency_symbol,
    enabledModules,
  });
});

app.put('/api/protected/farm/settings', async (c) => {
  const session = c.get('session');
  if (session.role !== 'admin') return c.json({ error: 'Réservé à l’administrateur.' }, 403);
  const body = z
    .object({
      name: z.string().min(2).max(80),
      currencyCode: z.string().min(2).max(5),
      currencySymbol: z.string().min(1).max(4),
      enabledModules: z.array(z.enum(['abattages', 'lait', 'main_oeuvre', 'clients_credits', 'rapports_pdf'])),
    })
    .parse(await c.req.json());

  await c.env.DB.prepare(
    `UPDATE farms SET name = ?, currency_code = ?, currency_symbol = ?, enabled_modules_json = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(body.name, body.currencyCode, body.currencySymbol, JSON.stringify(body.enabledModules), new Date().toISOString(), session.farmId)
    .run();

  return c.json({ ok: true });
});

async function deleteR2Prefix(env: Env, prefix: string): Promise<void> {
  let cursor: string | undefined;
  do {
    const listed = await env.STORAGE.list({ prefix, cursor });
    if (listed.objects.length > 0) {
      await env.STORAGE.delete(listed.objects.map((o) => o.key));
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
}

async function purgeFarmCompletely(env: Env, farmId: string, farmSlug: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM farm_invitations WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM stock_movements WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM sales WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM expenses WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM animals WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM purchase_orders WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM inventory_counts WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM stock_items WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM farm_devices WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM sync_log WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM users WHERE farm_id = ?').bind(farmId),
    env.DB.prepare('DELETE FROM farms WHERE id = ?').bind(farmId),
  ]);
  await Promise.allSettled([
    deleteR2Prefix(env, `farms/${farmId}/`),
    deleteR2Prefix(env, `backups/${farmSlug}/`),
  ]);
}

app.delete('/api/protected/account', async (c) => {
  const session = c.get('session');
  const body = z
    .object({
      scope: z.enum(['user', 'farm']).default('user'),
      confirmSlug: z.string().optional(),
    })
    .parse(await c.req.json().catch(() => ({})));

  const farm = await c.env.DB.prepare('SELECT id, slug, name FROM farms WHERE id = ?')
    .bind(session.farmId)
    .first<{ id: string; slug: string; name: string }>();
  if (!farm) return c.json({ error: 'Exploitation introuvable.' }, 404);

  if (body.scope === 'farm') {
    if (session.role !== 'admin') {
      return c.json({ error: 'Seul un administrateur peut fermer d?finitivement toute la ferme.' }, 403);
    }
    if ((body.confirmSlug || '').trim().toLowerCase() !== farm.slug.toLowerCase()) {
      return c.json({ error: `Tapez exactement "${farm.slug}" pour confirmer la fermeture de la ferme.` }, 400);
    }
    await purgeFarmCompletely(c.env, farm.id, farm.slug);
    await sendResendEmail(c.env, {
      to: session.email,
      subject: `Confirmation de suppression de la ferme ${farm.name} ? Ferm?o`,
      html: buildBrandedEmailHtml({
        eyebrow: 'Suppression de compte',
        title: `Exploitation ${farm.name} supprim?e`,
        bodyHtml: `<p>Bonjour ${session.displayName},</p><p>Votre exploitation <strong>${farm.name}</strong>, l?ensemble de ses donn?es, ses sauvegardes ainsi que le sous-domaine <strong>${farm.slug}.ferm-eo.cv</strong> ont ?t? d?finitivement supprim?s.</p>`,
      }),
    });
    return c.json({ ok: true, deletedScope: 'farm', releasedSubdomain: `${farm.slug}.ferm-eo.cv` });
  }

  const membersRes = await c.env.DB.prepare('SELECT id, role FROM users WHERE farm_id = ?')
    .bind(farm.id)
    .all<{ id: string; role: string }>();
  const members = membersRes.results || [];
  const otherMembers = members.filter((m) => m.id !== session.sub);
  const otherAdmins = otherMembers.filter((m) => m.role === 'admin');

  if (otherMembers.length === 0) {
    await purgeFarmCompletely(c.env, farm.id, farm.slug);
    return c.json({ ok: true, deletedScope: 'farm', releasedSubdomain: `${farm.slug}.ferm-eo.cv` });
  }

  if (session.role === 'admin' && otherAdmins.length === 0) {
    return c.json(
      { error: 'Vous ?tes le seul administrateur. Nommez un autre administrateur dans ?quipe & r?les, ou fermez toute la ferme.' },
      400
    );
  }

  await c.env.DB.prepare('DELETE FROM users WHERE id = ? AND farm_id = ?')
    .bind(session.sub, farm.id)
    .run();
  return c.json({ ok: true, deletedScope: 'user' });
});

// ============================================================================
// PORTAIL SUPER ADMIN NODEXIA (/api/admin/*) — strictement réservé aux admins
// ============================================================================
app.use('/api/admin/*', async (c, next) => {
  const auth = c.req.header('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const session = await verifySessionJwt(token, c.env.JWT_SECRET);
  if (!session || !isSuperAdminEmail(c.env, session.email)) {
    return c.json({ error: 'Accès réservé à l’administration Nodexia.' }, 403);
  }
  c.set('session', session);
  await next();
});

app.get('/api/admin/overview', async (c) => {
  const [farms, users, messages] = await Promise.all([
    c.env.DB.prepare(
      `SELECT f.id, f.slug, f.name, f.currency_code, f.created_at,
              (SELECT COUNT(*) FROM users u WHERE u.farm_id = f.id) AS members_count,
              (SELECT email FROM users u WHERE u.id = f.owner_user_id LIMIT 1) AS owner_email
       FROM farms f ORDER BY f.created_at DESC LIMIT 100`
    ).all(),
    c.env.DB.prepare(
      `SELECT u.id, u.email, u.display_name, u.role, u.created_at, f.name AS farm_name
       FROM users u JOIN farms f ON f.id = u.farm_id ORDER BY u.created_at DESC LIMIT 100`
    ).all(),
    c.env.DB.prepare(
      `SELECT * FROM support_messages ORDER BY created_at DESC LIMIT 100`
    ).all(),
  ]);

  return c.json({
    resendConfigured: Boolean(c.env.RESEND_API_KEY),
    stats: {
      farmsCount: farms.results?.length || 0,
      usersCount: users.results?.length || 0,
      openMessagesCount: (messages.results || []).filter((m: Record<string, unknown>) => m.status === 'nouveau').length,
    },
    farms: farms.results || [],
    users: users.results || [],
    messages: messages.results || [],
  });
});

app.post('/api/admin/messages/:id/reply', async (c) => {
  const msgId = c.req.param('id');
  const { reply, status } = z
    .object({
      reply: z.string().min(2).max(3000),
      status: z.enum(['repondu', 'resolu']).default('repondu'),
    })
    .parse(await c.req.json());

  const existing = await c.env.DB.prepare('SELECT * FROM support_messages WHERE id = ?')
    .bind(msgId)
    .first<{ id: string; sender_name: string; sender_email: string; subject: string }>();
  if (!existing) return c.json({ error: 'Message introuvable.' }, 404);

  const now = new Date().toISOString();
  await c.env.DB.prepare('UPDATE support_messages SET admin_reply = ?, status = ?, replied_at = ? WHERE id = ?')
    .bind(reply.trim(), status, now, msgId)
    .run();

  const mailRes = await sendResendEmail(c.env, {
    to: existing.sender_email,
    subject: `Re: ${existing.subject} — Support Ferméo`,
    html: buildBrandedEmailHtml({
      eyebrow: 'Réponse de l’équipe Ferméo',
      title: existing.subject,
      bodyHtml: `<p>Bonjour ${existing.sender_name},</p><p style="white-space:pre-line;">${reply.trim()}</p>`,
      ctaLabel: 'Ouvrir Ferméo',
      ctaUrl: 'https://app.ferm-eo.cv',
    }),
  });

  return c.json({ ok: true, emailSent: mailRes.sent, mailReason: mailRes.reason });
});

app.post('/api/admin/send-email', async (c) => {
  const { to, subject, body } = z
    .object({
      to: z.string().email(),
      subject: z.string().min(2).max(160),
      body: z.string().min(4).max(4000),
    })
    .parse(await c.req.json());

  const mailRes = await sendResendEmail(c.env, {
    to,
    subject,
    html: buildBrandedEmailHtml({
      eyebrow: 'Message officiel Ferméo',
      title: subject,
      bodyHtml: `<p style="white-space:pre-line;">${body.trim()}</p>`,
      ctaLabel: 'Ouvrir Ferméo',
      ctaUrl: 'https://app.ferm-eo.cv',
    }),
  });

  if (!mailRes.sent) return c.json({ error: mailRes.reason || 'Envoi impossible.' }, 400);
  return c.json({ ok: true });
});

app.delete('/api/admin/farms/:farmId', async (c) => {
  const farmId = c.req.param('farmId');
  const farm = await c.env.DB.prepare('SELECT id, slug, name FROM farms WHERE id = ?')
    .bind(farmId)
    .first<{ id: string; slug: string; name: string }>();
  if (!farm) return c.json({ error: 'Ferme introuvable.' }, 404);
  await purgeFarmCompletely(c.env, farm.id, farm.slug);
  return c.json({ ok: true, deletedSlug: farm.slug });
});

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runDailyBackup(env));
  },
};
