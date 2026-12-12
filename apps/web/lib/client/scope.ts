export type Scope =
  | { kind: "all" }
  | { kind: "inbox" }
  | { kind: "collection"; id: string; name: string; emoji: string | null };

export function scopeHref(collectionId: string | null | "all"): string {
  if (collectionId === "all") return "/";
  return collectionId ? `/c/${collectionId}` : "/inbox";
}

/** Where a paste lands: the open collection, otherwise Inbox. */
export function scopeTarget(scope: Scope): string | null {
  return scope.kind === "collection" ? scope.id : null;
}

export function scopeName(scope: Scope): string {
  if (scope.kind === "all") return "All links";
  if (scope.kind === "inbox") return "Inbox";
  return scope.name;
}
