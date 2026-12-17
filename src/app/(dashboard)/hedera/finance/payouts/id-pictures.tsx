"use client";

import { ExternalLink, ImageOff, Maximize2 } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { IdentitySubmission } from "@/types/hedera";

type Pictures = NonNullable<NonNullable<IdentitySubmission["details"]>["pictures"]>;
type Side = { label: string; src: string };

/**
 * One picture of the ID. Never through next/image's optimiser, which would
 * keep copies of the document in the server's image cache. Live, the link is
 * signed and short-lived, so a sheet left open long enough loses it.
 */
function Picture({ src, alt, large }: { src: string; alt: string; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className="flex h-full flex-col items-center justify-center gap-1.5 p-3 text-center text-xs text-muted-foreground">
        <ImageOff className="size-4" />
        Couldn&apos;t load it. Reload the page: the link may have expired.
      </span>
    );
  }
  return large ? (
    <Image src={src} alt={alt} width={1712} height={1080} unoptimized onError={() => setFailed(true)} className="h-auto max-h-[75vh] w-full rounded-lg object-contain" />
  ) : (
    <Image src={src} alt={alt} fill unoptimized onError={() => setFailed(true)} className="object-contain" />
  );
}

/** The ID's pictures in the payout sheet; each opens large, to read against the details typed beside them. */
export function IdPictures({ pictures, passport, who }: { pictures: Pictures; passport: boolean; who: string }) {
  const [open, setOpen] = useState<Side | null>(null);
  const sides: Side[] = [{ label: passport ? "Photo page" : "Front", src: pictures.front }, ...(pictures.back ? [{ label: "Back", src: pictures.back }] : [])];

  return (
    <>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {sides.map((side) => (
          <figure key={side.label}>
            <button
              type="button"
              onClick={() => setOpen(side)}
              aria-label={`Open the ${side.label.toLowerCase()} large`}
              className="group relative block aspect-[8/5] w-full cursor-zoom-in overflow-hidden rounded-lg border bg-muted outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <Picture src={side.src} alt={`${who}'s ID, ${side.label.toLowerCase()}`} />
              <span className="absolute right-1.5 bottom-1.5 rounded-md bg-background/85 p-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                <Maximize2 className="size-3.5" />
              </span>
            </button>
            <figcaption className="mt-1 text-xs text-muted-foreground">{side.label}</figcaption>
          </figure>
        ))}
      </div>

      <Dialog open={!!open} onOpenChange={(next) => !next && setOpen(null)}>
        <DialogContent className="sm:max-w-4xl">
          {open && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {who}&apos;s ID, {open.label.toLowerCase()}
                </DialogTitle>
              </DialogHeader>
              <Picture key={open.src} src={open.src} alt={`${who}'s ID, ${open.label.toLowerCase()}`} large />
              {/^https?:\/\//.test(open.src) && (
                <a href={open.src} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 justify-self-start text-xs text-signal hover:underline">
                  Open full size
                  <ExternalLink className="size-3" />
                </a>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
