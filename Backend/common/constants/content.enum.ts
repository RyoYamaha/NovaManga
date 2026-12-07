export enum ContentType {
  Manga = 'Manga',
  Novel = 'Novel',
}

export enum OwnershipTier {
  Licensed = 'Licensed',
  FanTranslation = 'FanTranslation',
  Original = 'Original'
}

export enum ContentPricingType {
  Free = 'free',
  Paid = 'paid',
}

export enum ContentPurchaseMode {
  Whole = 'whole',
  ChapterPack = 'chapter_pack',
}

export enum PublicationStatus {
  Draft = 'Draft',
  PendingApproval = 'PendingApproval',
  Published = 'Published',
  Rejected = 'Rejected',
  Hidden = 'Hidden',
  CreatorHidden = 'CreatorHidden',
}

export enum StoryStatus {
  Ongoing = 'Ongoing',
  Completed = 'Completed',
  Hiatus = 'Hiatus',
}