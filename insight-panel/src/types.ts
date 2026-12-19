export interface InsightOptions {
  horizon: number;
  sensitivity: number;
  maxCards: number;
  showQuality: boolean;
}

export const defaultOptions: InsightOptions = {
  horizon: 20,
  sensitivity: 3.5,
  maxCards: 4,
  showQuality: true,
};
