import type { Bilingual } from "./types";

/**
 * How one relationship type looks and behaves. To add a new type, add one
 * entry to RELATION_STYLES (and its colour token in knowledge-model.css);
 * the view, legend, layout and details panel all read from this registry.
 */
export type RelationStyle = {
  label: Bilingual;
  /** CSS colour, normally a token defined for light and dark mode. */
  color: string;
  /** SVG stroke-dasharray; undefined draws a solid line. */
  dash?: string;
  /** Directed links get an arrowhead at the `to` end. */
  directed: boolean;
  /** Directed links that also set the order of siblings in the layout. */
  layered: boolean;
  /** Details-panel headings: links coming in / going out of a node. */
  incoming: Bilingual;
  outgoing: Bilingual;
};

export const RELATION_STYLES: Record<string, RelationStyle> = {
  prerequisite: {
    label: { en: "Prerequisite", ar: "متطلب سابق" },
    color: "var(--km-prerequisite)",
    directed: true,
    layered: true,
    incoming: { en: "Prerequisites", ar: "المتطلبات السابقة" },
    outgoing: { en: "Dependents", ar: "المفاهيم المعتمدة عليه" },
  },
  related: {
    label: { en: "Related", ar: "مرتبط" },
    color: "var(--km-related)",
    dash: "10 7",
    directed: false,
    layered: false,
    incoming: { en: "Related", ar: "مفاهيم مرتبطة" },
    outgoing: { en: "Related", ar: "مفاهيم مرتبطة" },
  },
};

/** Style for any link that ends on a reference node (outside the current scope). */
export const REFERENCE_STYLE = {
  label: { en: "External reference", ar: "مرجع خارجي" } satisfies Bilingual,
  color: "var(--km-reference)",
  dash: "2 7",
};

/** Parent-to-child lines of the hierarchy itself. */
export const HIERARCHY_STYLE = {
  label: { en: "Contains", ar: "يحتوي" } satisfies Bilingual,
  color: "var(--km-hierarchy)",
};

export type LegendItem = {
  key: string;
  label: Bilingual;
  color: string;
  dash?: string;
  arrow: boolean;
};

export function legendItems(styles: Record<string, RelationStyle> = RELATION_STYLES): LegendItem[] {
  return [
    ...Object.entries(styles).map(([key, s]) => ({ key, label: s.label, color: s.color, dash: s.dash, arrow: s.directed })),
    { key: "reference", label: REFERENCE_STYLE.label, color: REFERENCE_STYLE.color, dash: REFERENCE_STYLE.dash, arrow: true },
    { key: "hierarchy", label: HIERARCHY_STYLE.label, color: HIERARCHY_STYLE.color, arrow: false },
  ];
}
