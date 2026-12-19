export type Reducer = 'last' | 'mean' | 'max' | 'min';

export interface GaugeOptions {
  reducer: Reducer;
  min: number;
  max: number;
  warning: number;
  critical: number;
  showSparkline: boolean;
  maxGauges: number;
}

export const defaultOptions: GaugeOptions = {
  reducer: 'last',
  min: 0,
  max: 100,
  warning: 70,
  critical: 90,
  showSparkline: true,
  maxGauges: 4,
};
