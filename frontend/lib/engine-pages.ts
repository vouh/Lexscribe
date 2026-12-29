/** The pages behind the Transcription Engine menu. Its home page shows one button for each. */
export const ENGINE_HOME = "/admin/transcription-engine";
export const ENGINE_PAGES = [
  { slug: "client-price", label: "Client price", needs: ["finance.view"] },
  { slug: "quote-rules", label: "Client quote rules", needs: ["finance.view"] },
  { slug: "ai-access", label: "AI access", needs: ["settings.view"] },
  { slug: "transcript-formats", label: "Transcript formats", needs: ["finance.view"] },
] as const;
export type EngineSlug = (typeof ENGINE_PAGES)[number]["slug"];
