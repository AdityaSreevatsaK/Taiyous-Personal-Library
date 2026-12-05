import type { CloudPersonalReview, CloudReadingProgress, CloudRevisionSnapshot } from './lib/cloud';

export type ReaderTheme = 'light' | 'dark' | 'sepia' | 'midnight' | 'ocean' | 'plum' | 'night' | 'sage';
import type { PublicationStatus } from './lib/publication-status';
export type FontChoice = 'literary' | 'classic' | 'georgia' | 'sans' | 'clear';

export type DialogueStyle = 'original' | 'italic' | 'colour' | 'both' | 'weight';

export type DialogueDetection = 'off' | 'quotes' | 'structure' | 'smart';
export type DialogueSensitivity = 'conservative' | 'balanced' | 'aggressive';

export interface ReaderSettings {
  theme: ReaderTheme;
  font: FontChoice;
  fontSize: number;
  lineHeight: number;
  readingWidth: number;
  /** Optional for compatibility with pre-dialogue settings. */
  dialogueStyle?: DialogueStyle;
  dialogueDetection?: DialogueDetection;
  dialogueSensitivity?: DialogueSensitivity;
}

export interface NovelCatalogueMetadata {
  id: string;
  title: string;
  author: string;
  language?: string;
  chapterCount?: number;
  /** Automatically extracted genres and subjects from the ZIP/EPUB. */
  sourceTags?: string[];
  description?: string;
  /** Source publication state. Legacy unrecognised strings remain readable. */
  status?: PublicationStatus | (string & {});
  sourceUrl?: string;
  /** Optional private dataset artwork, e.g. data/novels/<book-id>/cover.jpg. */
  coverPath?: string;
  /** Old imports are enriched lazily when their detail pages are opened. */
  metadataScanned?: boolean;
  originalFileName: string;
  importedAt: number;
  size: number;
}

export interface NovelCloudAvailability {
  /** True if this novel also exists in the private Hugging Face data repository. */
  cloud?: boolean;
}

export interface NovelPersonalNotes {
  /** User-created tags cached in IndexedDB and synced in private notes. */
  personalTags?: string[];
  /** Optional user-supplied replacement summary. */
  userDescription?: string;
  /** Personal rating from 1 to 10; synchronised with private dataset when connected. */
  personalRating?: number;
  /** Temporary reading trial; separate from tags, collections, and reading progress. */
  shelfStatus?: 'trying';
  /** Private comments, stored in a separate private notes file when connected. */
  personalReview?: string;
  /** Latest rating/comments edit timestamp to merge cloud notes safely. */
  personalReviewUpdatedAt?: number;
  /** Saved locally and awaiting publication to the private dataset. */
  pendingReviewSync?: boolean;
  reviewCloudRevision?: string | null;
  /** Hashes of the last confirmed cloud review fields, for disjoint offline edits. */
  reviewDomainRevisions?: Record<import('./lib/review-domains').ReviewDomain, string | null>;
  /** Distinguishes pre-sync device-only annotations from revisioned notes. */
  reviewMetadataSynced?: boolean;
  reviewSyncConflict?: CloudRevisionSnapshot<CloudPersonalReview>;
}

export interface NovelReadingProgress {
  currentChapterNumber?: number;
  lastOpenedAt?: number;
  lastCfi?: string;
  /** Active CFI is bound to these exact EPUB bytes when available. */
  epubPosition?: import('./lib/epub-position').EpubPosition;
  /** Retain one previous verified edition's CFI for safe recovery. */
  previousEpubPosition?: import('./lib/epub-position').PreviousEpubPosition;
  progress: number;
  /** Persisted Finished-shelf marker, independent of current reading position. */
  completedAt?: number;
  currentChapter?: string;
  currentChapterIndex?: number;
  /** Newest local progress edit; used to resolve cross-device updates. */
  progressUpdatedAt?: number;
  /** Progress waiting to be written to the private cloud after reconnect. */
  pendingProgressSync?: boolean;
  progressCloudRevision?: string | null;
  progressSyncConflict?: CloudRevisionSnapshot<CloudReadingProgress>;
}

/** Compatibility view of the existing flat browser record. No schema migration. */
export interface LibraryBook extends NovelCatalogueMetadata, NovelCloudAvailability, NovelPersonalNotes, NovelReadingProgress {}

export interface ImportedBook {
  metadata: LibraryBook;
  epub: Blob;
}

export interface ChapterItem {
  label: string;
  href: string;
  level: number;
}

export const DEFAULT_SETTINGS: ReaderSettings = {
  theme: 'sepia',
  dialogueStyle: 'both',
  dialogueDetection: 'quotes',
  dialogueSensitivity: 'balanced',
  font: 'literary',
  fontSize: 115,
  lineHeight: 1.65,
  // 0 means full available width, with small responsive side gutters.
  readingWidth: 0,
};

/** Mobile first-run and reset defaults. Explicit saved preferences always win. */
export const MOBILE_DEFAULT_SETTINGS: ReaderSettings = {
  ...DEFAULT_SETTINGS,
  font: 'sans',
  fontSize: 105,
};

export function readerDefaultsForViewport(narrow: boolean): ReaderSettings {
  return { ...(narrow ? MOBILE_DEFAULT_SETTINGS : DEFAULT_SETTINGS) };
}

