export interface Env {
  DB: D1Database;
  STORAGE: R2Bucket;
  JWT_SECRET: string;
  FIREBASE_PROJECT_ID: string;
  APP_BASE_DOMAIN: string;
  ALLOWED_ORIGINS: string;
  BACKUP_RETENTION_DAYS: string;
  RESEND_API_KEY?: string;
  RESEND_FROM?: string;
  SUPER_ADMIN_EMAILS?: string;
}

export interface SessionClaims {
  sub: string;
  farmId: string;
  farmSlug: string;
  farmName: string;
  email: string;
  displayName: string;
  role: 'admin' | 'employe' | 'lecteur';
  isSuperAdmin?: boolean;
  needsOnboarding?: boolean;
  exp: number;
}
