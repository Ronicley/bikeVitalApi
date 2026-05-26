export interface BikeSetupShell {
  activeBikeId: string | null;
  bikes: unknown[];
}

export interface RideLogShell {
  rides: unknown[];
}

export interface AccountAppStateShell {
  bikeSetup: BikeSetupShell;
  rideLog: RideLogShell;
  recovery: unknown | null;
}
