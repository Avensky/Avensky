export type EngineFamily = 'four' | 'boxer' | 'six' | 'v8' | 'diesel' | 'marine';
export type AudioProfile = Readonly<{
  family: EngineFamily; cylinders: number; baseRpm: number; turbo: boolean;
  tracks: boolean; marine: boolean; referenceDistance: number;
}>;

const four: AudioProfile = Object.freeze({family:'four',cylinders:4,baseRpm:1800,turbo:false,tracks:false,marine:false,referenceDistance:5});
const boxer: AudioProfile = Object.freeze({...four,family:'boxer'});
const six: AudioProfile = Object.freeze({...four,family:'six',cylinders:6,turbo:true});
const v8: AudioProfile = Object.freeze({...four,family:'v8',cylinders:8});
const diesel: AudioProfile = Object.freeze({...four,family:'diesel',cylinders:12,baseRpm:900,tracks:true,referenceDistance:10});
const truckDiesel: AudioProfile = Object.freeze({...v8,family:'diesel',baseRpm:1050,turbo:true});
const marine: AudioProfile = Object.freeze({...diesel,family:'marine',cylinders:16,baseRpm:600,tracks:false,marine:true,referenceDistance:22});
const turboFour: AudioProfile = Object.freeze({...four,turbo:true});
const profiles: Record<string,AudioProfile> = {
  ae86:four, brz:boxer, frs:boxer, 'fr-s':boxer, gt86:boxer, camaro:v8, charger70:v8,
  sierra:v8, supra:six, 'supra-1998':six, skyline34:six, mini:turboFour, cx30:turboFour,
  fortuner:four,landcruiser:v8,
  'review-valley-32':six,
  'review-tacoma-single-cab':four, 'review-lightbody-85':four, 'review-cars3-ford-f-150-raptor':v8,
  'review-colorado-z71':{...six,turbo:false}, 'review-silverado-centennial':v8, 'review-f150-raptor-crew':six,
  'review-vito-ambulance':{...truckDiesel,cylinders:4,baseRpm:1350}, 'review-shvan-92':v8,
  'review-s730-2016':truckDiesel, 'review-tactical-44':truckDiesel, 'review-f450-platinum':truckDiesel, 'review-cars3-2021-ram-1500-trx':v8,
  enforcer:six, interceptor:v8, timecar:six, tank:diesel,
  'hawaii-rescue':marine, louisiana:marine, 'arleigh-burke':marine,burke:marine,arizona:marine,'big-e':marine,
};

/** These are sonic families, not claims of sample recordings from real cars. */
export const vehicleAudioProfile = (id: string | null | undefined): AudioProfile => profiles[id ?? ''] ?? four;
// Aircraft are intentionally excluded until a rotor/jet sound family exists;
// an unrecognized asset must not accidentally sound like a four-cylinder car.
export const hasVehicleAudioProfile = (id: string | null | undefined): boolean => !!id && Object.hasOwn(profiles,id);
export const ENGINE_PROFILES: Readonly<Record<EngineFamily,AudioProfile>> = Object.freeze({four,boxer,six,v8,diesel,marine});

// Timbre controls for the shared procedural families. Engine speed owns pitch.
const character: Record<string,readonly [number,number]> = {
  ae86:[1.18,.94], brz:[.93,1.13], frs:[.93,1.13], 'fr-s':[.93,1.13], gt86:[1,1.09],
  mini:[1.24,.78], cx30:[.85,.86], fortuner:[.74,1.02], landcruiser:[.66,.98],
  'review-cars3-ford-f-150-raptor':[.84,1.14],
  'review-colorado-z71':[.92,1.1], 'review-silverado-centennial':[.83,1.12], 'review-f150-raptor-crew':[.84,1.14],
  'review-vito-ambulance':[.84,1.19], 'review-shvan-92':[.78,1.13],
  'review-s730-2016':[.58,1.05], 'review-tactical-44':[.67,1.15], 'review-f450-platinum':[.73,1.12], 'review-cars3-2021-ram-1500-trx':[.87,1.17],
  sierra:[.78,1.08], camaro:[1.06,1.17], charger70:[.83,1.24], interceptor:[.89,1.12],
  supra:[1.08,1.1], skyline34:[1.23,1.06], enforcer:[.81,1.02], timecar:[.98,.91],
};
const stock = [1,1] as const;
export const engineCharacter = (id?:string|null) => id && Object.hasOwn(character,id) ? character[id] : stock;
