import { z } from "zod";

import { countCharacters } from "@/lib/text";

/** Must match the server limit (backend `MAX_TEXT_LENGTH`). */
export const MAX_TEXT_LENGTH = 5000;

/* ---------------------------------------------------------------- responses
 * Every response is validated: if the API ever answers with something unexpected,
 * the user gets a friendly error instead of a broken screen.
 */

export const languageSchema = z.object({
  code: z.string().min(2),
  name: z.string().min(1),
});
export const languagesSchema = z.array(languageSchema);
export type Language = z.infer<typeof languageSchema>;

export const translationSchema = z.object({
  translated_text: z.string(),
  detected_source_lang: z.string().nullable(),
  provider: z.string(),
  latency_ms: z.number().int().nonnegative(),
});
export type Translation = z.infer<typeof translationSchema>;

export const providerStatusSchema = z.enum(["available", "loading", "unavailable"]);
export const providerSchema = z.object({
  name: z.string().min(1),
  status: providerStatusSchema,
  is_default: z.boolean(),
});
export const providersSchema = z.array(providerSchema);
export type Provider = z.infer<typeof providerSchema>;

export const historyItemSchema = z.object({
  id: z.number().int().positive(),
  created_at: z.iso.datetime({ offset: true }),
  text: z.string(),
  translated_text: z.string(),
  source_lang: z.string().nullable(),
  detected_source_lang: z.string().nullable(),
  target_lang: z.string(),
  provider: z.string(),
});
export const historySchema = z.array(historyItemSchema);
export type HistoryItem = z.infer<typeof historyItemSchema>;

/** Successful responses without a body (204 No Content). */
export const emptyResponseSchema = z.undefined();

export const errorResponseSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

/* ---------------------------------------------------------------- requests */

export const translateRequestSchema = z.object({
  text: z
    .string()
    .refine((text) => text.trim().length > 0, { error: "Type something to translate." })
    .refine((text) => countCharacters(text) <= MAX_TEXT_LENGTH, {
      error: "That text is too long.",
    }),
  source_lang: z.string().min(2).nullable(),
  target_lang: z.string().min(2),
  /** Preferred engine; null lets the server choose (with automatic fallback). */
  provider: z.string().min(2).nullable(),
});
export type TranslateRequest = z.infer<typeof translateRequestSchema>;
