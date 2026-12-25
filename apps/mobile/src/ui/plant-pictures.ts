import type { ImageSourcePropType } from "react-native";
import type { ChapterId } from "@/theme/theme";

/** Rendered once from the models in packages/plant/model and shipped inside the app, so nothing is fetched. */
export const POTS: Record<ChapterId | "plain", ImageSourcePropType> = {
  plain: require("@herpages/plant/pictures/pot-plain.webp"),
  first_pages: require("@herpages/plant/pictures/pot-first_pages.webp"),
  wonder: require("@herpages/plant/pictures/pot-wonder.webp"),
  bloom: require("@herpages/plant/pictures/pot-bloom.webp"),
  aura: require("@herpages/plant/pictures/pot-aura.webp"),
  horizon: require("@herpages/plant/pictures/pot-horizon.webp"),
  rise: require("@herpages/plant/pictures/pot-rise.webp"),
  momentum: require("@herpages/plant/pictures/pot-momentum.webp"),
  rooted: require("@herpages/plant/pictures/pot-rooted.webp"),
  flourish: require("@herpages/plant/pictures/pot-flourish.webp"),
  evergreen: require("@herpages/plant/pictures/pot-evergreen.webp"),
};

export const FLOWERS: Record<ChapterId | "plain", ImageSourcePropType> = {
  plain: require("@herpages/plant/pictures/flower-plain.webp"),
  first_pages: require("@herpages/plant/pictures/flower-first_pages.webp"),
  wonder: require("@herpages/plant/pictures/flower-wonder.webp"),
  bloom: require("@herpages/plant/pictures/flower-bloom.webp"),
  aura: require("@herpages/plant/pictures/flower-aura.webp"),
  horizon: require("@herpages/plant/pictures/flower-horizon.webp"),
  rise: require("@herpages/plant/pictures/flower-rise.webp"),
  momentum: require("@herpages/plant/pictures/flower-momentum.webp"),
  rooted: require("@herpages/plant/pictures/flower-rooted.webp"),
  flourish: require("@herpages/plant/pictures/flower-flourish.webp"),
  evergreen: require("@herpages/plant/pictures/flower-evergreen.webp"),
};

/** Two leaf shapes, each taken every fifteen degrees from 195 down to -15, so that the light always falls from the same side. */
const LEAVES: readonly (readonly ImageSourcePropType[])[] = [
  [
    require("@herpages/plant/pictures/leaf-0-195.webp"),
    require("@herpages/plant/pictures/leaf-0-180.webp"),
    require("@herpages/plant/pictures/leaf-0-165.webp"),
    require("@herpages/plant/pictures/leaf-0-150.webp"),
    require("@herpages/plant/pictures/leaf-0-135.webp"),
    require("@herpages/plant/pictures/leaf-0-120.webp"),
    require("@herpages/plant/pictures/leaf-0-105.webp"),
    require("@herpages/plant/pictures/leaf-0-90.webp"),
    require("@herpages/plant/pictures/leaf-0-75.webp"),
    require("@herpages/plant/pictures/leaf-0-60.webp"),
    require("@herpages/plant/pictures/leaf-0-45.webp"),
    require("@herpages/plant/pictures/leaf-0-30.webp"),
    require("@herpages/plant/pictures/leaf-0-15.webp"),
    require("@herpages/plant/pictures/leaf-0-0.webp"),
    require("@herpages/plant/pictures/leaf-0-m15.webp"),
  ],
  [
    require("@herpages/plant/pictures/leaf-1-195.webp"),
    require("@herpages/plant/pictures/leaf-1-180.webp"),
    require("@herpages/plant/pictures/leaf-1-165.webp"),
    require("@herpages/plant/pictures/leaf-1-150.webp"),
    require("@herpages/plant/pictures/leaf-1-135.webp"),
    require("@herpages/plant/pictures/leaf-1-120.webp"),
    require("@herpages/plant/pictures/leaf-1-105.webp"),
    require("@herpages/plant/pictures/leaf-1-90.webp"),
    require("@herpages/plant/pictures/leaf-1-75.webp"),
    require("@herpages/plant/pictures/leaf-1-60.webp"),
    require("@herpages/plant/pictures/leaf-1-45.webp"),
    require("@herpages/plant/pictures/leaf-1-30.webp"),
    require("@herpages/plant/pictures/leaf-1-15.webp"),
    require("@herpages/plant/pictures/leaf-1-0.webp"),
    require("@herpages/plant/pictures/leaf-1-m15.webp"),
  ],
];

/** The nearest picture for a leaf, and the few degrees it still has to be turned. */
export function leafPicture(angle: number, shape: 0 | 1): { picture: ImageSourcePropType; turn: number } {
  const step = Math.max(0, Math.min(14, Math.round((195 + angle) / 15)));
  return { picture: LEAVES[shape]![step]!, turn: angle + 195 - step * 15 };
}
