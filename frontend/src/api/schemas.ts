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
});
export type TranslateRequest = z.infer<typeof translateRequestSchema>;
