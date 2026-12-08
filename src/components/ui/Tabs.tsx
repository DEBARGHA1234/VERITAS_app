"use client";

export function Tabs<T extends string>({ items, active, onChange }: {
  items: ReadonlyArray<{ id: T; label: string }>;
  active: T;
  onChange: (id: T) => void;
}) {
  return (
    <div role="tablist" className="flex flex-wrap gap-1 border-b border-border-plum mb-4">
      {items.map((item) => {
        const isCurrent = item.id === active;
        return (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={isCurrent}
            onClick={() => onChange(item.id)}
            className={`px-4 py-2 text-sm font-medium border-b-2 cursor-pointer transition-colors ${
              isCurrent ? "border-pink text-plum" : "border-transparent text-muted-plum hover:text-plum"
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
