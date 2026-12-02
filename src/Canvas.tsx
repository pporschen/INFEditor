import { forwardRef, useLayoutEffect, useMemo, useRef, Fragment, type CSSProperties, type ReactNode } from "react";
import type { Doc, DiagEdge, TableLoop, Mode, Selection, Shape } from "./types";
import { GRID, center, anchor, halfExtents, PAGE_W, PAGE_H, PAGE_MARGIN, pageTop, CODE_FONT } from "./geometry";
import { GATES } from "./gates";

const LOOP_BASE = 30; // base bulge distance of a self-loop, in px
const LOOP_W = 20; // half-width of the self-loop
const CELL_PAD = 12; // constant horizontal padding (px) each side of cell text

function rotTransform(rot: 0 | 90 | 180 | 270 | undefined, cx: number, cy: number): string | undefined {
	if (!rot) return undefined;
	return `rotate(${rot} ${cx} ${cy})`;
}

// Render a small LaTeX subset used for logic/boolean formatting:
//   sub/superscript  q_0  x^2  a_{10}
//   negation bar     \overline{A+B}  (\bar works too, nesting supported)
//   operators        \cdot · \oplus ⊕ \lnot/\neg ¬ \lor/\vee ∨ \land/\wedge ∧
//                    \sum Σ  \int ∫  \sqrt{x}  \leq ≤  \geq ≥  \times ×  \div ÷
//                    \in ∈  \infty ∞  \rightarrow →  \alpha α  \beta β  \pi π
//                    \forall ∀  \exists ∃  \top ⊤  \bot ⊥
//   sets             \mathbb{N} ℕ  \notin ∉  \subset ⊂  \subseteq ⊆  \cup ∪
//                    \cap ∩  \setminus ∖  \emptyset ∅  \{ \} literal braces
//   fractions        \frac{a}{b}  (stacked, see layoutMathStacks)
// Anything else passes through unchanged.
const OP: Record<string, string> = {
	cdot: "·",
	oplus: "⊕",
	lnot: "¬",
	neg: "¬",
	lor: "∨",
	vee: "∨",
	land: "∧",
	wedge: "∧",
	leftarrow: "←",
	Leftarrow: "⇐",
	Rightarrow: "⇒",
	implies: "⇒",
	rightarrow: "→",
	Leftrightarrow: "⇔",
	iff: "⇔",
	neq: "≠",
	equiv: "≡",
	leq: "≤",
	geq: "≥",
	times: "×",
	div: "÷",
	in: "∈",
	infty: "∞",
	int: "∫",
	alpha: "α",
	beta: "β",
	pi: "π",
	ss: "ß",
	sum: "Σ",
	forall: "∀",
	exists: "∃",
	top: "⊤",
	bot: "⊥",
	notin: "∉",
	subset: "⊂",
	subseteq: "⊆",
	cup: "∪",
	cap: "∩",
	setminus: "∖",
	emptyset: "∅",
};

// \mathbb{X} → double-struck number set letter
const BLACKBOARD: Record<string, string> = {
	N: "ℕ",
	Z: "ℤ",
	Q: "ℚ",
	R: "ℝ",
	C: "ℂ",
	P: "ℙ",
};

const BINARY_OPS = new Set([
	"cdot",
	"oplus",
	"lor",
	"vee",
	"land",
	"wedge",
	"leftarrow",
	"Leftarrow",
	"Rightarrow",
	"rightarrow",
	"implies",
	"Leftrightarrow",
	"iff",
	"neq",
	"equiv",
	"leq",
	"geq",
	"times",
	"div",
	"in",
	"notin",
	"subset",
	"subseteq",
	"cup",
	"cap",
	"setminus",
]);
const MATH_SPACE = "\u2002";
// sub/superscripts use a thin space instead, and never two in a row
const COMPACT_SPACE = "\u2009";
// leading anchor for lines and math parts: SVG takes a character's dy from
// the innermost element, so without it a dy on a leading fraction or Σ would
// replace the dy of the line/part that contains it
const ZWSP = "​";

// LaTeX diaeresis accent (\"a, \"{o}, …) → the precomposed umlaut for display,
// while the source stays pure LaTeX for export. Falls back to a combining mark.
const UMLAUT: Record<string, string> = {
	a: "ä",
	o: "ö",
	u: "ü",
	A: "Ä",
	O: "Ö",
	U: "Ü",
	e: "ë",
	i: "ï",
	y: "ÿ",
};

const OVERBAR = "̅"; // combining overline for per-symbol \bar rendering

// Two KV group loops overlap if their cell rectangles share any cell.
function loopsOverlap(a: TableLoop, b: TableLoop): boolean {
	return !(a.r2 < b.r1 || a.r1 > b.r2 || a.c2 < b.c1 || a.c1 > b.c2);
}

// Per-symbol overline used for \bar so adjacent/nested individual bars remain visible.
function overlineString(inner: string): string {
	return Array.from(inner.replace(/[{}]/g, ""))
		.map((c) => (c === OVERBAR ? c : c + OVERBAR))
		.join("");
}
// Render a small LaTeX subset: sub/superscript, \overline / \bar negation
// bars, basic text formatting commands, and boolean operators. Braces group
// (and are invisible).
export function renderRich(s: string, compact = false): ReactNode {
	const out: ReactNode[] = [];
	let buf = "";
	let key = 0;
	let i = 0;
	const usesMathMarkup = /[\\_^{}]/.test(s);
	const flush = () => {
		if (buf) {
			out.push(buf);
			buf = "";
		}
	};
	const readArg = (): string => {
		if (s[i] === "{") {
			i++;
			let depth = 1;
			const start = i;
			while (i < s.length && depth > 0) {
				if (s[i] === "\\") {
					i += 2; // escaped char (\{ \} \\ …) never opens/closes a group
					continue;
				}
				if (s[i] === "{") depth++;
				else if (s[i] === "}") {
					depth--;
					if (depth === 0) break;
				}
				i++;
			}
			const inner = s.slice(start, i);
			if (s[i] === "}") i++;
			return inner;
		}
		return i < s.length ? s[i++] : "";
	};
	while (i < s.length) {
		const ch = s[i];
		if (usesMathMarkup && (ch === " " || ch === "\t")) {
			while (s[i] === " " || s[i] === "\t") i++;
			if (!compact) buf += MATH_SPACE;
			else if (!buf.endsWith(COMPACT_SPACE)) buf += COMPACT_SPACE;
			continue;
		}
		if (ch === "\\") {
			// Escaped literal markup characters (\{ \} are set braces)
			if (s[i + 1] === "_" || s[i + 1] === "^" || s[i + 1] === "{" || s[i + 1] === "}") {
				buf += s[i + 1];
				i += 2;
				continue;
			}
			// LaTeX diaeresis accent: \"a or \"{a} → umlaut glyph for display
			if (s[i + 1] === '"') {
				i += 2;
				const arg = readArg();
				buf += UMLAUT[arg] ?? arg + "̈";
				continue;
			}
			const m =
				/^\\(overline|bar|textbf|textit|emph|underline|cdot|oplus|lnot|neg|lor|vee|land|wedge|leftarrow|Leftarrow|Rightarrow|rightarrow|Leftrightarrow|implies|iff|left|right|neq|equiv|leq|geq|times|div|infty|int|in|alpha|beta|pi|ss|sum|sqrt|forall|exists|top|bot|mathbb|notin|subseteq|subset|cup|cap|emptyset|setminus|frac)/.exec(
					s.slice(i),
				);
			if (m) {
				const cmd = m[1];
				i += m[0].length;
				if (cmd === "mathbb") {
					// number sets: \mathbb{N} → ℕ (other letters pass through)
					const inner = readArg();
					buf += BLACKBOARD[inner] ?? inner;
				} else if (cmd === "overline" || cmd === "bar") {
					const inner = readArg();
					if (cmd === "bar") {
						buf += overlineString(inner);
					} else {
						flush();
						// Group overline so a whole term gets one continuous bar.
						out.push(
							<tspan key={key++} style={{ textDecorationLine: "overline", textDecorationSkipInk: "none" }}>
								{renderRich(inner, compact)}
							</tspan>,
						);
					}
				} else if (cmd === "textbf" || cmd === "textit" || cmd === "emph" || cmd === "underline") {
					const inner = readArg();
					flush();
					const style: CSSProperties = {};
					if (cmd === "textbf") style.fontWeight = 700;
					if (cmd === "textit" || cmd === "emph") style.fontStyle = "italic";
					if (cmd === "underline") style.textDecorationLine = "underline";
					out.push(
						<tspan key={key++} style={style}>
							{renderRich(inner, compact)}
						</tspan>,
					);
				} else if (cmd === "left" || cmd === "right") {
					// delimiter sizing hint — keep the bracket, drop an invisible '.'
					if (s[i] === ".") i++;
				} else if (cmd === "sum") {
					// Summation operator with optional inline limits:
					// \sum_{lower}^{upper} renders Σ with lower as subscript
					// and upper as superscript, e.g. Σ^n_{i=0}. Both limits may
					// contain `\\\\` or real newlines to stack multiple lines.
					flush();
					let lower = "";
					let upper = "";
					while (i < s.length && (s[i] === "_" || s[i] === "^")) {
						const kind = s[i];
						i++;
						const arg = readArg();
						if (kind === "_") lower = arg;
						else upper = arg;
					}
					const sumKey = key++;
					if (!compact) {
						// display style: big Σ with limits centred above/below it
						// (positioned by layoutMathStacks)
						out.push(
							<tspan key={sumKey} data-msum="">
								<tspan fontSize="1.5em">{OP.sum}</tspan>
								{upper && (
									<tspan data-lim="up" fontSize="0.7em">
										{ZWSP}
										{renderArgLines(upper, key++, "sub")}
									</tspan>
								)}
								{lower && (
									<tspan data-lim="lo" fontSize="0.7em">
										{ZWSP}
										{renderArgLines(lower, key++, "sub")}
									</tspan>
								)}
								<tspan>{"​"}</tspan>
							</tspan>,
						);
						continue;
					}
					// inside sub/superscripts: small Σ with side limits
					const limits: ReactNode[] = [];
					if (upper) {
						const upperKey = key++;
						limits.push(
							<tspan key={upperKey} baselineShift="super" fontSize="0.7em">
								{renderArgLines(upper, upperKey, "super")}
							</tspan>,
						);
					}
					if (lower) {
						const lowerKey = key++;
						limits.push(
							<tspan key={lowerKey} baselineShift="sub" fontSize="0.7em">
								{renderArgLines(lower, lowerKey, "sub")}
							</tspan>,
						);
					}
					// with both limits, align them in one column (see layoutMathStacks)
					out.push(
						<tspan key={sumKey}>
							{OP.sum}
							{limits.length === 2 ? (
								<tspan data-mstack="">
									{limits}
									<tspan>{"​"}</tspan>
								</tspan>
							) : (
								limits
							)}
						</tspan>,
					);
				} else if (cmd === "frac") {
					const num = readArg();
					const den = readArg();
					flush();
					out.push(renderFrac(num, den, compact, key++));
				} else if (cmd === "sqrt") {
					const inner = readArg();
					flush();
					out.push(
						<tspan key={key++}>
							{"√"}
							<tspan style={{ textDecorationLine: "overline", textDecorationSkipInk: "none" }}>
								{renderRich(inner, compact)}
							</tspan>
						</tspan>,
					);
				} else {
					if (!BINARY_OPS.has(cmd)) buf += OP[cmd];
					else if (!compact) buf += `${MATH_SPACE}${OP[cmd]}${MATH_SPACE}`;
					else buf += `${buf.endsWith(COMPACT_SPACE) ? "" : COMPACT_SPACE}${OP[cmd]}${COMPACT_SPACE}`;
				}
				continue;
			}
			buf += ch;
			i++;
			continue;
		}
		if ((ch === "_" || ch === "^") && i + 1 < s.length) {
			flush();
			i++;
			const inner = readArg();
			const argKey = key++;
			const dir = ch === "^" ? "super" : "sub";
			out.push(
				<tspan key={argKey} baselineShift={dir} fontSize="0.7em">
					{renderArgLines(inner, argKey, dir)}
				</tspan>,
			);
			continue;
		}
		if (ch === "{") {
			// bare group — render its contents, braces are invisible
			flush();
			out.push(<Fragment key={key++}>{renderRich(readArg(), compact)}</Fragment>);
			continue;
		}
		buf += ch;
		i++;
	}
	flush();
	return out;
}

