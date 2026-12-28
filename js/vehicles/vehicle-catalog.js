// js/vehicles/vehicle-catalog.js -> window.Game.VehicleCatalog
// 40+ vehicle definitions across categories: supercars, hypercars, sports
// cars, sedans, SUVs, pickup trucks, off-road, classic cars, everyday vehicles.
// Each entry: {id,name,category,year,basePrice,stats:{accel,topSpeed,handling,
// braking,weight,traction},color,performanceMultipliers}.
// Plain script file (no ES modules).
(function () {
  'use strict';

  window.Game = window.Game || {};

  // stats are normalized 0..10 except weight (kg-ish index) and topSpeed (mph)
  function vehicle(id, name, category, year, basePrice, stats, color, multipliers) {
    return {
      id: id,
      name: name,
      category: category,
      year: year,
      basePrice: basePrice,
      stats: stats || {
        accel: 5, topSpeed: 5, handling: 5, braking: 5, weight: 5, traction: 5
      },
      color: color || 0xffffff,
      performanceMultipliers: multipliers || { engine: 1, turbo: 1, brakes: 1,
        transmission: 1, suspension: 1, tires: 1 }
    };
  }

  var _catalog = [

    // ---------------- Hypercars ----------------
    vehicle('h_01', 'Apex Velone', 'hypercars', 2025, 2800000, {
      accel: 10, topSpeed: 10, handling: 9, braking: 9, weight: 3, traction: 9
    }, 0x00ffcc, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('h_02', 'Nimbus X1', 'hypercars', 2024, 3200000, {
      accel: 10, topSpeed: 10, handling: 9, braking: 9, weight: 2, traction: 9
    }, 0xcc00ff, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('h_03', 'Zenith R', 'hypercars', 2026, 4500000, {
      accel: 10, topSpeed: 10, handling: 10, braking: 10, weight: 2, traction: 10
    }, 0xffaa00, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),

    // ---------------- Supercars ----------------
    vehicle('s_01', 'Corsair GT', 'supercars', 2023, 420000, {
      accel: 9, topSpeed: 9, handling: 8, braking: 8, weight: 4, traction: 8
    }, 0xff2222, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('s_02', 'Voltare S', 'supercars', 2022, 380000, {
      accel: 9, topSpeed: 8, handling: 8, braking: 8, weight: 4, traction: 8
    }, 0x22ff22, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('s_03', 'Phantom V12', 'supercars', 2024, 520000, {
      accel: 8, topSpeed: 9, handling: 7, braking: 8, weight: 5, traction: 7
    }, 0xaaaaaa, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('s_04', 'Inferno RS', 'supercars', 2023, 460000, {
      accel: 9, topSpeed: 9, handling: 8, braking: 8, weight: 4, traction: 8
    }, 0xff6600, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),

    // ---------------- Sports cars ----------------
    vehicle('sp_01', 'Raven MX', 'sports cars', 2022, 120000, {
      accel: 7, topSpeed: 7, handling: 8, braking: 7, weight: 5, traction: 7
    }, 0x4444ff, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('sp_02', 'Mirage GT', 'sports cars', 2021, 95000, {
      accel: 6, topSpeed: 7, handling: 7, braking: 7, weight: 5, traction: 6
    }, 0xffcc00, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('sp_03', 'Stingray S', 'sports cars', 2023, 110000, {
      accel: 7, topSpeed: 7, handling: 8, braking: 7, weight: 5, traction: 7
    }, 0x00aa00, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('sp_04', 'Cobra R', 'sports cars', 2020, 85000, {
      accel: 6, topSpeed: 6, handling: 7, braking: 7, weight: 6, traction: 6
    }, 0xff0000, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('sp_05', 'Lynx Coupe', 'sports cars', 2022, 105000, {
      accel: 7, topSpeed: 7, handling: 7, braking: 7, weight: 5, traction: 7
    }, 0xaa00ff, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),

    // ---------------- Sedans ----------------
    vehicle('sd_01', 'Monarch Executive', 'sedans', 2023, 58000, {
      accel: 5, topSpeed: 5, handling: 6, braking: 6, weight: 7, traction: 6
    }, 0x222222, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('sd_02', 'Prestige LX', 'sedans', 2022, 48000, {
      accel: 5, topSpeed: 5, handling: 6, braking: 6, weight: 7, traction: 6
    }, 0xffffff, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('sd_03', 'Avenir TD', 'sedans', 2024, 62000, {
      accel: 6, topSpeed: 5, handling: 6, braking: 6, weight: 7, traction: 6
    }, 0x0033aa, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('sd_04', 'Sovereign', 'sedans', 2021, 54000, {
      accel: 5, topSpeed: 5, handling: 6, braking: 6, weight: 7, traction: 6
    }, 0x666666, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),

    // ---------------- SUVs ----------------
    vehicle('su_01', 'Titan X', 'suvs', 2023, 72000, {
      accel: 4, topSpeed: 4, handling: 5, braking: 5, weight: 9, traction: 7
    }, 0x444444, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('su_02', 'Explorer Pro', 'suvs', 2022, 60000, {
      accel: 4, topSpeed: 4, handling: 5, braking: 5, weight: 8, traction: 7
    }, 0x8b7355, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('su_03', 'Patriot SUV', 'suvs', 2024, 78000, {
      accel: 5, topSpeed: 4, handling: 5, braking: 5, weight: 9, traction: 8
    }, 0x224422, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),

    // ---------------- Pickup trucks ----------------
    vehicle('pk_01', 'Hauler 3500', 'pickup trucks', 2023, 55000, {
      accel: 3, topSpeed: 3, handling: 4, braking: 4, weight: 10, traction: 8
    }, 0xffcc00, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('pk_02', 'Ranger XT', 'pickup trucks', 2022, 48000, {
      accel: 3, topSpeed: 3, handling: 4, braking: 4, weight: 9, traction: 7
    }, 0x0066cc, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('pk_03', 'Ironhand', 'pickup trucks', 2024, 62000, {
      accel: 4, topSpeed: 3, handling: 4, braking: 4, weight: 10, traction: 8
    }, 0x333333, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),

    // ---------------- Off-road ----------------
    vehicle('or_01', 'Baja Blazer', 'off-road', 2023, 48000, {
      accel: 5, topSpeed: 4, handling: 6, braking: 5, weight: 7, traction: 9
    }, 0xff6600, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('or_02', 'Trail King', 'off-road', 2022, 42000, {
      accel: 4, topSpeed: 4, handling: 6, braking: 5, weight: 7, traction: 9
    }, 0x558822, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('or_03', 'Dune Raider', 'off-road', 2024, 51000, {
      accel: 5, topSpeed: 5, handling: 6, braking: 5, weight: 6, traction: 10
    }, 0xe8c070, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),

    // ---------------- Classic cars ----------------
    vehicle('cl_01', 'Mustang Fastback', 'classic cars', 1967, 120000, {
      accel: 5, topSpeed: 5, handling: 4, braking: 4, weight: 7, traction: 5
    }, 0xff0000, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('cl_02', 'Charger R/T', 'classic cars', 1970, 150000, {
      accel: 6, topSpeed: 5, handling: 4, braking: 4, weight: 8, traction: 5
    }, 0x0000ff, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('cl_03', 'Camaro SS', 'classic cars', 1969, 110000, {
      accel: 5, topSpeed: 5, handling: 4, braking: 4, weight: 7, traction: 5
    }, 0xffdd00, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('cl_04', 'Jaguar E-Type', 'classic cars', 1965, 200000, {
      accel: 4, topSpeed: 5, handling: 5, braking: 4, weight: 6, traction: 5
    }, 0x00aa00, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),

    // ---------------- Everyday vehicles ----------------
    vehicle('ev_01', 'Commuter Sedan', 'everyday vehicles', 2020, 18000, {
      accel: 3, topSpeed: 3, handling: 5, braking: 5, weight: 6, traction: 5
    }, 0xc0c0c0, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('ev_02', 'City Hatch', 'everyday vehicles', 2021, 15000, {
      accel: 3, topSpeed: 3, handling: 6, braking: 5, weight: 5, traction: 5
    }, 0xff6600, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('ev_03', 'Family Wagon', 'everyday vehicles', 2019, 26000, {
      accel: 3, topSpeed: 3, handling: 5, braking: 5, weight: 7, traction: 5
    }, 0x222222, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('ev_04', 'Eco Runabout', 'everyday vehicles', 2022, 14000, {
      accel: 2, topSpeed: 2, handling: 6, braking: 5, weight: 4, traction: 5
    }, 0x00cc00, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('ev_05', 'Work Van', 'everyday vehicles', 2018, 22000, {
      accel: 2, topSpeed: 2, handling: 4, braking: 4, weight: 8, traction: 5
    }, 0xffffff, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('ev_06', 'Compact Coupe', 'everyday vehicles', 2020, 19000, {
      accel: 3, topSpeed: 3, handling: 6, braking: 5, weight: 5, traction: 5
    }, 0xcc00cc, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('ev_07', 'City Coupe', 'everyday vehicles', 2021, 16000, {
      accel: 3, topSpeed: 3, handling: 6, braking: 5, weight: 5, traction: 5
    }, 0xffdd44, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('ev_08', 'Suburban Wagon', 'everyday vehicles', 2019, 27000, {
      accel: 3, topSpeed: 3, handling: 5, braking: 5, weight: 7, traction: 6
    }, 0x222222, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('s_05', 'Nighthawk', 'supercars', 2024, 490000, {
      accel: 9, topSpeed: 9, handling: 8, braking: 8, weight: 4, traction: 8
    }, 0x111111, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('s_06', 'Solaris', 'supercars', 2025, 540000, {
      accel: 9, topSpeed: 9, handling: 8, braking: 8, weight: 4, traction: 8
    }, 0xffee00, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('sp_06', 'Viper GT', 'sports cars', 2022, 115000, {
      accel: 7, topSpeed: 7, handling: 8, braking: 7, weight: 5, traction: 7
    }, 0x0088ff, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('sd_05', 'Lexa E', 'sedans', 2023, 56000, {
      accel: 5, topSpeed: 5, handling: 6, braking: 6, weight: 7, traction: 6
    }, 0x0055aa, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('su_04', 'Armada', 'suvs', 2024, 80000, {
      accel: 4, topSpeed: 4, handling: 5, braking: 5, weight: 9, traction: 7
    }, 0x444444, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('pk_04', 'Dieselmax', 'pickup trucks', 2023, 64000, {
      accel: 3, topSpeed: 3, handling: 4, braking: 4, weight: 10, traction: 8
    }, 0x8b7355, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('or_04', 'Rockhopper', 'off-road', 2024, 53000, {
      accel: 5, topSpeed: 4, handling: 6, braking: 5, weight: 7, traction: 9
    }, 0xe8c070, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 }),
    vehicle('cl_05', 'Cobra 427', 'classic cars', 1966, 180000, {
      accel: 6, topSpeed: 5, handling: 4, braking: 4, weight: 7, traction: 5
    }, 0xffffff, { engine: 1, turbo: 1, brakes: 1, transmission: 1, suspension: 1, tires: 1 })
  ];

  // build lookup maps
  var _byId = {};
  var _byCategory = {};
  _catalog.forEach(function (v) {
    _byId[v.id] = v;
    (_byCategory[v.category] = _byCategory[v.category] || []).push(v);
  });

  window.Game.VehicleCatalog = {
    // Return all vehicle definitions
    getAll: function () {
      return _catalog.slice();
    },

    // Get a single vehicle by id
    get: function (id) {
      return _byId[id] || null;
    },

    // Get all vehicles in a category
    getByCategory: function (cat) {
      return _byCategory[cat] ? _byCategory[cat].slice() : [];
    },

    // List all categories
    getCategories: function () {
      return Object.keys(_byCategory);
    },

    // Count of vehicles
    count: function () {
      return _catalog.length;
    }
  };

})();
