export const mapPhotos = [
  {
    file: 'station.jpg', title: 'Железнодорожный вокзал', author: 'урал ф.',
    point: [53.935132, 53.896407],
    source: 'https://yandex.com/maps/101543/priyutovo/?l=pht&photos%5Bid%5D=7efivvJ9HN47ElZ4BEnU6A&photos%5Boid%5D=img_41059470%3A269450&photos%5Bpoint%5D=53.935132%2C53.896407',
  },
  {
    file: 'square.jpg', title: 'Панорама площади', author: 'BAGI R.',
    point: [53.930242, 53.902164],
    source: 'https://yandex.com/maps/101543/priyutovo/?l=pht&photos%5Bid%5D=zFzPX6ZkzHG9BK4PaOY4pw&photos%5Boid%5D=img_85740366%3A227415&photos%5Bpoint%5D=53.930242%2C53.902164',
  },
  {
    file: 'brick-building.jpg', title: 'Кирпичное здание', author: 'урал ф.',
    point: [53.935908, 53.904670],
    source: 'https://yandex.com/maps/101543/priyutovo/?l=pht&photos%5Bid%5D=gWJaucLiNFg-fZc14VAEnA&photos%5Boid%5D=img_41059470%3A269461&photos%5Bpoint%5D=53.935908%2C53.904670',
  },
  {
    file: 'district.jpg', title: 'Панорама жилого района', author: 'BAGI R.',
    point: [53.929553, 53.906928],
    source: 'https://yandex.com/maps/101543/priyutovo/?l=pht&photos%5Bid%5D=y7e98JS8k98mGpw8oeAUlQ&photos%5Boid%5D=img_85740366%3A227416&photos%5Bpoint%5D=53.929553%2C53.906928',
  },
  {
    file: 'lane.jpg', title: 'Улица между домами', author: 'BAGI R.',
    point: [53.932127, 53.904600],
    source: 'https://yandex.com/maps/101543/priyutovo/?l=pht&photos%5Bid%5D=bi_iSvnMXOigkZGWhG9MQA&photos%5Boid%5D=img_85740366%3A227417&photos%5Bpoint%5D=53.932127%2C53.904600',
  },
  {
    file: 'market.jpg', title: 'Магазин «Экономаркет»', author: 'Кристина Симонова',
    point: [53.927959, 53.907481],
    source: 'https://yandex.com/maps/101543/priyutovo/?l=pht&photos%5Bid%5D=9r8KlPnrLDLYBucoLE0&photos%5Boid%5D=9r8KlPnrLDLYBucoLE0&photos%5Bpoint%5D=53.927959%2C53.907481',
  },
  {
    file: 'courtyard.jpg', title: 'Двор многоквартирного дома', author: 'Михаил Матвеев',
    point: [53.932806, 53.902177],
    source: 'https://yandex.com/maps/101543/priyutovo/?l=pht&photos%5Bid%5D=7cL4S_BsMplkGPYrS4Z9jQ&photos%5Boid%5D=img_6288722%3A962116&photos%5Bpoint%5D=53.932806%2C53.902177',
  },
];

export function projectPhotoPoint([lon, lat], [originLat, originLon]) {
  return [(lon - originLon) * 111320 * Math.cos(originLat * Math.PI / 180),
    -(lat - originLat) * 111320];
}

export function photoAtScreenPoint(photos, project, x, y, radius = 12) {
  let closest = null, distance = radius;
  for (const photo of photos) {
    const [px, py] = project(photo.worldPoint);
    const next = Math.hypot(px - x, py - y);
    if (next <= distance) { closest = photo; distance = next; }
  }
  return closest;
}
