import {
  ContentPricingType,
  OwnershipTier,
  PublicationStatus,
} from '../../../common/constants/content.enum';
import { Prisma } from '../../../generated/prisma/client';

const COMMUNITY_TRANSLATION_GRACE_PERIOD_MS = 14 * 24 * 60 * 60 * 1000;

export function communityTranslationVisibilityWhere(
  now = Date.now(),
): Prisma.ContentWhereInput {
  return {
    AND: [
      {
        OR: [
          { ownershipTier: { not: OwnershipTier.FanTranslation } },
          { parentContent: { is: { pricingType: ContentPricingType.Free } } },
          {
            parentContent: {
              is: {
                pricingType: ContentPricingType.Paid,
                pricingChangedAt: {
                  gte: new Date(now - COMMUNITY_TRANSLATION_GRACE_PERIOD_MS),
                },
              },
            },
          },
        ],
      },
      {
        OR: [
          { ownershipTier: { not: OwnershipTier.FanTranslation } },
          { publisherHidden: false },
        ],
      },
      {
        OR: [
          { ownershipTier: { not: OwnershipTier.FanTranslation } },
          { parentContent: { is: { publicationStatus: PublicationStatus.Published } } },
        ],
      },
    ],
  };
}

export function isCommunityTranslationVisible(
  content: {
    ownershipTier: string;
    publisherHidden?: boolean;
    parentContent?: {
      publicationStatus?: string;
      pricingType: string;
      pricingChangedAt: Date | null;
    } | null;
  },
  now = Date.now(),
): boolean {
  if (content.ownershipTier !== OwnershipTier.FanTranslation) {
    return true;
  }

  if (
    content.publisherHidden ||
    !content.parentContent ||
    (content.parentContent.publicationStatus !== undefined &&
      content.parentContent.publicationStatus !== PublicationStatus.Published)
  ) {
    return false;
  }

  if (content.parentContent.pricingType !== ContentPricingType.Paid) {
    return true;
  }

  return (
    content.parentContent.pricingChangedAt !== null &&
    content.parentContent.pricingChangedAt.getTime() >=
      now - COMMUNITY_TRANSLATION_GRACE_PERIOD_MS
  );
}
