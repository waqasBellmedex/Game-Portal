import { z } from "zod";

export const gameOrientationSchema = z.enum(["portrait", "landscape", "any"]);

export const licenseTypeSchema = z.enum([
  "MIT",
  "Apache-2.0",
  "CC0",
  "Commercial",
]);

export const gameLicenseSchema = z.object({
  type: licenseTypeSchema,
  sourceUrl: z.string().min(1),
});

export const gameItemSchema = z.object({
  slug: z
    .string()
    .min(1)
    .regex(/^[a-z0-9-]+$/, "Slug must be lowercase alphanumeric with hyphens"),
  title: z.string().min(1),
  description: z.string().min(1),
  category: z.string().min(1),
  thumbnail: z.string().startsWith("/"),
  entryUrl: z.string().startsWith("/games/"),
  orientation: gameOrientationSchema,
  featured: z.boolean(),
  enabled: z.boolean(),
  accentColor: z.string().optional(),
  controlsHint: z.string().optional(),
  license: gameLicenseSchema,
});

export const gamesCatalogSchema = z.array(gameItemSchema);

export const gameBridgeMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("GAME_READY"), slug: z.string().optional() }),
  z.object({
    type: z.literal("GAME_SCORE"),
    score: z.number().finite().nonnegative(),
    slug: z.string().optional(),
  }),
  z.object({
    type: z.literal("GAME_OVER"),
    score: z.number().finite().nonnegative().optional(),
    slug: z.string().optional(),
  }),
]);
