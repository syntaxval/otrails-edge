import {
  type ActivitySummary,
  type DatasetSummary,
  type LiveTracksGeoJson,
  mergeBboxes,
} from "../types";

export interface LivePointsGeoJson {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    properties: {
      id: string;
      user: string;
      activityType: string;
      country: string | null;
    };
    geometry: {
      type: "Point";
      coordinates: [number, number];
    };
  }[];
}

export interface DemoPreset {
  id: string;
  label: string;
  subtitle: string;
  country: string;
  activityType: string;
  recommend3d?: boolean;
  bbox: [number, number, number, number];
}

interface RawDemoTrack {
  id: string;
  name: string;
  activityType: string;
  country: string;
  startTime: string;
  distanceM: number;
  durationS: number;
  elevationGainM: number;
  coordinates: [number, number][];
}

const RAW_DEMO_TRACKS: RawDemoTrack[] = [
  // 1. Switzerland — Oeschinensee Alpine Panorama Nature Loop (Kandersteg, Bernese Oberland)
  {
    id: "demo-swiss-oeschinensee",
    name: "Oeschinensee Panorama Loop",
    activityType: "hiking",
    country: "CH",
    startTime: "2025-07-19T08:20:00Z",
    distanceM: 8940,
    durationS: 11700,
    elevationGainM: 585,
    coordinates: [
      [7.7072, 46.4988],
      [7.7098, 46.4996],
      [7.7124, 46.5008],
      [7.7149, 46.5015],
      [7.7176, 46.5012],
      [7.7198, 46.5021],
      [7.7219, 46.5034],
      [7.7236, 46.5048],
      [7.7259, 46.5059],
      [7.7284, 46.5067],
      [7.7311, 46.5071],
      [7.7338, 46.5068],
      [7.7364, 46.5061],
      [7.7389, 46.5053],
      [7.7412, 46.5042],
      [7.7436, 46.5031],
      [7.7458, 46.5018],
      [7.7475, 46.5002],
      [7.7484, 46.4986],
      [7.7472, 46.4971],
      [7.7451, 46.4962],
      [7.7428, 46.4959],
      [7.7405, 46.4964],
      [7.7386, 46.4955],
      [7.7364, 46.4948],
      [7.7341, 46.4945],
      [7.7318, 46.4951],
      [7.7295, 46.4958],
      [7.7273, 46.4966],
      [7.7254, 46.4979],
      [7.7232, 46.4988],
      [7.7209, 46.4991],
      [7.7185, 46.4986],
      [7.7161, 46.4979],
      [7.7138, 46.4973],
      [7.7115, 46.4975],
      [7.7091, 46.4981],
      [7.7072, 46.4988],
    ],
  },

  // 2. USA — Manhattan Street-Grid Walk + Central Park Winding Loop
  {
    id: "demo-manhattan-walk",
    name: "Midtown Grid & Central Park Walk",
    activityType: "walking",
    country: "US",
    startTime: "2025-10-11T14:10:00Z",
    distanceM: 7620,
    durationS: 6180,
    elevationGainM: 42,
    coordinates: [
      // Start near Bryant Park (42nd & 6th Ave)
      [-73.9838, 40.7549],
      // North up 6th Ave to 47th St
      [-73.9814, 40.7582],
      // East along 47th St to 5th Ave (Rockefeller)
      [-73.9786, 40.7570],
      // North up 5th Ave to 51st St
      [-73.9767, 40.7596],
      // West along 51st St to 6th Ave
      [-73.9795, 40.7608],
      // North up 6th Ave to 54th St
      [-73.9781, 40.7628],
      // East along 54th St to 5th Ave
      [-73.9753, 40.7616],
      // North up 5th Ave to 57th St
      [-73.9739, 40.7636],
      // East along 57th St to Madison Ave
      [-73.9722, 40.7629],
      // North up Madison Ave to 59th St
      [-73.9712, 40.7642],
      // West along 59th St (Central Park South) to Grand Army Plaza
      [-73.9731, 40.7650],
      // Enter Central Park — winding path around The Pond
      [-73.9737, 40.7662],
      [-73.9746, 40.7671],
      [-73.9754, 40.7680],
      [-73.9744, 40.7691],
      // The Mall & Literary Walk
      [-73.9732, 40.7703],
      [-73.9722, 40.7717],
      [-73.9713, 40.7731],
      // Bethesda Terrace & Fountain
      [-73.9708, 40.7741],
      // West along The Lake to Bow Bridge
      [-73.9719, 40.7751],
      [-73.9731, 40.7757],
      [-73.9742, 40.7752],
      // Winding through The Ramble & West Drive edge
      [-73.9756, 40.7744],
      [-73.9765, 40.7732],
      // South past Sheep Meadow
      [-73.9758, 40.7719],
      [-73.9763, 40.7706],
      [-73.9776, 40.7698],
      [-73.9791, 40.7692],
      // Curve down toward Columbus Circle
      [-73.9804, 40.7684],
      [-73.9814, 40.7677],
      // South down Broadway / 8th Ave edge to 57th St
      [-73.9826, 40.7664],
      // East on 57th St back toward 7th Ave
      [-73.9799, 40.7653],
    ],
  },

  // 3. Thailand — Queen Sirikit & Rot Fai Park Morning Run (Bangkok)
  {
    id: "demo-bangkok-queen-sirikit",
    name: "Queen Sirikit Park Morning Run",
    activityType: "running",
    country: "TH",
    startTime: "2025-11-04T06:15:00Z",
    distanceM: 6420,
    durationS: 2040,
    elevationGainM: 14,
    coordinates: [
      // Start near Queen Sirikit Park south entrance
      [100.5504, 13.8042],
      [100.5515, 13.8048],
      [100.5523, 13.8058],
      [100.5521, 13.8071],
      [100.5512, 13.8080],
      [100.5502, 13.8087],
      // Bridge across into Rot Fai (Wachirabenchathat) Park loop
      [100.5508, 13.8099],
      [100.5521, 13.8108],
      [100.5536, 13.8115],
      [100.5551, 13.8124],
      [100.5562, 13.8136],
      [100.5564, 13.8150],
      [100.5556, 13.8162],
      [100.5542, 13.8168],
      [100.5526, 13.8166],
      [100.5513, 13.8157],
      [100.5505, 13.8144],
      [100.5498, 13.8130],
      [100.5492, 13.8116],
      [100.5488, 13.8102],
      // Return into Queen Sirikit Park western lotus ponds
      [100.5489, 13.8088],
      [100.5493, 13.8074],
      [100.5486, 13.8062],
      [100.5485, 13.8049],
      [100.5494, 13.8041],
      [100.5504, 13.8042],
      // Second inner garden figure-8 loop
      [100.5511, 13.8051],
      [100.5516, 13.8063],
      [100.5509, 13.8073],
      [100.5499, 13.8076],
      [100.5494, 13.8066],
      [100.5497, 13.8054],
      [100.5504, 13.8042],
    ],
  },

  // 4. Australia — Gold Coast Tennis Courts (Queens Park Tennis Centre, Southport)
  {
    id: "demo-gold-coast-tennis",
    name: "Gold Coast Clay & Hard Court Match",
    activityType: "tennis_v2",
    country: "AU",
    startTime: "2025-09-14T07:45:00Z",
    distanceM: 2860,
    durationS: 5100,
    elevationGainM: 0,
    coordinates: [
      [153.4092, -27.9736],
      [153.4095, -27.9735],
      [153.4094, -27.9738],
      [153.4097, -27.9737],
      [153.4093, -27.9739],
      [153.4096, -27.9736],
      [153.4091, -27.9737],
    ],
  },

  // 5. Poland — Morskie Oko & Czarny Staw Alpine Ridge (Tatra Mountains)
  {
    id: "demo-tatra-ridge-hike",
    name: "Morskie Oko & Czarny Staw Loop",
    activityType: "hiking",
    country: "PL",
    startTime: "2025-08-03T07:50:00Z",
    distanceM: 10850,
    durationS: 12600,
    elevationGainM: 690,
    coordinates: [
      [20.1021, 49.2554],
      [20.1012, 49.2521],
      [20.0998, 49.2484],
      [20.0991, 49.2446],
      [20.0974, 49.2408],
      [20.0956, 49.2371],
      [20.0949, 49.2332],
      [20.0934, 49.2294],
      [20.0912, 49.2256],
      [20.0894, 49.2219],
      [20.0878, 49.2182],
      [20.0852, 49.2145],
      [20.0824, 49.2112],
      [20.0796, 49.2078],
      [20.0764, 49.2046],
      [20.0738, 49.2018],
      [20.0715, 49.1992],
      // Loop around Morskie Oko & climb up to Czarny Staw
      [20.0702, 49.1968],
      [20.0714, 49.1942],
      [20.0739, 49.1924],
      [20.0768, 49.1912],
      [20.0794, 49.1926],
      [20.0786, 49.1954],
      [20.0761, 49.1976],
      [20.0734, 49.1994],
      [20.0715, 49.1992],
    ],
  },
];