// Split a string on `\\` or real newlines, but ignore separators that are
// inside balanced `{...}` braces. This lets subscripts/superscripts and
// \sum limits contain their own line breaks without breaking the surrounding
// text. Returns the split lines and the source offset where each line begins.
export function splitOnTopLevelBreaks(s: string): { lines: string[]; offsets: number[] } {
	const lines: string[] = [];
	const offsets: number[] = [];
	let last = 0;
	let i = 0;
	let depth = 0;
	while (i < s.length) {
		const ch = s[i];
		if (ch === "\\" && s[i + 1] === "\\") {
			if (depth === 0) {
				offsets.push(last);
				lines.push(s.slice(last, i));
				last = i + 2;
			}
			i += 2;
			continue;
		}
		if (ch === "\\" && (s[i + 1] === "{" || s[i + 1] === "}")) {
			i += 2; // literal set braces don't affect grouping
			continue;
		}
		if (ch === "\r" || ch === "\n") {
			if (depth === 0) {
				offsets.push(last);
				lines.push(s.slice(last, i));
				last = i + 1;
				if (ch === "\r" && s[i + 1] === "\n") {
					last++;
					i++;
				}
			}
			i++;
			continue;
		}
		if (ch === "{") depth++;
		else if (ch === "}") depth--;
		i++;
	}
	offsets.push(last);
	lines.push(s.slice(last));
	return { lines, offsets };
}

// Scale a length like "1.1em" or 30 by k, keeping its unit.
function scaleLength(len: number | string, k: number): number | string {
	if (typeof len === "number") return len * k;
	const mm = /^(-?\d*\.?\d+)([a-z%]*)$/i.exec(len.trim());
	if (!mm) return 0;
	return `${Number(mm[1]) * k}${mm[2] || ""}`;
}

// Split a math argument (subscript/superscript/\\sum limit) on `\\` or real
// newlines and render it as vertically stacked lines. Breaks inside balanced
// braces stay inside the argument. Subscripts stack downward from the sub
// position, superscripts upward so their last line sits at the super position.
//
// SVG cannot left-align tspans without knowing their x, so the stack is tagged
// with `data-mstack`; layoutMathStacks() measures it after render and sets dx
// so every line starts under the first and the text after the stack resumes
// right of its widest line. The trailing zero-width tspan carries that resume
// offset and returns the pen to the original baseline.
function renderArgLines(
	s: string,
	baseKey: number,
	dir: "sub" | "super",
	lineHeight: number | string = "1.1em",
): ReactNode {
	const { lines } = splitOnTopLevelBreaks(s);
	if (lines.length === 1) return renderRich(s, true);
	const n = lines.length - 1;
	const firstDy = dir === "super" ? scaleLength(lineHeight, -n) : 0;
	const restoreDy = dir === "super" ? 0 : scaleLength(lineHeight, -n);
	return (
		<tspan data-mstack="">
			{lines.map((ln, i) => (
				<tspan key={`${baseKey}-${i}`} dy={i === 0 ? firstDy || undefined : lineHeight}>
					{ZWSP}
					{renderRich(ln.trim(), true)}
				</tspan>
			))}
			<tspan key={`${baseKey}-restore`} dy={restoreDy}>
				{"\u200B"}
			</tspan>
		</tspan>
	);
}

// \frac{num}{den}: numerator, denominator (both slightly smaller) and a
// zero-width tspan that returns the pen to the baseline. All positioning
// (dx/dy) is done by layoutMathStacks(), which also draws the bar.
function renderFrac(num: string, den: string, compact: boolean, k: number): ReactNode {
	return (
		<tspan key={k} data-mfrac="">
			<tspan fontSize="0.85em">{ZWSP}{renderRich(num, compact)}</tspan>
			<tspan fontSize="0.85em">{ZWSP}{renderRich(den, compact)}</tspan>
			<tspan>{"​"}</tspan>
		</tspan>
	);
}

function setDx(el: Element, dx: number) {
	if (Math.abs(dx) > 0.01) el.setAttribute("dx", String(dx));
	else el.removeAttribute("dx");
}

// Every child but the last starts at the first child's left edge; the last
// (zero-width) child moves the pen to the right edge of the widest one.
// Positions are re-measured after each change: in centred text every dx
// re-centres the whole line, so only relative positions stay valid.
function layoutStack(st: Element) {
	const parts = Array.from(st.children) as SVGTSpanElement[];
	if (parts.length < 2) return;
	const items = parts.slice(0, -1);
	for (const it of items.slice(1)) setDx(it, items[0].getBBox().x - it.getBBox().x);
	const boxes = items.map((it) => it.getBBox());
	const right = Math.max(...boxes.map((b) => b.x + b.width));
	const last = boxes[boxes.length - 1];
	setDx(parts[parts.length - 1], right - (last.x + last.width));
}

// Place numerator just above and denominator just below the bar (at the math
// axis, a quarter em above the baseline), using their measured heights so
// nested fractions don't collide. Then centre both over the wider one, with a
// little padding either side, and leave the pen after the fraction.
function layoutFrac(fr: Element) {
	const [num, den, restore] = Array.from(fr.children) as SVGTSpanElement[];
	if (!num || !den || !restore) return;
	const fs = parseFloat(getComputedStyle(fr).fontSize) || 16;

	for (const p of [num, den, restore]) p.removeAttribute("dy");
	const axis = mathAxis(restore, fs);
	const gap = 0.12 * fs;
	const bn0 = num.getBBox();
	const upNum = axis - gap - (bn0.y + bn0.height); // shift so num bottom sits above the bar
	const downDen = axis + gap - den.getBBox().y; // shift so den top sits below the bar
	num.setAttribute("dy", String(upNum));
	den.setAttribute("dy", String(downDen - upNum));
	restore.setAttribute("dy", String(-downDen));
	centerColumn([num, den], restore, 0.15 * fs);
}

// Height of the math axis (where fraction bars sit) on the line the pen is
// on, from the glyph cell of a zero-width character: a little below the
// cell's middle. Unlike the start position this works for any
// dominant-baseline (labels are central, text blocks hanging).
function mathAxis(pen: SVGTSpanElement, fs: number): number {
	const cell = pen.getExtentOfChar(0);
	return cell.y + cell.height / 2 + 0.1 * fs;
}

// Centre `parts` (already moved vertically) in one column as wide as the
// widest, with `pad` either side, and move the pen (`restore`, the zero-width
// tspan after the last part) to the column's right edge. Measured relative to
// the first part, since in centred text every dx re-centres the whole line.
function centerColumn(parts: SVGTSpanElement[], restore: SVGTSpanElement, pad: number) {
	const widths = parts.map((p) => p.getBBox().width);
	const w = Math.max(...widths);
	const firstDx = pad + (w - widths[0]) / 2;
	setDx(parts[0], firstDx);
	const left = () => parts[0].getBBox().x - firstDx; // pen position where the column starts
	for (let i = 1; i < parts.length; i++) setDx(parts[i], left() + pad + (w - widths[i]) / 2 - parts[i].getBBox().x);
	const lb = parts[parts.length - 1].getBBox();
	setDx(restore, left() + w + 2 * pad - (lb.x + lb.width));
}

