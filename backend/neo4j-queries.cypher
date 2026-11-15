// Jedinstveni ID svakog grada
CREATE CONSTRAINT city_id_unique IF NOT EXISTS
FOR (c:City)
REQUIRE c.id IS UNIQUE;

// Kreiranje gradova
UNWIND [
    // SEVER
    {id: 'BG', name: 'Beograd', region: 'Sever'},
    {id: 'NS', name: 'Novi Sad', region: 'Sever'},
    {id: 'SU', name: 'Subotica', region: 'Sever'},
    {id: 'ZR', name: 'Zrenjanin', region: 'Sever'},
    {id: 'PN', name: 'Pančevo', region: 'Sever'},
    {id: 'SB', name: 'Sombor', region: 'Sever'},
    {id: 'KI', name: 'Kikinda', region: 'Sever'},
    {id: 'SM', name: 'Sremska Mitrovica', region: 'Sever'},

    // ZAPAD
    {id: 'SA', name: 'Šabac', region: 'Zapad'},
    {id: 'LO', name: 'Loznica', region: 'Zapad'},
    {id: 'VA', name: 'Valjevo', region: 'Zapad'},
    {id: 'UE', name: 'Užice', region: 'Zapad'},
    {id: 'CA', name: 'Čačak', region: 'Zapad'},
    {id: 'KV', name: 'Kraljevo', region: 'Zapad'},
    {id: 'NP', name: 'Novi Pazar', region: 'Zapad'},

    // CENTRALNI DEO
    {id: 'KG', name: 'Kragujevac', region: 'Centralni deo'},
    {id: 'JA', name: 'Jagodina', region: 'Centralni deo'},
    {id: 'PA', name: 'Paraćin', region: 'Centralni deo'},
    {id: 'KS', name: 'Kruševac', region: 'Centralni deo'},
    {id: 'SD', name: 'Smederevo', region: 'Centralni deo'},
    {id: 'PZ', name: 'Požarevac', region: 'Centralni deo'},

    // JUG I ISTOK
    {id: 'NI', name: 'Niš', region: 'Jug i istok'},
    {id: 'LE', name: 'Leskovac', region: 'Jug i istok'},
    {id: 'VR', name: 'Vranje', region: 'Jug i istok'},
    {id: 'PI', name: 'Pirot', region: 'Jug i istok'},
    {id: 'ZA', name: 'Zaječar', region: 'Jug i istok'},
    {id: 'BR', name: 'Bor', region: 'Jug i istok'}

] AS city

MERGE (c:City {id: city.id})
SET
    c.name = city.name,
    c.region = city.region;


// Kreiranje putnih veza između gradova

UNWIND [
    // SEVER
    {from: 'BG', to: 'NS', distance: 95, time: 80, capacity: 20000},
    {from: 'NS', to: 'SU', distance: 105, time: 90, capacity: 20000},
    {from: 'NS', to: 'SB', distance: 100, time: 90, capacity: 16000},
    {from: 'SB', to: 'SU', distance: 65, time: 65, capacity: 16000},
    {from: 'NS', to: 'ZR', distance: 60, time: 60, capacity: 20000},
    {from: 'ZR', to: 'KI', distance: 55, time: 55, capacity: 16000},
    {from: 'KI', to: 'SU', distance: 60, time: 60, capacity: 12000},
    {from: 'ZR', to: 'PN', distance: 70, time: 70, capacity: 20000},
    {from: 'PN', to: 'BG', distance: 20, time: 25, capacity: 20000},

    // CENTRALNI I ISTOCNI DEO
    {from: 'BG', to: 'SD', distance: 55, time: 55, capacity: 20000},
    {from: 'SD', to: 'PZ', distance: 35, time: 35, capacity: 20000},
    {from: 'PZ', to: 'BR', distance: 80, time: 90, capacity: 12000},
    {from: 'BR', to: 'ZA', distance: 65, time: 70, capacity: 12000},
    {from: 'ZA', to: 'PI', distance: 75, time: 80, capacity: 16000},
    {from: 'PI', to: 'NI', distance: 70, time: 75, capacity: 20000},

    // JUG
    {from: 'NI', to: 'LE', distance: 45, time: 45, capacity: 20000},
    {from: 'LE', to: 'VR', distance: 60, time: 65, capacity: 16000},
    {from: 'VR', to: 'NI', distance: 120, time: 110, capacity: 20000},

    // CENTRALNI DEO I JUG
    {from: 'NI', to: 'PA', distance: 70, time: 70, capacity: 20000},
    {from: 'PA', to: 'JA', distance: 30, time: 30, capacity: 20000},
    {from: 'JA', to: 'KG', distance: 40, time: 40, capacity: 20000},
    {from: 'KG', to: 'BG', distance: 140, time: 130, capacity: 20000},

    // ZAPAD
    {from: 'KG', to: 'CA', distance: 60, time: 60, capacity: 16000},
    {from: 'CA', to: 'UE', distance: 80, time: 90, capacity: 12000},
    {from: 'UE', to: 'VA', distance: 65, time: 70, capacity: 12000},
    {from: 'VA', to: 'SA', distance: 50, time: 50, capacity: 16000},
    {from: 'SA', to: 'LO', distance: 55, time: 55, capacity: 12000},
    {from: 'SA', to: 'SM', distance: 55, time: 55, capacity: 16000},
    {from: 'SM', to: 'NS', distance: 65, time: 60, capacity: 20000},
    {from: 'LO', to: 'SM', distance: 70, time: 70, capacity: 12000},

    // DODATNE VEZE I ALTERNATIVNI PRAVCI
    {from: 'CA', to: 'KV', distance: 35, time: 40, capacity: 20000},
    {from: 'KV', to: 'NP', distance: 80, time: 90, capacity: 12000},
    {from: 'NP', to: 'KS', distance: 95, time: 105, capacity: 12000},
    {from: 'KS', to: 'PA', distance: 45, time: 45, capacity: 20000},
    {from: 'KS', to: 'NI', distance: 75, time: 75, capacity: 16000},
    {from: 'BG', to: 'VA', distance: 100, time: 90, capacity: 20000}

] AS road

MATCH (a:City {id: road.from})
MATCH (b:City {id: road.to})

MERGE (a)-[r:ROAD_TO]->(b)
SET
    r.id = road.from + '-' + road.to,
    r.distanceKm = road.distance,
    r.travelTimeMin = road.time,
    r.maxLoadKg = road.capacity,
    r.active = true

MERGE (b)-[reverse:ROAD_TO]->(a)
SET
    reverse.id = road.to + '-' + road.from,
    reverse.distanceKm = road.distance,
    reverse.travelTimeMin = road.time,
    reverse.maxLoadKg = road.capacity,
    reverse.active = true;

