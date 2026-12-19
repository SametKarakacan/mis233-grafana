import { PanelPlugin } from '@grafana/data';
import { GaugeOptions, defaultOptions as d } from './types';
import { GaugePanel } from './components/GaugePanel';

export const plugin = new PanelPlugin<GaugeOptions>(GaugePanel).useFieldConfig().setPanelOptions((builder) =>
  builder
    .addRadio({
      path: 'reducer',
      name: 'Value',
      defaultValue: d.reducer,
      settings: {
        options: [
          { value: 'last', label: 'Last' },
          { value: 'mean', label: 'Mean' },
          { value: 'max', label: 'Max' },
          { value: 'min', label: 'Min' },
        ],
      },
    })
    .addNumberInput({ path: 'min', name: 'Minimum', defaultValue: d.min, category: ['Scale'] })
    .addNumberInput({ path: 'max', name: 'Maximum', defaultValue: d.max, category: ['Scale'] })
    .addNumberInput({ path: 'warning', name: 'Warning from', defaultValue: d.warning, category: ['Thresholds'] })
    .addNumberInput({ path: 'critical', name: 'Critical from', defaultValue: d.critical, category: ['Thresholds'] })
    .addBooleanSwitch({ path: 'showSparkline', name: 'Show sparkline', defaultValue: d.showSparkline })
    .addSliderInput({
      path: 'maxGauges',
      name: 'Maximum number of gauges',
      defaultValue: d.maxGauges,
      settings: { min: 1, max: 6, step: 1 },
    })
);
