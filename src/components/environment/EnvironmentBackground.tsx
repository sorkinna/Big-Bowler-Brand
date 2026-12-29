import Image from "next/image";
import { environmentArtwork } from "@/config/environment";
import type { SceneDimensions } from "@/types/environment";

type EnvironmentBackgroundProps = {
  onLoad: (dimensions: SceneDimensions) => void;
};

export default function EnvironmentBackground({
  onLoad,
}: EnvironmentBackgroundProps) {
  return (
    <Image
      className="environment-scene__artwork"
      src={environmentArtwork.src}
      alt={environmentArtwork.alt}
      fill
      unoptimized
      priority
      sizes="100vw"
      onLoad={(event) => {
        onLoad({
          width: event.currentTarget.naturalWidth,
          height: event.currentTarget.naturalHeight,
        });
      }}
    />
  );
}