// The game currently loads assets/car.glb directly; this records its provenance.
export const carAsset = Object.freeze({
  url: 'assets/car.glb',
  name: 'All-Terrain Station Wagon',
  creator: 'Mint (generated with Mint Modeler)',
  source: 'https://mint.gg/free-3d-models/all-terrain-station-wagon',
  license: 'CC0-1.0',
  licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  description: 'Generic blue all-terrain wagon, not a verified BMW G21.',
  originalForwardAxis: '+Z',
  upAxis: '+Y',
  gameRotationY: Math.PI,
  gameLength: 4.25,
  fallback: Object.freeze({
    url: 'assets/car-fallback.glb',
    name: 'Teal City Car',
    creator: 'Mint',
    source: 'https://mint.gg/free-3d-models/teal-city-car',
    license: 'CC0-1.0',
  }),
});

export default carAsset;
