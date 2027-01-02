/**
 * A strict allow-list check for SVG logos, the only SVG the share card draws. The file is refused
 * whole when anything in it is outside the list: it must be a plain drawing of shapes, groups and
 * gradients, painted by attributes, `style=` or simple class rules, referring to nothing outside
 * itself. No parser is trusted with it: this tokenizer accepts only the grammar it knows.
 */

/** Bytes an SVG logo may have; registry logos are a few KB. */
export const MAX_SVG_BYTES = 32 * 1024;
const MAX_ELEMENTS = 500;

const ELEMENTS = new Set([
    "svg", "g", "defs", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon",
    "linearGradient", "radialGradient", "stop", "style",
]);

const PAINT_PROPERTIES = new Set([
    "fill", "fill-opacity", "fill-rule", "clip-rule", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin",
    "stroke-miterlimit", "stroke-opacity", "stroke-dasharray", "stroke-dashoffset", "opacity", "stop-color", "stop-opacity",
    // Illustrator writes it on the root; it draws nothing.
    "enable-background",
]);

const ATTRIBUTES = new Set([
    ...PAINT_PROPERTIES,
    "id", "class", "style", "version", "x", "y", "width", "height", "viewBox", "preserveAspectRatio", "xml:space",
    "d", "points", "cx", "cy", "r", "rx", "ry", "x1", "y1", "x2", "y2", "transform",
    "offset", "gradientUnits", "gradientTransform", "spreadMethod", "fx", "fy", "fr", "type", "href", "xlink:href",
]);

const NAMESPACES: Record<string, string> = {
    "xmlns": "http://www.w3.org/2000/svg",
    "xmlns:xlink": "http://www.w3.org/1999/xlink",
};

const LOCAL_REF = /^#[A-Za-z_][\w.-]*$/;
const LOCAL_URL = /url\(\s*#[A-Za-z_][\w.-]*\s*\)/g;
/** What a value may hold once its local `url(#id)` references are taken out: numbers, words, colours, lists. */
const PLAIN_VALUE = /^[#\w\s.,%+-]*$/;
/** Also parentheses, for `transform` and colour functions, never `url(`. */
const FUNCTION_VALUE = /^[#\w\s.,%+()-]*$/;

const plain = (value: string, pattern = PLAIN_VALUE) => !/url\s*\(/i.test(value.replace(LOCAL_URL, "")) && pattern.test(value.replace(LOCAL_URL, ""));

/** `prop: value; …`, paint properties only. */
function safeDeclarations(css: string): boolean {
    for (const declaration of css.split(";")) {
        if (declaration.trim() === "") {
            continue;
        }
        const colon = declaration.indexOf(":");
        if (colon < 0) {
            return false;
        }
        const property = declaration.slice(0, colon).trim().toLowerCase();
        if (!PAINT_PROPERTIES.has(property) || !plain(declaration.slice(colon + 1).trim(), FUNCTION_VALUE)) {
            return false;
        }
    }
    return true;
}

const CLASS_SELECTOR = /^\.[A-Za-z_-][\w-]*$/;

/** `.a{…}.b, .c{…}`: class rules with paint declarations, nothing else (no @ rules, comments or escapes). */
function safeStylesheet(css: string): boolean {
    if (/[@\\<]|\/\*/.test(css)) {
        return false;
    }
    let rest = css.trim();
    while (rest) {
        const match = /^([^{}]+)\{([^{}]*)\}\s*/.exec(rest);
        if (!match || !match[1].split(",").every((selector) => CLASS_SELECTOR.test(selector.trim())) || !safeDeclarations(match[2])) {
            return false;
        }
        rest = rest.slice(match[0].length);
    }
    return true;
}

function safeAttribute(element: string, name: string, value: string): boolean {
    if (name in NAMESPACES) {
        return element === "svg" && value === NAMESPACES[name];
    }
    if (!ATTRIBUTES.has(name)) {
        // Event handlers (on*) and everything else not listed.
        return false;
    }
    if (name === "href" || name === "xlink:href") {
        return (element === "linearGradient" || element === "radialGradient") && LOCAL_REF.test(value);
    }
    if (name === "style") {
        return safeDeclarations(value);
    }
    if (name === "type") {
        return element === "style" && value === "text/css";
    }
    return plain(value, name === "transform" || name === "gradientTransform" || PAINT_PROPERTIES.has(name) ? FUNCTION_VALUE : PLAIN_VALUE);
}

const XML_DECLARATION = /^<\?xml(\s+[a-z]+\s*=\s*("[^"<>]*"|'[^'<>]*'))*\s*\?>/;
const COMMENT = /^<!--([^-]|-(?!-))*-->/;
const OPEN_TAG = /^<([A-Za-z][\w:-]*)((?:\s+[A-Za-z_:][\w:.-]*\s*=\s*(?:"[^"<&]*"|'[^'<&]*'))*)\s*(\/?)>/;
const CLOSE_TAG = /^<\/([A-Za-z][\w:-]*)\s*>/;
const ATTRIBUTE = /([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** Whether `text` is an SVG logo inside the allow-list. */
export function isSafeSvg(text: string): boolean {
    let rest = text.replace(/^\uFEFF/, "").trimStart();
    const declaration = XML_DECLARATION.exec(rest);
    if (declaration) {
        rest = rest.slice(declaration[0].length);
    }

    const stack: string[] = [];
    let elements = 0;
    let sawRoot = false;

    while (rest.length > 0) {
        const lt = rest.indexOf("<");
        // Text between tags: only whitespace (no entities, no text content).
        if (lt < 0 ? rest.trim() !== "" : rest.slice(0, lt).trim() !== "") {
            return false;
        }
        if (lt < 0) {
            break;
        }
        rest = rest.slice(lt);

        const comment = COMMENT.exec(rest);
        if (comment) {
            rest = rest.slice(comment[0].length);
            continue;
        }

        const close = CLOSE_TAG.exec(rest);
        if (close) {
            if (stack.pop() !== close[1]) {
                return false;
            }
            rest = rest.slice(close[0].length);
            continue;
        }

        // DOCTYPE, CDATA, processing instructions and anything else that is not a plain tag end here.
        const open = OPEN_TAG.exec(rest);
        if (!open) {
            return false;
        }
        const [tag, element, attributes, selfClosing] = open;
        if (!ELEMENTS.has(element) || ++elements > MAX_ELEMENTS) {
            return false;
        }
        if (stack.length === 0 ? sawRoot || element !== "svg" : element === "svg") {
            return false;
        }
        sawRoot = true;

        for (const [, name, double, single] of attributes.matchAll(ATTRIBUTE)) {
            if (!safeAttribute(element, name, double ?? single ?? "")) {
                return false;
            }
        }
        rest = rest.slice(tag.length);

        if (element === "style") {
            if (selfClosing) {
                continue;
            }
            const end = rest.indexOf("</style>");
            if (end < 0 || !safeStylesheet(rest.slice(0, end))) {
                return false;
            }
            rest = rest.slice(end + "</style>".length);
            continue;
        }
        if (!selfClosing) {
            stack.push(element);
        }
    }

    return sawRoot && stack.length === 0;
}
