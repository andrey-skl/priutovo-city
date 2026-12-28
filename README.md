# Priyutovo Drive

A small, browser-playable third-person walking and driving prototype set around Priyutovo railway station, Bashkortostan.

## Run

Requires Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev
```

Open the local address printed by Vite. The game interface is in Russian. Click **Начать игру**, then use **WASD** to move or drive, **Shift** to run, **Space** to brake, **E** to enter or exit the car, drag the mouse to look around, and **R** to return to the station. While driving, the camera follows the car as it turns.

Press **M** to open the full-screen map. Zoom with the wheel or buttons, drag to pan, and click a point to move the active character or car there. A click inside a building chooses a nearby free position. The game is paused while the map is open; press **M** or **Esc** to close it.

Blue numbered markers identify individually reconstructed buildings and the entrance monument. Click a marker, or use the keyboard-accessible **Достопримечательности** list and **ПЕРЕЙТИ** button, to travel to it. Building markers use their mapped footprints; the monument uses its modeled location. When markers overlap at a small scale, zoom in or use the list.

On the map, select **ФОТО** to show photo markers. Click a marker or choose a photograph from the list to view it and its source; clicking elsewhere still moves the player.

The GitHub Pages workflow builds and publishes the game on pushes to `main`.

## Place and sources

The road, railway and building footprints come from an OpenStreetMap extract covering the settlement and some outlying areas, including the western entrance. Coverage follows the settlement-council boundary's bounding box, extended west, but is limited by the detail mapped in OpenStreetMap; it is not guaranteed to include every street or building. Coordinates use the original station-area origin (latitude 53.89722, longitude 53.93778). Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the ODbL. Rebuild with `python3 scripts/build-map.py --download public/map.json`, or use `python3 scripts/build-map.py input.osm public/map.json` with a local XML extract. The script clips roads and railway to the coverage box and omits buildings crossing its boundary; OpenStreetMap data may change over time.

The road crossing the railway at Komsomolskaya Street is represented by a drivable concrete overpass, with approximate heights and structural details. Walking and driving follow the ramps; movement beneath the bridge remains at ground level. Stationary, procedurally modeled freight wagons occupy mapped sidings and spurs near the station; their particular types and positions are illustrative.

Street surfaces follow mapped gravel/ground tags where available, with varied asphalt, damaged patches, dirt shoulders, trees and bushes inspired by the supplied [lane](https://yandex.com/maps/101543/priyutovo/?l=pht&photos%5Bid%5D=bi_iSvnMXOigkZGWhG9MQA&photos%5Bpoint%5D=53.932127%2C53.904600), [district](https://yandex.com/maps/101543/priyutovo/?l=pht&photos%5Bid%5D=y7e98JS8k98mGpw8oeAUlQ&photos%5Bpoint%5D=53.929553%2C53.906928), and [shop](https://yandex.com/maps/101543/priyutovo/?l=pht&photos%5Bid%5D=9r8KlPnrLDLYBucoLE0&photos%5Bpoint%5D=53.927959%2C53.907481) photographs. Individual potholes, vegetation and unknown road surfaces are illustrative, not surveyed; road damage is visual rather than a physics simulation. Traffic follows a simplified graph of public through streets, not every mapped road, and pauses with the map.

The Tikhvin church at Ostrovskogo Street 27 and the Priyutovsky sports complex at Pervomayskaya Street 20 use approximate procedural models informed by photographs found through Yandex Images; their placement follows their OpenStreetMap footprints. Their photographs are not included as game textures. The surrounding district was also researched using aerial photographs by Matveev Mikhail, available on Wikimedia Commons under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), including [the central square](https://commons.wikimedia.org/wiki/File:Приютово_площадь.jpg) and [the courtyards](https://commons.wikimedia.org/wiki/File:Дворы_Приютово.jpg). These aerial images record the camera location, not the precise position of each building.

The station and the culture house on Karl Marx Street 12 are modeled from photographs on their mapped footprints. The station uses a [photograph](https://commons.wikimedia.org/wiki/File:Станция_Приютово_Куйбышевской_железной_дороги.JPG) by Zac Allan, released to the public domain, as a reference. The culture house and the entrance monument are based on photographs supplied by the user. The monument is placed at the [user-provided location](https://yandex.com/maps/-/CXt-JFO0); its dimensions and orientation are approximate. The culture house's rear wings, square, and statue are simplified. Platform outlines follow the map; railway sleepers and overhead equipment are approximations, not surveyed positions. Two mapped apartment blocks on Lenin Street near Sverdlov Street have five-storey proportions and green-and-white balconies informed by the street references. Small residential buildings use varied, photo-informed styles, including on Gorky Street, but their individual appearances are inferred rather than verified. These reconstructions are not exact; other buildings, vegetation and terrain are generic approximations. See the [Priyutovo article](https://ru.wikipedia.org/wiki/Приютово_(Башкортостан)) for background.

Three adjacent homes on Gorky Street share a photo-informed architectural design. A wooden house across the street and its picket fence are also modeled from a photograph. The other small houses use varied procedural timber, brick and plaster finishes, and apartment blocks have simplified projecting balconies; these are not verified appearances of individual buildings. Fences form continuous rows along both sides of the mapped Gorky street, with openings for intersecting roads; farther addressed buildings beyond the mapped road retain individual fences. Approximate rows of metal and wooden fences are also generated where houses can be matched to named roads elsewhere, with openings for roads and mapped buildings. Coverage depends on map data and is not complete. Fence colours and boundaries, and the continuous above-ground gas pipe along the mapped street, are approximations rather than surveyed positions. The three-storey height and pale facade of the music school at [Pervomayskaya 8A](https://2gis.ru/geo/70030076466110877) are informed by its 2GIS listing and photograph; its roof and details remain simplified. No 2GIS photographs are included as game textures. Other building heights use mapped floor counts where available and estimates otherwise.

Winter dashcam screenshots from Yandex Maps' Mirrors layer (not 360° panoramas) were used as private references and are not included in the game. Seven photographs supplied by the user via Yandex Maps are included in the map's photo viewer, with their displayed author names and source links. The user stated that they have the rights to these images. Markers use the `photos[point]` coordinates in the supplied links; these are photo points, not necessarily the locations of the depicted buildings.

Photo-derived textures are also used in the world: the station sign and roof, the culture house's windows, the brickwork and «Версаль» sign at 50 лет ВЛКСМ 24, and the signs on the modeled «Экономаркет» at 50 лет ВЛКСМ 32/1. Ground from the lane photograph is used on a nearby service lane, and brick from the courtyard photograph on Карла Маркса 9; these two matches are approximate, not confirmed identifications of the photographed locations. The photograph of the two-storey institutional building has not been applied to a building because its location could not be verified. No Gorky Street houses were changed.

The generic sky and surface materials are CC0 assets from Poly Haven: [sky](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky), [grass](https://polyhaven.com/a/grass_ground), [asphalt](https://polyhaven.com/a/asphalt_02), [pavement](https://polyhaven.com/a/concrete_pavement), [plaster](https://polyhaven.com/a/white_plaster_rough_01), [roof](https://polyhaven.com/a/grey_roof_tiles), [bark](https://polyhaven.com/a/metasequoia_bark), and [leaves](https://polyhaven.com/a/tree_small_02). The [person](https://mint.gg/free-3d-models/realistic-man) and saved, unused [fallback car](https://mint.gg/free-3d-models/teal-city-car) models are CC0 from Mint.

The white car is [VAZ-2106 Lada High quality exterior](https://sketchfab.com/3d-models/vaz-2106-lada-high-quality-exterior-5bdbe388fea746deaca54a9d52047de8) by Dester, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The supplied FBX was adapted by removing displaced duplicate parts, adjusting materials and scale, animating the wheels, substituting missing texture references, and cropping a supplied texture for the side indicators.

Traffic uses [LADA 2107](https://sketchfab.com/3d-models/lada-2107-31201f80892b404a8e49c272490a664c) and [Renault Logan](https://sketchfab.com/3d-models/renault-logan-f5ae16799df040d88ad155fb3fc7aacb) by tiunov.se, both [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), obtained as [compressed GLBs](https://github.com/pedrosoandre/carros/tree/e51f72746a6adf84836aef63aebc2a3c4968bf05/assets). They are rescaled, batched and their separate wheels animated. [1980s Boxy Sedan](https://mint.gg/free-3d-models/1980s-boxy-sedan) and [1990s Family Sedan](https://mint.gg/free-3d-models/1990s-family-sedan) are CC0 models by Mint, rescaled for traffic. The additional [damaged-road texture](https://polyhaven.com/a/road_damaged) is CC0 from Poly Haven; the photographic damage decal is cropped from ambientCG's CC0 [Asphalt Damage Set 001](https://ambientcg.com/view?id=AsphaltDamageSet001).

## Priyutovo photo references

The following reference photographs are by **П.Г. Кабанов**, [Фотопланета](https://foto-planeta.com). They are not included in the repository or production game. [The site's rules](https://foto-planeta.com/p/rules.html) require the author's name, the project name and a direct, active, indexable link to its homepage for online use; they state that authors retain copyright. Check permission for adaptations before using them as game textures.

| File | Subject and source |
| --- | --- |
| `495096.jpg` | [Village administration](https://foto-planeta.com/photo/495096.html) |
| `495097.jpg` | [Bathhouse and fire tower](https://foto-planeta.com/photo/495097.html) |
| `495099.jpg` | [School No. 4](https://foto-planeta.com/photo/495099.html) |
| `495100.jpg` | [School No. 5](https://foto-planeta.com/photo/495100.html) |
| `495101.jpg` | [Railway station](https://foto-planeta.com/photo/495101.html) |
| `495106.jpg` | [View from the railway bridge](https://foto-planeta.com/photo/495106.html) |
| `496718.jpg` | [View towards southern Priyutovo](https://foto-planeta.com/photo/496718.html) |
| `496719.jpg` | [Station platform](https://foto-planeta.com/photo/496719.html) |
| `496733.jpg` | [Karl Marx Street](https://foto-planeta.com/photo/496733.html) |
| `496744.jpg` | [Mosque at dusk](https://foto-planeta.com/photo/496744.html) |
| `496762.jpg` | [Former canteen on Lenin Street](https://foto-planeta.com/photo/496762.html) |
