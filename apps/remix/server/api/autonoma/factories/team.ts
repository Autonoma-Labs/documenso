import { defineFactory } from '@autonoma-ai/sdk';
import { createTeam } from '@documenso/lib/server-only/team/create-team';
import { prisma } from '@documenso/prisma';
import { z } from 'zod';

import { deleteIfExists } from './helpers';

export const Team = defineFactory({
  inputSchema: z.object({
    name: z.string(),
    url: z.string(),
    organisationId: z.string(),
    userId: z.number(),
    inheritMembers: z.boolean().optional(),
  }),
  refSchema: z.object({
    id: z.number(),
    url: z.string(),
    organisationId: z.string(),
    teamGlobalSettingsId: z.string(),
  }),
  create: async (data) => {
    // The app's real creation path. It authorises `userId` against the
    // organisation (the owner passes), then in one transaction creates the
    // team's global settings, the team, the inherited organisation TeamGroups
    // and the internal team groups.
    await createTeam({
      userId: data.userId,
      teamName: data.name,
      teamUrl: data.url,
      organisationId: data.organisationId,
      inheritMembers: data.inheritMembers ?? true,
    });

    // `createTeam` returns void, so the row is read back by its unique URL.
    const team = await prisma.team.findUniqueOrThrow({
      where: {
        url: data.url,
      },
      select: {
        id: true,
        url: true,
        organisationId: true,
        teamGlobalSettingsId: true,
      },
    });

    return team;
  },
  teardown: async (record) => {
    // Deleting the team cascades its envelopes, folders, API tokens, webhooks,
    // team groups, profile, team email and email verification. The team holds
    // the FK to its global settings, so that row is removed separately.
    await deleteIfExists(() =>
      prisma.team.delete({
        where: {
          id: record.id,
        },
      }),
    );

    await prisma.teamGlobalSettings.deleteMany({
      where: {
        id: record.teamGlobalSettingsId,
      },
    });
  },
});