function computeBbox(
  coords: [number, number][]
): [number, number, number, number] {
  let minLon = coords[0][0];
  let minLat = coords[0][1];
  let maxLon = coords[0][0];
  let maxLat = coords[0][1];
  for (const [lon, lat] of coords) {
    if (lon < minLon) minLon = lon;
    if (lat < minLat) minLat = lat;
    if (lon > maxLon) maxLon = lon;
    if (lat > maxLat) maxLat = lat;
  }
  return [minLon, minLat, maxLon, maxLat];
}

// Clustered dwell / court points for the thermal heatmap showcase
function buildDemoPoints(): LivePointsGeoJson {
  const clusters: {
    id: string;
    activityType: string;
    country: string;
    center: [number, number];
    count: number;
    spread: number;
  }[] = [
    // Central Park — Bethesda Terrace & Sheep Meadow dwell clusters
    {
      id: "demo-manhattan-walk",
      activityType: "walking",
      country: "US",
      center: [-73.9709, 40.7741],
      count: 28,
      spread: 0.00055,
    },
    {
      id: "demo-manhattan-walk",
      activityType: "walking",
      country: "US",
      center: [-73.9759, 40.7716],
      count: 24,
      spread: 0.00075,
    },
    // Gold Coast Tennis Courts — two busy adjacent courts
    {
      id: "demo-gold-coast-tennis",
      activityType: "tennis_v2",
      country: "AU",
      center: [153.4093, -27.9737],
      count: 34,
      spread: 0.00024,
    },
    {
      id: "demo-gold-coast-tennis",
      activityType: "tennis_v2",
      country: "AU",
      center: [153.4097, -27.9735],
      count: 22,
      spread: 0.0002,
    },
    // Oeschinensee lakeshore lunch stop
    {
      id: "demo-swiss-oeschinensee",
      activityType: "hiking",
      country: "CH",
      center: [7.7273, 46.4966],
      count: 16,
      spread: 0.00035,
    },
    // Queen Sirikit Park lakeside water-break stop
    {
      id: "demo-bangkok-queen-sirikit",
      activityType: "running",
      country: "TH",
      center: [100.5504, 13.8042],
      count: 14,
      spread: 0.00028,
    },
  ];

  const features: LivePointsGeoJson["features"] = [];
  for (const c of clusters) {
    for (let i = 0; i < c.count; i++) {
      const angle = (i * 137.508 * Math.PI) / 180;
      const radius = c.spread * Math.sqrt((i + 1) / c.count);
      const lon = c.center[0] + Math.cos(angle) * radius * 1.35;
      const lat = c.center[1] + Math.sin(angle) * radius;
      features.push({
        type: "Feature",
        properties: {
          id: c.id,
          user: "demo",
          activityType: c.activityType,
          country: c.country,
        },
        geometry: {
          type: "Point",
          coordinates: [lon, lat],
        },
      });
    }
  }

  return { type: "FeatureCollection", features };
}

