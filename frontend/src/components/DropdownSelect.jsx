import { useEffect, useId, useRef, useState } from "react";

function findEnabledIndex(options, startIndex, direction) {
  if (options.length === 0) return -1;
  let index = startIndex;

  for (let attempts = 0; attempts < options.length; attempts += 1) {
    index = (index + direction + options.length) % options.length;
    if (!options[index].disabled) return index;
  }

  return -1;
}

export default function DropdownSelect({
  id,
  value,
  options = [],
  onChange,
  disabled = false,
  required = false,
  className = "",
  placeholder = "Choose an option",
}) {
  const generatedId = useId();
  const controlId = id || `dropdown-${generatedId}`;
  const listboxId = `${controlId}-listbox`;
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const typeaheadRef = useRef({ value: "", timer: null });
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const selectedIndex = options.findIndex(
    (option) => String(option.value) === String(value),
  );
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : null;
  const activeOption = options[activeIndex];

  useEffect(() => {
    if (!isOpen) return undefined;

    function closeOnOutsidePointer(event) {
      if (!rootRef.current?.contains(event.target)) setIsOpen(false);
    }

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || activeIndex < 0) return;
    document
      .getElementById(`${listboxId}-option-${activeIndex}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, isOpen, listboxId]);

  useEffect(
    () => () => {
      if (typeaheadRef.current.timer) {
        window.clearTimeout(typeaheadRef.current.timer);
      }
    },
    [],
  );

  function openAt(index = selectedIndex) {
    const initialIndex =
      index >= 0 && !options[index]?.disabled
        ? index
        : findEnabledIndex(options, -1, 1);
    setActiveIndex(initialIndex);
    setIsOpen(true);
  }

  function chooseOption(option) {
    if (!option || option.disabled) return;
    onChange?.(option.value);
    setIsOpen(false);
    triggerRef.current?.focus({ preventScroll: true });
  }

  function handleKeyDown(event) {
    if (disabled) return;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      if (!isOpen) {
        openAt(selectedIndex >= 0 ? selectedIndex : -1);
      } else {
        setActiveIndex((current) =>
          findEnabledIndex(options, current, direction),
        );
      }
      return;
    }

    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const direction = event.key === "Home" ? 1 : -1;
      const startIndex = event.key === "Home" ? -1 : 0;
      setActiveIndex(findEnabledIndex(options, startIndex, direction));
      setIsOpen(true);
      return;
    }

    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (isOpen) chooseOption(activeOption);
      else openAt();
      return;
    }

    if (event.key === "Escape") {
      if (isOpen) {
        event.preventDefault();
        setIsOpen(false);
      }
      return;
    }

    if (event.key === "Tab") {
      setIsOpen(false);
      return;
    }

    if (
      event.key.length === 1 &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey
    ) {
      const typed = `${typeaheadRef.current.value}${event.key}`.toLocaleLowerCase();
      typeaheadRef.current.value = typed;
      if (typeaheadRef.current.timer) {
        window.clearTimeout(typeaheadRef.current.timer);
      }
      typeaheadRef.current.timer = window.setTimeout(() => {
        typeaheadRef.current.value = "";
      }, 700);
      const start = isOpen ? activeIndex : selectedIndex;
      const nextIndex = Array.from({ length: options.length }, (_, offset) =>
        (start + 1 + offset) % options.length,
      ).find(
        (index) =>
          !options[index].disabled &&
          String(options[index].label).toLocaleLowerCase().startsWith(typed),
      );
      if (nextIndex !== undefined) {
        event.preventDefault();
        setActiveIndex(nextIndex);
        setIsOpen(true);
      }
    }
  }

  return (
    <div
      className={`dropdown-select${isOpen ? " dropdown-select--open" : ""}${disabled ? " dropdown-select--disabled" : ""}${className ? ` ${className}` : ""}`}
      ref={rootRef}
    >
      <button
        aria-activedescendant={
          isOpen && activeIndex >= 0
            ? `${listboxId}-option-${activeIndex}`
            : undefined
        }
        aria-controls={listboxId}
        aria-disabled={disabled || undefined}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-required={required || undefined}
        className="dropdown-select__trigger"
        disabled={disabled}
        id={controlId}
        onClick={() => {
          if (isOpen) setIsOpen(false);
          else openAt();
        }}
        onKeyDown={handleKeyDown}
        ref={triggerRef}
        role="combobox"
        type="button"
      >
        <span className="dropdown-select__selection">
          <span
            className={`dropdown-select__value${selectedOption ? "" : " dropdown-select__value--placeholder"}`}
          >
            {selectedOption?.label ?? placeholder}
          </span>
          {selectedOption?.description && (
            <small className="dropdown-select__selection-description">
              {selectedOption.description}
            </small>
          )}
        </span>
        <span className="dropdown-select__trigger-end" aria-hidden="true">
          <span className="dropdown-select__trigger-check">✓</span>
          <svg viewBox="0 0 16 16" fill="none">
            <path
              d="m3.5 6 4.5 4 4.5-4"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </button>

      {isOpen && (
        <div
          className="dropdown-select__menu"
          id={listboxId}
          role="listbox"
          aria-labelledby={controlId}
        >
          {options.map((option, index) => {
            const isSelected = index === selectedIndex;
            const isActive = index === activeIndex;
            return (
              <div
                aria-disabled={option.disabled || undefined}
                aria-selected={isSelected}
                className={`dropdown-select__option${isSelected ? " dropdown-select__option--selected" : ""}${isActive ? " dropdown-select__option--active" : ""}${option.disabled ? " dropdown-select__option--disabled" : ""}`}
                id={`${listboxId}-option-${index}`}
                key={`${String(option.value)}-${index}`}
                onClick={(event) => {
                  event.stopPropagation();
                  chooseOption(option);
                }}
                onPointerMove={() => {
                  if (!option.disabled) setActiveIndex(index);
                }}
                role="option"
              >
                <span className="dropdown-select__option-mark" aria-hidden="true">
                  {isSelected ? "✓" : ""}
                </span>
                <span className="dropdown-select__option-copy">
                  <span className="dropdown-select__option-label">
                    {option.label}
                  </span>
                  {option.description && (
                    <span className="dropdown-select__option-description">
                      {option.description}
                    </span>
                  )}
                </span>
                {option.trailing && (
                  <span className="dropdown-select__option-trailing">
                    {option.trailing}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
