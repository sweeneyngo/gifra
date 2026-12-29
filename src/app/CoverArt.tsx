"use client";

import { useEffect, useRef, useState } from "react";
import { PawMark } from "./paw";

/**
 * Cover image that shows a faint paw placeholder until the image loads
 * (or permanently, if there's no image). Fill a positioned, sized parent.
 */
export function CoverArt({
  src,
  alt,
  objectPosition,
  phSize = "46%",
  priority = false,
}: {
  src: string | null;
  alt: string;
  objectPosition?: string;
  phSize?: number | string;
  priority?: boolean; // above the fold: load right away, don't wait for JS
}) {
  const [loaded, setLoaded] = useState(priority);
  const imgRef = useRef<HTMLImageElement>(null);

  // If the image finished loading before React hydrated (cache/fast net),
  // onLoad never fires — so reconcile against .complete on mount.
  useEffect(() => {
    const img = imgRef.current;
    if (img?.complete && img.naturalWidth > 0) setLoaded(true);
  }, [src]);

  return (
    <>
      <span className="cover-ph" hidden={!!src && loaded}>
        <PawMark size={phSize} />
      </span>
      {src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={imgRef}
          className="cover-img"
          src={src}
          alt={alt}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          style={{ opacity: loaded ? 1 : 0, objectPosition }}
          onLoad={() => setLoaded(true)}
        />
      )}
    </>
  );
}
