export type DrawMode = 'line' | 'area' | 'bars';

export interface SimpleOptions {
  // Display
  mode: DrawMode;
  color: string;
  lineWidth: number;
  showPoints: boolean;
  showLegend: boolean;
  showStats: boolean;
  note: string;
  // Threshold
  thresholdEnabled: boolean;
  threshold: number;
  thresholdColor: string;
  // AI
  aiEnabled: boolean;
  aiHorizon: number;
  aiSensitivity: number;
  aiShowBand: boolean;
}

export const defaultOptions: SimpleOptions = {
  mode: 'line',
  color: 'blue',
  lineWidth: 2,
  showPoints: false,
  showLegend: true,
  showStats: true,
  note: '',
  thresholdEnabled: false,
  threshold: 80,
  thresholdColor: 'red',
  aiEnabled: true,
  aiHorizon: 20,
  aiSensitivity: 3.5,
  aiShowBand: true,
};
