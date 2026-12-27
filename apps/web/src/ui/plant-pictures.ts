// Written by packages/plant/model/requires.py.
import blossom0 from "@herpages/plant/pictures/blossom-0.webp";
import blossom1 from "@herpages/plant/pictures/blossom-1.webp";
import blossom2 from "@herpages/plant/pictures/blossom-2.webp";
import blossom3 from "@herpages/plant/pictures/blossom-3.webp";
import heart0 from "@herpages/plant/pictures/heart-0.webp";
import heart1 from "@herpages/plant/pictures/heart-1.webp";
import heart2 from "@herpages/plant/pictures/heart-2.webp";
import heart3 from "@herpages/plant/pictures/heart-3.webp";
import heart4 from "@herpages/plant/pictures/heart-4.webp";
import heart5 from "@herpages/plant/pictures/heart-5.webp";
import heart6 from "@herpages/plant/pictures/heart-6.webp";
import heart7 from "@herpages/plant/pictures/heart-7.webp";
import heart8 from "@herpages/plant/pictures/heart-8.webp";
import heart9 from "@herpages/plant/pictures/heart-9.webp";
import heart10 from "@herpages/plant/pictures/heart-10.webp";
import heart11 from "@herpages/plant/pictures/heart-11.webp";
import heart12 from "@herpages/plant/pictures/heart-12.webp";
import heart13 from "@herpages/plant/pictures/heart-13.webp";
import heart14 from "@herpages/plant/pictures/heart-14.webp";
import heart15 from "@herpages/plant/pictures/heart-15.webp";
import heart16 from "@herpages/plant/pictures/heart-16.webp";
import heart17 from "@herpages/plant/pictures/heart-17.webp";
import heart18 from "@herpages/plant/pictures/heart-18.webp";
import heart19 from "@herpages/plant/pictures/heart-19.webp";
import heart20 from "@herpages/plant/pictures/heart-20.webp";
import heartshade0 from "@herpages/plant/pictures/heart.shade-0.webp";
import heartshade1 from "@herpages/plant/pictures/heart.shade-1.webp";
import heartshade2 from "@herpages/plant/pictures/heart.shade-2.webp";
import heartshade3 from "@herpages/plant/pictures/heart.shade-3.webp";
import heartshade4 from "@herpages/plant/pictures/heart.shade-4.webp";
import heartshade5 from "@herpages/plant/pictures/heart.shade-5.webp";
import heartshade6 from "@herpages/plant/pictures/heart.shade-6.webp";
import heartshade7 from "@herpages/plant/pictures/heart.shade-7.webp";
import heartshade8 from "@herpages/plant/pictures/heart.shade-8.webp";
import heartshade9 from "@herpages/plant/pictures/heart.shade-9.webp";
import heartshade10 from "@herpages/plant/pictures/heart.shade-10.webp";
import heartshade11 from "@herpages/plant/pictures/heart.shade-11.webp";
import heartshade12 from "@herpages/plant/pictures/heart.shade-12.webp";
import heartshade13 from "@herpages/plant/pictures/heart.shade-13.webp";
import heartshade14 from "@herpages/plant/pictures/heart.shade-14.webp";
import heartshade15 from "@herpages/plant/pictures/heart.shade-15.webp";
import heartshade16 from "@herpages/plant/pictures/heart.shade-16.webp";
import heartshade17 from "@herpages/plant/pictures/heart.shade-17.webp";
import heartshade18 from "@herpages/plant/pictures/heart.shade-18.webp";
import heartshade19 from "@herpages/plant/pictures/heart.shade-19.webp";
import heartshade20 from "@herpages/plant/pictures/heart.shade-20.webp";
import patch from "@herpages/plant/room/patch.webp";
import leaves from "@herpages/plant/room/leaves.webp";
import drop from "@herpages/plant/room/drop.webp";

export const KIND = "heart";
/** The pot and then what each leaf adds. */
export const PLANT = [heart0, heart1, heart2, heart3, heart4, heart5, heart6, heart7, heart8, heart9, heart10, heart11, heart12, heart13, heart14, heart15, heart16, heart17, heart18, heart19, heart20].map((picture) => picture.src);
/** The shade the plant throws on the wall behind it with no leaf, one leaf, two leaves and so on. */
export const SHADES = [heartshade0, heartshade1, heartshade2, heartshade3, heartshade4, heartshade5, heartshade6, heartshade7, heartshade8, heartshade9, heartshade10, heartshade11, heartshade12, heartshade13, heartshade14, heartshade15, heartshade16, heartshade17, heartshade18, heartshade19, heartshade20].map((picture) => picture.src);
export const BLOSSOMS = [blossom0, blossom1, blossom2, blossom3].map((picture) => picture.src);
/** Where the sun falls through the window, the shade of the leaves outside it, and a drop of water. */
export const ROOM = { patch: patch.src, leaves: leaves.src, drop: drop.src };
