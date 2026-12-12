import { z } from "zod";

export const MAX_LINKS_PER_SAVE = 50;

export const collectionId = z.uuid().nullable();

export const saveLinksInput = z.object({
  urls: z.array(z.string().min(1).max(4096)).min(1).max(MAX_LINKS_PER_SAVE),
  collectionId,
});
export type SaveLinksInput = z.infer<typeof saveLinksInput>;

export const collectionName = z
  .string()
  .trim()
  .min(1, "Give the collection a name.")
  .max(80, "Keep the name under 80 characters.");

export const linkIds = z.array(z.uuid()).min(1).max(500);

export const linkFilter = z.object({
  collection: z.union([z.literal("all"), z.literal("inbox"), z.uuid()]),
  type: z.enum(["all", "videos", "shorts", "other"]).default("all"),
  q: z.string().trim().max(200).default(""),
  watched: z.enum(["any", "hide"]).default("any"),
});
export type LinkFilter = z.infer<typeof linkFilter>;
