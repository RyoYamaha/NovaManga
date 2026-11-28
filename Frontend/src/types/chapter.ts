



export type ChapterModerationStatus = "Published" | "PendingReview" | "Hidden";





export interface ChapterPage {
  id: string;
  chapterId: string;
  pageNumber: number;
  imageUrl: string;
}





export interface ChapterContent {
  id: string;
  chapterId: string;
  textBody: string;
}





export interface Chapter {
  id: string;
  contentId: string;
  number: number;
  title?: string | null;
  moderationStatus: ChapterModerationStatus;
  publishedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}





export interface ChapterDetail extends Chapter {

  pages?: ChapterPage[];


  chapterContent?: ChapterContent | null;


  content?: {
    id: string;
    title: string;
    type: "Manga" | "Novel";
  };
}





export interface CreateChapterDto {
  number: number;
  title?: string;
}

export interface UpdateChapterDto {
  number?: number;
  title?: string;
}

