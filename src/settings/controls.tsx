import type { ButtonHTMLAttributes, ComponentType, InputHTMLAttributes } from 'react';
import { MAX_INTERVAL_SECONDS, type RightSidebarLayout } from '../config.js';
import type { Translate } from './messages.js';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'outline'; size?: 'md' | 'sm';
};
type ToggleProps = { label: string; checked: boolean; onChange(value: boolean): void };
export type LightboxProps = {
  src: string; alt: string; labels: { dialog: string; close: string }; onClose(): void;
};
export interface SettingsPrimitives {
  Button?: ComponentType<ButtonProps>;
  Input?: ComponentType<InputHTMLAttributes<HTMLInputElement>>;
  Switch?: ComponentType<ToggleProps>;
  ImageLightbox?: ComponentType<LightboxProps>;
}

const presets = [
  ['auto 100%', 'fitHeight'], ['100% auto', 'fitWidth'], ['cover', 'cover'],
  ['contain', 'contain'], ['100% 100%', 'stretch'],
] as const;
const labels = {
  region: ['size', 'customSize', 'position'],
  left: ['leftSize', 'leftCustomSize', 'leftPosition'],
  right: ['rightSize', 'rightCustomSize', 'rightPosition'],
  image: ['imageSize', 'imageCustomSize', 'imagePosition'],
} as const;
const ranges = {
  opacity: { max: 1, step: 0.01 }, interval: { max: 300, step: 1 },
  blur: { max: 40, step: 0.5 }, transition: { max: 5, step: 0.05 },
};

type LayoutProps = {
  kind: keyof typeof labels; prefix?: string; value: RightSidebarLayout;
  onChange(patch: Partial<RightSidebarLayout>): void;
};
type SliderProps = {
  field: keyof typeof ranges; value: number; prefix?: string; onChange(value: number): void;
};

export function createControls(React: typeof import('react'), primitives: SettingsPrimitives, t: Translate) {
  const { Switch, ImageLightbox } = primitives;
  const Input = primitives.Input ?? 'input';
  const Button = primitives.Button ?? function NativeButton({ variant, size, ...props }: ButtonProps) {
    return <button type="button" data-bg-button={variant ?? 'ghost'} data-size={size} {...props} />;
  };

  function Toggle(props: ToggleProps) {
    if (Switch) return <div className="bg-check"><Switch {...props} /><span>{props.label}</span></div>;
    return <label className="bg-check">
      <input type="checkbox" checked={props.checked} onChange={e => props.onChange(e.target.checked)} />
      {props.label}
    </label>;
  }

  function Slider({ field, prefix = '', value, onChange }: SliderProps) {
    const { max, step } = ranges[field];
    const limit = field === 'opacity' ? 1 : field === 'interval' ? MAX_INTERVAL_SECONDS : undefined;
    const label = prefix && field === 'opacity' ? 'imageOpacity' : prefix && field === 'blur' ? 'imageBlur' : field;
    const id = React.useId();
    const valid = Number.isFinite(value);
    return <div className="bg-field">
      <label htmlFor={id}>{t(label)}</label>
      <div className="bg-numeric">
        <input type="range" aria-label={t(`${label}Slider`)} min={0} max={max} step={step}
          value={valid ? Math.min(max, value) : 0} onChange={e => onChange(e.target.valueAsNumber)} />
        <Input id={id} name={prefix + field} type="number" min={0} max={limit} step="any"
          value={valid ? value : ''} onChange={e => onChange(e.target.valueAsNumber)} />
      </div>
    </div>;
  }

  function Layout({ kind, value, prefix = '', onChange }: LayoutProps) {
    const [custom, setCustom] = React.useState(false);
    const isCustom = custom || !presets.some(([size]) => size === value.size);
    const [size, customSize, position] = labels[kind];
    return <>
      <label className="bg-field">{t(size)}
        <select name={`${prefix}sizePreset`} value={isCustom ? 'custom' : value.size}
          onChange={e => {
            const selected = e.target.value;
            setCustom(selected === 'custom');
            if (selected !== 'custom') onChange({ size: selected });
          }}>
          {presets.map(([key, text]) => <option key={key} value={key}>{t(text)}</option>)}
          <option value="custom">{t('custom')}</option>
        </select>
      </label>
      <label className="bg-field" hidden={!isCustom}>{t(customSize)}
        <Input type="text" name={`${prefix}size`} placeholder="120% auto / 480px auto" value={value.size}
          onChange={e => onChange({ size: e.target.value })} />
      </label>
      <label className="bg-field">{t(position)}
        <Input type="text" name={`${prefix}position`} placeholder="center / right bottom" value={value.position}
          onChange={e => onChange({ position: e.target.value })} />
      </label>
    </>;
  }

  return { Button, Input, Toggle, Layout, Slider, ImageLightbox };
}
