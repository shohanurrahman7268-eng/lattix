"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";

export interface MenuItem {
  id: string;
  symbol: string;
  name: string;
  image?: string;
}

export function DarkMenu({
  label,
  items,
  value,
  onChange,
  variant = "token",
}: {
  label: string;
  items: MenuItem[];
  value: string;
  onChange: (id: string) => void;
  variant?: "token" | "network";
}) {
  const { copy } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [dropUp, setDropUp] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = items.find((item) => item.id === value) ?? items[0];
  const showSearch = items.length > 4;
  const needle = query.trim().toLowerCase();
  const filtered = needle
    ? items.filter((item) => item.symbol.toLowerCase().includes(needle) || item.name.toLowerCase().includes(needle))
    : items;
  const filteredRef = useRef(filtered);
  const activeRef = useRef(active);
  const onChangeRef = useRef(onChange);
  filteredRef.current = filtered;
  activeRef.current = active;
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      const rows = filteredRef.current;
      if (event.key === "Escape") {
        setOpen(false);
        return;
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        setActive((current) => {
          if (rows.length === 0) return 0;
          const next = event.key === "ArrowDown" ? current + 1 : current - 1;
          return (next + rows.length) % rows.length;
        });
      }
      if (event.key === "Enter") {
        const choice = rows[activeRef.current];
        if (!choice) return;
        event.preventDefault();
        onChangeRef.current(choice.id);
        setOpen(false);
      }
    };
    const onPointer = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onOther = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== listId) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    window.addEventListener("lattix-menu", onOther);
    window.dispatchEvent(new CustomEvent("lattix-menu", { detail: listId }));
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
      window.removeEventListener("lattix-menu", onOther);
    };
  }, [listId, open]);

  function toggle() {
    const rect = root.current?.getBoundingClientRect();
    setDropUp(Boolean(rect && rect.bottom > window.innerHeight * 0.62));
    setQuery("");
    setActive(Math.max(0, items.findIndex((item) => item.id === value)));
    setOpen((current) => !current);
  }

  return (
    <div className={`menu ${variant === "network" ? "menu-network" : ""} ${dropUp ? "menu-up" : ""}`} ref={root}>
      <button
        type="button"
        className={`token-pill menu-trigger ${variant === "network" ? "network-trigger" : ""}`}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={toggle}
      >
        {variant === "token" ? <TokenMark symbol={selected?.symbol ?? "?"} image={selected?.image} /> : null}
        <span className="menu-trigger-label">{variant === "network" ? selected?.name : selected?.symbol}</span>
        <span className="menu-caret" aria-hidden>
          ▾
        </span>
      </button>
      {open ? (
        <div className="menu-panel" id={listId} role="listbox" aria-label={label}>
          {showSearch ? (
            <input
              className="menu-search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              placeholder={copy.common.search}
              aria-label={copy.common.search}
              autoFocus
            />
          ) : null}
          <ul>
            {filtered.map((item, index) => (
              <li key={item.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={item.id === value}
                  className={`menu-option ${index === active ? "menu-option-active" : ""}`}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => {
                    onChange(item.id);
                    setOpen(false);
                  }}
                >
                  <TokenMark symbol={variant === "network" ? item.name : item.symbol} image={item.image} />
                  <span className="menu-option-copy">
                    <span className="menu-symbol">{variant === "network" ? item.name : item.symbol}</span>
                    {variant === "token" && item.name !== item.symbol ? <span className="menu-name">{item.name}</span> : null}
                  </span>
                </button>
              </li>
            ))}
            {filtered.length === 0 ? <li className="menu-empty">{copy.common.noMatch}</li> : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export function TokenMark({ symbol, image, className = "token-logo" }: { symbol: string; image?: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const usable = Boolean(image) && !failed;
  useEffect(() => {
    setFailed(false);
  }, [image]);
  if (usable) {
    return (
      // Coin icons come from CoinGecko, which the page CSP already allows.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={image} alt="" width={28} height={28} className={className} onError={() => setFailed(true)} />
    );
  }
  return (
    <span className="token-mark" aria-hidden>
      {(symbol || "?").slice(0, 1).toUpperCase()}
    </span>
  );
}
