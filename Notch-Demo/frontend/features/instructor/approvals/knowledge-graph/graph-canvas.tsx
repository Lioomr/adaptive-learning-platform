"use client";
import { memo, useEffect, useMemo, useRef, type CSSProperties } from "react";
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useStore,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { cn } from "@/lib/utils";
import { FIT_VIEW, NODE_FONT_PX, NODE_H, NODE_W, type EdgeSpec, type Lang } from "./model";

export type Selection = { kind: "node" | "edge"; id: string } | null;
export type CanvasNode = { id: string; label: string; rejected?: boolean };
type ConceptData = { label: string; rejected: boolean; selected: boolean; near: boolean; lang: Lang };
type ConceptFlowNode = Node<ConceptData, "concept">;

/**
 * Minimap only for graphs too big to read at fit (smaller ones fill the canvas, where it would hide
 * a corner node) and while it stays cheap (it redraws every node on each viewport change).
 */
const MINIMAP_RANGE = { min: 40, max: 120 };

/** React Flow's built-in light chrome (controls, minimap, attribution) mapped onto the app's theme tokens. */
const themeVars = {
  "--xy-background-color": "var(--background)",
  "--xy-controls-button-background-color": "var(--card)",
  "--xy-controls-button-background-color-hover": "var(--muted)",
  "--xy-controls-button-color": "var(--foreground)",
  "--xy-controls-button-color-hover": "var(--foreground)",
  "--xy-controls-button-border-color": "var(--border)",
  "--xy-controls-box-shadow": "none",
  "--xy-minimap-background-color": "var(--card)",
  "--xy-minimap-mask-background-color": "color-mix(in oklab, var(--background) 70%, transparent)",
  "--xy-minimap-mask-stroke-color": "var(--ai)",
  "--xy-minimap-mask-stroke-width": "2",
  "--xy-minimap-node-background-color": "var(--muted-foreground)",
  "--xy-minimap-node-stroke-color": "transparent",
  "--xy-attribution-background-color": "transparent",
} as CSSProperties;

const ConceptNode = memo(function ConceptNode({ data }: NodeProps<ConceptFlowNode>) {
  return (
    <div
      data-testid="graph-node"
      data-state={data.rejected ? "rejected" : data.selected ? "selected" : "normal"}
      className={cn(
        "flex items-center justify-center rounded-lg border bg-card px-2 text-center font-medium leading-[1.2] text-foreground shadow-xs",
        data.selected ? "border-ai ring-2 ring-ai" : data.near ? "border-ai" : "border-border",
        data.rejected && "border-dashed border-danger text-muted-foreground line-through opacity-60",
      )}
      style={{ width: NODE_W, height: NODE_H, fontSize: NODE_FONT_PX }}
      title={data.label}
      dir={data.lang === "ar" ? "rtl" : "ltr"}
      lang={data.lang}
    >
      <Handle type="target" position={Position.Top} isConnectable={false} className="!size-1 !min-h-0 !min-w-0 !border-0 !bg-transparent" />
      <span className="line-clamp-3 break-words">{data.label}</span>
      <Handle type="source" position={Position.Bottom} isConnectable={false} className="!size-1 !min-h-0 !min-w-0 !border-0 !bg-transparent" />
    </div>
  );
}, (a, b) => (Object.keys(a.data) as (keyof ConceptData)[]).every(k => a.data[k] === b.data[k]));
const nodeTypes = { concept: ConceptNode };

export type CanvasRequest = { kind: "fit" } | { kind: "focus"; id: string };

/**
 * Runs "Fit to view" / focus requests, and refits when the canvas changes size (window resize,
 * layout shift) unless the reader has panned or zoomed since the last fit.
 */
