import { Select } from '@base-ui/react/select'
import { Switch } from '@base-ui/react/switch'
import { Tooltip } from '@base-ui/react/tooltip'
import { Check, ChevronDown, type LucideIcon } from 'lucide-react'
import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { command } from '../app/commands'
import { isMac, showKeys } from '../interaction/keys'
import { cableColors } from '../render/palette'

export function Keys({ chord }: { chord: string }) {
  return <kbd>{showKeys(chord, isMac())}</kbd>
}

interface IconButtonProps extends Omit<ComponentProps<'button'>, 'children'> {
  icon: LucideIcon
  /** Said by screen readers and shown on hover. */
  label: string
  /** Command whose shortcut is shown beside the label. */
  shortcut?: string
  active?: boolean
}

export function IconButton({ icon: Icon, label, shortcut, active, ...rest }: IconButtonProps) {
  const keys = shortcut && command(shortcut).keys?.[0]
  return (
    <Tooltip.Root>
      <Tooltip.Trigger
        render={
          <button
            type="button"
            className="icon-button"
            aria-label={label}
            aria-pressed={active}
            {...rest}
          />
        }
      >
        <Icon size={16} strokeWidth={1.75} aria-hidden />
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={6}>
          <Tooltip.Popup className="tooltip">
            {label}
            {keys && <Keys chord={keys} />}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

interface BarButtonProps extends ComponentProps<'button'> {
  icon: LucideIcon
  /** Hidden in a narrow window, where the hint and screen readers still have it. */
  label: string
  /** Command it runs. The hint shows its name and shortcut. */
  shortcut: string
}

/** A button in the top bar with its name beside the icon while there is room for it. */
export function BarButton({
  icon: Icon,
  label,
  shortcut,
  className = 'button',
  children,
  ...rest
}: BarButtonProps) {
  const c = command(shortcut)
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={<button type="button" className={className} {...rest} />}>
        <Icon size={16} strokeWidth={1.75} aria-hidden />
        <span className="bar-label">{label}</span>
        {children}
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={6}>
          <Tooltip.Popup className="tooltip">
            {c.label}
            {c.keys?.[0] && <Keys chord={c.keys[0]} />}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

/** A labelled row in a panel. */
export function Field({ label, children }: { label: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
    </div>
  )
}

interface TextProps {
  id?: string
  value: string
  onCommit: (value: string) => void
  label?: string
  placeholder?: string
  multiline?: boolean
  maxLength?: number
}

/** Text that is saved when you leave it or press Enter, so typing is one undo step. */
export function TextField({
  value,
  onCommit,
  label,
  multiline,
  maxLength = 200,
  ...rest
}: TextProps) {
  const [draft, setDraft] = useState(value)
  const [known, setKnown] = useState(value)
  // Taken up while rendering, not in an effect: otherwise the old text could be saved back if
  // the field went away in between.
  if (known !== value) {
    setKnown(value)
    setDraft(value)
  }
  const live = useRef({ draft, value, onCommit })
  live.current = { draft, value, onCommit }
  // Selecting something else removes the field without a blur. Keep what was typed.
  useEffect(
    () => () => {
      const last = live.current
      if (last.draft !== last.value) last.onCommit(last.draft)
    },
    [],
  )
  const commit = () => {
    if (draft !== value) onCommit(draft)
  }
  const shared = {
    ...rest,
    value: draft,
    maxLength,
    'aria-label': label,
    onBlur: commit,
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (e.key === 'Escape') {
        live.current.draft = value
        setDraft(value)
        e.currentTarget.blur()
      } else if (e.key === 'Enter' && !(multiline && e.shiftKey)) {
        e.preventDefault()
        commit()
        if (!multiline) e.currentTarget.select()
      }
    },
  }
  return multiline ? (
    <textarea {...shared} rows={3} onChange={(e) => setDraft(e.target.value)} />
  ) : (
    <input {...shared} type="text" autoComplete="off" onChange={(e) => setDraft(e.target.value)} />
  )
}

export interface Option<T extends string> {
  value: T
  label: string
}

export function Choice<T extends string>({
  id,
  label,
  value,
  options,
  onChange,
}: {
  id?: string
  label?: string
  value: T
  options: readonly Option<T>[]
  onChange: (value: T) => void
}) {
  return (
    <Select.Root
      items={options}
      value={value}
      onValueChange={(v) => v !== null && onChange(v as T)}
    >
      <Select.Trigger id={id} className="select" aria-label={label}>
        <Select.Value />
        <Select.Icon className="select-icon">
          <ChevronDown size={14} aria-hidden />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner sideOffset={4} alignItemWithTrigger={false} className="layer">
          <Select.Popup className="popup">
            <Select.List>
              {options.map((o) => (
                <Select.Item key={o.value} value={o.value} className="menu-item">
                  <Select.ItemText>{o.label}</Select.ItemText>
                  <Select.ItemIndicator className="menu-end">
                    <Check size={14} aria-hidden />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  )
}

export function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (on: boolean) => void
}) {
  const id = useId()
  return (
    <div className="toggle-row">
      <label htmlFor={id}>{label}</label>
      <Switch.Root id={id} className="switch" checked={checked} onCheckedChange={onChange}>
        <Switch.Thumb className="switch-thumb" />
      </Switch.Root>
    </div>
  )
}

const colorNames: Record<string, string> = Object.fromEntries(
  cableColors.map((c) => [c, c[0].toUpperCase() + c.slice(1)]),
)

export function ColorChoice({
  label,
  value,
  onChange,
  optional,
}: {
  label: string
  value: string | null
  onChange: (color: string) => void
  /** Offers "no color" as well. */
  optional?: boolean
}) {
  const options = optional ? ['', ...cableColors] : cableColors
  return (
    <fieldset className="colors">
      <legend>{label}</legend>
      {options.map((c) => (
        <button
          key={c || 'none'}
          type="button"
          className="color"
          data-color={c || 'none'}
          aria-label={colorNames[c] ?? 'None'}
          aria-pressed={value === c}
          title={colorNames[c] ?? 'None'}
          onClick={() => onChange(c)}
        />
      ))}
    </fieldset>
  )
}
