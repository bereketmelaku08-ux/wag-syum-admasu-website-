export interface ApkItem {
  id: string;
  appName: string;
  originalFileName: string;
  version: string;
  description: string;
  sizeBytes: number;
  uploadedAt: string;
  published: boolean;
  publishedAt: string | null;
  downloadCount: number;
}

export type ActiveView = 'home' | 'download' | 'admin';
