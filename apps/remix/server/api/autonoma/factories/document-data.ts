import { defineFactory } from '@autonoma-ai/sdk';
import { createDocumentData } from '@documenso/lib/server-only/document-data/create-document-data';
import { prisma } from '@documenso/prisma';
import { DocumentDataType } from '@prisma/client';
import { z } from 'zod';

import { deleteIfExists } from './helpers';

export const DocumentData = defineFactory({
  inputSchema: z.object({
    type: z.nativeEnum(DocumentDataType),
    data: z.string(),
    initialData: z.string().optional(),
  }),
  refSchema: z.object({
    id: z.string(),
  }),
  create: async (data) => {
    // The app's real creation path, including its `initialData` fallback.
    const documentData = await createDocumentData({
      type: data.type,
      data: data.data,
      initialData: data.initialData,
    });

    return {
      id: documentData.id,
    };
  },
  teardown: async (record) => {
    // DocumentData has no parent to cascade from — an EnvelopeItem points at it,
    // not the other way round — so it is always deleted explicitly.
    await deleteIfExists(() =>
      prisma.documentData.delete({
        where: {
          id: record.id,
        },
      }),
    );
  },
});