// Display-style \sum: centre the big Σ on the math axis, put the upper limit
// just above it and the lower limit just below, all centred in one column.
function layoutSum(g: Element) {
	const kids = Array.from(g.children) as SVGTSpanElement[];
	const op = kids[0];
	const restore = kids[kids.length - 1];
	const up = kids.find((k) => k.getAttribute("data-lim") === "up");
	const lo = kids.find((k) => k.getAttribute("data-lim") === "lo");
	if (!op || kids.length < 2) return;
	const fs = parseFloat(getComputedStyle(g).fontSize) || 16;

	for (const k of kids) k.removeAttribute("dy");
	const axis = mathAxis(restore, fs);
	const gap = 0.08 * fs;
	let total = 0;
	const shift = (el: Element, d: number) => {
		el.setAttribute("dy", String(d));
		total += d;
	};
	const ob0 = op.getBBox();
	shift(op, axis - (ob0.y + ob0.height / 2));
	const ob = op.getBBox();
	if (up) {
		const b = up.getBBox();
		shift(up, ob.y - gap - (b.y + b.height));
	}
	if (lo) {
		const b = lo.getBBox();
		shift(lo, ob.y + ob.height + gap - b.y);
	}
	restore.setAttribute("dy", String(-total));
	centerColumn([op, up, lo].filter((p): p is SVGTSpanElement => !!p), restore, 0.1 * fs);
}

// Lines of a multi-line label (renderLines / text blocks carry their base dy
// in `data-mline`): push a line down when tall math on the line above (or on
// itself) would otherwise overlap. Lines of plain text keep their spacing.
// Vertically centred blocks are re-centred.
function spaceLines(text: Element) {
	const lines = Array.from(text.children).filter((c) => c.hasAttribute("data-mline")) as SVGTSpanElement[];
	if (lines.length < 2) return;
	const fs = parseFloat(getComputedStyle(text).fontSize) || 16;
	const px = (v: string) => (v.trim().endsWith("em") ? parseFloat(v) * fs : parseFloat(v) || 0);
	for (const ln of lines) ln.setAttribute("dy", ln.getAttribute("data-mline")!);
	let extra = 0;
	const tall = lines.map((ln) => !!ln.querySelector("[data-mfrac], [data-msum], [data-mstack]"));
	for (let i = 1; i < lines.length; i++) {
		if (!tall[i - 1] && !tall[i]) continue;
		const prev = lines[i - 1].getBBox();
		const need = prev.y + prev.height + 0.2 * fs - lines[i].getBBox().y;
		if (need > 0.5) {
			lines[i].setAttribute("dy", String(px(lines[i].getAttribute("data-mline")!) + need));
			extra += need;
		}
	}
	if (extra && lines[0].hasAttribute("data-mcenter"))
		lines[0].setAttribute("dy", String(px(lines[0].getAttribute("data-mline")!) - extra / 2));
}

// Grow a box drawn behind a text (`data-mfit`, original geometry in data-y /
// data-h) so it still encloses the text after spaceLines made it taller.
function fitBox(rect: Element) {
	let text = rect.nextElementSibling;
	while (text && text.tagName !== "text") text = text.nextElementSibling;
	if (!text) return;
	const y0 = Number(rect.getAttribute("data-y"));
	const h0 = Number(rect.getAttribute("data-h"));
	const bb = (text as SVGTextElement).getBBox();
	const top = Math.min(y0, bb.y - 6);
	const bottom = Math.max(y0 + h0, bb.y + bb.height + 6);
	rect.setAttribute("y", String(top));
	rect.setAttribute("height", String(bottom - top));
}

// The fraction bar can't live inside <text>, so it is a <rect> inserted right
// after the text element (same transform), between numerator and denominator.
function drawFracBar(fr: Element) {
	const [num, den] = Array.from(fr.children) as SVGTSpanElement[];
	const text = fr.closest("text");
	if (!num || !den || !text?.parentNode) return;
	const bn = num.getBBox();
	const bd = den.getBBox();
	const fs = parseFloat(getComputedStyle(fr).fontSize) || 16;
	const h = Math.max(1, fs * 0.06);
	const x1 = Math.min(bn.x, bd.x) - fs * 0.08;
	const x2 = Math.max(bn.x + bn.width, bd.x + bd.width) + fs * 0.08;
	const y = (bn.y + bn.height + bd.y) / 2;
	const bar = document.createElementNS("http://www.w3.org/2000/svg", "rect");
	bar.setAttribute("class", "math-frac-bar");
	bar.setAttribute("x", String(x1));
	bar.setAttribute("y", String(y - h / 2));
	bar.setAttribute("width", String(x2 - x1));
	bar.setAttribute("height", String(h));
	const tf = text.getAttribute("transform");
	if (tf) bar.setAttribute("transform", tf);
	text.parentNode.insertBefore(bar, text.nextSibling);
}

// Post-render layout for math that SVG text can't position by itself:
// `data-mstack` groups (multi-line sub/superscripts, \sum limits, see
// renderArgLines) and `data-mfrac` fractions. Inner groups are laid out first
// so outer measurements include them; bars are drawn last, once every dx is
// final. Must run after every render that may change math text.
export function layoutMathStacks(root: Element | null) {
	if (!root) return;
	root.querySelectorAll(".math-frac-bar").forEach((el) => el.remove());
	const groups = Array.from(root.querySelectorAll("tspan[data-mstack], tspan[data-mfrac], tspan[data-msum]"));
	for (const g of groups) for (const c of Array.from(g.children)) c.removeAttribute("dx");
	try {
		for (const g of groups.reverse()) {
			if (g.hasAttribute("data-mfrac")) layoutFrac(g);
			else if (g.hasAttribute("data-msum")) layoutSum(g);
			else layoutStack(g);
		}
		// derivation rows have fixed grid heights; their lines stay on the grid
		const texts = new Set(Array.from(root.querySelectorAll("tspan[data-mline]"), (l) => l.parentElement));
		for (const t of texts) if (t && !t.classList.contains("deriv-expr")) spaceLines(t);
		root.querySelectorAll("rect[data-mfit]").forEach(fitBox);
		for (const g of groups) if (g.hasAttribute("data-mfrac")) drawFracBar(g);
	} catch {
		/* getBBox throws when the text is not rendered (e.g. display:none) */
	}
}

// Grid rows a derivation expression line needs: fractions and \sum with
// limits are about twice as tall as plain text, so they get two rows.
export function derivLineRows(line: string): number {
	return /\\frac|\\sum\s*[_^]/.test(line) ? 2 : 1;
}

export function derivRows(expr: string): number {
	return splitOnTopLevelBreaks(expr).lines.reduce((n, ln) => n + derivLineRows(ln), 0);
}

// Render text that may contain `\\` (LaTeX-style) or real newlines as stacked
// lines, anchored at x. Single-line text renders inline as before.
type LineClick = (e: React.MouseEvent<SVGTSpanElement>, lineIndex: number, srcOffset: number, rawLine: string) => void;

export function renderLines(
	s: string,
	x: number,
	// a function gives the dy of line i (> 0) from its source
	lineHeight: number | string | ((line: string, prev: string) => number) = "1.6em",
	onLineClick?: LineClick,
	centerBlock = false,
): ReactNode {
	const { lines, offsets } = splitOnTopLevelBreaks(s);
	if (lines.length === 1 && !onLineClick) return renderRich(s);
	let firstDy: number | string = 0;
	if (centerBlock && lines.length > 1 && typeof lineHeight !== "function") {
		if (typeof lineHeight === "number") {
			firstDy = -((lines.length - 1) * lineHeight) / 2;
		} else {
			const mm = /^(-?\d*\.?\d+)([a-z%]*)$/i.exec(lineHeight.trim());
			if (mm) {
				const v = Number(mm[1]);
				const u = mm[2] || "";
				firstDy = `${-((lines.length - 1) * v) / 2}${u}`;
			}
		}
	}
	const dyOf = (i: number) =>
		i === 0 ? firstDy : typeof lineHeight === "function" ? lineHeight(lines[i], lines[i - 1]) : lineHeight;
	return lines.map((ln, i) => (
		<tspan
			key={i}
			x={x}
			dy={dyOf(i)}
			data-mline={String(dyOf(i))}
			data-mcenter={centerBlock && i === 0 ? "" : undefined}
			onClick={onLineClick ? (e) => onLineClick(e, i, offsets[i], ln) : undefined}
		>
			{ZWSP}
			{renderRich(ln.trim())}
		</tspan>
	));
}

function renderTextLineWithMath(s: string): ReactNode {
	const out: ReactNode[] = [];
	let start = 0;
	let key = 0;
	while (start < s.length) {
		const open = s.indexOf("$", start);
		if (open < 0) {
			if (start < s.length) out.push(<Fragment key={key++}>{renderRich(s.slice(start))}</Fragment>);
			break;
		}
		const close = s.indexOf("$", open + 1);
		if (close < 0) {
			out.push(<Fragment key={key++}>{renderRich(s.slice(start))}</Fragment>);
			break;
		}
		if (open > start) out.push(<Fragment key={key++}>{renderRich(s.slice(start, open))}</Fragment>);
		out.push(<Fragment key={key++}>{renderRich(s.slice(open + 1, close))}</Fragment>);
		start = close + 1;
	}
	return out.length > 0 ? out : s;
}

// Map a relationship type to its markers and line style.
// diamonds sit at the SOURCE end; arrows/triangles at the TARGET end.
function relStyle(rel: DiagEdge["rel"]): {
	start?: string;
	end?: string;
	dashed: boolean;
} {
	switch (rel) {
		case "association":
			return { end: "arrowOpen", dashed: false };
		case "dependency":
			return { end: "arrowOpen", dashed: true };
		case "inheritance":
			return { end: "triangle", dashed: false };
		case "realization":
			return { end: "triangle", dashed: true };
		case "aggregation":
			return { start: "diamondOpen", dashed: false };
		case "composition":
			return { start: "diamondFilled", dashed: false };
		default:
			return { end: "arrow", dashed: false }; // automata default
	}
}

export interface View {
	x: number;
	y: number;
	w: number;
	h: number;
}

