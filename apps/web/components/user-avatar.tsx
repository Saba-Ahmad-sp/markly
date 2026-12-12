"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/** Profile photo, or the first letter of the name/email when there's no photo or it fails to load. */
export function UserAvatar({
  name,
  email,
  url,
  className,
}: {
  name: string | null;
  email: string | null;
  url: string | null;
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const initial = (name ?? email ?? "?").trim().charAt(0).toUpperCase() || "?";
  const showPhoto = url && url !== failedUrl;
  return (
    <span
      className={cn(
        "relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-muted font-condensed font-bold text-muted-foreground",
        className,
      )}
    >
      {showPhoto ? (
        // biome-ignore lint/performance/noImgElement: tiny avatar from Google or our bucket; next/image adds nothing here
        <img
          src={url}
          alt=""
          referrerPolicy="no-referrer"
          className="size-full object-cover"
          onError={() => setFailedUrl(url)}
        />
      ) : (
        <span aria-hidden>{initial}</span>
      )}
    </span>
  );
}
