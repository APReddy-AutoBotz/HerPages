import potPlain from "@herpages/plant/pictures/pot-plain.webp";
import flowerPlain from "@herpages/plant/pictures/flower-plain.webp";
import potFirstPages from "@herpages/plant/pictures/pot-first_pages.webp";
import flowerFirstPages from "@herpages/plant/pictures/flower-first_pages.webp";
import potWonder from "@herpages/plant/pictures/pot-wonder.webp";
import flowerWonder from "@herpages/plant/pictures/flower-wonder.webp";
import potBloom from "@herpages/plant/pictures/pot-bloom.webp";
import flowerBloom from "@herpages/plant/pictures/flower-bloom.webp";
import potAura from "@herpages/plant/pictures/pot-aura.webp";
import flowerAura from "@herpages/plant/pictures/flower-aura.webp";
import potHorizon from "@herpages/plant/pictures/pot-horizon.webp";
import flowerHorizon from "@herpages/plant/pictures/flower-horizon.webp";
import potRise from "@herpages/plant/pictures/pot-rise.webp";
import flowerRise from "@herpages/plant/pictures/flower-rise.webp";
import potMomentum from "@herpages/plant/pictures/pot-momentum.webp";
import flowerMomentum from "@herpages/plant/pictures/flower-momentum.webp";
import potRooted from "@herpages/plant/pictures/pot-rooted.webp";
import flowerRooted from "@herpages/plant/pictures/flower-rooted.webp";
import potFlourish from "@herpages/plant/pictures/pot-flourish.webp";
import flowerFlourish from "@herpages/plant/pictures/flower-flourish.webp";
import potEvergreen from "@herpages/plant/pictures/pot-evergreen.webp";
import flowerEvergreen from "@herpages/plant/pictures/flower-evergreen.webp";
import leaf0x195 from "@herpages/plant/pictures/leaf-0-195.webp";
import leaf0x180 from "@herpages/plant/pictures/leaf-0-180.webp";
import leaf0x165 from "@herpages/plant/pictures/leaf-0-165.webp";
import leaf0x150 from "@herpages/plant/pictures/leaf-0-150.webp";
import leaf0x135 from "@herpages/plant/pictures/leaf-0-135.webp";
import leaf0x120 from "@herpages/plant/pictures/leaf-0-120.webp";
import leaf0x105 from "@herpages/plant/pictures/leaf-0-105.webp";
import leaf0x90 from "@herpages/plant/pictures/leaf-0-90.webp";
import leaf0x75 from "@herpages/plant/pictures/leaf-0-75.webp";
import leaf0x60 from "@herpages/plant/pictures/leaf-0-60.webp";
import leaf0x45 from "@herpages/plant/pictures/leaf-0-45.webp";
import leaf0x30 from "@herpages/plant/pictures/leaf-0-30.webp";
import leaf0x15 from "@herpages/plant/pictures/leaf-0-15.webp";
import leaf0x0 from "@herpages/plant/pictures/leaf-0-0.webp";
import leaf0xm15 from "@herpages/plant/pictures/leaf-0-m15.webp";
import leaf1x195 from "@herpages/plant/pictures/leaf-1-195.webp";
import leaf1x180 from "@herpages/plant/pictures/leaf-1-180.webp";
import leaf1x165 from "@herpages/plant/pictures/leaf-1-165.webp";
import leaf1x150 from "@herpages/plant/pictures/leaf-1-150.webp";
import leaf1x135 from "@herpages/plant/pictures/leaf-1-135.webp";
import leaf1x120 from "@herpages/plant/pictures/leaf-1-120.webp";
import leaf1x105 from "@herpages/plant/pictures/leaf-1-105.webp";
import leaf1x90 from "@herpages/plant/pictures/leaf-1-90.webp";
import leaf1x75 from "@herpages/plant/pictures/leaf-1-75.webp";
import leaf1x60 from "@herpages/plant/pictures/leaf-1-60.webp";
import leaf1x45 from "@herpages/plant/pictures/leaf-1-45.webp";
import leaf1x30 from "@herpages/plant/pictures/leaf-1-30.webp";
import leaf1x15 from "@herpages/plant/pictures/leaf-1-15.webp";
import leaf1x0 from "@herpages/plant/pictures/leaf-1-0.webp";
import leaf1xm15 from "@herpages/plant/pictures/leaf-1-m15.webp";

export const POTS = {
  plain: potPlain.src,
  first_pages: potFirstPages.src,
  wonder: potWonder.src,
  bloom: potBloom.src,
  aura: potAura.src,
  horizon: potHorizon.src,
  rise: potRise.src,
  momentum: potMomentum.src,
  rooted: potRooted.src,
  flourish: potFlourish.src,
  evergreen: potEvergreen.src,
};
export const FLOWERS = {
  plain: flowerPlain.src,
  first_pages: flowerFirstPages.src,
  wonder: flowerWonder.src,
  bloom: flowerBloom.src,
  aura: flowerAura.src,
  horizon: flowerHorizon.src,
  rise: flowerRise.src,
  momentum: flowerMomentum.src,
  rooted: flowerRooted.src,
  flourish: flowerFlourish.src,
  evergreen: flowerEvergreen.src,
};

/** Two leaf shapes, each taken every fifteen degrees from 195 down to -15. */
const LEAVES = [
  [leaf0x195, leaf0x180, leaf0x165, leaf0x150, leaf0x135, leaf0x120, leaf0x105, leaf0x90, leaf0x75, leaf0x60, leaf0x45, leaf0x30, leaf0x15, leaf0x0, leaf0xm15],
  [leaf1x195, leaf1x180, leaf1x165, leaf1x150, leaf1x135, leaf1x120, leaf1x105, leaf1x90, leaf1x75, leaf1x60, leaf1x45, leaf1x30, leaf1x15, leaf1x0, leaf1xm15],
];

/** The nearest picture for a leaf, and the few degrees it still has to be turned. */
export function leafSource(angle: number, shape: 0 | 1): { src: string; turn: number } {
  const step = Math.max(0, Math.min(14, Math.round((195 + angle) / 15)));
  return { src: LEAVES[shape]![step]!.src, turn: angle + 195 - step * 15 };
}