interface Props {
	doc: Doc;
	mode: Mode;
	selection: Selection;
	multi: Set<string>; // keys `${kind}:${id}` for group multi-select highlighting
	areaSelect: boolean; // group mode is on → two-corner area box selects items
	pendingFrom: string | null;
	pendingCorner: { x: number; y: number } | null;
	hoverCell: { x: number; y: number } | null;
	drawShape: Shape;
	view: View;
	labelScale: number;
	onBgClick: (gx: number, gy: number) => void;
	onBgMove: (gx: number, gy: number) => void;
	onNodeClick: (id: string) => void;
	onEdgeClick: (id: string) => void;
	onLineClick: (id: string) => void;
	onTextClick: (id: string) => void;
	onImageClick: (id: string) => void;
	imageAnnotateMode: "line" | "text" | null;
	pendingImagePoint: { imageId: string; x: number; y: number } | null;
	selectedImageAnnotationId: string | null;
	onImagePointClick: (id: string, x: number, y: number) => void;
	onImageAnnotationClick: (imageId: string, annotationId: string) => void;
	onTextCaret: (id: string, offset: number) => void;
	cellSel: { id: string; row: number; col: number } | null;
	loopFirst: { id: string; row: number; col: number } | null;
	onCellClick: (id: string, row: number, col: number) => void;
	derivStep: number | null;
	onDerivRowClick: (id: string, index: number) => void;
	onExprCaret: (id: string, index: number, srcIndex: number) => void;
}

