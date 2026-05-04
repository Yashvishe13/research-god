export interface PaperResult {
  id: string;
  arxivId: string;
  title: string;
  abstract: string;
  authors: string[];
  publishedDate: string;
  pdfUrl: string;
  comment: string;
  categories: string[];
  venue: string;
  year: number | null;
  citationCount: number;
  tldr: string;
  score: number;
}