const DEMO_FIT_EXTRAS: Record<
  string,
  Pick<
    ActivitySummary,
    | "elevationLossM"
    | "minElevationM"
    | "maxElevationM"
    | "elevationProfile"
    | "avgHr"
    | "minHr"
    | "maxHr"
    | "calories"
    | "elapsedDurationS"
    | "maxSpeedMps"
    | "avgCadence"
    | "maxCadence"
    | "trimmedMeters"
  >
> = {
  "demo-swiss-oeschinensee": {
    elevationLossM: 585,
    minElevationM: 1578,
    maxElevationM: 2012,
    elevationProfile: [
      1582, 1610, 1665, 1730, 1810, 1885, 1945, 1990, 2012, 2004, 1980, 1935,
      1890, 1840, 1795, 1745, 1690, 1645, 1615, 1595, 1585, 1580, 1578, 1582,
    ],
    avgHr: 134,
    minHr: 92,
    maxHr: 168,
    calories: 890,
    elapsedDurationS: 13320,
    maxSpeedMps: 1.92,
    avgCadence: 108,
    maxCadence: 124,
    trimmedMeters: 0,
  },
  "demo-manhattan-walk": {
    elevationLossM: 42,
    minElevationM: 12,
    maxElevationM: 38,
    elevationProfile: [
      15, 17, 19, 22, 24, 21, 18, 20, 26, 31, 35, 38, 34, 29, 25, 22, 19, 17,
      15, 14, 13, 12, 14, 15,
    ],
    avgHr: 104,
    minHr: 78,
    maxHr: 126,
    calories: 410,
    elapsedDurationS: 7380,
    maxSpeedMps: 1.75,
    avgCadence: 114,
    maxCadence: 128,
    trimmedMeters: 150,
  },
  "demo-bangkok-queen-sirikit": {
    elevationLossM: 14,
    minElevationM: 4,
    maxElevationM: 9,
    elevationProfile: [
      5, 6, 7, 6, 8, 9, 7, 6, 5, 7, 8, 9, 8, 6, 5, 6, 7, 8, 7, 6, 5, 4, 5, 5,
    ],
    avgHr: 156,
    minHr: 118,
    maxHr: 178,
    calories: 465,
    elapsedDurationS: 2100,
    maxSpeedMps: 4.18,
    avgCadence: 174,
    maxCadence: 192,
    trimmedMeters: 0,
  },
  "demo-gold-coast-tennis": {
    elevationLossM: 0,
    minElevationM: 6,
    maxElevationM: 8,
    elevationProfile: null,
    avgHr: 141,
    minHr: 98,
    maxHr: 176,
    calories: 685,
    elapsedDurationS: 5760,
    maxSpeedMps: 5.2,
    avgCadence: null,
    maxCadence: null,
    trimmedMeters: 0,
  },
  "demo-tatra-ridge-hike": {
    elevationLossM: 690,
    minElevationM: 1395,
    maxElevationM: 1860,
    elevationProfile: [
      1395, 1430, 1495, 1560, 1630, 1705, 1775, 1825, 1860, 1848, 1810, 1765,
      1710, 1655, 1605, 1560, 1525, 1490, 1460, 1435, 1415, 1405, 1398, 1395,
    ],
    avgHr: 139,
    minHr: 95,
    maxHr: 172,
    calories: 1040,
    elapsedDurationS: 14580,
    maxSpeedMps: 1.84,
    avgCadence: 106,
    maxCadence: 122,
    trimmedMeters: 150,
  },
};

