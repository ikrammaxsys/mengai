export interface TransportSpec {
  model: 'horse' | 'scooter' | 'kapchai' | 'scrambler';
  speed: number;
  acceleration: number;
  braking: number;
  steering: number;
  clearance: number;
  seatHeight: number;
  colors: string[];
}

export interface TransportState {
  itemId: string;
  x: number;
  z: number;
  facing: number;
  speed: number;
  mounted: boolean;
  color: number;
}
