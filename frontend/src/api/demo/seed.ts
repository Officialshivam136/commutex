import type { CommuteMode, Direction, Profile, VehicleCategory, VerificationStatus } from '../types';

/** Sample data for the in-browser demo: one company in Bengaluru and a few coworkers who offer rides. */

export const DEMO_DOMAIN = 'acme.test';
export const DEMO_PASSWORD = 'Demo-Commute-2026';

export interface SeedCompany {
  id: string;
  name: string;
  domains: string[];
  policy: { allowTwoWheelers: boolean; requireVehicleVerification: boolean };
  offices: { id: string; name: string; address: string; lat: number; lng: number }[];
  zones: { id: string; name: string; lat: number; lng: number }[];
}

export const SEED_COMPANY: SeedCompany = {
  id: 'co-acme',
  name: 'Acme Technologies',
  domains: [DEMO_DOMAIN],
  policy: { allowTwoWheelers: true, requireVehicleVerification: false },
  offices: [
    { id: 'off-tech-park', name: 'Acme Tech Park', address: 'Outer Ring Road, Bellandur', lat: 12.9258, lng: 77.6762 },
    { id: 'off-mg-road', name: 'Acme City Office', address: 'MG Road', lat: 12.9756, lng: 77.6066 },
  ],
  zones: [
    { id: 'z-indiranagar', name: 'Indiranagar', lat: 12.9784, lng: 77.6408 },
    { id: 'z-koramangala', name: 'Koramangala', lat: 12.9352, lng: 77.6245 },
    { id: 'z-hsr', name: 'HSR Layout', lat: 12.9116, lng: 77.6474 },
    { id: 'z-whitefield', name: 'Whitefield', lat: 12.9698, lng: 77.75 },
    { id: 'z-marathahalli', name: 'Marathahalli', lat: 12.9569, lng: 77.7011 },
    { id: 'z-jayanagar', name: 'Jayanagar', lat: 12.925, lng: 77.5938 },
    { id: 'z-btm', name: 'BTM Layout', lat: 12.9166, lng: 77.6101 },
  ],
};

export interface SeedCoworker {
  key: string;
  email: string;
  profile: Profile;
  vehicle?: {
    category: VehicleCategory;
    make: string;
    model: string;
    color: string;
    registrationNumber: string;
    passengerCapacity: number;
    verificationStatus: VerificationStatus;
  };
  /** Rides they offer on weekdays: departure "HH:mm" in India and the areas in route order. */
  rides?: { direction: Direction; time: string; zoneIds: string[]; seats: number; notes?: string }[];
}

const profile = (fullName: string, designation: string, commuteMode: CommuteMode): Profile => ({
  fullName,
  designation,
  commuteMode,
  phone: null,
  emergencyContact: null,
  photoUrl: null,
  showPhoto: true,
  completed: true,
});

export const SEED_COWORKERS: SeedCoworker[] = [
  {
    key: 'priya',
    email: `priya@${DEMO_DOMAIN}`,
    profile: profile('Priya Sharma', 'Senior Engineer', 'BOTH'),
    vehicle: {
      category: 'CAR',
      make: 'Maruti Suzuki',
      model: 'Swift',
      color: 'White',
      registrationNumber: 'KA01AB1234',
      passengerCapacity: 3,
      verificationStatus: 'VERIFIED',
    },
    rides: [
      {
        direction: 'MORNING',
        time: '08:30',
        zoneIds: ['z-indiranagar', 'z-marathahalli'],
        seats: 3,
        notes: 'Pickup near the metro station.',
      },
      { direction: 'EVENING', time: '18:00', zoneIds: ['z-marathahalli', 'z-indiranagar'], seats: 3 },
    ],
  },
  {
    key: 'rahul',
    email: `rahul@${DEMO_DOMAIN}`,
    profile: profile('Rahul Verma', 'Product Manager', 'DRIVER'),
    vehicle: {
      category: 'CAR',
      make: 'Honda',
      model: 'City',
      color: 'Grey',
      registrationNumber: 'KA03MN4521',
      passengerCapacity: 4,
      verificationStatus: 'SELF_DECLARED',
    },
    rides: [
      { direction: 'MORNING', time: '08:45', zoneIds: ['z-jayanagar', 'z-btm', 'z-hsr'], seats: 3 },
      {
        direction: 'EVENING',
        time: '18:30',
        zoneIds: ['z-hsr', 'z-btm', 'z-jayanagar'],
        seats: 3,
        notes: 'Sometimes leave 10 minutes late on Fridays.',
      },
    ],
  },
  {
    key: 'ananya',
    email: `ananya@${DEMO_DOMAIN}`,
    profile: profile('Ananya Iyer', 'Product Designer', 'BOTH'),
    vehicle: {
      category: 'TWO_WHEELER',
      make: 'Honda',
      model: 'Activa',
      color: 'Blue',
      registrationNumber: 'KA05CD7788',
      passengerCapacity: 1,
      verificationStatus: 'VERIFIED',
    },
    rides: [
      { direction: 'MORNING', time: '09:00', zoneIds: ['z-koramangala'], seats: 1, notes: 'I carry a spare helmet.' },
      { direction: 'EVENING', time: '18:15', zoneIds: ['z-koramangala'], seats: 1, notes: 'I carry a spare helmet.' },
    ],
  },
  {
    key: 'vikram',
    email: `vikram@${DEMO_DOMAIN}`,
    profile: profile('Vikram Nair', 'Engineering Manager', 'DRIVER'),
    vehicle: {
      category: 'CAR',
      make: 'Toyota',
      model: 'Innova Crysta',
      color: 'Silver',
      registrationNumber: 'KA51MD9090',
      passengerCapacity: 6,
      verificationStatus: 'VERIFIED',
    },
    rides: [
      { direction: 'MORNING', time: '08:15', zoneIds: ['z-whitefield', 'z-marathahalli'], seats: 5 },
      { direction: 'EVENING', time: '17:45', zoneIds: ['z-marathahalli', 'z-whitefield'], seats: 5 },
    ],
  },
  {
    key: 'meera',
    email: `meera@${DEMO_DOMAIN}`,
    profile: profile('Meera Pillai', 'Data Analyst', 'PASSENGER'),
  },
];

/** The coworker who asks for a seat on rides you offer in the demo, so the driver side can be tried. */
export const DEMO_REQUESTER = 'meera';