const activities: ActivitySummary[] = RAW_DEMO_TRACKS.map((t) => {
  const extras = DEMO_FIT_EXTRAS[t.id];
  return {
    id: t.id,
    user: "demo",
    name: t.name,
    activityType: t.activityType,
    country: t.country,
    startTime: t.startTime,
    distanceM: t.distanceM,
    durationS: t.durationS,
    elevationGainM: t.elevationGainM,
    elevationLossM: extras?.elevationLossM ?? null,
    minElevationM: extras?.minElevationM ?? null,
    maxElevationM: extras?.maxElevationM ?? null,
    elevationProfile: extras?.elevationProfile ?? null,
    avgHr: extras?.avgHr ?? null,
    minHr: extras?.minHr ?? null,
    maxHr: extras?.maxHr ?? null,
    calories: extras?.calories ?? null,
    elapsedDurationS: extras?.elapsedDurationS ?? null,
    maxSpeedMps: extras?.maxSpeedMps ?? null,
    avgCadence: extras?.avgCadence ?? null,
    maxCadence: extras?.maxCadence ?? null,
    pointCount: t.coordinates.length,
    trimmedMeters: extras?.trimmedMeters ?? 0,
    visibility: "public",
    bbox: computeBbox(t.coordinates),
  };
});

export const DEMO_SUMMARY: DatasetSummary = {
  generatedAt: "2025-11-10T12:00:00Z",
  totalActivities: activities.length,
  totalDistanceM: activities.reduce((sum, a) => sum + a.distanceM, 0),
  totalDurationS: activities.reduce((sum, a) => sum + a.durationS, 0),
  bbox: mergeBboxes(activities.map((a) => a.bbox)),
  users: ["demo"],
  activityTypes: [...new Set(activities.map((a) => a.activityType))],
  countries: [
    ...new Set(
      activities.map((a) => a.country).filter((c): c is string => Boolean(c))
    ),
  ],
  activities,
};

