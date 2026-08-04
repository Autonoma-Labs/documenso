import { defineFactory } from '@autonoma-ai/sdk';
import { prisma } from '@documenso/prisma';
import { z } from 'zod';

export const TeamEmail = defineFactory({
  inputSchema: z.object({
    teamId: z.number(),
    email: z.string(),
    name: z.string(),
  }),
  refSchema: z.object({
    teamId: z.number(),
    id: z.number(),
    email: z.string(),
  }),
  create: async (data) => {
    // TeamEmail has no reusable creation function. The app creates it with an
    // inline insert in the loader of
    // `apps/remix/app/routes/_unauthenticated+/team.verify.email.$token.tsx`,
    // when a recipient follows the verification link. That insert is replicated
    // here without the handler's token lookup, expiry check and redirect.
    const teamEmail = await prisma.teamEmail.create({
      data: {
        teamId: data.teamId,
        email: data.email,
        name: data.name,
      },
    });

    return {
      // TeamEmail is keyed by `teamId` (it is both the `@id` and the FK), so the
      // primary key the SDK stores is the team ID.
      id: teamEmail.teamId,
      teamId: teamEmail.teamId,
      email: teamEmail.email,
    };
  },
  teardown: async (record) => {
    // Scoped strictly to the seeded team. `deleteMany` keeps this idempotent
    // when the team delete already cascaded the row away.
    await prisma.teamEmail.deleteMany({
      where: {
        teamId: record.teamId,
      },
    });
  },
});
