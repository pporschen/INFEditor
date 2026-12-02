import { useReducer } from "react";
import { kvHeaderRow, kvHeaderCol } from "./kv";
import { GRID, halfExtents } from "./geometry";
import type {
	CodeLang,
	Doc,
	DiagNode,
	DiagTable,
	TableLoop,
	DiagDerivation,
	DerivField,
	Shape,
	RelType,
	GateType,
	LineArrow,
	LabelPos,
} from "./types";

export type Action =
	| {
			type: "ADD_SHAPE";
			id: string;
			shape: Shape;
			ax: number;
			ay: number;
			bx: number;
			by: number;
	  }
	| { type: "ADD_DOT"; id: string; x: number; y: number }
	| { type: "MOVE_NODE"; id: string; x: number; y: number }
	| { type: "ADD_EDGE"; id: string; from: string; to: string }
	| { type: "ADD_LINE"; id: string; x1: number; y1: number; x2: number; y2: number }
	| { type: "DELETE_NODE"; id: string }
	| { type: "DELETE_EDGE"; id: string }
	| { type: "DELETE_LINE"; id: string }
	| { type: "MOVE_LINE"; id: string; dx: number; dy: number }
	| { type: "RESIZE_LINE"; id: string; delta: number }
	| { type: "SET_LINE_ARROW"; id: string; arrow: LineArrow }
	| { type: "SET_LINE_LABEL"; id: string; label: string }
	| { type: "SET_LINE_LABEL_POS"; id: string; pos: LabelPos }
	| { type: "ADD_TEXT"; id: string; x: number; y: number; kind: "label" | "text" | "code" }
	| { type: "SET_TEXT_LANG"; id: string; lang: CodeLang }
	| { type: "SET_TEXT"; id: string; text: string }
	| { type: "SET_TEXT_SIZE"; id: string; delta: number }
	| { type: "SET_TEXT_ALIGN"; id: string; align: "left" | "center" }
	| { type: "TOGGLE_TEXT_BOLD"; id: string }
	| { type: "TOGGLE_TEXT_BORDER"; id: string }
	| { type: "MOVE_TEXT"; id: string; x: number; y: number }
	| { type: "DELETE_TEXT"; id: string }
	| { type: "ADD_IMAGE"; id: string; x: number; y: number; w: number; h: number; dataUrl: string }
	| { type: "MOVE_IMAGE"; id: string; x: number; y: number }
	| { type: "RESIZE_IMAGE"; id: string; w: number; h: number }
	| { type: "ADD_IMAGE_LINE"; id: string; annotationId: string; x1: number; y1: number; x2: number; y2: number }
	| { type: "ADD_IMAGE_TEXT"; id: string; annotationId: string; x: number; y: number }
	| { type: "SET_IMAGE_ANNOTATION_TEXT"; id: string; annotationId: string; text: string }
	| { type: "SET_IMAGE_ANNOTATION_SIZE"; id: string; annotationId: string; delta: number }
	| { type: "DELETE_IMAGE_ANNOTATION"; id: string; annotationId: string }
	| { type: "TRANSFORM_IMAGE"; id: string; rotationDelta?: number; scaleFactor?: number }
	| { type: "DELETE_IMAGE"; id: string }
	| { type: "ADD_TABLE"; table: DiagTable }
	| { type: "SET_TABLE_CELL"; id: string; row: number; col: number; text: string }
	| { type: "TABLE_ROWS"; id: string; delta: number; after?: number }
	| { type: "TABLE_COLS"; id: string; delta: number; after?: number }
	| { type: "TABLE_WIDTH"; id: string; delta: number }
	| { type: "QM_VARS"; id: string; delta: number }
	| { type: "TOGGLE_STRIKE"; id: string; row: number; col: number }
	| { type: "MOVE_ROW"; id: string; row: number; dir: number }
	| { type: "TOGGLE_BOLD_SEP"; id: string; axis: "col" | "row"; index: number }
	| { type: "TOGGLE_HIGHLIGHT"; id: string; axis: "col" | "row"; index: number }
	| { type: "CLEAR_HIGHLIGHTS"; id: string }
	| {
			type: "SET_TABLE_COLOR";
			id: string;
			scope: "cell" | "row" | "col";
			row?: number;
			col?: number;
			color: string | null;
	  }
	| { type: "CLEAR_TABLE_COLORS"; id: string }
	| { type: "TOGGLE_TABLE_HEADER"; id: string }
	| { type: "TOGGLE_TABLE_MATH"; id: string }
	| { type: "TOGGLE_CELL_TOGGLE_LOCK"; id: string }
	| { type: "TOGGLE_TABLE_FORM"; id: string }
	| { type: "FILL_TABLE_INPUTS"; id: string }
	| { type: "MOVE_TABLE"; id: string; x: number; y: number }
	| { type: "TRANSFORM_TABLE"; id: string; rotationDelta?: number; scaleFactor?: number }
	| { type: "DELETE_TABLE"; id: string }
	| { type: "ADD_TABLE_LOOP"; id: string; loop: TableLoop }
	| { type: "SET_LOOP_LABEL"; id: string; loopId: string; label: string }
	| { type: "SET_LOOP_COLOR"; id: string; loopId: string; color: string }
	| { type: "TOGGLE_LOOP_WRAP"; id: string; loopId: string; axis: "h" | "v" }
	| { type: "DEL_TABLE_LOOP"; id: string; loopId: string }
	| { type: "ADD_DERIV"; derivation: DiagDerivation }
	| { type: "SET_DERIV"; id: string; index: number; field: DerivField; value: string }
	| { type: "ADD_DERIV_STEP"; id: string; after: number; rel?: string }
	| { type: "DEL_DERIV_STEP"; id: string; index: number }
	| { type: "MOVE_DERIV"; id: string; x: number; y: number }
	| { type: "MOVE_MANY"; refs: { kind: string; id: string }[]; dx: number; dy: number }
	| {
			type: "TRANSFORM_MANY";
			refs: { kind: string; id: string }[];
			cx: number;
			cy: number;
			rotationDelta?: number;
			scaleFactor?: number;
	  }
	| { type: "DELETE_DERIV"; id: string }
	| { type: "SET_PAGES"; count: number }
	| { type: "SET_DOC_NAME"; name: string }
	| { type: "SET_DOC_NOTES"; notes: string }
	| { type: "SET_NODE_LABEL"; id: string; label: string }
	| { type: "SET_NODE_LABEL_ROT"; id: string; rot: 0 | 90 | 180 | 270 }
	| { type: "SET_EDGE_LABEL"; id: string; label: string }
	| { type: "SET_EDGE_LABEL_ROT"; id: string; rot: 0 | 90 | 180 | 270 }
	| { type: "SET_LINE_LABEL_ROT"; id: string; rot: 0 | 90 | 180 | 270 }
	| { type: "SET_TEXT_LABEL_ROT"; id: string; rot: 0 | 90 | 180 | 270 }
	| { type: "SET_EDGE_CURVE"; id: string; curve: number }
	| { type: "SET_EDGE_ANGLE"; id: string; angle: number }
	| { type: "SET_EDGE_REL"; id: string; rel: RelType }
	| { type: "SET_NODE_GATE"; id: string; gate: GateType | "none" }
	| { type: "ROTATE_NODE_NEG"; id: string }
	| { type: "TOGGLE_ACCEPTING"; id: string }
	| { type: "TOGGLE_START"; id: string }
	| { type: "TOGGLE_DOT_HOLLOW"; id: string }
	| { type: "TOGGLE_NODE_TRANSPARENT"; id: string }
	| { type: "CLEAR" }
	| { type: "LOAD"; doc: Doc }
	| { type: "UNDO" };