export const DEMO_TRACKS_GEOJSON: LiveTracksGeoJson = {
  type: "FeatureCollection",
  features: RAW_DEMO_TRACKS.map((t) => ({
    type: "Feature",
    properties: {
      id: t.id,
      user: "demo",
      name: t.name,
      activityType: t.activityType,
      country: t.country,
      startTime: t.startTime,
      distanceM: t.distanceM,
      durationS: t.durationS,
      elevationGainM: t.elevationGainM,
      trimmedMeters: 150,
      visibility: "public",
    },
    geometry: {
      type: "LineString",
      coordinates: t.coordinates,
    },
  })),
};

export const DEMO_POINTS_GEOJSON: LivePointsGeoJson = buildDemoPoints();

export const DEMO_PRESETS: DemoPreset[] = [
  {
    id: "demo-swiss-oeschinensee",
    label: "Oeschinensee Loop",
    subtitle: "8.9 km hike · Swiss Alps 3D",
    country: "CH",
    activityType: "hiking",
    recommend3d: true,
    bbox: computeBbox(RAW_DEMO_TRACKS[0].coordinates),
  },
  {
    id: "demo-manhattan-walk",
    label: "Manhattan & Central Park",
    subtitle: "7.6 km grid walk + heatmap",
    country: "US",
    activityType: "walking",
    recommend3d: false,
    bbox: computeBbox(RAW_DEMO_TRACKS[1].coordinates),
  },
  {
    id: "demo-bangkok-queen-sirikit",
    label: "Queen Sirikit Park Run",
    subtitle: "6.4 km park loop · Bangkok",
    country: "TH",
    activityType: "running",
    recommend3d: false,
    bbox: computeBbox(RAW_DEMO_TRACKS[2].coordinates),
  },
  {
    id: "demo-gold-coast-tennis",
    label: "Gold Coast Tennis",
    subtitle: "Court thermal heatmap · AU",
    country: "AU",
    activityType: "tennis_v2",
    recommend3d: false,
    bbox: [153.4074, -27.9752, 153.4116, -27.972],
  },
  {
    id: "demo-tatra-ridge-hike",
    label: "Morskie Oko Loop",
    subtitle: "10.9 km hike · Tatras 3D",
    country: "PL",
    activityType: "hiking",
    recommend3d: true,
    bbox: computeBbox(RAW_DEMO_TRACKS[4].coordinates),
  },
];
