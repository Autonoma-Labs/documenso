import { defineFactory } from '@autonoma-ai/sdk';
import { createOrganisation } from '@documenso/lib/server-only/organisation/create-organisation';
import { getSubscriptionClaim } from '@documenso/lib/server-only/subscription/get-subscription-claim';
import { INTERNAL_CLAIM_ID } from '@documenso/lib/types/subscription';
import { prisma } from '@documenso/prisma';
import { OrganisationType } from '@prisma/client';
import { z } from 'zod';

import { collectOrganisationSatellites, deleteIfExists, deleteOrganisationSatellites } from './helpers';

export const Organisation = defineFactory({
  inputSchema: z.object({
    name: z.string(),
    url: z.string(),
    type: z.nativeEnum(OrganisationType).optional(),
    ownerUserId: z.number(),
    claimId: z.string().optional(),
  }),
  refSchema: z.object({
    id: z.string(),
    url: z.string(),
    organisationId: z.string(),
    ownerUserId: z.number(),
  }),
  create: async (data) => {
    // `createOrganisation` requires the entitlement template the organisation's
    // claim row is derived from. `createPersonalOrganisation` resolves the FREE
    // claim the same way; it is seeded by the organisations migration.
    const claim = await getSubscriptionClaim(data.claimId ?? INTERNAL_CLAIM_ID.FREE);

    // Runs the app's real creation path, which in one transaction also creates
    // the organisation's global settings, claim, authentication portal, the
    // three internal groups (Admin/Manager/Member), and the owner's
    // OrganisationMember + OrganisationGroupMember rows.
    //
    // No `customerId` is passed: it is `@unique`, so a fixed value would break
    // concurrent runs. When billing is enabled the app generates one per call.
    const organisation = await createOrganisation({
      name: data.name,
      url: data.url,
      type: data.type ?? OrganisationType.ORGANISATION,
      userId: data.ownerUserId,
      claim,
    });

    return {
      id: organisation.id,
      url: organisation.url,
      // Exposed so the SDK can detect the scope value for this run.
      organisationId: organisation.id,
      ownerUserId: data.ownerUserId,
    };
  },
  teardown: async (record) => {
    // Deleting the organisation cascades its teams, members, groups, invites,
    // envelopes, email domains and monthly stats. The settings/claim/portal rows
    // it points at are not cascaded, so they are collected first.
    const satellites = await collectOrganisationSatellites({ organisationId: record.id });

    await deleteIfExists(() =>
      prisma.organisation.delete({
        where: {
          id: record.id,
        },
      }),
    );

    await deleteOrganisationSatellites(satellites);
  },
});
