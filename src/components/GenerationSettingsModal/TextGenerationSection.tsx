import React, { useState } from 'react';
import { View } from 'react-native';
import { SliderSetting } from '../SliderSetting';
import { AdvancedToggle } from '../AdvancedToggle';
import { useTheme, useThemedStyles } from '../../theme';
import { useAppStore, selectIsLiteRT } from '../../stores';
import { hardwareService } from '../../services';
import { maxTokensCeiling, boundedMaxTokens } from '../../utils/contextBudget';
import { createStyles } from './styles';
import {
  CpuThreadsSlider,
  BatchSizeSlider,
  BackendSelector,
  LiteRTBackendSelector,
  FlashAttentionToggle,
  KvCacheTypeToggle,
  ModelLoadingModeSelector,
  ShowGenerationDetailsToggle,
} from './TextGenerationAdvanced';

interface SettingConfig {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
  description?: string;
  warning?: (value: number) => string | null;
  /** The warning is a caution (the theme's amber), not an error (red). */
  cautionWarning?: boolean;
  /** Maps the saved value to the one shown and used, when the saved one may be out of range. */
  bound?: (value: number) => number;
}

const formatContext = (v: number) => v >= 1024 ? `${(v / 1024).toFixed(0)}K` : v.toString();

const DEFAULT_SETTINGS: Record<string, number> = {
  temperature: 0.7,
  maxTokens: 1024,
  topP: 0.9,
  repeatPenalty: 1.1,
  contextLength: 4096,
  liteRTTemperature: 0.7,
  liteRTTopP: 0.9,
  liteRTMaxTokens: 4096,
};

// ─── Config builders ──────────────────────────────────────────────────────────

function buildLlamaConfig(modelMaxContext: number | null = null, contextLength = DEFAULT_SETTINGS.contextLength): SettingConfig[] {
  const llmMax = modelMaxContext ?? 32768;
  return [
    {
      key: 'temperature',
      label: 'Temperature',
      min: 0, max: 2, step: 0.05,
      format: (v) => v.toFixed(2),
      description: 'Higher = more creative, Lower = more focused',
    },
    {
      key: 'maxTokens',
      label: 'Max Tokens',
      min: 64, max: maxTokensCeiling(contextLength), step: 64,
      bound: (v) => boundedMaxTokens(v, contextLength),
      format: (v) => v >= 1024 ? `${(v / 1024).toFixed(1)}K` : v.toString(),
      description: 'Maximum length of generated response',
    },
    {
      key: 'topP',
      label: 'Top P',
      min: 0.1, max: 1, step: 0.05,
      format: (v) => v.toFixed(2),
      description: 'Nucleus sampling threshold',
    },
    {
      key: 'repeatPenalty',
      label: 'Repeat Penalty',
      min: 1, max: 2, step: 0.05,
      format: (v) => v.toFixed(2),
      description: 'Penalize repeated tokens',
    },
    {
      key: 'contextLength',
      label: 'Context Length',
      min: 512, max: llmMax, step: 1024,
      format: formatContext,
      description: 'KV cache size — larger uses more RAM (requires reload)',
      warning: (v) => v > 8192 ? 'High context uses significant RAM and may crash on some devices' : null,
    },
  ];
}

function buildLiteRTConfig(modelMaxContext: number | null = null): SettingConfig[] {
  const isLargeRam = hardwareService.getTotalMemoryGB() > 8;
  const contextMax = modelMaxContext ?? (isLargeRam ? 32768 : 12288);
  const contextWarn = isLargeRam ? 16384 : 8192;
  return [
    {
      key: 'liteRTTemperature',
      label: 'Temperature',
      min: 0, max: 2, step: 0.05,
      format: (v) => v.toFixed(2),
      description: 'Higher = more creative, Lower = more focused',
    },
    {
      key: 'liteRTTopP',
      label: 'Top P',
      min: 0.1, max: 1, step: 0.05,
      format: (v) => v.toFixed(2),
      description: 'Nucleus sampling threshold',
    },
    {
      key: 'liteRTMaxTokens',
      label: 'Max Tokens',
      min: 512, max: contextMax, step: 1024,
      format: formatContext,
      description: 'Total token budget — input, history, and output combined (requires reload)',
      warning: (v) => v > contextWarn ? 'High context uses significant RAM — may slow or crash on some devices' : null,
      cautionWarning: true,
    },
  ];
}