interface History {
	past: Doc[];
	present: Doc;
}

function occupied(doc: Doc, x: number, y: number, exceptId?: string): boolean {
	return doc.nodes.some((n) => n.id !== exceptId && n.x === x && n.y === y);
}

function docReducer(doc: Doc, a: Action): Doc {
	switch (a.type) {
		case "ADD_SHAPE": {
			// Both states (ellipses) and boxes are drawn from two opposite corners.
			const w = Math.abs(a.bx - a.ax);
			const h = Math.abs(a.by - a.ay);
			if (w === 0 || h === 0) return doc; // degenerate → ignore
			const node: DiagNode = {
				id: a.id, // supplied by caller so it can select + focus the new node
				x: (a.ax + a.bx) / 2, // center (may land on a half-cell)
				y: (a.ay + a.by) / 2,
				label: "",
				shape: a.shape,
				accepting: false,
				start: false,
				w,
				h,
			};
			return { ...doc, nodes: [...doc.nodes, node] };
		}
		case "ADD_DOT": {
			if (occupied(doc, a.x, a.y)) return doc;
			const node: DiagNode = {
				id: a.id,
				x: a.x,
				y: a.y,
				label: "",
				shape: "dot",
				accepting: false,
				start: false,
			};
			return { ...doc, nodes: [...doc.nodes, node] };
		}
		case "MOVE_NODE": {
			const node = doc.nodes.find((n) => n.id === a.id);
			if (!node) return doc;
			// Anchor moves by the TOP-LEFT corner: the clicked grid point becomes the
			// node's upper-left, keeping sized shapes aligned to the grid lines.
			// Legacy nodes without w/h fall back to centering on the clicked point.
			let cx = a.x;
			let cy = a.y;
			if (node.w != null && node.h != null) {
				cx = a.x + node.w / 2;
				cy = a.y + node.h / 2;
			}
			if (occupied(doc, cx, cy, a.id)) return doc;
			return {
				...doc,
				nodes: doc.nodes.map((n) => (n.id === a.id ? { ...n, x: cx, y: cy } : n)),
			};
		}
		case "ADD_EDGE":
			return {
				...doc,
				edges: [...doc.edges, { id: a.id, from: a.from, to: a.to, label: "" }],
			};
		case "ADD_LINE":
			return {
				...doc,
				lines: [...doc.lines, { id: a.id, x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2 }],
			};
		case "DELETE_NODE":
			return {
				...doc,
				nodes: doc.nodes.filter((n) => n.id !== a.id),
				edges: doc.edges.filter((e) => e.from !== a.id && e.to !== a.id),
			};
		case "DELETE_EDGE":
			return { ...doc, edges: doc.edges.filter((e) => e.id !== a.id) };
		case "DELETE_LINE":
			return { ...doc, lines: doc.lines.filter((l) => l.id !== a.id) };
		case "MOVE_LINE":
			return {
				...doc,
				lines: doc.lines.map((l) =>
					l.id === a.id
						? {
								...l,
								x1: l.x1 + a.dx,
								y1: l.y1 + a.dy,
								x2: l.x2 + a.dx,
								y2: l.y2 + a.dy,
							}
						: l,
				),
			};
		case "RESIZE_LINE":
			return {
				...doc,
				lines: doc.lines.map((l) => {
					if (l.id !== a.id) return l;
					const dx = l.x2 - l.x1;
					const dy = l.y2 - l.y1;
					const len = Math.hypot(dx, dy) || 1;
					const next = len + a.delta;
					if (next < 0.2) return l; // keep a minimum length
					const ux = dx / len;
					const uy = dy / len;
					return { ...l, x2: l.x1 + ux * next, y2: l.y1 + uy * next };
				}),
			};
		case "SET_LINE_ARROW":
			return {
				...doc,
				lines: doc.lines.map((l) => (l.id === a.id ? { ...l, arrow: a.arrow === "none" ? undefined : a.arrow } : l)),
			};
		case "SET_LINE_LABEL":
			return {
				...doc,
				lines: doc.lines.map((l) => (l.id === a.id ? { ...l, label: a.label } : l)),
			};
		case "SET_LINE_LABEL_POS":
			return {
				...doc,
				lines: doc.lines.map((l) => (l.id === a.id ? { ...l, labelPos: a.pos } : l)),
			};
		case "SET_LINE_LABEL_ROT":
			return {
				...doc,
				lines: doc.lines.map((l) => (l.id === a.id ? { ...l, labelRot: a.rot } : l)),
			};
		case "SET_NODE_LABEL":
			return {
				...doc,
				nodes: doc.nodes.map((n) => (n.id === a.id ? { ...n, label: a.label } : n)),
			};
		case "SET_NODE_LABEL_ROT":
			return {
				...doc,
				nodes: doc.nodes.map((n) => (n.id === a.id ? { ...n, labelRot: a.rot } : n)),
			};
		case "SET_EDGE_LABEL":
			return {
				...doc,
				edges: doc.edges.map((e) => (e.id === a.id ? { ...e, label: a.label } : e)),
			};
		case "SET_EDGE_LABEL_ROT":
			return {
				...doc,
				edges: doc.edges.map((e) => (e.id === a.id ? { ...e, labelRot: a.rot } : e)),
			};
		case "SET_EDGE_CURVE":
			return {
				...doc,
				edges: doc.edges.map((e) => (e.id === a.id ? { ...e, curve: a.curve } : e)),
			};
		case "SET_EDGE_ANGLE":
			return {
				...doc,
				edges: doc.edges.map((e) => (e.id === a.id ? { ...e, angle: a.angle } : e)),
			};
		case "SET_EDGE_REL":
			return {
				...doc,
				edges: doc.edges.map((e) => (e.id === a.id ? { ...e, rel: a.rel } : e)),
			};
		case "SET_NODE_GATE":
			return {
				...doc,
				nodes: doc.nodes.map((n) => (n.id === a.id ? { ...n, gate: a.gate === "none" ? undefined : a.gate } : n)),
			};
		case "ROTATE_NODE_NEG":
			return {
				...doc,
				nodes: doc.nodes.map((n) =>
					n.id === a.id ? { ...n, negPos: (((n.negPos ?? 0) + 1) % 4) as 0 | 1 | 2 | 3 } : n,
				),
			};
		case "TOGGLE_ACCEPTING":
			return {
				...doc,
				nodes: doc.nodes.map((n) => (n.id === a.id ? { ...n, accepting: !n.accepting } : n)),
			};
		case "TOGGLE_START":
			return {
				...doc,
				nodes: doc.nodes.map((n) => (n.id === a.id ? { ...n, start: !n.start } : n)),
			};
		case "TOGGLE_DOT_HOLLOW":
			return {
				...doc,
				nodes: doc.nodes.map((n) => (n.id === a.id ? { ...n, hollow: !n.hollow } : n)),
			};
		case "TOGGLE_NODE_TRANSPARENT":
			return {
				...doc,
				nodes: doc.nodes.map((n) => (n.id === a.id ? { ...n, transparent: !n.transparent } : n)),
			};
		case "ADD_TEXT":
			return {
				...doc,
				texts: [
					...doc.texts,
					{
						id: a.id,
						x: a.x,
						y: a.y,
						text: "",
						kind: a.kind,
						...(a.kind === "text" ? { size: 1, align: "left" as const } : {}),
						...(a.kind === "code" ? { size: 1, lang: "java" as const } : {}),
					},
				],
			};
		case "SET_TEXT":
			return {
				...doc,
				texts: doc.texts.map((t) => (t.id === a.id ? { ...t, text: a.text } : t)),
			};
		case "SET_TEXT_LABEL_ROT":
			return {
				...doc,
				texts: doc.texts.map((t) => (t.id === a.id ? { ...t, labelRot: a.rot } : t)),
			};
		case "SET_TEXT_SIZE":
			return {
				...doc,
				texts: doc.texts.map((t) =>
					t.id === a.id ? { ...t, size: Math.max(0.6, Math.min(4, (t.size ?? 1) + a.delta)) } : t,
				),
			};
		case "SET_TEXT_ALIGN":
			return {
				...doc,
				texts: doc.texts.map((t) => (t.id === a.id ? { ...t, align: a.align } : t)),
			};
		case "SET_TEXT_LANG":
			return {
				...doc,
				texts: doc.texts.map((t) => (t.id === a.id ? { ...t, lang: a.lang } : t)),
			};
		case "TOGGLE_TEXT_BOLD":
			return {
				...doc,
				texts: doc.texts.map((t) => (t.id === a.id ? { ...t, bold: !t.bold } : t)),
			};
		case "TOGGLE_TEXT_BORDER":
			return {
				...doc,
				texts: doc.texts.map((t) => (t.id === a.id ? { ...t, border: !t.border } : t)),
			};
		case "MOVE_TEXT":
			return {
				...doc,
				texts: doc.texts.map((t) => (t.id === a.id ? { ...t, x: a.x, y: a.y } : t)),
			};
		case "DELETE_TEXT":
			return { ...doc, texts: doc.texts.filter((t) => t.id !== a.id) };
		case "ADD_IMAGE":
			return {
				...doc,
				images: [
					...doc.images,
					{
						id: a.id,
						x: a.x,
						y: a.y,
						w: a.w,
						h: a.h,
						dataUrl: a.dataUrl,
					},
				],
			};
		case "MOVE_IMAGE":
			return {
				...doc,
				images: doc.images.map((img) => (img.id === a.id ? { ...img, x: a.x, y: a.y } : img)),
			};
		case "RESIZE_IMAGE":
			return {
				...doc,
				images: doc.images.map((img) => (img.id === a.id ? { ...img, w: a.w, h: a.h } : img)),
			};
		case "ADD_IMAGE_LINE":
			return {
				...doc,
				images: doc.images.map((img) =>
					img.id === a.id
						? {
								...img,
								annotations: [
									...(img.annotations ?? []),
									{ id: a.annotationId, kind: "line", x1: a.x1, y1: a.y1, x2: a.x2, y2: a.y2 },
								],
							}
						: img,
				),
			};
		case "ADD_IMAGE_TEXT":
			return {
				...doc,
				images: doc.images.map((img) =>
					img.id === a.id
						? {
								...img,
								annotations: [
									...(img.annotations ?? []),
									{ id: a.annotationId, kind: "text", x: a.x, y: a.y, text: "", size: 1 },
								],
							}
						: img,
				),
			};
		case "SET_IMAGE_ANNOTATION_TEXT":
			return {
				...doc,
				images: doc.images.map((img) =>
					img.id === a.id
						? {
								...img,
								annotations: (img.annotations ?? []).map((annotation) =>
									annotation.id === a.annotationId && annotation.kind === "text"
										? { ...annotation, text: a.text }
										: annotation,
								),
							}
						: img,
				),
			};
		case "SET_IMAGE_ANNOTATION_SIZE":
			return {
				...doc,
				images: doc.images.map((img) =>
					img.id === a.id
						? {
								...img,
								annotations: (img.annotations ?? []).map((annotation) =>
									annotation.id === a.annotationId && annotation.kind === "text"
										? { ...annotation, size: Math.max(0.6, Math.min(4, (annotation.size ?? 1) + a.delta)) }
										: annotation,
								),
							}
						: img,
				),
			};
		case "DELETE_IMAGE_ANNOTATION":
			return {
				...doc,
				images: doc.images.map((img) =>
					img.id === a.id
						? { ...img, annotations: (img.annotations ?? []).filter((annotation) => annotation.id !== a.annotationId) }
						: img,
				),
			};
		case "TRANSFORM_IMAGE":
			return {
				...doc,
				images: doc.images.map((img) =>
					img.id === a.id
						? {
								...img,
								rotation: (((((img.rotation ?? 0) + (a.rotationDelta ?? 0)) % 360) + 360) % 360) as 0 | 90 | 180 | 270,
								scale: Math.max(0.25, Math.min(4, (img.scale ?? 1) * (a.scaleFactor ?? 1))),
							}
						: img,
				),
			};
		case "DELETE_IMAGE":
			return { ...doc, images: doc.images.filter((img) => img.id !== a.id) };
		case "ADD_TABLE":
			return { ...doc, tables: [...doc.tables, a.table] };
		case "SET_TABLE_CELL":
			return {
				...doc,
				tables: doc.tables.map((t) =>
					t.id === a.id
						? {
								...t,
								cells: t.cells.map((row, r) => (r === a.row ? row.map((c, ci) => (ci === a.col ? a.text : c)) : row)),
							}
						: t,
				),
			};
		case "TABLE_ROWS":
			return {
				...doc,
				tables: doc.tables.map((t) => {
					if (t.id !== a.id) return t;
					const shiftIndexMap = (src: Record<string, string> | undefined, insertAt: number, add: number) => {
						const out: Record<string, string> = {};
						for (const [k, v] of Object.entries(src ?? {})) {
							const idx = Number(k);
							if (Number.isNaN(idx)) continue;
							const next = idx >= insertAt ? idx + add : idx;
							out[String(next)] = v;
						}
						return out;
					};
					const shiftCellMapRows = (src: Record<string, string> | undefined, insertAt: number, add: number) => {
						const out: Record<string, string> = {};
						for (const [k, v] of Object.entries(src ?? {})) {
							const [r, c] = k.split(":");
							const rr = Number(r);
							if (Number.isNaN(rr)) continue;
							const nextR = rr >= insertAt ? rr + add : rr;
							out[`${nextR}:${c}`] = v;
						}
						return out;
					};
					if (a.delta < 0 && a.after != null) {
						if (t.rows <= 1) return t;
						const removeAt = Math.max(0, Math.min(t.rows - 1, a.after));
						const shiftRows = (arr?: number[]) =>
							arr?.filter((n) => n !== removeAt).map((n) => (n > removeAt ? n - 1 : n));
						const shiftIndexMap = (src?: Record<string, string>) => {
							const out: Record<string, string> = {};
							for (const [key, value] of Object.entries(src ?? {})) {
								const row = Number(key);
								if (Number.isNaN(row) || row === removeAt) continue;
								out[String(row > removeAt ? row - 1 : row)] = value;
							}
							return out;
						};
						const shiftCellMap = (src?: Record<string, string>) => {
							const out: Record<string, string> = {};
							for (const [key, value] of Object.entries(src ?? {})) {
								const [rowText, col] = key.split(":");
								const row = Number(rowText);
								if (Number.isNaN(row) || row === removeAt) continue;
								out[`${row > removeAt ? row - 1 : row}:${col}`] = value;
							}
							return out;
						};
						const struck = (t.struck ?? []).flatMap((key) => {
							const [rowText, col] = key.split(":");
							const row = Number(rowText);
							if (row === removeAt) return [];
							return [`${row > removeAt ? row - 1 : row}:${col}`];
						});
						const loops = t.loops
							?.filter((loop) => !(loop.r1 === removeAt && loop.r2 === removeAt))
							.map((loop) => ({
								...loop,
								r1: loop.r1 > removeAt ? loop.r1 - 1 : loop.r1,
								r2: loop.r2 >= removeAt ? loop.r2 - 1 : loop.r2,
							}));
						return {
							...t,
							rows: t.rows - 1,
							cells: t.cells.filter((_, row) => row !== removeAt),
							struck,
							boldRows: shiftRows(t.boldRows),
							hlRows: shiftRows(t.hlRows),
							rowColors: shiftIndexMap(t.rowColors),
							cellColors: shiftCellMap(t.cellColors),
							loops,
						};
					}
					if (a.delta > 0 && a.after != null) {
						const add = a.delta;
						const insertAt = Math.max(0, Math.min(t.rows, a.after + 1));
						const cells = t.cells.map((row) => row.slice());
						for (let i = 0; i < add; i++) {
							const row = Array(t.cols).fill("");
							// QM combination tables: keep the bit columns prefilled with 0
							if (t.checkCol != null) for (let c = 1; c <= t.cols - 3; c++) row[c] = "0";
							cells.splice(insertAt + i, 0, row);
						}
						const shiftRows = (arr?: number[]) => arr?.map((n) => (n >= insertAt ? n + add : n));
						const struck = (t.struck ?? []).map((k) => {
							const [r, c] = k.split(":");
							const rr = Number(r);
							return `${rr >= insertAt ? rr + add : rr}:${c}`;
						});
						const loops = t.loops?.map((lp) => ({
							...lp,
							r1: lp.r1 >= insertAt ? lp.r1 + add : lp.r1,
							r2: lp.r2 >= insertAt ? lp.r2 + add : lp.r2,
						}));
						return {
							...t,
							rows: t.rows + add,
							cells,
							struck,
							boldRows: shiftRows(t.boldRows),
							hlRows: shiftRows(t.hlRows),
							rowColors: shiftIndexMap(t.rowColors, insertAt, add),
							cellColors: shiftCellMapRows(t.cellColors, insertAt, add),
							loops,
						};
					}

					const rows = Math.max(1, t.rows + a.delta);
					const cells = t.cells.slice(0, rows);
					while (cells.length < rows) {
						const row = Array(t.cols).fill("");
						// QM combination tables: keep the bit columns prefilled with 0
						if (t.checkCol != null) for (let c = 1; c <= t.cols - 3; c++) row[c] = "0";
						cells.push(row);
					}
					return { ...t, rows, cells };
				}),
			};
		case "TABLE_COLS":
			return {
				...doc,
				tables: doc.tables.map((t) => {
					if (t.id !== a.id) return t;
					const shiftIndexMap = (src: Record<string, string> | undefined, insertAt: number, add: number) => {
						const out: Record<string, string> = {};
						for (const [k, v] of Object.entries(src ?? {})) {
							const idx = Number(k);
							if (Number.isNaN(idx)) continue;
							const next = idx >= insertAt ? idx + add : idx;
							out[String(next)] = v;
						}
						return out;
					};
					const shiftCellMapCols = (src: Record<string, string> | undefined, insertAt: number, add: number) => {
						const out: Record<string, string> = {};
						for (const [k, v] of Object.entries(src ?? {})) {
							const [r, c] = k.split(":");
							const cc = Number(c);
							if (Number.isNaN(cc)) continue;
							const nextC = cc >= insertAt ? cc + add : cc;
							out[`${r}:${nextC}`] = v;
						}
						return out;
					};
					if (a.delta < 0 && a.after != null) {
						if (t.cols <= 1) return t;
						const removeAt = Math.max(0, Math.min(t.cols - 1, a.after));
						const shiftCols = (arr?: number[]) =>
							arr?.filter((n) => n !== removeAt).map((n) => (n > removeAt ? n - 1 : n));
						const shiftIndexMap = (src?: Record<string, string>) => {
							const out: Record<string, string> = {};
							for (const [key, value] of Object.entries(src ?? {})) {
								const col = Number(key);
								if (Number.isNaN(col) || col === removeAt) continue;
								out[String(col > removeAt ? col - 1 : col)] = value;
							}
							return out;
						};
						const shiftCellMap = (src?: Record<string, string>) => {
							const out: Record<string, string> = {};
							for (const [key, value] of Object.entries(src ?? {})) {
								const [row, colText] = key.split(":");
								const col = Number(colText);
								if (Number.isNaN(col) || col === removeAt) continue;
								out[`${row}:${col > removeAt ? col - 1 : col}`] = value;
							}
							return out;
						};
						const struck = (t.struck ?? []).flatMap((key) => {
							const [row, colText] = key.split(":");
							const col = Number(colText);
							if (col === removeAt) return [];
							return [`${row}:${col > removeAt ? col - 1 : col}`];
						});
						const loops = t.loops
							?.filter((loop) => !(loop.c1 === removeAt && loop.c2 === removeAt))
							.map((loop) => ({
								...loop,
								c1: loop.c1 > removeAt ? loop.c1 - 1 : loop.c1,
								c2: loop.c2 >= removeAt ? loop.c2 - 1 : loop.c2,
							}));
						const cols = t.cols - 1;
						const inputCols = t.inputCols
							? Math.min(t.inputCols - (removeAt < t.inputCols ? 1 : 0), cols)
							: t.inputCols;
						return {
							...t,
							cols,
							cells: t.cells.map((row) => row.filter((_, col) => col !== removeAt)),
							inputCols,
							struck,
							boldCols: shiftCols(t.boldCols),
							hlCols: shiftCols(t.hlCols),
							colColors: shiftIndexMap(t.colColors),
							cellColors: shiftCellMap(t.cellColors),
							loops,
						};
					}
					if (a.delta > 0 && a.after != null) {
						const add = a.delta;
						const insertAt = Math.max(0, Math.min(t.cols, a.after + 1));
						const cells = t.cells.map((row) => {
							const copy = row.slice();
							for (let i = 0; i < add; i++) copy.splice(insertAt + i, 0, "");
							return copy;
						});
						const shiftCols = (arr?: number[]) => arr?.map((n) => (n >= insertAt ? n + add : n));
						const struck = (t.struck ?? []).map((k) => {
							const [r, c] = k.split(":");
							const cc = Number(c);
							return `${r}:${cc >= insertAt ? cc + add : cc}`;
						});
						const loops = t.loops?.map((lp) => ({
							...lp,
							c1: lp.c1 >= insertAt ? lp.c1 + add : lp.c1,
							c2: lp.c2 >= insertAt ? lp.c2 + add : lp.c2,
						}));
						const cols = t.cols + add;
						const inputCols = t.inputCols ? Math.min(t.inputCols, cols) : t.inputCols;
						return {
							...t,
							cols,
							cells,
							inputCols,
							struck,
							boldCols: shiftCols(t.boldCols),
							hlCols: shiftCols(t.hlCols),
							colColors: shiftIndexMap(t.colColors, insertAt, add),
							cellColors: shiftCellMapCols(t.cellColors, insertAt, add),
							loops,
						};
					}

					const cols = Math.max(1, t.cols + a.delta);
					const cells = t.cells.map((row) => {
						const r = row.slice(0, cols);
						while (r.length < cols) r.push("");
						return r;
					});
					const inputCols = t.inputCols ? Math.min(t.inputCols, cols) : t.inputCols;
					return { ...t, cols, cells, inputCols };
				}),
			};
		case "QM_VARS":
			// add/remove a variable (bit) column in a QM combination table. The bit
			// block sits between the Dez. column and the ✓/Gruppe columns; adding
			// inserts a new highest bit at its left and relabels x_n…x_1.
			return {
				...doc,
				tables: doc.tables.map((t) => {
					if (t.id !== a.id || t.checkCol == null) return t;
					const vars = t.cols - 3; // Dez. + ✓ + Gruppe are the 3 fixed columns
					const next = Math.max(2, Math.min(6, vars + a.delta));
					if (next === vars) return t;
					const cells = t.cells.map((row, r) => {
						if (r === 0) return row; // header rebuilt below
						const copy = row.slice();
						if (a.delta > 0)
							copy.splice(1, 0, "0"); // new bit column (prefilled 0)
						else copy.splice(1, 1); // drop the leftmost (highest) bit column
						return copy;
					});
					const bits = Array.from({ length: next }, (_, i) => `x_${next - i}`);
					cells[0] = ["Dez.", ...bits, "", "Gruppe"];
					return { ...t, cols: next + 3, cells, checkCol: next + 1 };
				}),
			};
		case "MOVE_ROW":
			// Swap a row with its neighbour. Header styling belongs to position 0,
			// so rows may move through it when a table has multiple heading rows.
			return {
				...doc,
				tables: doc.tables.map((t) => {
					if (t.id !== a.id) return t;
					const r = a.row;
					const r2 = r + a.dir;
					if (r < 0 || r2 < 0 || r >= t.rows || r2 >= t.rows) return t;
					const cells = t.cells.map((row) => row.slice());
					[cells[r], cells[r2]] = [cells[r2], cells[r]];
					const struck = (t.struck ?? []).map((k) => {
						const [kr, kc] = k.split(":");
						const n = Number(kr);
						if (n === r) return `${r2}:${kc}`;
						if (n === r2) return `${r}:${kc}`;
						return k;
					});
					return { ...t, cells, struck };
				}),
			};
		case "TOGGLE_BOLD_SEP":
			return {
				...doc,
				tables: doc.tables.map((t) => {
					if (t.id !== a.id) return t;
					const toggle = (arr?: number[]) => {
						const cur = arr ?? [];
						return cur.includes(a.index) ? cur.filter((n) => n !== a.index) : [...cur, a.index];
					};
					return a.axis === "col" ? { ...t, boldCols: toggle(t.boldCols) } : { ...t, boldRows: toggle(t.boldRows) };
				}),
			};
		case "TOGGLE_HIGHLIGHT":
			return {
				...doc,
				tables: doc.tables.map((t) => {
					if (t.id !== a.id) return t;
					const toggle = (arr?: number[]) => {
						const cur = arr ?? [];
						return cur.includes(a.index) ? cur.filter((n) => n !== a.index) : [...cur, a.index];
					};
					return a.axis === "col" ? { ...t, hlCols: toggle(t.hlCols) } : { ...t, hlRows: toggle(t.hlRows) };
				}),
			};
		case "CLEAR_HIGHLIGHTS":
			return {
				...doc,
				tables: doc.tables.map((t) => (t.id === a.id ? { ...t, hlCols: [], hlRows: [] } : t)),
			};
		case "SET_TABLE_COLOR":
			return {
				...doc,
				tables: doc.tables.map((t) => {
					if (t.id !== a.id) return t;
					if (a.scope === "cell") {
						if (a.row == null || a.col == null) return t;
						const key = `${a.row}:${a.col}`;
						const map = { ...(t.cellColors ?? {}) };
						if (a.color) map[key] = a.color;
						else delete map[key];
						return { ...t, cellColors: map };
					}
					if (a.scope === "row") {
						if (a.row == null) return t;
						const key = String(a.row);
						const map = { ...(t.rowColors ?? {}) };
						if (a.color) map[key] = a.color;
						else delete map[key];
						return { ...t, rowColors: map };
					}
					if (a.col == null) return t;
					const key = String(a.col);
					const map = { ...(t.colColors ?? {}) };
					if (a.color) map[key] = a.color;
					else delete map[key];
					return { ...t, colColors: map };
				}),
			};
		case "CLEAR_TABLE_COLORS":
			return {
				...doc,
				tables: doc.tables.map((t) =>
					t.id === a.id
						? {
								...t,
								cellColors: {},
								colColors: {},
								rowColors: {},
							}
						: t,
				),
			};
		case "TOGGLE_STRIKE":
			return {
				...doc,
				tables: doc.tables.map((t) => {
					if (t.id !== a.id) return t;
					const key = `${a.row}:${a.col}`;
					const struck = t.struck ?? [];
					return {
						...t,
						struck: struck.includes(key) ? struck.filter((k) => k !== key) : [...struck, key],
					};
				}),
			};
		case "TABLE_WIDTH":
			return {
				...doc,
				tables: doc.tables.map((t) => (t.id === a.id ? { ...t, cw: Math.max(1, t.cw + a.delta) } : t)),
			};
		case "TOGGLE_TABLE_HEADER":
			return {
				...doc,
				tables: doc.tables.map((t) => (t.id === a.id ? { ...t, header: !t.header } : t)),
			};
		case "TOGGLE_TABLE_MATH":
			return {
				...doc,
				tables: doc.tables.map((t) => (t.id === a.id ? { ...t, math: !t.math } : t)),
			};
		case "TOGGLE_CELL_TOGGLE_LOCK":
			return {
				...doc,
				tables: doc.tables.map((t) => (t.id === a.id ? { ...t, cellToggleLocked: !t.cellToggleLocked } : t)),
			};
		case "TOGGLE_TABLE_FORM":
			return {
				...doc,
				tables: doc.tables.map((t) => {
					if (t.id !== a.id || !t.kv || !t.form) return t;
					const form = t.form === "dnf" ? "knf" : "dnf";
					const colHead = kvHeaderRow(form, t.kvVars);
					const rowHead = kvHeaderCol(t.kv, form, t.kvVars);
					const cells = t.cells.map((row, r) =>
						row.map((cell, c) => {
							if (r === 0 && c === 0) return ""; // corner
							if (r === 0) return colHead[c - 1] ?? cell; // header row
							if (c === 0) return rowHead[r - 1] ?? cell; // header column
							return cell === "0" ? "1" : cell === "1" ? "0" : cell; // flip value
						}),
					);
					return { ...t, form, cells };
				}),
			};
		case "FILL_TABLE_INPUTS":
			return {
				...doc,
				tables: doc.tables.map((t) => {
					if (t.id !== a.id || !t.inputCols) return t;
					const n = t.inputCols;
					const first = t.header ? 1 : 0;
					const cells = t.cells.map((row) => row.slice());
					const dataRows = t.rows - first;
					for (let i = 0; i < dataRows && i < 1 << n; i++) {
						for (let j = 0; j < n; j++) {
							cells[first + i][j] = String((i >> (n - 1 - j)) & 1);
						}
					}
					return { ...t, cells };
				}),
			};
		case "MOVE_TABLE":
			return {
				...doc,
				tables: doc.tables.map((t) => (t.id === a.id ? { ...t, x: a.x, y: a.y } : t)),
			};
		case "TRANSFORM_TABLE":
			return {
				...doc,
				tables: doc.tables.map((table) =>
					table.id === a.id
						? {
								...table,
								rotation: (((((table.rotation ?? 0) + (a.rotationDelta ?? 0)) % 360) + 360) % 360) as
									| 0
									| 90
									| 180
									| 270,
								scale: Math.max(0.25, Math.min(4, (table.scale ?? 1) * (a.scaleFactor ?? 1))),
							}
						: table,
				),
			};
		case "DELETE_TABLE":
			return { ...doc, tables: doc.tables.filter((t) => t.id !== a.id) };
		case "ADD_TABLE_LOOP":
			return {
				...doc,
				tables: doc.tables.map((t) => (t.id === a.id ? { ...t, loops: [...(t.loops ?? []), a.loop] } : t)),
			};
		case "SET_LOOP_LABEL":
			return {
				...doc,
				tables: doc.tables.map((t) =>
					t.id === a.id
						? {
								...t,
								loops: (t.loops ?? []).map((l) => (l.id === a.loopId ? { ...l, label: a.label } : l)),
							}
						: t,
				),
			};
		case "SET_LOOP_COLOR":
			return {
				...doc,
				tables: doc.tables.map((t) =>
					t.id === a.id
						? {
								...t,
								loops: (t.loops ?? []).map((l) => (l.id === a.loopId ? { ...l, color: a.color } : l)),
							}
						: t,
				),
			};
		case "TOGGLE_LOOP_WRAP":
			return {
				...doc,
				tables: doc.tables.map((t) =>
					t.id === a.id
						? {
								...t,
								loops: (t.loops ?? []).map((l) =>
									l.id === a.loopId ? (a.axis === "h" ? { ...l, wrapH: !l.wrapH } : { ...l, wrapV: !l.wrapV }) : l,
								),
							}
						: t,
				),
			};
		case "DEL_TABLE_LOOP":
			return {
				...doc,
				tables: doc.tables.map((t) =>
					t.id === a.id ? { ...t, loops: (t.loops ?? []).filter((l) => l.id !== a.loopId) } : t,
				),
			};
		case "ADD_DERIV":
			return { ...doc, derivations: [...doc.derivations, a.derivation] };
		case "SET_DERIV":
			return {
				...doc,
				derivations: doc.derivations.map((d) =>
					d.id === a.id
						? {
								...d,
								steps: d.steps.map((s, i) => (i === a.index ? { ...s, [a.field]: a.value } : s)),
							}
						: d,
				),
			};
		case "ADD_DERIV_STEP": {
			const rel = a.rel ?? "=";
			return {
				...doc,
				derivations: doc.derivations.map((d) => {
					if (d.id !== a.id) return d;
					const steps = d.steps.slice();
					steps.splice(a.after + 1, 0, { rel, expr: "", reason: "" });
					return { ...d, steps };
				}),
			};
		}
		case "DEL_DERIV_STEP":
			return {
				...doc,
				derivations: doc.derivations.map((d) => {
					if (d.id !== a.id || d.steps.length <= 1) return d;
					return { ...d, steps: d.steps.filter((_, i) => i !== a.index) };
				}),
			};
		case "MOVE_DERIV":
			return {
				...doc,
				derivations: doc.derivations.map((d) => (d.id === a.id ? { ...d, x: a.x, y: a.y } : d)),
			};
		case "MOVE_MANY": {
			// shift several items by the same (dx, dy) in one history entry. Edges
			// ride along with their nodes, so only free-moving items are listed.
			const ids = (k: string) => new Set(a.refs.filter((r) => r.kind === k).map((r) => r.id));
			const nodeIds = ids("node");
			const lineIds = ids("line");
			const textIds = ids("text");
			const tableIds = ids("table");
			const imageIds = ids("image");
			const derivIds = ids("deriv");
			const { dx, dy } = a;
			return {
				...doc,
				nodes: doc.nodes.map((n) => (nodeIds.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n)),
				lines: doc.lines.map((l) =>
					lineIds.has(l.id) ? { ...l, x1: l.x1 + dx, y1: l.y1 + dy, x2: l.x2 + dx, y2: l.y2 + dy } : l,
				),
				texts: doc.texts.map((t) => (textIds.has(t.id) ? { ...t, x: t.x + dx, y: t.y + dy } : t)),
				tables: doc.tables.map((t) => (tableIds.has(t.id) ? { ...t, x: t.x + dx, y: t.y + dy } : t)),
				images: doc.images.map((image) =>
					imageIds.has(image.id) ? { ...image, x: image.x + dx, y: image.y + dy } : image,
				),
				derivations: doc.derivations.map((d) => (derivIds.has(d.id) ? { ...d, x: d.x + dx, y: d.y + dy } : d)),
			};
		}
		case "TRANSFORM_MANY": {
			const ids = (kind: string) => new Set(a.refs.filter((ref) => ref.kind === kind).map((ref) => ref.id));
			const nodeIds = ids("node");
			const lineIds = ids("line");
			const textIds = ids("text");
			const tableIds = ids("table");
			const imageIds = ids("image");
			const derivIds = ids("deriv");
			const angle = ((a.rotationDelta ?? 0) * Math.PI) / 180;
			const factor = a.scaleFactor ?? 1;
			const cos = Math.cos(angle);
			const sin = Math.sin(angle);
			const point = (x: number, y: number) => {
				const dx = (x - a.cx) * factor;
				const dy = (y - a.cy) * factor;
				return { x: a.cx + dx * cos - dy * sin, y: a.cy + dx * sin + dy * cos };
			};
			const rotation = (value: number | undefined) =>
				(((((value ?? 0) + (a.rotationDelta ?? 0)) % 360) + 360) % 360) as 0 | 90 | 180 | 270;
			return {
				...doc,
				nodes: doc.nodes.map((node) => {
					if (!nodeIds.has(node.id)) return node;
					const p = point(node.x, node.y);
					const extents = halfExtents(node);
					let width = (node.w ?? (extents.hw * 2) / GRID) * factor;
					let height = (node.h ?? (extents.hh * 2) / GRID) * factor;
					if (Math.abs(a.rotationDelta ?? 0) % 180 === 90) [width, height] = [height, width];
					return {
						...node,
						x: p.x,
						y: p.y,
						w: width,
						h: height,
						labelRot: rotation(node.labelRot),
					};
				}),
				edges: doc.edges.map((edge) => {
					if (!nodeIds.has(edge.from) || !nodeIds.has(edge.to)) return edge;
					return {
						...edge,
						curve: edge.curve == null ? edge.curve : edge.curve * factor,
						angle: edge.from === edge.to ? (edge.angle ?? -90) + (a.rotationDelta ?? 0) : edge.angle,
						labelRot: rotation(edge.labelRot),
					};
				}),
				lines: doc.lines.map((line) => {
					if (!lineIds.has(line.id)) return line;
					const p1 = point(line.x1, line.y1);
					const p2 = point(line.x2, line.y2);
					return { ...line, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, labelRot: rotation(line.labelRot) };
				}),
				texts: doc.texts.map((text) => {
					if (!textIds.has(text.id)) return text;
					const p = point(text.x, text.y);
					return {
						...text,
						x: p.x,
						y: p.y,
						size: Math.max(0.25, (text.size ?? 1) * factor),
						labelRot: rotation(text.labelRot),
					};
				}),
				tables: doc.tables.map((table) => {
					if (!tableIds.has(table.id)) return table;
					const center = point(table.x + (table.cols * table.cw) / 2, table.y + table.rows / 2);
					return {
						...table,
						x: center.x - (table.cols * table.cw) / 2,
						y: center.y - table.rows / 2,
						rotation: rotation(table.rotation),
						scale: Math.max(0.25, Math.min(4, (table.scale ?? 1) * factor)),
					};
				}),
				images: doc.images.map((image) => {
					if (!imageIds.has(image.id)) return image;
					const center = point(image.x + image.w / 2, image.y + image.h / 2);
					return {
						...image,
						x: center.x - image.w / 2,
						y: center.y - image.h / 2,
						rotation: rotation(image.rotation),
						scale: Math.max(0.25, Math.min(4, (image.scale ?? 1) * factor)),
					};
				}),
				derivations: doc.derivations.map((deriv) => {
					if (!derivIds.has(deriv.id)) return deriv;
					const center = point(deriv.x + (deriv.exprW + 7) / 2, deriv.y + deriv.steps.length / 2);
					return {
						...deriv,
						x: center.x - (deriv.exprW + 7) / 2,
						y: center.y - deriv.steps.length / 2,
						rotation: rotation(deriv.rotation),
						scale: Math.max(0.25, Math.min(4, (deriv.scale ?? 1) * factor)),
					};
				}),
			};
		}
		case "DELETE_DERIV":
			return { ...doc, derivations: doc.derivations.filter((d) => d.id !== a.id) };
		case "SET_PAGES":
			return { ...doc, pages: Math.max(1, a.count) };
		case "SET_DOC_NAME":
			return { ...doc, name: a.name };
		case "SET_DOC_NOTES":
			return a.notes === (doc.notes ?? "") ? doc : { ...doc, notes: a.notes };
		case "CLEAR":
			return {
				...doc,
				pages: 1,
				nodes: [],
				edges: [],
				lines: [],
				texts: [],
				images: [],
				tables: [],
				derivations: [],
			};
		default:
			return doc;
	}
}

function reducer(h: History, a: Action): History {
	if (a.type === "UNDO") {
		if (h.past.length === 0) return h;
		const past = h.past.slice();
		const present = past.pop()!;
		return { past, present };
	}
	if (a.type === "LOAD") {
		return { past: [], present: a.doc };
	}
	const present = docReducer(h.present, a);
	if (present === h.present) return h; // no-op (e.g. occupied cell) → no history entry
	return { past: [...h.past.slice(-99), h.present], present };
}

export function useEditor(init: () => Doc) {
	const [hist, dispatch] = useReducer(reducer, undefined, (): History => ({ past: [], present: init() }));
	return { doc: hist.present, canUndo: hist.past.length > 0, dispatch };
}