export const Canvas = forwardRef<SVGSVGElement, Props>(function Canvas(
	{
		doc,
		mode,
		selection,
		multi,
		areaSelect,
		pendingFrom,
		pendingCorner,
		hoverCell,
		drawShape,
		view,
		labelScale,
		onBgClick,
		onBgMove,
		onNodeClick,
		onEdgeClick,
		onLineClick,
		onTextClick,
		onImageClick,
		imageAnnotateMode,
		pendingImagePoint,
		selectedImageAnnotationId,
		onImagePointClick,
		onImageAnnotationClick,
		onTextCaret,
		cellSel,
		loopFirst,
		onCellClick,
		derivStep,
		onDerivRowClick,
		onExprCaret,
	},
	ref,
) {
	const nodeById = useMemo(() => {
		const m = new Map<string, Doc["nodes"][number]>();
		for (const n of doc.nodes) m.set(n.id, n);
		return m;
	}, [doc.nodes]);

	// offscreen 2D context to measure actual text width, so an auto-grown column
	// keeps the same padding around its text as any other cell
	const measureCtx = useMemo(() => document.createElement("canvas").getContext("2d"), []);

	// While placing shapes/dots or drawing wires, let every click fall through to
	// the grid — otherwise existing nodes/edges/lines would swallow the click and
	// you couldn't place, e.g., a dot on top of a line intersection.
	const placing =
		mode === "node" || mode === "line" || mode === "text" || mode === "image" || mode === "table" || mode === "deriv";
	const hitProps = placing ? { pointerEvents: "none" as const } : {};

	// grid line positions covering the visible view (world coordinates)
	const gridLines = (step: number) => {
		const xs: number[] = [];
		const ys: number[] = [];
		for (let x = Math.floor(view.x / step) * step; x <= view.x + view.w; x += step) xs.push(x);
		for (let y = Math.floor(view.y / step) * step; y <= view.y + view.h; y += step) ys.push(y);
		return { xs, ys };
	};
	const major = gridLines(GRID);
	const selNode = selection?.kind === "node";
	const showSubGrid =
		mode === "line" ||
		mode === "text" ||
		(mode === "node" && drawShape === "dot") ||
		selection?.kind === "line" ||
		selection?.kind === "text" ||
		selNode;

	function toCell(e: React.MouseEvent<SVGRectElement>): { gx: number; gy: number } | null {
		const svg = (e.currentTarget.ownerSVGElement ?? null) as SVGSVGElement | null;
		if (!svg) return null;
		const pt = svg.createSVGPoint();
		pt.x = e.clientX;
		pt.y = e.clientY;
		const ctm = svg.getScreenCTM();
		if (!ctm) return null;
		const p = pt.matrixTransform(ctm.inverse());
		// snap to the fine 1/4 grid when it's showing (dots/wires/text), else cells
		const step = showSubGrid ? 0.25 : 1;
		return {
			gx: Math.round(p.x / GRID / step) * step,
			gy: Math.round(p.y / GRID / step) * step,
		};
	}

	function handleBg(e: React.MouseEvent<SVGRectElement>) {
		const c = toCell(e);
		if (c) onBgClick(c.gx, c.gy);
	}

	function handleBgMove(e: React.MouseEvent<SVGRectElement>) {
		const c = toCell(e);
		if (c) onBgMove(c.gx, c.gy);
	}

	function imagePoint(e: React.MouseEvent<SVGImageElement>, px: number, py: number, pw: number, ph: number) {
		const svg = e.currentTarget.ownerSVGElement;
		const ctm = e.currentTarget.getScreenCTM();
		if (!svg || !ctm) return null;
		const point = svg.createSVGPoint();
		point.x = e.clientX;
		point.y = e.clientY;
		const local = point.matrixTransform(ctm.inverse());
		return {
			x: Math.max(0, Math.min(1, (local.x - px) / pw)),
			y: Math.max(0, Math.min(1, (local.y - py) / ph)),
		};
	}

	// align multi-line sub/superscripts once the text is in the DOM
	const contentRef = useRef<SVGGElement>(null);
	useLayoutEffect(() => layoutMathStacks(contentRef.current));

	return (
		<svg
			ref={ref}
			className={`canvas mode-${mode}`}
			viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
			preserveAspectRatio="xMidYMid meet"
			style={{ "--label-scale": labelScale } as CSSProperties}
		>
			<defs>
				<marker
					id="arrow"
					markerWidth="12"
					markerHeight="12"
					refX="9"
					refY="3.5"
					orient="auto-start-reverse"
					markerUnits="userSpaceOnUse"
				>
					<path d="M0,0 L9,3.5 L0,7 Z" className="arrow-head" />
				</marker>
				{/* UML: open arrow (association / dependency) */}
				<marker
					id="arrowOpen"
					markerWidth="14"
					markerHeight="12"
					refX="9"
					refY="4"
					orient="auto"
					markerUnits="userSpaceOnUse"
				>
					<path d="M0,0 L9,4 L0,8" className="uml-open" />
				</marker>
				{/* UML: hollow triangle (inheritance / realization), at target end */}
				<marker
					id="triangle"
					markerWidth="16"
					markerHeight="14"
					refX="12"
					refY="6"
					orient="auto"
					markerUnits="userSpaceOnUse"
				>
					<path d="M0,0 L12,6 L0,12 Z" className="uml-hollow" />
				</marker>
				{/* UML: filled diamond (composition), at source end */}
				<marker
					id="diamondFilled"
					markerWidth="20"
					markerHeight="12"
					refX="0"
					refY="5"
					orient="auto"
					markerUnits="userSpaceOnUse"
				>
					<path d="M0,5 L9,0 L18,5 L9,10 Z" className="uml-fill" />
				</marker>
				{/* UML: hollow diamond (aggregation), at source end */}
				<marker
					id="diamondOpen"
					markerWidth="20"
					markerHeight="12"
					refX="0"
					refY="5"
					orient="auto"
					markerUnits="userSpaceOnUse"
				>
					<path d="M0,5 L9,0 L18,5 L9,10 Z" className="uml-hollow" />
				</marker>
			</defs>

			{/* canvas background (export forces this to white in exportPng) */}
			<rect
				x={view.x}
				y={view.y}
				width={view.w}
				height={view.h}
				className="canvas-bg"
				onClick={handleBg}
				onMouseMove={handleBgMove}
			/>

			{/* fine 1/4 sub-grid: shown while drawing wires, adjusting a selected one, or moving a selected node */}
			{showSubGrid && (
				<g pointerEvents="none">
					{gridLines(GRID / 4).xs.map((x, i) =>
						Math.round(x / (GRID / 4)) % 4 === 0 ? null : (
							<line key={`mv${i}`} x1={x} y1={view.y} x2={x} y2={view.y + view.h} className="grid-minor" />
						),
					)}
					{gridLines(GRID / 4).ys.map((y, i) =>
						Math.round(y / (GRID / 4)) % 4 === 0 ? null : (
							<line key={`mh${i}`} x1={view.x} y1={y} x2={view.x + view.w} y2={y} className="grid-minor" />
						),
					)}
				</g>
			)}

			{/* grid lines */}
			<g pointerEvents="none" className="grid">
				{major.xs.map((x, i) => (
					<line key={`v${i}`} x1={x} y1={view.y} x2={x} y2={view.y + view.h} className="grid-line" />
				))}
				{major.ys.map((y, i) => (
					<line key={`h${i}`} x1={view.x} y1={y} x2={view.x + view.w} y2={y} className="grid-line" />
				))}
			</g>

			{/* A4 page frames + printable-margin guides (kept OUT of #content) */}
			<g pointerEvents="none">
				{Array.from({ length: doc.pages }).map((_, i) => {
					const top = pageTop(i);
					return (
						<g key={`page-${i}`}>
							<rect x={0} y={top} width={PAGE_W} height={PAGE_H} className="page-frame" />
							<rect
								x={PAGE_MARGIN}
								y={top + PAGE_MARGIN}
								width={PAGE_W - 2 * PAGE_MARGIN}
								height={PAGE_H - 2 * PAGE_MARGIN}
								className="page-margin"
							/>
						</g>
					);
				})}
			</g>

			{/* all diagram content (measured by exportPng via getBBox) */}
			<g id="content" ref={contentRef}>
				{/* free wire lines (under nodes/edges) */}
				<g {...hitProps}>
					{doc.lines.map((l) => {
						const selected = (selection?.kind === "line" && selection.id === l.id) || multi.has("line:" + l.id);
						const x1 = l.x1 * GRID;
						const y1 = l.y1 * GRID;
						const x2 = l.x2 * GRID;
						const y2 = l.y2 * GRID;
						// anchor the label at the actual endpoint (or midpoint) — not a
						// fraction along the line — so start/end stay at the very tip
						// regardless of the wire's length. For start/end, also push the
						// label past the endpoint along the tangent so it cannot sit on top
						// of the segment itself.
						const pos = l.labelPos ?? "middle";
						const len = Math.hypot(x2 - x1, y2 - y1) || 1;
						const nx = -(y2 - y1) / len;
						const ny = (x2 - x1) / len;
						const tx = (x2 - x1) / len;
						const ty = (y2 - y1) / len;
						const offMid = 10;
						const offEnd = 16;
						const along = 20;
						const ax = pos === "start" ? x1 : pos === "end" ? x2 : (x1 + x2) / 2;
						const ay = pos === "start" ? y1 : pos === "end" ? y2 : (y1 + y2) / 2;
						const tang = pos === "start" ? -along : pos === "end" ? along : 0;
						const off = pos === "middle" ? offMid : offEnd;
						const lx = ax + nx * off + tx * tang;
						const ly = ay + ny * off + ty * tang;
						return (
							<g key={l.id} onClick={() => onLineClick(l.id)} className="edge">
								<line x1={x1} y1={y1} x2={x2} y2={y2} className="edge-hit" />
								<line
									x1={x1}
									y1={y1}
									x2={x2}
									y2={y2}
									className={`edge-line${selected ? " selected" : ""}`}
									markerStart={l.arrow === "start" || l.arrow === "both" ? "url(#arrow)" : undefined}
									markerEnd={l.arrow === "end" || l.arrow === "both" ? "url(#arrow)" : undefined}
								/>
								{l.label && (
									<text x={lx} y={ly} className="edge-label" transform={rotTransform(l.labelRot, lx, ly)}>
										{renderRich(l.label)}
									</text>
								)}
							</g>
						);
					})}
				</g>

				{/* edges */}
				<g {...hitProps}>
					{doc.edges.map((e) => {
						const a = nodeById.get(e.from);
						const b = nodeById.get(e.to);
						if (!a || !b) return null;
						const selected = selection?.kind === "edge" && selection.id === e.id;

						if (e.from === e.to) {
							// self-loop: a bump pointing in direction `angle`, sized by `curve`
							const c = center(a);
							const ang = ((e.angle ?? -90) * Math.PI) / 180; // default: up
							const ux = Math.cos(ang);
							const uy = Math.sin(ang);
							const perpx = -uy;
							const perpy = ux;
							const spread = 0.42; // angular offset of the two attach points (~24°)
							const p1 = anchor(a, c.x + Math.cos(ang - spread), c.y + Math.sin(ang - spread));
							const p2 = anchor(a, c.x + Math.cos(ang + spread), c.y + Math.sin(ang + spread));
							const ext = LOOP_BASE + (e.curve ?? 0); // how far the loop bulges out
							const c1 = { x: p1.x + ux * ext - perpx * LOOP_W, y: p1.y + uy * ext - perpy * LOOP_W };
							const c2 = { x: p2.x + ux * ext + perpx * LOOP_W, y: p2.y + uy * ext + perpy * LOOP_W };
							const d = `M ${p1.x},${p1.y} C ${c1.x},${c1.y} ${c2.x},${c2.y} ${p2.x},${p2.y}`;
							const base = anchor(a, c.x + ux, c.y + uy);
							const lx = base.x + ux * (ext + 16);
							const ly = base.y + uy * (ext + 16);
							return (
								<g key={e.id} onClick={() => onEdgeClick(e.id)} className="edge">
									<path d={d} className="edge-hit" fill="none" />
									<path
										d={d}
										className={`edge-line${selected ? " selected" : ""}`}
										markerEnd="url(#arrow)"
										fill="none"
									/>
									{e.label && (
										<text x={lx} y={ly} className="edge-label" transform={rotTransform(e.labelRot, lx, ly)}>
											{renderRich(e.label)}
										</text>
									)}
								</g>
							);
						}

						const ca = center(a);
						const cb = center(b);
						const curve = e.curve ?? 0;
						// control point = midpoint pushed along the perpendicular by `curve`
						const dx = cb.x - ca.x;
						const dy = cb.y - ca.y;
						const len = Math.hypot(dx, dy) || 1;
						const px = -dy / len;
						const py = dx / len;
						const ctrl = {
							x: (ca.x + cb.x) / 2 + px * curve,
							y: (ca.y + cb.y) / 2 + py * curve,
						};
						// anchor toward the control point so the arc meets the boundary cleanly
						const pa = anchor(a, ctrl.x, ctrl.y);
						const pb = anchor(b, ctrl.x, ctrl.y);
						const d = `M ${pa.x},${pa.y} Q ${ctrl.x},${ctrl.y} ${pb.x},${pb.y}`;
						// label at the quadratic-bezier midpoint (t = 0.5)
						const lx = 0.25 * pa.x + 0.5 * ctrl.x + 0.25 * pb.x;
						const ly = 0.25 * pa.y + 0.5 * ctrl.y + 0.25 * pb.y;
						const rs = relStyle(e.rel);
						return (
							<g key={e.id} onClick={() => onEdgeClick(e.id)} className="edge">
								<path d={d} className="edge-hit" fill="none" />
								<path
									d={d}
									className={`edge-line${selected ? " selected" : ""}`}
									markerStart={rs.start ? `url(#${rs.start})` : undefined}
									markerEnd={rs.end ? `url(#${rs.end})` : undefined}
									strokeDasharray={rs.dashed ? "7 5" : undefined}
									fill="none"
								/>
								{e.label && (
									<text x={lx} y={ly - 6} className="edge-label" transform={rotTransform(e.labelRot, lx, ly - 6)}>
										{renderRich(e.label)}
									</text>
								)}
							</g>
						);
					})}
				</g>

				{/* start arrows (drawn under nodes) */}
				<g pointerEvents="none">
					{doc.nodes
						.filter((n) => n.start)
						.map((n) => {
							const c = center(n);
							const tip = anchor(n, c.x - 1000, c.y); // leftmost boundary
							return (
								<line
									key={`start-${n.id}`}
									x1={tip.x - 34}
									y1={tip.y}
									x2={tip.x}
									y2={tip.y}
									className="edge-line"
									markerEnd="url(#arrow)"
								/>
							);
						})}
				</g>

				{/* nodes */}
				<g {...hitProps}>
					{doc.nodes.map((n) => {
						const c = center(n);
						const { hw, hh } = halfExtents(n);
						const gate = n.gate ? GATES[n.gate] : null;
						const negPos = n.negPos ?? 0;
						const negBubble =
							negPos === 1
								? { x: c.x, y: c.y + hh + 5 }
								: negPos === 2
									? { x: c.x - hw - 5, y: c.y }
									: negPos === 3
										? { x: c.x, y: c.y - hh - 5 }
										: { x: c.x + hw + 5, y: c.y };
						const isSel = (selection?.kind === "node" && selection.id === n.id) || multi.has("node:" + n.id);
						const isPending = pendingFrom === n.id;
						return (
							<g
								key={n.id}
								onClick={(ev) => {
									ev.stopPropagation();
									onNodeClick(n.id);
								}}
								className="node"
							>
								{n.shape === "dot" ? (
									<circle cx={c.x} cy={c.y} r={hw} className={n.hollow ? "dot-outline" : "dot-fill"} />
								) : n.shape === "circle" ? (
									<>
										<ellipse cx={c.x} cy={c.y} rx={hw} ry={hh} className="node-fill" />
										{n.accepting && (
											<ellipse cx={c.x} cy={c.y} rx={hw - 5} ry={hh - 5} className="node-inner" fill="none" />
										)}
									</>
								) : n.shape === "asm" ? (
									<rect x={c.x - hw} y={c.y - hh} width={hw * 2} height={hh * 2} rx={hh} className="node-fill" />
								) : n.shape === "diamond" ? (
									<polygon
										points={`${c.x},${c.y - hh} ${c.x + hw},${c.y} ${c.x},${c.y + hh} ${c.x - hw},${c.y}`}
										className="node-fill"
									/>
								) : (
									<rect
										x={c.x - hw}
										y={c.y - hh}
										width={hw * 2}
										height={hh * 2}
										rx={4}
										className={n.transparent ? "node-outline" : "node-fill"}
									/>
								)}

								{gate?.neg && <circle cx={negBubble.x} cy={negBubble.y} r={5} className="gate-bubble" />}

								{(isSel || isPending) && (
									<circle
										cx={c.x}
										cy={c.y}
										r={Math.max(hw, hh) + 8}
										className={`ui-only ring ${isPending ? "ring-pending" : "ring-sel"}`}
										fill="none"
									/>
								)}

								{n.shape === "dot" ? null : gate ? (
									<>
										<text x={c.x} y={c.y} className="gate-sym">
											{gate.sym}
										</text>
										{n.label && (
											<text
												x={c.x}
												y={c.y - hh - 8}
												className="node-label"
												transform={rotTransform(n.labelRot, c.x, c.y - hh - 8)}
											>
												{renderLines(n.label, c.x)}
											</text>
										)}
									</>
								) : (
									<text x={c.x} y={c.y} className="node-label" transform={rotTransform(n.labelRot, c.x, c.y)}>
										{renderLines(n.label, c.x, "1.6em", undefined, true)}
									</text>
								)}
							</g>
						);
					})}
				</g>

				{/* tables / truth tables */}
				<g>
					{doc.tables.map((tb) => {
						const tableSel = (selection?.kind === "table" && selection.id === tb.id) || multi.has("table:" + tb.id);
						const cw = tb.cw * GRID;
						const ch = GRID;
						const px = tb.x * GRID;
						const py = tb.y * GRID;
						// per-column widths: every column grows to fit its widest cell (min
						// cw), so e.g. the QM Dez. list "0,1,8,9" or a "Gruppe" header isn't
						// clipped. KV maps stay uniform — their group loops are drawn
						// assuming equal columns.
						const uniform = tb.kv != null;
						const fontPx = 15 * labelScale;
						// match the actual rendered font so padding doesn't drift with length
						if (measureCtx) measureCtx.font = `${fontPx}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
						const textW = (s: string) => (measureCtx ? measureCtx.measureText(s).width : s.length * fontPx * 0.6);
						const colW = Array.from({ length: tb.cols }, (_, c) => {
							if (uniform) return cw;
							let maxW = 0;
							for (let r = 0; r < tb.rows; r++) maxW = Math.max(maxW, textW(tb.cells[r]?.[c] ?? ""));
							// measured text + the same constant padding on both sides
							return Math.max(cw, maxW + CELL_PAD * 2);
						});
						const colX: number[] = [];
						let acc = 0;
						for (const w of colW) {
							colX.push(acc);
							acc += w;
						}
						const totalW = acc;
						const tableScale = tb.scale ?? 1;
						const tableCx = px + (totalW * tableScale) / 2;
						const tableCy = py + (tb.rows * ch * tableScale) / 2;
						const tableTransform = `translate(${tableCx} ${tableCy}) rotate(${tb.rotation ?? 0}) translate(${-tableCx} ${-tableCy}) translate(${px} ${py}) scale(${tableScale}) translate(${-px} ${-py})`;
						const struck = new Set(tb.struck ?? []);
						const cellColors = tb.cellColors ?? {};
						const colColors = tb.colColors ?? {};
						const rowColors = tb.rowColors ?? {};
						return (
							<g key={tb.id} transform={tableTransform}>
								{tableSel && (
									<rect
										className="ui-only ring ring-sel"
										x={px - 4}
										y={py - 4}
										width={totalW + 8}
										height={tb.rows * ch + 8}
										fill="none"
									/>
								)}
								{tb.cells.map((row, r) =>
									row.map((cellText, c) => {
										const isHeader = tb.header && r === 0;
										const cx = px + colX[c];
										const cy = py + r * ch;
										const sel = cellSel && cellSel.id === tb.id && cellSel.row === r && cellSel.col === c;
										const loopSel = loopFirst && loopFirst.id === tb.id && loopFirst.row === r && loopFirst.col === c;
										return (
											<g key={`${r}-${c}`} {...hitProps} onClick={() => onCellClick(tb.id, r, c)}>
												<rect
													x={cx}
													y={cy}
													width={colW[c]}
													height={ch}
													className={`table-cell${isHeader ? " table-header" : ""}${sel || loopSel ? " selected" : ""}`}
												/>
												<text
													x={cx + colW[c] / 2}
													y={cy + ch / 2}
													className={`table-text${isHeader ? " table-header-text" : ""}`}
												>
													{tb.pi && cellText === "Ⓧ" ? "X" : renderRich(cellText)}
												</text>
												{tb.pi && cellText === "Ⓧ" && (
													<circle
														cx={cx + colW[c] / 2}
														cy={cy + ch / 2}
														r={Math.min(colW[c], ch) * 0.34}
														className="pi-circle"
													/>
												)}
												{struck.has(`${r}:${c}`) && (
													<line
														x1={cx + 4}
														y1={cy + ch / 2}
														x2={cx + colW[c] - 4}
														y2={cy + ch / 2}
														className="cell-strike"
													/>
												)}
											</g>
										);
									}),
								)}

								{/* independent table color layers (separate from Highlight) */}
								{Object.entries(cellColors).map(([k, color]) => {
									const [rs, cs] = k.split(":");
									const r = Number(rs);
									const c = Number(cs);
									if (Number.isNaN(r) || Number.isNaN(c) || r < 0 || c < 0 || r >= tb.rows || c >= tb.cols) return null;
									const x = px + colX[c];
									const y = py + r * ch;
									return (
										<rect
											key={`tcc-${k}`}
											x={x}
											y={y}
											width={colW[c]}
											height={ch}
											className="table-color"
											style={{ fill: color, opacity: 0.34 }}
										/>
									);
								})}
								{Object.entries(colColors).map(([cs, color]) => {
									const c = Number(cs);
									if (Number.isNaN(c) || c < 0 || c >= tb.cols) return null;
									return (
										<rect
											key={`tcl-${c}`}
											x={px + colX[c]}
											y={py}
											width={colW[c]}
											height={tb.rows * ch}
											className="table-color"
											style={{ fill: color, opacity: 0.2 }}
										/>
									);
								})}
								{Object.entries(rowColors).map(([rs, color]) => {
									const r = Number(rs);
									if (Number.isNaN(r) || r < 0 || r >= tb.rows) return null;
									return (
										<rect
											key={`tcr-${r}`}
											x={px}
											y={py + r * ch}
											width={totalW}
											height={ch}
											className="table-color"
											style={{ fill: color, opacity: 0.2 }}
										/>
									);
								})}

								{/* row/column highlights — translucent tint over the cells */}
								{(tb.hlCols ?? [])
									.filter((c) => c < tb.cols)
									.map((c) => (
										<rect
											key={`hlc-${c}`}
											x={px + colX[c]}
											y={py}
											width={colW[c]}
											height={tb.rows * ch}
											className="table-highlight"
										/>
									))}
								{(tb.hlRows ?? [])
									.filter((r) => r < tb.rows)
									.map((r) => (
										<rect
											key={`hlr-${r}`}
											x={px}
											y={py + r * ch}
											width={totalW}
											height={ch}
											className="table-highlight"
										/>
									))}

								{/* QM combination table: bold divider wherever the Gruppe column
                  (rightmost) value changes between adjacent rows — a formatting
                  cue driven purely by what the user typed */}
								{tb.checkCol != null &&
									tb.cells.slice(1, -1).map((_, i) => {
										const r = i + 1; // row index within the body (skip header)
										const g1 = (tb.cells[r]?.[tb.cols - 1] ?? "").trim();
										const g2 = (tb.cells[r + 1]?.[tb.cols - 1] ?? "").trim();
										if (!g1 || !g2 || g1 === g2) return null;
										const ly = py + (r + 1) * ch;
										return <line key={`grp-${r}`} x1={px} y1={ly} x2={px + totalW} y2={ly} className="qm-group-sep" />;
									})}

								{/* PI chart: join each prime implicant's X marks with a line that
                  spans from its first covered minterm to its last */}
								{tb.pi &&
									tb.cells.map((row, r) => {
										if (r === 0) return null;
										let lo = -1;
										let hi = -1;
										for (let c = 1; c < tb.cols; c++) {
											const v = row[c] ?? "";
											if (v === "X" || v === "Ⓧ") {
												if (lo < 0) lo = c;
												hi = c;
											}
										}
										if (lo < 0 || hi <= lo) return null;
										const y = py + r * ch + ch / 2;
										return (
											<line
												key={`pi-${r}`}
												x1={px + colX[lo] + colW[lo] / 2}
												y1={y}
												x2={px + colX[hi] + colW[hi] / 2}
												y2={y}
												className="pi-cover-line"
											/>
										);
									})}

								{/* user-chosen bold separators: right edge of a column / bottom of a row */}
								{(tb.boldCols ?? [])
									.filter((c) => c < tb.cols)
									.map((c) => {
										const x = px + colX[c] + colW[c];
										return (
											<line key={`bc-${c}`} x1={x} y1={py} x2={x} y2={py + tb.rows * ch} className="table-bold-sep" />
										);
									})}
								{(tb.boldRows ?? [])
									.filter((r) => r < tb.rows)
									.map((r) => {
										const y = py + (r + 1) * ch;
										return <line key={`br-${r}`} x1={px} y1={y} x2={px + totalW} y2={y} className="table-bold-sep" />;
									})}

								{/* KV group loops — inset by overlap depth; a wrap group is drawn
                  as mirrored pieces that arc past the opposite edge */}
								{(tb.loops ?? []).map((lp, li, arr) => {
									const depth = arr.slice(0, li).filter((o) => loopsOverlap(o, lp)).length;
									const inset = 5 + depth * 6;
									const EXT = 12; // how far a wrapped side pokes past the border
									// value-grid bounds (skip the header row/column on KV maps)
									const cMin = tb.kv ? 1 : 0;
									const cMax = tb.cols - 1;
									const rMin = tb.kv ? 1 : 0;
									const rMax = tb.rows - 1;
									const mC = (c: number) => cMin + cMax - c;
									const mR = (r: number) => rMin + rMax - r;
									type Piece = { r1: number; c1: number; r2: number; c2: number };
									const pieces: Piece[] = [{ r1: lp.r1, c1: lp.c1, r2: lp.r2, c2: lp.c2 }];
									if (lp.wrapH) pieces.push({ r1: lp.r1, c1: mC(lp.c2), r2: lp.r2, c2: mC(lp.c1) });
									if (lp.wrapV) pieces.push({ r1: mR(lp.r2), c1: lp.c1, r2: mR(lp.r1), c2: lp.c2 });
									if (lp.wrapH && lp.wrapV) pieces.push({ r1: mR(lp.r2), c1: mC(lp.c2), r2: mR(lp.r1), c2: mC(lp.c1) });
									return (
										<g key={lp.id} pointerEvents="none">
											{pieces.map((p, pi) => {
												// extend a side past the border where the group wraps
												const li_ = lp.wrapH && p.c1 === cMin ? -EXT : inset;
												const ri_ = lp.wrapH && p.c2 === cMax ? -EXT : inset;
												const ti_ = lp.wrapV && p.r1 === rMin ? -EXT : inset;
												const bi_ = lp.wrapV && p.r2 === rMax ? -EXT : inset;
												const x = (tb.x + p.c1 * tb.cw) * GRID + li_;
												const xr = (tb.x + (p.c2 + 1) * tb.cw) * GRID - ri_;
												const y = (tb.y + p.r1) * GRID + ti_;
												const yb = (tb.y + p.r2 + 1) * GRID - bi_;
												return (
													<rect
														key={pi}
														x={x}
														y={y}
														width={xr - x}
														height={yb - y}
														rx={12}
														fill="none"
														stroke={lp.color}
														strokeWidth={2.5}
													/>
												);
											})}
											{lp.label && (
												<text
													x={(tb.x + lp.c1 * tb.cw) * GRID + inset + 4}
													y={(tb.y + lp.r1) * GRID + inset + 2}
													className="loop-label"
													fill={lp.color}
												>
													{renderRich(lp.label)}
												</text>
											)}
										</g>
									);
								})}
							</g>
						);
					})}
				</g>

				{/* boolean-algebra derivations (align* blocks) */}
				<g>
					{doc.derivations.map((d) => {
						const dsel = (selection?.kind === "deriv" && selection.id === d.id) || multi.has("deriv:" + d.id);
						const relX = (d.x + 0.5) * GRID;
						const exprX = (d.x + 1) * GRID;
						const reasonX = (d.x + 1 + d.exprW) * GRID;
						// each step is as tall as its expression's rows (see derivRows); steps stack
						const offsets: number[] = [];
						let acc = 0;
						for (const st of d.steps) {
							offsets.push(acc);
							acc += derivRows(st.expr);
						}
						const totalRows = acc;
						const derivCx = (d.x + (1 + d.exprW + 6) / 2) * GRID;
						const derivCy = (d.y + totalRows / 2) * GRID;
						const derivTransform = `translate(${derivCx} ${derivCy}) rotate(${d.rotation ?? 0}) scale(${d.scale ?? 1}) translate(${-derivCx} ${-derivCy})`;
						return (
							<g key={d.id} transform={derivTransform}>
								{dsel && (
									<rect
										className="ui-only ring ring-sel"
										x={d.x * GRID - 4}
										y={d.y * GRID - 4}
										width={(1 + d.exprW + 6) * GRID + 8}
										height={totalRows * GRID + 8}
										fill="none"
									/>
								)}
								{d.steps.map((st, i) => {
									const top = d.y + offsets[i];
									const rowH = derivRows(st.expr);
									const cy = (top + derivLineRows(splitOnTopLevelBreaks(st.expr).lines[0]) / 2) * GRID;
									const rowSel = dsel && derivStep === i;
									return (
										<g key={i} {...hitProps} onClick={() => onDerivRowClick(d.id, i)}>
											<rect
												x={d.x * GRID}
												y={top * GRID}
												width={(1 + d.exprW + 6) * GRID}
												height={rowH * GRID}
												className={`deriv-row${rowSel ? " selected" : ""}`}
											/>
											{i > 0 && (
												<text x={relX} y={cy} className="deriv-rel">
													{renderRich(st.rel ?? "=")}
												</text>
											)}
											<text
												x={exprX}
												y={cy}
												className="deriv-expr"
												style={{ pointerEvents: mode === "select" ? "auto" : undefined }}
											>
												{renderLines(
													st.expr,
													exprX,
													(ln, prev) => ((derivLineRows(prev) + derivLineRows(ln)) / 2) * GRID,
													mode === "select"
														? (e, _li, srcOffset, rawLine) => {
																e.stopPropagation();
																const tsp = e.currentTarget;
																const svg = tsp.ownerSVGElement;
																const ctm = svg?.getScreenCTM();
																if (!svg || !ctm) return;
																const p = svg.createSVGPoint();
																p.x = e.clientX;
																p.y = e.clientY;
																const localX = p.matrixTransform(ctm.inverse()).x;
																const w = tsp.getComputedTextLength() || 1;
																const frac = Math.max(0, Math.min(1, (localX - exprX) / w));
																onExprCaret(d.id, i, srcOffset + Math.round(frac * rawLine.length));
															}
														: undefined,
												)}
											</text>
											{st.reason && (
												<text x={reasonX} y={cy} className="deriv-reason">
													{renderRich(`(${st.reason})`)}
												</text>
											)}
										</g>
									);
								})}
							</g>
						);
					})}
				</g>

				{/* free-standing text: labels (markup) and multi-line plain text blocks */}
				<g {...hitProps}>
					{doc.texts.map((t) => {
						const selected = (selection?.kind === "text" && selection.id === t.id) || multi.has("text:" + t.id);
						const px = t.x * GRID;
						const py = t.y * GRID;
						if (t.kind === "code") {
							// verbatim code listing: line-number gutter + monospace body.
							// Rendered as typed — no highlighting, no checks (exam rule).
							const TAB = 4;
							const srcLines = t.text ? t.text.split("\n") : [""];
							const lineStart: number[] = [];
							let off = 0;
							for (const l of srcLines) {
								lineStart.push(off);
								off += l.length + 1;
							}
							// tabs expand to the next multiple of TAB columns
							const expand = (l: string) => {
								let out = "";
								for (const ch of l) out += ch === "\t" ? " ".repeat(TAB - (out.length % TAB)) : ch;
								return out;
							};
							const shown = srcLines.map(expand);
							const fontPx = 15 * (t.size ?? 1) * labelScale;
							if (measureCtx) measureCtx.font = `${fontPx}px ${CODE_FONT}`;
							const charW = measureCtx ? measureCtx.measureText("0").width || fontPx * 0.6 : fontPx * 0.6;
							const lineH = fontPx * 1.45;
							const pad = fontPx * 0.6;
							const digits = String(srcLines.length).length;
							const gutterW = Math.max(2, digits) * charW + pad * 2;
							const codeX = px + gutterW + pad;
							const cols = Math.max(24, ...shown.map((l) => l.length));
							const boxW = gutterW + pad * 2 + cols * charW;
							const boxH = srcLines.length * lineH + pad * 2;
							const fontStyle: CSSProperties = {
								fontSize: `calc(${15 * (t.size ?? 1)}px * var(--label-scale, 1))`,
								fontFamily: CODE_FONT,
							};
							// map a click x on rendered line i back to a source offset
							const caretAt = (i: number, localX: number) => {
								const col = Math.max(0, Math.round((localX - codeX) / charW));
								const l = srcLines[i];
								let w = 0;
								let k = 0;
								while (k < l.length) {
									const cw = l[k] === "\t" ? TAB - (w % TAB) : 1;
									if (w + cw / 2 > col) break;
									w += cw;
									k++;
								}
								return lineStart[i] + k;
							};
							const onLineClick = (i: number) => (e: React.MouseEvent<SVGElement>) => {
								if (mode !== "select") {
									onTextClick(t.id);
									return;
								}
								e.stopPropagation();
								const svg = (e.currentTarget as SVGGraphicsElement).ownerSVGElement;
								const ctm = svg?.getScreenCTM();
								if (!svg || !ctm) {
									onTextCaret(t.id, lineStart[i]);
									return;
								}
								const pt = svg.createSVGPoint();
								pt.x = e.clientX;
								pt.y = e.clientY;
								onTextCaret(t.id, caretAt(i, pt.matrixTransform(ctm.inverse()).x));
							};
							return (
								<g key={t.id}>
									{selected && (
										<rect
											className="ui-only text-edit-box"
											x={px - 6}
											y={py - 6}
											width={boxW + 12}
											height={boxH + 12}
											rx={8}
										/>
									)}
									<rect
										className="code-frame"
										x={px}
										y={py}
										width={boxW}
										height={boxH}
										rx={4}
										onClick={() => onTextClick(t.id)}
									/>
									<line
										className="code-gutter-sep"
										x1={px + gutterW}
										y1={py}
										x2={px + gutterW}
										y2={py + boxH}
									/>
									<text
										className="code-lang"
										x={px + boxW}
										y={py - 4}
										textAnchor="end"
										style={{ fontFamily: CODE_FONT, fontSize: `calc(${11 * (t.size ?? 1)}px * var(--label-scale, 1))` }}
									>
										{t.lang === "go" ? "Go" : "Java"}
									</text>
									{shown.map((ln, i) => {
										const y = py + pad + i * lineH;
										return (
											<Fragment key={i}>
												<text
													className="code-ln"
													x={px + gutterW - pad}
													y={y}
													textAnchor="end"
													style={fontStyle}
													onClick={() => onTextClick(t.id)}
												>
													{i + 1}
												</text>
												{/* hit strip so clicks between glyphs still land on the line */}
												<rect
													className="code-hit"
													x={px + gutterW}
													y={y - (lineH - fontPx) / 2}
													width={boxW - gutterW}
													height={lineH}
													onClick={onLineClick(i)}
													style={{ cursor: mode === "select" ? "text" : undefined }}
												/>
												<text
													className={`code-text${t.text ? "" : " placeholder"}`}
													x={codeX}
													y={y}
													style={{ ...fontStyle, cursor: mode === "select" ? "text" : undefined }}
													onClick={onLineClick(i)}
												>
													{/* NBSP keeps indentation (SVG collapses spaces) */}
													{t.text ? ln.replace(/ /g, "\u00a0") || "\u00a0" : "// Code…"}
												</text>
											</Fragment>
										);
									})}
								</g>
							);
						}
						if (t.kind === "text") {
							// multi-line plain text (real newlines); left/centre aligned
							// break on real newlines and on double-backslash (like labels);
							// lineStart[i] = source offset where rendered line i begins
							const src = t.text;
							const lines: string[] = [];
							const lineStart: number[] = [];
							if (!src) {
								lines.push("Text…");
								lineStart.push(0);
							} else {
								let start = 0;
								let k = 0;
								while (k < src.length) {
									const dbl = src.charCodeAt(k) === 92 && src.charCodeAt(k + 1) === 92;
									const nl = src.charCodeAt(k) === 10;
									if (dbl || nl) {
										lines.push(src.slice(start, k));
										lineStart.push(start);
										k += dbl ? 2 : 1;
										start = k;
									} else {
										k++;
									}
								}
								lines.push(src.slice(start));
								lineStart.push(start);
							}
							const anchor = t.align === "center" ? "middle" : "start";
							// soft-accent editing box behind the text (like a derivation field)
							const fontPx = 16 * (t.size ?? 1) * labelScale;
							if (measureCtx)
								measureCtx.font = `${t.bold ? "700 " : ""}${fontPx}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
							const lineW = (s: string) => (measureCtx ? measureCtx.measureText(s).width : s.length * fontPx * 0.6);
							const maxW = Math.max(1, ...lines.map((l) => lineW(l || " ")));
							const boxH = (lines.length - 1) * 1.35 * fontPx + fontPx * 1.2 + 12;
							return (
								<g key={t.id}>
									{selected && (
										<rect
											className="ui-only text-edit-box"
											x={(anchor === "middle" ? px - maxW / 2 : px) - 8}
											y={py - 6}
											width={maxW + 16}
											height={boxH}
											data-mfit=""
											data-y={py - 6}
											data-h={boxH}
											rx={6}
										/>
									)}
									{t.border && (
										<rect
											className="text-box-border"
											x={(anchor === "middle" ? px - maxW / 2 : px) - 8}
											y={py - 6}
											width={maxW + 16}
											height={boxH}
											data-mfit=""
											data-y={py - 6}
											data-h={boxH}
											rx={2}
										/>
									)}
									<text
										key={t.id}
										x={px}
										y={py}
										onClick={() => onTextClick(t.id)}
										textAnchor={anchor}
										className={`text-block${t.text ? "" : " placeholder"}${t.bold ? " bold" : ""}`}
										style={{ fontSize: `calc(${16 * (t.size ?? 1)}px * var(--label-scale, 1))` }}
									>
										{lines.map((ln, i) => (
											<tspan
												key={i}
												x={px}
												dy={i === 0 ? 0 : "1.35em"}
												data-mline={i === 0 ? "0" : "1.35em"}
												style={{ cursor: mode === "select" ? "text" : undefined }}
												onClick={(e) => {
													if (mode !== "select") {
														onTextClick(t.id);
														return;
													}
													e.stopPropagation();
													const tsp = e.currentTarget;
													const ctm = tsp.ownerSVGElement?.getScreenCTM();
													if (!ctm) {
														onTextCaret(t.id, 0);
														return;
													}
													const pt = tsp.ownerSVGElement!.createSVGPoint();
													pt.x = e.clientX;
													pt.y = e.clientY;
													const localX = pt.matrixTransform(ctm.inverse()).x;
													const w = tsp.getComputedTextLength() || 1;
													const startX = anchor === "middle" ? px - w / 2 : px;
													const frac = Math.max(0, Math.min(1, (localX - startX) / w));
													const offset = lineStart[i] + Math.round(frac * ln.length);
													onTextCaret(t.id, offset);
												}}
											>
												{ln ? renderTextLineWithMath(ln) : " "}
											</tspan>
										))}
									</text>
								</g>
							);
						}
						return (
							<text
								key={t.id}
								x={px}
								y={py}
								onClick={() => onTextClick(t.id)}
								className={`free-text${selected ? " selected" : ""}${t.text ? "" : " placeholder"}`}
								style={{ fontSize: `calc(${16 * (t.size ?? 1)}px * var(--label-scale, 1))` }}
								transform={rotTransform(t.labelRot, px, py)}
							>
								{t.text ? renderLines(t.text, px) : "Text…"}
							</text>
						);
					})}
				</g>

				{/* Images */}
				{doc.images.map((img) => {
					const selected = (selection?.kind === "image" && selection.id === img.id) || multi.has("image:" + img.id);
					const px = img.x * GRID;
					const py = img.y * GRID;
					const pw = img.w * GRID;
					const ph = img.h * GRID;
					const imageCx = px + pw / 2;
					const imageCy = py + ph / 2;
					const imageTransform = `translate(${imageCx} ${imageCy}) rotate(${img.rotation ?? 0}) scale(${img.scale ?? 1}) translate(${-imageCx} ${-imageCy})`;
					return (
						<g key={img.id} transform={imageTransform}>
							<image
								href={img.dataUrl}
								x={px}
								y={py}
								width={pw}
								height={ph}
								className={`diagram-image${selected ? " selected" : ""}`}
								onClick={(event) => {
									event.stopPropagation();
									if (imageAnnotateMode && selected) {
										const point = imagePoint(event, px, py, pw, ph);
										if (point) onImagePointClick(img.id, point.x, point.y);
										return;
									}
									onImageClick(img.id);
								}}
								{...hitProps}
							/>
							<g pointerEvents={imageAnnotateMode ? "none" : undefined}>
								{(img.annotations ?? []).map((annotation) => {
									const annotationSelected = selected && selectedImageAnnotationId === annotation.id;
									if (annotation.kind === "line") {
										const x1 = px + annotation.x1 * pw;
										const y1 = py + annotation.y1 * ph;
										const x2 = px + annotation.x2 * pw;
										const y2 = py + annotation.y2 * ph;
										return (
											<g
												key={annotation.id}
												onClick={(event) => {
													event.stopPropagation();
													onImageAnnotationClick(img.id, annotation.id);
												}}
											>
												<line x1={x1} y1={y1} x2={x2} y2={y2} className="image-annotation-hit" />
												<line
													x1={x1}
													y1={y1}
													x2={x2}
													y2={y2}
													className={`image-annotation-line${annotationSelected ? " selected" : ""}`}
												/>
											</g>
										);
									}
									const x = px + annotation.x * pw;
									const y = py + annotation.y * ph;
									return (
										<text
											key={annotation.id}
											x={x}
											y={y}
											className={`image-annotation-text${annotationSelected ? " selected" : ""}${annotation.text ? "" : " placeholder"}`}
											style={{ fontSize: `calc(${16 * (annotation.size ?? 1)}px * var(--label-scale, 1))` }}
											onClick={(event) => {
												event.stopPropagation();
												onImageAnnotationClick(img.id, annotation.id);
											}}
										>
											{annotation.text || "Text…"}
										</text>
									);
								})}
							</g>
							{pendingImagePoint?.imageId === img.id && (
								<circle
									cx={px + pendingImagePoint.x * pw}
									cy={py + pendingImagePoint.y * ph}
									r={6}
									className="ui-only image-annotation-point"
									pointerEvents="none"
								/>
							)}
							{selected && (
								<rect x={px} y={py} width={pw} height={ph} className="ui-only selection-outline" pointerEvents="none" />
							)}
						</g>
					);
				})}
			</g>
			{/* end #content */}

			{/* shape/line-drawing preview (first corner marker + rubber-band) */}
			{pendingCorner && (
				<g className="ui-only" pointerEvents="none">
					{hoverCell && mode === "line" && (
						<line
							x1={pendingCorner.x * GRID}
							y1={pendingCorner.y * GRID}
							x2={hoverCell.x * GRID}
							y2={hoverCell.y * GRID}
							className="preview-line"
						/>
					)}
					{hoverCell && mode === "table" && (
						<rect
							x={Math.min(pendingCorner.x, hoverCell.x) * GRID}
							y={Math.min(pendingCorner.y, hoverCell.y) * GRID}
							width={Math.abs(hoverCell.x - pendingCorner.x) * GRID}
							height={Math.abs(hoverCell.y - pendingCorner.y) * GRID}
							className="preview-box"
						/>
					)}
					{hoverCell && areaSelect && (
						<rect
							x={Math.min(pendingCorner.x, hoverCell.x) * GRID}
							y={Math.min(pendingCorner.y, hoverCell.y) * GRID}
							width={Math.abs(hoverCell.x - pendingCorner.x) * GRID}
							height={Math.abs(hoverCell.y - pendingCorner.y) * GRID}
							className="preview-box"
						/>
					)}
					{hoverCell &&
						mode === "node" &&
						(drawShape === "circle" ? (
							<ellipse
								cx={((pendingCorner.x + hoverCell.x) / 2) * GRID}
								cy={((pendingCorner.y + hoverCell.y) / 2) * GRID}
								rx={(Math.abs(hoverCell.x - pendingCorner.x) * GRID) / 2}
								ry={(Math.abs(hoverCell.y - pendingCorner.y) * GRID) / 2}
								className="preview-box"
							/>
						) : drawShape === "asm" ? (
							<rect
								x={Math.min(pendingCorner.x, hoverCell.x) * GRID}
								y={Math.min(pendingCorner.y, hoverCell.y) * GRID}
								width={Math.abs(hoverCell.x - pendingCorner.x) * GRID}
								height={Math.abs(hoverCell.y - pendingCorner.y) * GRID}
								rx={(Math.abs(hoverCell.y - pendingCorner.y) * GRID) / 2}
								className="preview-box"
							/>
						) : drawShape === "diamond" ? (
							<polygon
								points={`${((pendingCorner.x + hoverCell.x) / 2) * GRID},${Math.min(pendingCorner.y, hoverCell.y) * GRID} ${Math.max(pendingCorner.x, hoverCell.x) * GRID},${((pendingCorner.y + hoverCell.y) / 2) * GRID} ${((pendingCorner.x + hoverCell.x) / 2) * GRID},${Math.max(pendingCorner.y, hoverCell.y) * GRID} ${Math.min(pendingCorner.x, hoverCell.x) * GRID},${((pendingCorner.y + hoverCell.y) / 2) * GRID}`}
								className="preview-box"
							/>
						) : (
							<rect
								x={Math.min(pendingCorner.x, hoverCell.x) * GRID}
								y={Math.min(pendingCorner.y, hoverCell.y) * GRID}
								width={Math.abs(hoverCell.x - pendingCorner.x) * GRID}
								height={Math.abs(hoverCell.y - pendingCorner.y) * GRID}
								rx={4}
								className="preview-box"
							/>
						))}
					<circle cx={pendingCorner.x * GRID} cy={pendingCorner.y * GRID} r={5} className="preview-corner" />
				</g>
			)}
		</svg>
	);
});
