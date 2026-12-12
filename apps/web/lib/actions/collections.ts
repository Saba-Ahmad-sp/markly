"use server";

import { type ActionResult, type CollectionDTO, collectionName } from "@markly/shared";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getRepo, NotSignedInError } from "@/lib/data";
import { toCollectionDTO } from "@/lib/data/dto";
import { UserError } from "@/lib/data/types";

async function run<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (err) {
    if (err instanceof z.ZodError)
      return { ok: false, error: err.issues[0]?.message ?? "Check the name and try again." };
    if (err instanceof UserError || err instanceof NotSignedInError) return { ok: false, error: err.message };
    console.error("[markly] collection action failed:", err);
    return { ok: false, error: "Something went wrong. Try again in a moment." };
  }
}

const emoji = z
  .string()
  .trim()
  .max(16)
  .nullable()
  .transform((v) => v || null);

export async function createCollection(name: unknown, icon: unknown = null): Promise<ActionResult<CollectionDTO>> {
  return run(async () => {
    const repo = await getRepo();
    const row = await repo.createCollection(collectionName.parse(name), emoji.parse(icon));
    return toCollectionDTO({ ...row, count: 0 });
  });
}

export async function renameCollection(id: unknown, name: unknown): Promise<ActionResult<null>> {
  return run(async () => {
    const repo = await getRepo();
    await repo.updateCollection(z.uuid().parse(id), { name: collectionName.parse(name) });
    return null;
  });
}

export async function setCollectionEmoji(id: unknown, icon: unknown): Promise<ActionResult<null>> {
  return run(async () => {
    const repo = await getRepo();
    await repo.updateCollection(z.uuid().parse(id), { emoji: emoji.parse(icon) });
    return null;
  });
}

/** Links inside go back to Inbox; they are never deleted with the collection. */
export async function deleteCollection(id: unknown): Promise<ActionResult<null>> {
  return run(async () => {
    const repo = await getRepo();
    await repo.deleteCollection(z.uuid().parse(id));
    return null;
  });
}

/** Moves a collection one place up or down in the sidebar. */
export async function moveCollection(id: unknown, direction: unknown): Promise<ActionResult<null>> {
  return run(async () => {
    const collectionId = z.uuid().parse(id);
    const dir = z.enum(["up", "down"]).parse(direction);
    const repo = await getRepo();
    const list = await repo.listCollections();
    const idx = list.findIndex((c) => c.id === collectionId);
    const swap = list[dir === "up" ? idx - 1 : idx + 1];
    const current = list[idx];
    if (!current || !swap) return null;
    await repo.updateCollection(current.id, { position: swap.position });
    await repo.updateCollection(swap.id, { position: current.position });
    return null;
  });
}
