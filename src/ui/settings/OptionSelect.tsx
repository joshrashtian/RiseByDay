import React from 'react'

export type OptionSelectType = {
  options: {
    icon?: React.ReactNode;
    title: string;
    subtitle: string;
    selected: boolean;
    onSelect: (e: React.MouseEvent<HTMLButtonElement>) => void;
  }[]
}

const OptionSelect = ({ options }: OptionSelectType) => {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {options.map((option) => (
        <button
          key={option.title}
          type="button"
          onClick={option.onSelect}
          aria-pressed={option.selected}
          className={`flex flex-col gap-1.5 rounded-sm  p-4 text-left transition-colors ${
            option.selected
              ? " bg-accent-soft"
              : " bg-surface "
          }`}
        >
          {option.icon ? (
            <span
              className={`text-xl ${option.selected ? "text-accent" : "text-muted"}`}
              aria-hidden
            >
              {option.icon}
            </span>
          ) : null}
          <span className={`text-sm ${ option.selected ? "font-black" : "font-semibold"} `}>
            {option.title}
          </span>
          <span className="text-xs font-light leading-snug text-muted">
            {option.subtitle}
          </span>
        </button>
      ))}
    </div>
  )
}

export default OptionSelect
