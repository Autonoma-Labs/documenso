import { defineFactory } from '@autonoma-ai/sdk';
import { ZSiteSettingSchema } from '@documenso/lib/server-only/site-settings/schema';
import { upsertSiteSetting } from '@documenso/lib/server-only/site-settings/upsert-site-setting';
import { prisma } from '@documenso/prisma';
import { Prisma } from '@prisma/client';
import { z } from 'zod';

/**
 * SiteSettings is the one instance-wide singleton in the schema.
 *
 * Its `id` is not free-form: `ZSiteSettingSchema` constrains it to one of three
 * well-known literals (`site.banner`, `email.blocklist-domains`,
 * `telemetry.installation`) and the app reads those exact ids. So the row cannot
 * be made per-test-run — a tokenised id would be both rejected by the schema and
 * invisible to the UI.
 *
 * That makes two things important:
 *
 *  - Teardown must never destroy an operator's real setting. `create` therefore
 *    records whether the row already existed and what it held, and `teardown`
 *    restores that snapshot instead of blindly deleting.
 *  - Concurrent runs share the row. Because the app's own creation path is an
 *    upsert, that is last-writer-wins rather than a unique-constraint failure,
 *    so overlapping runs still succeed. See IMPLEMENTATION.md.
 */
export const SiteSettings = defineFactory({
  inputSchema: z.object({
    id: z.string(),
    enabled: z.boolean(),
    data: z.unknown().optional(),
    lastModifiedByUserId: z.number().optional(),
  }),
  refSchema: z.object({
    id: z.string(),
    existed: z.boolean(),
    previous: z
      .object({
        enabled: z.boolean(),
        data: z.unknown(),
        lastModifiedByUserId: z.number().nullable(),
      })
      .nullable(),
  }),
  create: async (data) => {
    const existing = await prisma.siteSettings.findUnique({
      where: {
        id: data.id,
      },
    });

    // Validate through the app's own schema so an id/data pair the app cannot
    // read is rejected here rather than silently written.
    const setting = ZSiteSettingSchema.parse({
      id: data.id,
      enabled: data.enabled,
      data: data.data,
    });

    await upsertSiteSetting({
      ...setting,
      userId: data.lastModifiedByUserId,
    });

    return {
      id: data.id,
      existed: existing !== null,
      previous: existing
        ? {
            enabled: existing.enabled,
            data: existing.data,
            lastModifiedByUserId: existing.lastModifiedByUserId,
          }
        : null,
    };
  },
  teardown: async (record) => {
    // The row predated this test run — put back exactly what was there.
    if (record.existed && record.previous) {
      await prisma.siteSettings.update({
        where: {
          id: record.id,
        },
        data: {
          enabled: record.previous.enabled,
          data: (record.previous.data ?? Prisma.JsonNull) as Prisma.InputJsonValue,
          lastModifiedByUserId: record.previous.lastModifiedByUserId,
        },
      });

      return;
    }

    // This run created the row, so this run removes it.
    await prisma.siteSettings.deleteMany({
      where: {
        id: record.id,
      },
    });
  },
});