// ─── Shared slider component ──────────────────────────────────────────────────

const SettingSlider: React.FC<{ config: SettingConfig }> = ({ config }) => {
  const { settings, updateSettings } = useAppStore();
  const { colors } = useTheme();
  const rawValue = (settings as Record<string, unknown>)[config.key];
  const saved = (rawValue ?? DEFAULT_SETTINGS[config.key]) as number;
  const value = config.bound ? config.bound(saved) : saved;

  return (
    <SliderSetting
      testID={`setting-${config.key}`}
      label={config.label}
      value={value}
      min={config.min}
      max={config.max}
      step={config.step}
      formatValue={config.format}
      description={config.description}
      warning={config.warning?.(value) ?? null}
      warningColor={config.cautionWarning ? colors.trending : undefined}
      onChange={(v) => updateSettings({ [config.key]: v })}
    />
  );
};

// ─── LiteRT Section ───────────────────────────────────────────────────────────

const LiteRTTextGenerationSection: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const modelMaxContext = useAppStore((s) => s.modelMaxContext);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const config = buildLiteRTConfig(modelMaxContext);
  const basicKeys = new Set(['liteRTTemperature', 'liteRTMaxTokens']);
  const advancedKeys = new Set(['liteRTTopP']);

  const basicSettings = config.filter(c => basicKeys.has(c.key));
  const advancedSettings = config.filter(c => advancedKeys.has(c.key));

  return (
    <View style={styles.sectionCard}>
      {basicSettings.map((c) => (
        <SettingSlider key={c.key} config={c} />
      ))}
      <ShowGenerationDetailsToggle />

      <AdvancedToggle isExpanded={showAdvanced} onPress={() => setShowAdvanced(!showAdvanced)} testID="modal-text-advanced-toggle" />

      {showAdvanced && (
        <>
          {advancedSettings.map((c) => (
            <SettingSlider key={c.key} config={c} />
          ))}
          <LiteRTBackendSelector />
          <ModelLoadingModeSelector />
        </>
      )}
    </View>
  );
};

// ─── Llama Section ────────────────────────────────────────────────────────────

const LlamaTextGenerationSection: React.FC = () => {
  const styles = useThemedStyles(createStyles);
  const modelMaxContext = useAppStore((s) => s.modelMaxContext);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const contextLength = useAppStore((s) => s.settings?.contextLength) ?? DEFAULT_SETTINGS.contextLength;
  const config = buildLlamaConfig(modelMaxContext, contextLength);
  const basicKeys = new Set(['temperature', 'maxTokens', 'contextLength']);
  const advancedKeys = new Set(['topP', 'repeatPenalty']);

  const basicSettings = config.filter(c => basicKeys.has(c.key));
  const advancedSettings = config.filter(c => advancedKeys.has(c.key));

  return (
    <View style={styles.sectionCard}>
      {basicSettings.map((c) => (
        <SettingSlider key={c.key} config={c} />
      ))}
      <ShowGenerationDetailsToggle />

      <AdvancedToggle isExpanded={showAdvanced} onPress={() => setShowAdvanced(!showAdvanced)} testID="modal-text-advanced-toggle" />

      {showAdvanced && (
        <>
          {advancedSettings.map((c) => (
            <SettingSlider key={c.key} config={c} />
          ))}
          <CpuThreadsSlider />
          <BatchSizeSlider />
          <BackendSelector />
          <FlashAttentionToggle />
          <KvCacheTypeToggle />
          <ModelLoadingModeSelector />
        </>
      )}
    </View>
  );
};

// ─── Dispatch ─────────────────────────────────────────────────────────────────

export const TextGenerationSection: React.FC = () => {
  const isLiteRT = useAppStore(selectIsLiteRT);
  return isLiteRT ? <LiteRTTextGenerationSection /> : <LlamaTextGenerationSection />;
};
