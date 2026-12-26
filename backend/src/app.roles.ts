export type Role = 'CLINIC_ADMIN' | 'VET' | 'STAFF' | 'SYSTEM_ADMIN';
export const SELF_SIGNUP_ROLES = { CLINIC_ADMIN: { needsOrg: true } } as const;
export const ORG_ADMIN_ROLES: Role[] = ['CLINIC_ADMIN'];
export const ORG_CREATABLE_ROLES: Role[] = ['VET', 'STAFF', 'CLINIC_ADMIN'];
/** Days without use after which a person must sign in again. */
export const sessionDays = (_r: Role) => 30;
/** Made-up accounts from prisma/seed.ts that a visitor may open when DEMO is on. */
export const DEMO_ACCOUNTS: { role: Role; email: string; label: string; about: string }[] = [
  { role: 'CLINIC_ADMIN', email: 'clinic@demo.test', label: 'A clinic admin', about: 'A year of tag records, an open 48-hour request, team and history' },
  { role: 'VET', email: 'vet@demo.test', label: 'A veterinarian', about: 'Tag at the chute, look up an animal, answer a request' },
];
