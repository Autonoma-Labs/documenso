import { defineFactory } from '@autonoma-ai/sdk';
import { createUser } from '@documenso/lib/server-only/user/create-user';
import { prisma } from '@documenso/prisma';
import { IdentityProvider, Role } from '@prisma/client';
import { z } from 'zod';

import { collectOrganisationSatellites, deleteIfExists, deleteOrganisationSatellites } from './helpers';

/**
 * The password every seeded user gets when the recipe does not supply one.
 *
 * It is hashed by `createUser` through the app's real bcrypt path, so the
 * credentials handed back to the test runner log in against the real
 * `/api/auth/email-password/authorize` route.
 */
export const DEFAULT_TEST_PASSWORD = 'password';

export const User = defineFactory({
  inputSchema: z.object({
    name: z.string(),
    email: z.string(),
    password: z.string().optional(),
    roles: z.array(z.nativeEnum(Role)).optional(),
    identityProvider: z.nativeEnum(IdentityProvider).optional(),
    emailVerified: z.boolean().optional(),
  }),
  refSchema: z.object({
    id: z.number(),
    email: z.string(),
    password: z.string(),
    name: z.string(),
  }),
  create: async (data) => {
    const password = data.password ?? DEFAULT_TEST_PASSWORD;

    // The app's real signup path: bcrypt-hashes the password and runs
    // `onCreateUserHook`, which creates the user's personal organisation (and
    // its personal team) exactly as a real signup would.
    const user = await createUser({
      name: data.name,
      email: data.email,
      password,
    });

    // `createUser` deliberately leaves these alone — a real signup verifies by
    // emailed token and never grants roles. Neither can run headlessly, so they
    // are applied directly here, the same way the repo's own `seedUser` helper
    // does. Without `emailVerified` the authorize route refuses to sign the
    // user in.
    const seededUser = await prisma.user.update({
      where: {
        id: user.id,
      },
      data: {
        emailVerified: data.emailVerified === false ? null : new Date(),
        roles: data.roles ?? [Role.USER],
        identityProvider: data.identityProvider ?? IdentityProvider.DOCUMENSO,
      },
    });

    return {
      id: seededUser.id,
      email: seededUser.email,
      password,
      name: seededUser.name ?? data.name,
    };
  },
  teardown: async (record) => {
    // Deleting the user cascades their owned organisations, and through those
    // every team, envelope, member, group and audit row underneath — including
    // rows a test created after `up` finished.
    //
    // The app's own `deleteUser` is deliberately not used here: it routes
    // through `deleteOrganisation`, which *orphans* envelopes onto a service
    // account instead of removing them (leaking test rows) and triggers Stripe
    // and job-runner side effects that have no place in teardown.
    const satellites = await collectOrganisationSatellites({ ownerUserId: record.id });

    await deleteIfExists(() =>
      prisma.user.delete({
        where: {
          id: record.id,
        },
      }),
    );

    await deleteOrganisationSatellites(satellites);
  },
});
