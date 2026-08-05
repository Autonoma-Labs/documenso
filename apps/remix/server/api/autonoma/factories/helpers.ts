import { prisma } from '@documenso/prisma';

/**
 * Prisma's "record to delete does not exist" error code.
 *
 * Teardown runs after the SDK has already cascade-deleted parents in some
 * orders, so a missing row is a success, not a failure.
 */
const RECORD_NOT_FOUND = 'P2025';

/**
 * Run a delete that tolerates the row already being gone.
 *
 * Every factory teardown is expected to be idempotent: `down` may run after a
 * parent delete has cascaded the row away, and may be retried.
 */
export const deleteIfExists = async (deleteRecord: () => Promise<unknown>) => {
  try {
    await deleteRecord();
  } catch (err) {
    if (typeof err === 'object' && err !== null && 'code' in err && err.code === RECORD_NOT_FOUND) {
      return;
    }

    throw err;
  }
};

/**
 * The satellite rows `createOrganisation` and `createTeam` create alongside an
 * organisation or team.
 *
 * The organisation and team rows hold the foreign keys pointing *at* these
 * records, so deleting an organisation or team does not cascade them away. They
 * have to be collected before the delete and removed afterwards, or every test
 * run leaks four rows.
 */
export type OrganisationSatellites = {
  organisationClaimIds: string[];
  organisationGlobalSettingsIds: string[];
  organisationAuthenticationPortalIds: string[];
  teamGlobalSettingsIds: string[];
};

const emptySatellites = (): OrganisationSatellites => ({
  organisationClaimIds: [],
  organisationGlobalSettingsIds: [],
  organisationAuthenticationPortalIds: [],
  teamGlobalSettingsIds: [],
});

/**
 * Collect the satellite row IDs hanging off the given organisations.
 */
export const collectOrganisationSatellites = async (where: {
  organisationId?: string;
  ownerUserId?: number;
}): Promise<OrganisationSatellites> => {
  const organisations = await prisma.organisation.findMany({
    where: {
      id: where.organisationId,
      ownerUserId: where.ownerUserId,
    },
    select: {
      organisationClaimId: true,
      organisationGlobalSettingsId: true,
      organisationAuthenticationPortalId: true,
      teams: {
        select: {
          teamGlobalSettingsId: true,
        },
      },
    },
  });

  return organisations.reduce<OrganisationSatellites>((acc, organisation) => {
    acc.organisationClaimIds.push(organisation.organisationClaimId);
    acc.organisationGlobalSettingsIds.push(organisation.organisationGlobalSettingsId);
    acc.organisationAuthenticationPortalIds.push(organisation.organisationAuthenticationPortalId);
    acc.teamGlobalSettingsIds.push(...organisation.teams.map((team) => team.teamGlobalSettingsId));

    return acc;
  }, emptySatellites());
};

/**
 * Delete satellite rows left behind after an organisation or user delete.
 *
 * `deleteMany` is used throughout so a row another teardown already removed is
 * a no-op rather than an error.
 */
export const deleteOrganisationSatellites = async (satellites: OrganisationSatellites) => {
  if (satellites.teamGlobalSettingsIds.length > 0) {
    await prisma.teamGlobalSettings.deleteMany({
      where: { id: { in: satellites.teamGlobalSettingsIds } },
    });
  }

  if (satellites.organisationClaimIds.length > 0) {
    await prisma.organisationClaim.deleteMany({
      where: { id: { in: satellites.organisationClaimIds } },
    });
  }

  if (satellites.organisationGlobalSettingsIds.length > 0) {
    await prisma.organisationGlobalSettings.deleteMany({
      where: { id: { in: satellites.organisationGlobalSettingsIds } },
    });
  }

  if (satellites.organisationAuthenticationPortalIds.length > 0) {
    await prisma.organisationAuthenticationPortal.deleteMany({
      where: { id: { in: satellites.organisationAuthenticationPortalIds } },
    });
  }
};
