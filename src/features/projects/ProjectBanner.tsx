import type { ReactNode } from "react";

/**
 * A project's cover: the header image when it has one, otherwise a soft
 * gradient in the project's color, so every project gets a banner.
 */
export function ProjectBanner({
  image,
  color,
  className = "",
  children,
}: {
  image?: string;
  color: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={`relative overflow-hidden bg-cover bg-center ${className}`}
      style={
        image
          ? { backgroundImage: `url(${image})` }
          : {
              backgroundImage: `radial-gradient(120% 140% at 0% 0%, ${color}cc 0%, ${color}55 45%, transparent 80%), linear-gradient(135deg, ${color}33, ${color}0d)`,
            }
      }
    >
      {children}
    </div>
  );
}
