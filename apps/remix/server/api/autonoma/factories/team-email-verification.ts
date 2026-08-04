import { defineFactory } from '@autonoma-ai/sdk';
import { createTeamEmailVerification } from '@documenso/lib/server-only/team/create-team-email-verification';
import { prisma } from '@documenso/prisma';
import { z } from 'zod';

export const TeamEmailVerification = defineFactory({
  inputSchema: z.object({
    teamId: z.number(),
    userId: z.number(),
    email: z.string(),
    name: z.string(),
  }),
  refSchema: z.object({
    teamId: z.number(),
    id: z.number(),
    email: z.string(),
    token: z.string(),
  }),
  create: async (data) => {
    // The app's real creation path: authorises the user against the team,
    // refuses when the team already has an email or a pending verification,
    // generates the token via `createTokenVerification` (a random nanoid, so it
    // is unique per run) and then emails the address.
    //
    // The email is sent *outside* the row's transaction, so a mail transport
    // that is absent or unreachable throws after the row already exists. That
    // is tolerated below — the row is what the test data needs, and failing the
    // whole seed because a preview has no SMTP server would be wrong.
    try {
      await createTeamEmailVerification({
        userId: data.userId,
        teamId: data.teamId,
        data: {
          email: data.email,
          name: data.name,
        },
      });
    } catch (err) {
      const verification = await prisma.teamEmailVerification.findUnique({
        where: {
          teamId: data.teamId,
        },
      });

      // The row never landed, so this was a real failure, not a mail failure.
      if (!verification) {
        throw err;
      }

      console.warn(
        `[autonoma] TeamEmailVerification for team ${data.teamId} was created but the notification email failed to send.`,
        err,
      );
    }

    const verification = await prisma.teamEmailVerification.findUniqueOrThrow({
      where: {
        teamId: data.teamId,
      },
    });

    return {
      // Keyed by `teamId`, which is both the `@id` and the FK to the team.
      id: verification.teamId,
      teamId: verification.teamId,
      email: verification.email,
      token: verification.token,
    };
  },
  teardown: async (record) => {
    await prisma.teamEmailVerification.deleteMany({
      where: {
        teamId: record.teamId,
      },
    });
  },
});
