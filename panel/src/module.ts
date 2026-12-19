import { PanelPlugin } from '@grafana/data';
import { SimpleOptions, defaultOptions as d } from './types';
import { SimplePanel } from './components/SimplePanel';

export const plugin = new PanelPlugin<SimpleOptions>(SimplePanel).useFieldConfig().setPanelOptions((builder) => {
  return builder
    .addRadio({
      path: 'mode',
      name: 'Draw mode',
      category: ['Display'],
      defaultValue: d.mode,
      settings: {
        options: [
          { value: 'line', label: 'Line' },
          { value: 'area', label: 'Area' },
          { value: 'bars', label: 'Bars' },
        ],
      },
    })
    .addColorPicker({
      path: 'color',
      name: 'Series color',
      description: 'Color of the first series; other series use the theme palette',
      category: ['Display'],
      defaultValue: d.color,
    })
    .addSliderInput({
      path: 'lineWidth',
      name: 'Line width',
      category: ['Display'],
      defaultValue: d.lineWidth,
      settings: { min: 1, max: 6, step: 1 },
      showIf: (c) => c.mode !== 'bars',
    })
    .addBooleanSwitch({ path: 'showPoints', name: 'Show points', category: ['Display'], defaultValue: d.showPoints })
    .addBooleanSwitch({
      path: 'showLegend',
      name: 'Show legend',
      description: 'Click a legend item to hide/show that series',
      category: ['Display'],
      defaultValue: d.showLegend,
    })
    .addBooleanSwitch({
      path: 'showStats',
      name: 'Show statistics',
      description: 'Min / max / mean / last of the first visible series',
      category: ['Display'],
      defaultValue: d.showStats,
    })
    .addTextInput({ path: 'note', name: 'Footer note', category: ['Display'], defaultValue: d.note })
    .addBooleanSwitch({
      path: 'thresholdEnabled',
      name: 'Show threshold',
      category: ['Threshold'],
      defaultValue: d.thresholdEnabled,
    })
    .addNumberInput({
      path: 'threshold',
      name: 'Threshold value',
      category: ['Threshold'],
      defaultValue: d.threshold,
      showIf: (c) => c.thresholdEnabled,
    })
    .addColorPicker({
      path: 'thresholdColor',
      name: 'Threshold color',
      description: 'Points above the threshold are highlighted with this color',
      category: ['Threshold'],
      defaultValue: d.thresholdColor,
      showIf: (c) => c.thresholdEnabled,
    })
    .addBooleanSwitch({
      path: 'aiEnabled',
      name: 'AI forecast & anomaly detection',
      description: 'Trains a small neural-network ensemble in your browser on this panel\u2019s data',
      category: ['AI'],
      defaultValue: d.aiEnabled,
    })
    .addSliderInput({
      path: 'aiHorizon',
      name: 'Forecast horizon (steps)',
      category: ['AI'],
      defaultValue: d.aiHorizon,
      settings: { min: 5, max: 60, step: 1 },
      showIf: (c) => c.aiEnabled,
    })
    .addSliderInput({
      path: 'aiSensitivity',
      name: 'Anomaly threshold (robust z-score)',
      description: 'Lower = more points flagged',
      category: ['AI'],
      defaultValue: d.aiSensitivity,
      settings: { min: 2, max: 8, step: 0.5 },
      showIf: (c) => c.aiEnabled,
    })
    .addBooleanSwitch({
      path: 'aiShowBand',
      name: 'Show 95% uncertainty band',
      category: ['AI'],
      defaultValue: d.aiShowBand,
      showIf: (c) => c.aiEnabled,
    });
});
