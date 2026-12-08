import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import { CATEGORY_ORDER, COMPONENT_DEFS } from '@/registry/componentCatalog';
import { useCircuitStore } from '@/store/circuitStore';
import { PaletteThumb } from './PaletteThumb';

export function ComponentPalette() {
  const paletteOpen = useCircuitStore((s) => s.paletteOpen);
  const setPaletteOpen = useCircuitStore((s) => s.setPaletteOpen);
  const search = useCircuitStore((s) => s.paletteSearch);
  const setSearch = useCircuitStore((s) => s.setPaletteSearch);
  const collapsed = useCircuitStore((s) => s.collapsedCategories);
  const toggleCategory = useCircuitStore((s) => s.toggleCategory);
  const placingDefId = useCircuitStore((s) => s.placingDefId);
  const startPlacing = useCircuitStore((s) => s.startPlacing);

  if (!paletteOpen) return null;

  const query = search.trim().toLowerCase();
  const filtered = query
    ? COMPONENT_DEFS.filter(
        (d) =>
          d.name.toLowerCase().includes(query) ||
          d.shortName.toLowerCase().includes(query) ||
          d.category.toLowerCase().includes(query) ||
          d.keywords.some((k) => k.includes(query))
      )
    : COMPONENT_DEFS;

  const handleSelectPart = (id: string) => {
    startPlacing(placingDefId === id ? null : id);
    if (window.innerWidth <= 900) {
      setPaletteOpen(false);
    }
  };

  return (
    <aside className="cf-palette" aria-label="Component palette">
      <div className="cf-palette-search-wrap" style={{ position: 'relative' }}>
        <Search
          size={14}
          style={{
            position: 'absolute',
            left: 16,
            top: '50%',
            transform: 'translateY(-50%)',
            color: 'var(--cf-text-secondary)',
            pointerEvents: 'none'
          }}
        />
        <input
          type="search"
          className="cf-palette-search"
          placeholder="Search components..."
          aria-label="Search components"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="cf-palette-list">
        {CATEGORY_ORDER.map((category) => {
          const items = filtered.filter((d) => d.category === category);
          if (items.length === 0) return null;
          const isCollapsed = !query && Boolean(collapsed[category]);

          return (
            <section key={category}>
              <button
                type="button"
                className="cf-cat-header"
                aria-expanded={!isCollapsed}
                onClick={() => toggleCategory(category)}
              >
                {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                <span>{category}</span>
              </button>

              {!isCollapsed && (
                <div className="cf-cat-grid">
                  {items.map((def) => {
                    const active = placingDefId === def.id;
                    return (
                      <button
                        key={def.id}
                        type="button"
                        className={`cf-part-btn ${active ? 'active' : ''}`}
                        title={def.name}
                        aria-pressed={active}
                        onClick={() => handleSelectPart(def.id)}
                      >
                        <PaletteThumb def={def} active={active} size={24} />
                        <span>{def.shortName}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}

        {filtered.length === 0 && (
          <div style={{ padding: '20px 8px', fontSize: 12, color: 'var(--cf-text-secondary)', textAlign: 'center' }}>
            No matching components
          </div>
        )}
      </div>
    </aside>
  );
}
