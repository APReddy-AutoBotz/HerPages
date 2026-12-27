# Ownership, licensing and IP decisions

HerPages is an owner-led commercial product concept. The repository being public does not by itself choose an open-source license. No MIT, Apache or other blanket license is added on the owner's behalf in this baseline. The owner should choose code/documentation licensing and contributor terms with appropriate advice before accepting external contributions or distributing a product.

The brand name and tagline reflect the user's selection, not a completed trademark/domain clearance. Conduct clearance in intended markets before material brand spend. Do not treat a GitHub repository name as a registered trademark.

Third-party libraries, fonts, icons, photographs, illustrations, training data and content need an inventory and compatible licenses. Record origin, version, license, permitted use, attribution and restrictions. Never bundle font files from a development environment without verified distribution rights.

### Bundled fonts and pictures

| Font | Origin | License | What was changed |
|---|---|---|---|
| Anek Latin | Ek Type, from the `google/fonts` repository | SIL Open Font License 1.1, no reserved font name | Fixed weights and widths taken from the variable font, unused letters removed, files renamed `AnekText`, `AnekTextBold` and `AnekDisplay` |
| Anek Telugu, regular and semibold | Ek Type, from the npm package `@expo-google-fonts/anek-telugu` 0.4.1 | SIL Open Font License 1.1, no reserved font name | Unused letters removed, files renamed `AnekTelugu` and `AnekTeluguBold` |
| Tiro Telugu, regular and italic | Tiro Typeworks, from the `google/fonts` repository | SIL Open Font License 1.1, no reserved font name | Unused letters removed, files renamed `TiroHers` and `TiroHersItalic` |
| Plants, pots, flowers and app icon | Scans of real plants by Rico Cilliers, James Ray Cock, Rob Tuytel and Amal Kumar, published by [Poly Haven](https://polyhaven.com): `potted_plant_01`, `potted_plant_02`, `potted_plant_04`, `pachira_aquatica_01`, `periwinkle_plant`, `anthurium_botany_01` | [CC0](https://polyhaven.com/license), read on 2026-12-25: any use, also in a product that is sold, and no credit is required. It is given here with thanks | Taken apart, put in other pots, yellow leaves turned green, lit and photographed by the scripts in `packages/plant/model`. The shade of leaves outside the window in `packages/plant/room/leaves.webp` is the pachira again. The window light and the drop of water are not pictures of anything: `room.py` and `drop.py` draw them |

The license texts are beside the files in `apps/mobile/assets/fonts` and `apps/web/src/fonts`. The license allows bundling in a sold product, but not selling the fonts by themselves.

Competitor materials and public opportunity pages are sources, not a license to copy a database or interface. Respect source terms and use official APIs/manual curation until rights are established. No employer/client confidential data, user identities, child records or private conversation exports belong in this public repo.

AI-generated code still needs dependency, IP and security review. Tool access does not prove that every generated asset is exclusively ownable. Keep model/tool use and human review records where material.

Before launch, resolve legal entity, contributor assignment/permission, repository license, brand clearance, content licenses, user-content rights limited to service needs, and processor agreements. Avoid overly broad rights to exploit a girl's private story.
