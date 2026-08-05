import { DocumentData } from './document-data';
import { Organisation } from './organisation';
import { SiteSettings } from './site-settings';
import { Team } from './team';
import { TeamEmail } from './team-email';
import { TeamEmailVerification } from './team-email-verification';
import { User } from './user';

/**
 * Every model Autonoma can seed, keyed by the name used in a recipe's `create`
 * block. A model missing from here is rejected at `up`.
 */
export const factories = {
  User,
  Organisation,
  Team,
  TeamEmail,
  TeamEmailVerification,
  DocumentData,
  SiteSettings,
};