function ViewportController({ request, positions, userMovedRef }: { request: { n: number; value: CanvasRequest } | null; positions: Record<string, { x: number; y: number }>; userMovedRef: { current: boolean } }) {
  const flow = useReactFlow();
  const width = useStore(s => s.width);
  const height = useStore(s => s.height);
  useEffect(() => {
    if (width && height && !userMovedRef.current) void flow.fitView(FIT_VIEW);
  }, [width, height, flow, userMovedRef]);
  useEffect(() => {
    if (!request) return;
    const { value } = request;
    if (value.kind === "fit") {
      userMovedRef.current = false;
      void flow.fitView({ ...FIT_VIEW, duration: 250 });
    } else {
      const p = positions[value.id];
      if (p) void flow.setCenter(p.x + NODE_W / 2, p.y + NODE_H / 2, { zoom: 1.1, duration: 300 });
    }
  }, [request, positions, flow, userMovedRef]);
  return null;
}

/**
 * React Flow drawing of a concept graph. Positions come from the caller's layered layout (fixed,
 * not draggable); nodes are memoised and node objects are reused while unchanged.
 */
export function GraphCanvas({
  nodes,
  edges,
  positions,
  selection,
  near,
  onSelect,
  request,
  lang,
  label,
}: {
  nodes: CanvasNode[];
  edges: EdgeSpec[];
  positions: Record<string, { x: number; y: number }>;
  selection: Selection;
  near: Set<string>;
  onSelect: (selection: Selection) => void;
  request: { n: number; value: CanvasRequest } | null;
  lang: Lang;
  label: string;
}) {
  const flowNodes = useMemo(() => nodes.filter(n => positions[n.id]).map<ConceptFlowNode>(n => ({
    id: n.id,
    type: "concept",
    position: positions[n.id],
    width: NODE_W,
    height: NODE_H,
    ariaLabel: n.label,
    data: { label: n.label, rejected: !!n.rejected, selected: selection?.kind === "node" && selection.id === n.id, near: near.has(n.id), lang },
  })), [nodes, positions, selection, near, lang]);

  const flowEdges = useMemo<Edge[]>(() => edges.map(e => {
    const chosen = selection?.kind === "edge" && selection.id === e.id;
    return {
      id: e.id,
      source: e.source,
      target: e.target,
      type: "default",
      interactionWidth: 16,
      markerEnd: { type: e.marker === "arrow" ? MarkerType.Arrow : MarkerType.ArrowClosed, color: e.stroke, width: 18, height: 18 },
      style: { stroke: e.stroke, strokeDasharray: e.dash, strokeWidth: chosen ? 3.2 : 1.6, opacity: e.opacity },
      zIndex: chosen ? 1 : 0,
    };
  }), [edges, selection]);

  const userMovedRef = useRef(false);
  return (
    <div dir="ltr" className="h-[420px] w-full overflow-hidden rounded-lg border border-border bg-background sm:h-[clamp(560px,68vh,820px)]" role="group" aria-label={label} data-testid="graph-canvas">
      <ReactFlowProvider>
        <ReactFlow
          nodes={flowNodes}
          edges={flowEdges}
          nodeTypes={nodeTypes}
          onNodeClick={(_, node) => onSelect({ kind: "node", id: node.id })}
          onEdgeClick={(_, edge) => onSelect({ kind: "edge", id: edge.id })}
          onPaneClick={() => onSelect(null)}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          onMoveStart={event => { if (event) userMovedRef.current = true; }}
          fitView
          fitViewOptions={FIT_VIEW}
          style={themeVars}
          minZoom={0.05}
          maxZoom={2}
        >
          <Background gap={24} size={1} color="var(--border)" />
          <Controls showInteractive={false} showFitView={false} position="bottom-left" className="overflow-hidden rounded-md border border-border" />
          {nodes.length > MINIMAP_RANGE.min && nodes.length <= MINIMAP_RANGE.max ? <MiniMap pannable zoomable position="bottom-right" className="overflow-hidden rounded-md border border-border" /> : null}
          <ViewportController request={request} positions={positions} userMovedRef={userMovedRef} />
        </ReactFlow>
      </ReactFlowProvider>
    </div>
  );
}
