# Rotten Taste · credits and rights

The original reference photographs remain private. The app distributes optimized derivatives of the credited assets. No generative artwork or meshes were used.

The [beta rights notice](LICENSE) applies to original work. Keep the creator names, links, applicable licence terms and modification notes with any permitted reuse. The two desk images in the README are screen captures of the running application.

## Poly Haven

All assets below are [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) under [Poly Haven's asset licence](https://polyhaven.com/license). They may be adapted and redistributed without mandatory credit. The licence covers the assets, not the website, preview graphics or unrelated brands. Artist credits and sources follow.

The GLBs in `public/models/` use metre units, Y up and a bottom-centred origin. Processing included grouping and repositioning, vertex welding, geometry quantisation, texture resizing and JPEG encoding. Larger meshes were simplified, preserving UV seams. The client needs no external geometry decoder.

| Local file | Source and artist | Adaptation |
| --- | --- | --- |
| tv.glb | [Television 02](https://polyhaven.com/a/television_02) by Benny Weimer | Retained the original glass, case and button geometry. |
| boombox.glb | [Boombox](https://polyhaven.com/a/boombox) by Thomas Paul Mouilleron | Retained the speaker and chassis materials. |
| gamepad.glb | [Gamepad](https://polyhaven.com/a/gamepad) by Josh Dean | Cable included in bounds. |
| console.glb | [Gaming Console](https://polyhaven.com/a/gaming_console) by Sean Buckley | Simplified shell and lid, retained emission map. |
| plant.glb | [Potted Plant 02](https://polyhaven.com/a/potted_plant_02) by Rico Cilliers | Reduced foliage geometry and maps. |
| pens.glb | [Stationery Supplies](https://polyhaven.com/a/stationery_supplies) by Mateusz Sadek | Arranged loose pens and pencils in and around their cup. |
| lamp.glb | [Desk Lamp Arm 01](https://polyhaven.com/a/desk_lamp_arm_01) by Kuutti Siitonen, rigging by Yann Kervran | Static pose, clamp extends below desk level. |
| books.glb, stack.glb, magazines.glb | [Decorative Book Set 01](https://polyhaven.com/a/decorative_book_set_01) by James Ray Cock | Converted FBX to three groups with 31 distinct CC0 covers, rearranged spines and page texture atlases. Decorative book designs are not catalogue entries. |

The original 1K surfaces and reflected light source in `public/room/` are unchanged apart from filenames.

| Local file | Source and artist |
| --- | --- |
| wood_table_001Diffuse.jpg, wood_table_001nor_gl.jpg | [Wood Table 001](https://polyhaven.com/a/wood_table_001) by Dimitrios Savva and Rico Cilliers |
| plastered_wall_02Diffuse.jpg, plastered_wall_02nor_gl.jpg | [Plastered Wall 02](https://polyhaven.com/a/plastered_wall_02) by Charlotte Baglioni |
| studio_small_08hdri.hdr | [Studio Small 08](https://polyhaven.com/a/studio_small_08) by Sergej Majboroda |

## The Metropolitan Museum of Art

The Met [Open Access programme](https://www.metmuseum.org/about-the-met/policies-and-documents/open-access) makes the public-domain images below available under CC0. The [collection API](https://metmuseum.github.io/) returned `isPublicDomain: true` for all nine records on 10 December 2026. The app uses the original JPEGs under `public/room/` as decorative prints. Attribution is voluntary.

| Local file | Work | Artist |
| --- | --- | --- |
| 36459.jpg | [Peahen and hibiscus](https://www.metmuseum.org/art/collection/search/36459) | Bian Lu |
| 459055.jpg | [The Annunciation](https://www.metmuseum.org/art/collection/search/459055) | Hans Memling |
| 547802.jpg | [The Temple of Dendur](https://www.metmuseum.org/art/collection/search/547802) | Ancient Egypt, maker unrecorded |
| 55738.jpg | [Umezawa Manor in Sagami Province](https://www.metmuseum.org/art/collection/search/55738) | Katsushika Hokusai |
| 436105.jpg | [The Death of Socrates](https://www.metmuseum.org/art/collection/search/436105) | Jacques Louis David |
| 45434.jpg | [Under the Wave off Kanagawa](https://www.metmuseum.org/art/collection/search/45434) | Katsushika Hokusai |
| 436535.jpg | [Wheat Field with Cypresses](https://www.metmuseum.org/art/collection/search/436535) | Vincent van Gogh |
| 437853.jpg | [Venice, from the Porch of Madonna della Salute](https://www.metmuseum.org/art/collection/search/437853) | Joseph Mallord William Turner |
| 45376.jpg | [Tartars Playing Polo](https://www.metmuseum.org/art/collection/search/45376) | Kano Eisen'in Furunobu |

The finished models include precomputed MikkTSpace tangents where normal maps are used. Four vertices on collapsed UV triangles needed a perpendicular basis. Khronos glTF Validator reported zero errors and zero warnings across all ten GLBs, totalling 7,364,544 bytes on disk. This does not measure network transfer or frame rate.

## Original runtime work
The desk, shelves, mug, cables, record and sleeves, DVD cases and disc, paper geometry and contact shadows are authored using geometry and materials in src/room.ts. The television shader adjusts the casing and approximates a side window on the glass. No original photos are embedded. src/sound.ts generates the hum and damped clicks, paper and sleeve sounds at runtime, with no sampled recordings. The interface uses installed system fonts and Lucide SVG icons from lucide-react ([ISC licence and Feather attribution](https://lucide.dev/license)). See node_modules/lucide-react/LICENSE for the distributed notice.

## Printed matter

Wikimedia Commons thumbnails were acquired through imageinfo with the licence field checked on each file. No reference screenshot or recording was used as a texture. The public-domain Japanese woodcuts are cropped into custom paper layouts. Music prints are individually placed above the records. Film posters are printed on locally modelled sleeves with title labels, not reproduced official DVD packaging.

| Asset in public/room | Source | Creator or collection | Licence |
| --- | --- | --- | --- |
| h3.jpg | [File and rights record](https://commons.wikimedia.org/wiki/File:Gust_of_wind._Manga..jpg) | Katsushika Hokusai | Public domain |
| h6.jpg | [File and rights record](https://commons.wikimedia.org/wiki/File:Yamome,_%C5%8Ciko_ga_kairiki_by_Hokusai.jpg) | Katsushika Hokusai | Public domain |
| b1.jpg | [File and rights record](https://commons.wikimedia.org/wiki/File:Billie_Holiday,_Downbeat,_New_York,_N.Y.,_ca._Feb._1947_%28William_P._Gottlieb_04251%29.jpg) | William P. Gottlieb | Public domain |
| j0.jpg | [File and rights record](https://commons.wikimedia.org/wiki/File:%28Portrait_of_Ben_Webster,_Famous_Door,_New_York,_N.Y.,_ca._Oct._1947%29_%28LOC%29_%284843148497%29.jpg) | The Library of Congress | Public domain |
| j4.jpg | [File and rights record](https://commons.wikimedia.org/wiki/File:Johnny_Hodges_and_Al_Sears,_Aquarium,_New_York,_ca._Nov._1946_%28William_P._Gottlieb_04191%29.jpg) | William P. Gottlieb | Public domain |
| r0.jpg | [File and rights record](https://commons.wikimedia.org/wiki/File:Beatles_at_Cleveland_Public_Hall_September_15th_1964.jpg) | Anon.archiver | CC0 |
| w1.jpg | [File and rights record](https://commons.wikimedia.org/wiki/File:W.P.A._concerts_of_unusual_music_LCCN98514344.jpg) | Work Projects Administration Poster Collection | Public domain |
| w2.jpg | [File and rights record](https://commons.wikimedia.org/wiki/File:WPA_Federal_Music_Project_of_New_York_City_presents_free_band_concerts_%28at_the%29_Bronx_County_Building_LCCN98516716.jpg) | Work Projects Administration Poster Collection | Public domain |
| w4.jpg | [File and rights record](https://commons.wikimedia.org/wiki/File:WPA_Federal_Music_Project_of_New_York_City_presents_free_orchestra_%26_band_concerts_LCCN98513651.jpg) | Work Projects Administration Poster Collection | Public domain |
| w6.jpg | [File and rights record](https://commons.wikimedia.org/wiki/File:WPA_Federal_Music_Project_will_present_8_roof_garden_concerts_at_Jamaica_YMCA_LCCN98516757.jpg) | Work Projects Administration Poster Collection | Public domain |
| a2.jpg | [File and rights record](https://commons.wikimedia.org/wiki/File:Buster_keaton_one_week_poster.jpg) | Metro Pictures | Public domain |
| c3.jpg | [File and rights record](https://commons.wikimedia.org/wiki/File:Shoulder_Arms_poster_%28cropped%29.jpg) | ©1918 First National Pictures | Public domain |
| a4.jpg | [File and rights record](https://commons.wikimedia.org/wiki/File:Poster_for_The_Cameraman_%281928%29.jpg) | Employee(s) of MGM | Public domain |
| d2.jpg | [File and rights record](https://commons.wikimedia.org/wiki/File:Miss_Bluebeard_%281925%29_poster.jpg) | Famous Players–Lasky Corporation | Public domain |
| a0.jpg | [File and rights record](https://commons.wikimedia.org/wiki/File:Buster_Keaton_-_The_Navigator_film_poster.jpg) | MGM | Public domain |
| a3.jpg | [File and rights record](https://commons.wikimedia.org/wiki/File:Our_Hospitality_%281923%29_Poster.jpg) | Metro Pictures | Public domain |
| c0.jpg | [File and rights record](https://commons.wikimedia.org/wiki/File:A_Dog%27s_Life_1918_poster.jpg) | Unknown author | Public domain |
| e6.jpg | [File and rights record](https://commons.wikimedia.org/wiki/File:Underworld_%281927%29_one-sheet_poster.jpg) | Paramount Pictures | Public domain |
| a1.jpg | [File and rights record](https://commons.wikimedia.org/wiki/File:Buster_Keaton_in_The_General;_poster.jpg) | Unknown artistUnknown artist | Public domain |

The refined desk also uses Poly Haven's [Wood Table 001](https://polyhaven.com/a/wood_table_001) roughness channel by Dimitrios Savva and Rico Cilliers, CC0, unmodified 1K JPEG at public/room/wood_table_001Rough.jpg. Verified against the asset API checksum. The nine licensed film prints above also serve as local posters keyed to their exact Wikidata entities in src/film-selection.ts. Neither the poster files nor catalogue titles are saved as user activity by default.

Refined reflection map public/room/studio-prefilter.bin is derived from the credited CC0 Studio Small 08 HDR. scripts/light.mjs and scripts/light-browser.js use the pinned Three.js PMREM generator offline, preserve all six roughness levels and downsample each linear face by 2 before writing RGBA half-floats (1,048,320 bytes). Run `node scripts/light.mjs` with the preview and local Playwright environment available, then build. The original mode and failed-file fallback use the full HDR. No service or uploaded data is involved.

## Figures, scenes and lettering

The Relay side figures are original sculpts. The centre figure uses the following source.

Centre shelf study · Sakurada Fumiriya by pixiv / VRoid Project, [CC0](https://vroid.pixiv.help/hc/en-us/articles/360014788554-Sakurada-Fumiriya). [Source mirror](https://opengameart.org/content/vroid-studio-cc0-models), sakurada_fumiriya.zip SHA256 f3c53eea11398c7ed650d686a1e19e0823122068280ed4adc8105c9913e9fc66. Pose, clothing, finishes and accessories were adapted for display.

The video shop, sleeves and games bench use original scene work. The film posters above supply the video shop’s printed decoration. The office scan is credited below. The wordmark uses original vector paths. System lettering is rasterised. No system font files are distributed.

## Catalogue attribution

TVmaze data is subject to [CC BY-SA](https://www.tvmaze.com/api#licensing). Artwork, trademarks and linked provider data retain their own rights. See [RAWG](https://rawg.io/), [MusicBrainz](https://musicbrainz.org/), [Open Library](https://openlibrary.org/), [MyAnimeList](https://myanimelist.net/), [Kitsu](https://kitsu.io/), [Wikidata](https://www.wikidata.org/) and the [Cover Art Archive](https://coverartarchive.org/). This product uses TMDB and the TMDB APIs but is not endorsed, certified, or otherwise approved by TMDB.


The official [TMDB attribution mark](https://www.themoviedb.org/about/logos-attribution) is supplied separately for authorised application builds. When installed, the unmodified blue short logo appears in Credits with the non-endorsement notice for TMDB access or saved TMDB records. No TMDB poster is bundled.

The [TMDB API terms](https://www.themoviedb.org/api-terms-of-use) and [branding guidance](https://developer.themoviedb.org/docs/faq) govern the attribution mark. Keep it beside the notice in Credits and subordinate to the application name. There is no independent grant here to reuse the logo. The curated album list contains Wikidata facts and external artwork links. The linked cover images retain their own rights.

## Manga shop

Manga study • Wood Floor Worn by Dimitrios Savva (Poly Haven, CC0). Yuji Syuku lettering by The Yuji Project Authors, SIL OFL 1.1, rasterised.

Manga prints · Utagawa Kuniyoshi, The Metropolitan Museum of Art Open Access (CC0), adapted into original shop flyers.

### Interior animation

Sendagaya Shino (千駄ヶ谷篠, 4537789756845150029) and Bibi (ビビ_WSU, 7057403092053516903) by VRoidプロジェクト appear as an animated, composited WebM. Both source files specify [custom VRoid Hub permissions](https://hub.vroid.com/license?allowed_to_use_user=everyone&characterization_allowed_user=everyone&corporate_commercial_use=allow&credit=unnecessary&modification=allow&personal_commercial_use=profit&redistribution=allow&sexual_expression=allow&version=1&violent_expression=allow) allowing modification and redistribution. The source VRMs remain private.

- [Yuji Syuku](https://github.com/google/fonts/tree/main/ofl/yujisyuku) © 2021 The Yuji Project Authors, SIL OFL 1.1. Rasterised lettering only. No font binary shipped. YujiSyuku-Regular.ttf is brush.ttf alongside OFL.txt locally.

- Twenty Utagawa Kuniyoshi prints from [The Met Open Access](https://www.metmuseum.org/about-the-met/policies-and-documents/open-access) used for original Japanese event advertisements, illustration layouts, bookbinding details and ceiling prints. Each object returned isPublicDomain true. CC0 permits redistribution and derivatives, no attribution required. Object IDs 44999, 45282, 45281, 40352, 55743, 45286, 58014, 36688, 45005, 56684, 57016, 54384, 37194, 45284, 36709, 55050, 36695, 45235, 51084 and 45287. Append ID to https://www.metmuseum.org/art/collection/search/ for individual records.

### Retired street animation

Manga study • street animation, adapted and rendered with changes to scale, timing, shading, floor contact and foreground masking. All three original models under Creative Commons Attribution 4.0 https://creativecommons.org/licenses/by/4.0/
Free 018 Kana Walk by ddd (endonoriko) https://sketchfab.com/3d-models/f465652729944a66aed790cd88fa0b0f
Mia Walking by Instinto Ideal Studio https://sketchfab.com/3d-models/2b6ec396e7fe4eaeb784e0e566d72cc0
FATHER Walking From Mixamo by lukuta https://sketchfab.com/3d-models/560dfa0f02e44e9a84c487579a7c076c
Source motion via Adobe Mixamo.

## Movies

Female smokeing by Guenter Chao
https://sketchfab.com/3d-models/female-smokeing-b7459637a7384685b925c44604f73629
https://sketchfab.com/Guenter_chao (embedded author URL https://sketchfab.com/guenterCG)
Creative Commons Attribution 4.0 International (CC BY 4.0)
https://creativecommons.org/licenses/by/4.0/
Optimized and adapted for the Rotten Taste website, including environmental integration and animation effects.

## Manga store field recordings · Freesound · CC0 1.0
https://creativecommons.org/publicdomain/zero/1.0/
Edited, filtered, levelled and converted to mono MP3 for the store.

alley — Ambient sound of shops in Japan — jrussell_tm https://freesound.org/people/jrussell_tm/sounds/789672/
hiroo — Tokyo - Hiroo street — manuke https://freesound.org/people/manuke/sounds/315898/
room — room tone small space quiet.flac — kyles https://freesound.org/people/kyles/sounds/637808/
leaves — Soft Wind in the Trees - Leaves rustle — Borgory https://freesound.org/people/Borgory/sounds/751473/
sparrows — Sparrows01.wav — Kimskell https://freesound.org/people/Kimskell/sounds/628949/
crow — Crow Call — qubodup, from nigelcoop's CC0 crow.wav https://freesound.org/people/qubodup/sounds/813114/
bicycle — Bicycle passing.aif — beskhu https://freesound.org/people/beskhu/sounds/276001/
bell — Bicycle Bell — IENBA https://freesound.org/people/IENBA/sounds/485072/
furin — Furin japanese wind chime.wav — ayustat2001 https://freesound.org/people/ayustat2001/sounds/501168/

## Margaery on the desk

[Sleeping Cat On The Bed 1 – 3D scan](https://sketchfab.com/3d-models/sleeping-cat-on-the-bed-1-3d-scan-ae07a741be6944e8ba5e2657069d3aaf) by [Alben Tan (albentan2012)](https://sketchfab.com/albentan2012), [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/).
Rotten Taste adapted the scanned bedding into a thin folded layer, recalculated normals, shaded the fabric edges, quantized geometry, compacted indices and added a local breathing morph. The original photographic texture is retained with a matte material and warm desk lighting.

## Homepage Music

“Clair de Lune” — composed by Claude Debussy, performed by Laurens Goedhart, licensed under CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/).
[2011 recording on Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Clair_de_lune_%28Claude_Debussy%29_Suite_bergamasque.ogg) · [Original performance source](https://soundcloud.com/laurensgoedhart/claude-debussys-clair-de-lune). Ogg encoding by akaniji.
The web playback process uses variable-bitrate MP3 with 50 ms and 350 ms edge fades for looping. Playback applies adjustable gain and navigation fades. Pitch and tempo are unchanged.

## TV Shows · Room Office

[Room Office](https://sketchfab.com/3d-models/room-office-df0f5391fa1840d8907e002fe4cf6b57) by Louis Meier / Hybrid Reality Research (sander-zh in the GLB metadata), ETH Wahlfach Meet & Eat. Licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
The project owner captured a screenshot of this same model from [Hybrid Reality Research](https://sketchfab.com/hybridreality). The screenshot guided the camera angle and composition, and the adaptation projects detail from it onto the scan. It repairs gaps in the blinds and below the desk, replaces the laptop with a television and adds day and night lighting, desk shadows and interactive screen illumination.


## Icons

Lucide React includes the following notices.

```
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The following Lucide icons are derived from the Feather project:

airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out

The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

```
