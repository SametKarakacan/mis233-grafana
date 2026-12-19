import { PanelPlugin } from '@grafana/data';
import { InsightOptions, defaultOptions as d } from './types';
import { InsightPanel } from './components/InsightPanel';

export const plugin = new PanelPlugin<InsightOptions>(InsightPanel).useFieldConfig().setPanelOptions((builder) =>
  builder
    .addSliderInput({
      path: 'horizon',
      name: 'Forecast horizon (steps)',
      defaultValue: d.horizon,
      settings: { min: 5, max: 60, step: 1 },
    })
    .addSliderInput({
      path: 'sensitivity',
      name: 'Anomaly threshold (robust z-score)',
      description: 'Lower = more points flagged',
      defaultValue: d.sensitivity,
      settings: { min: 2, max: 8, step: 0.5 },
    })
    .addSliderInput({
      path: 'maxCards',
      name: 'Maximum number of cards',
      defaultValue: d.maxCards,
      settings: { min: 1, max: 8, step: 1 },
    })
    .addBooleanSwitch({
      path: 'showQuality',
      name: 'Show model quality',
      description: 'One-step error of the model vs. the naive "next = last" baseline',
      defaultValue: d.showQuality,
    })
);
