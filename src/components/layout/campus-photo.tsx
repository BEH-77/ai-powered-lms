import type { ReactNode } from "react";
import Image from "next/image";
import { ThemeSwap } from "@/components/layout/logo";
import { cn } from "@/lib/utils";

// Campus photos in public/images/campus/ (made from the originals in
// docs/Design_images, which stay out of Git). next/image serves them as AVIF
// or WebP at the width they are shown at, never wider than the file.
const PHOTOS = {
  /** Wood-panelled lobby: carved cedar ceiling, green armchairs, marble floor. */
  lobby: { src: "/images/campus/lobby.webp", width: 365, height: 547 },
  /** The lobby's carved ceiling rosette and stair. */
  "lobby-ceiling": { src: "/images/campus/lobby-ceiling.webp", width: 365, height: 240 },
  /** The lobby's green armchairs on the inlaid marble floor. */
  "lobby-chairs": { src: "/images/campus/lobby-chairs.webp", width: 365, height: 240 },
  /** The campus under snow: ochre houses, clock tower, terracotta paths. */
  "campus-snow": { src: "/images/campus/campus-snow.webp", width: 678, height: 452 },
  /** The clock tower and the snowy quad. */
  "campus-tower": { src: "/images/campus/campus-tower.webp", width: 365, height: 240 },
} as const;

export type CampusPhotoName = keyof typeof PHOTOS;

/**
 * One campus photo, in black and white with the theme's accent tint. Decorative,
 * so it has an empty alt text. Lazy by default: a photo hidden by the other
 * theme is then never downloaded. `className` sizes the photo's box.
 */
export function CampusPhoto({
  name,
  sizes,
  className,
}: {
  name: CampusPhotoName;
  /** The width the photo is shown at, as for <img sizes>. */
  sizes: string;
  className?: string;
}) {
  const photo = PHOTOS[name];
  return (
    <span className={cn("motion-reveal block overflow-hidden photo-treated", className)}>
      <Image
        src={photo.src}
        width={photo.width}
        height={photo.height}
        sizes={sizes}
        alt=""
        className="size-full object-cover"
      />
    </span>
  );
}

/** Which photo each theme shows in each place. */
export const THEME_PHOTOS = {
  signIn: { cedar: "lobby", winter: "campus-snow" },
  studentHome: { cedar: "lobby-ceiling", winter: "campus-snow" },
  instructorHome: { cedar: "lobby-chairs", winter: "campus-tower" },
} as const satisfies Record<string, { cedar: CampusPhotoName; winter: CampusPhotoName }>;

export type PhotoPlace = keyof typeof THEME_PHOTOS;

/** The current theme's photo for a place; `frame` wraps each photo in its own frame. */
export function ThemedPhoto({
  place,
  sizes,
  className,
  frame,
}: {
  place: PhotoPlace;
  sizes: string;
  className?: string;
  frame: (photo: CampusPhotoName, image: ReactNode) => ReactNode;
}) {
  const names = THEME_PHOTOS[place];
  const render = (name: CampusPhotoName) =>
    frame(name, <CampusPhoto name={name} sizes={sizes} className={className} />);
  return <ThemeSwap cedar={render(names.cedar)} winter={render(names.winter)} />;
}
