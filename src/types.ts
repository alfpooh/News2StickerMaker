export interface StickerItem {
  id: string;
  label: string;
  context: string;
  imagePrompt: string;
  imageUrl: string | null; // Base64 or standard URL
  isGenerating: boolean;
  error: string | null;
}

export interface ExtractionResult {
  title: string;
  items: StickerItem[];
  url: string | null;
}

export type StickerTheme = "clean" | "polaroid" | "comic-card" | "badge";

export interface StickerConfig {
  includeQr: boolean;
  includeLabel: boolean;
  theme: StickerTheme;
  qrPosition: "bottom-right" | "bottom-left" | "top-right";
  customLabel: string;
}
