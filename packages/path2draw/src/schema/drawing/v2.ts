/**
 * The JSON Schema of a saved drawing, to check a drawing without a canvas.
 *
 * @remarks
 * The number in the path is that of the format, not of the package. It is an entry of the same
 * package as `path2draw`, it needs no DOM, and no other entry carries it. See
 * [The format of a saved drawing](../format.md) for the two rules that a JSON Schema cannot say.
 *
 * @packageDocumentation
 */

const ref = <Name extends string>(name: Name) => ({ $ref: `#/$defs/${name}` }) as const;

const motionKind = <Type extends string, Amounts extends Record<string, object>>(
  type: Type,
  amounts: Amounts,
  options: Readonly<Record<string, object>> = {},
) =>
  ({
    type: "object",
    required: ["type", ...Object.keys(amounts), "duration"],
    properties: {
      type: { const: type },
      ...amounts,
      ...options,
      duration: ref("seconds"),
      delay: ref("zeroOrMore"),
      repeat: ref("repeat"),
      easing: ref("easing"),
    },
    additionalProperties: false,
  }) as const;

const schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  title: "path2draw drawing",
  description:
    "A drawing saved by path2draw: JSON.stringify(drawing). Two rules are not in this schema: the key of a shape is its id, and the keys of groupMotions and groupFilters are in the groups of the shape. The 200 characters of a color are counted here as code points, and by path2draw as UTF-16 code units.",
  type: "object",
  required: ["schema", "shapes"],
  properties: {
    schema: { description: "The number of the format", const: 2 },
    width: { description: "The width of the sheet, in drawing units", ...ref("aboveZero") },
    height: { description: "The height of the sheet, in drawing units", ...ref("aboveZero") },
    infinite: {
      description: "An infinite canvas, which has no width and no height",
      const: true,
    },
    background: {
      description: "Painted behind the shapes. Without it the drawing is transparent",
      ...ref("color"),
    },
    shapes: {
      description: "The shapes, each under its id. The order is that of z, not of the keys",
      type: "object",
      propertyNames: ref("id"),
      additionalProperties: ref("shape"),
    },
  },
  additionalProperties: false,
  oneOf: [
    { required: ["width", "height"], not: { required: ["infinite"] } },
    {
      required: ["infinite"],
      not: { anyOf: [{ required: ["width"] }, { required: ["height"] }] },
    },
  ],
  $defs: {
    aboveZero: { type: "number", exclusiveMinimum: 0 },
    zeroOrMore: { type: "number", minimum: 0 },
    zeroToOne: { type: "number", minimum: 0, maximum: 1 },
    color: { description: "A CSS color", type: "string", maxLength: 200 },
    id: {
      type: "string",
      pattern: "^[A-Za-z0-9_-]{1,64}$",
      not: { enum: ["__proto__", "constructor", "prototype"] },
    },
    shape: {
      type: "object",
      required: ["type", "id", "z", "d", "style"],
      properties: {
        type: { const: "path" },
        id: ref("id"),
        z: {
          description:
            "The place in the stack: drawn from the smallest string to the largest, compared by character code; the same z in the order of the ids",
          type: "string",
          pattern: "^[0-9A-Za-z]*[1-9A-Za-z]$",
        },
        d: {
          description: "SVG path data, before transform. For a text or an image, its box",
          type: "string",
        },
        style: ref("style"),
        transform: {
          description: "The a, b, c, d, e, f of a DOMMatrix",
          type: "array",
          items: { type: "number" },
          minItems: 6,
          maxItems: 6,
        },
        hidden: { const: true },
        locked: { const: true },
        text: ref("text"),
        image: ref("image"),
        groups: {
          description: "The ids of the groups the shape is in, the outermost first",
          type: "array",
          items: ref("id"),
          minItems: 1,
          maxItems: 32,
          uniqueItems: true,
        },
        motion: ref("motion"),
        groupMotions: {
          description: "The motions of the groups, by the id of the group",
          type: "object",
          minProperties: 1,
          propertyNames: ref("id"),
          additionalProperties: { ...ref("motion"), not: ref("aMorph") },
        },
        filter: ref("filters"),
        groupFilters: {
          description: "The filters of the groups, by the id of the group",
          type: "object",
          minProperties: 1,
          propertyNames: ref("id"),
          additionalProperties: ref("filters"),
        },
      },
      additionalProperties: false,
      dependentRequired: { groupMotions: ["groups"], groupFilters: ["groups"] },
      not: {
        anyOf: [
          { required: ["text", "image"] },
          {
            required: ["motion"],
            properties: { motion: ref("aMorph") },
            anyOf: [{ required: ["text"] }, { required: ["image"] }],
          },
        ],
      },
    },
    style: {
      type: "object",
      properties: {
        fillStyle: ref("color"),
        fillRule: { enum: ["nonzero", "evenodd"] },
        strokeStyle: ref("color"),
        lineWidth: ref("aboveZero"),
        lineCap: { enum: ["butt", "round", "square"] },
        lineJoin: { enum: ["bevel", "round", "miter"] },
        miterLimit: ref("aboveZero"),
        lineDash: { type: "array", items: ref("zeroOrMore") },
        lineDashOffset: { type: "number" },
        globalAlpha: ref("zeroToOne"),
        shadowColor: ref("color"),
        shadowBlur: ref("zeroOrMore"),
        shadowOffsetX: { type: "number" },
        shadowOffsetY: { type: "number" },
        blur: ref("zeroOrMore"),
      },
      additionalProperties: false,
    },
    look: {
      type: "object",
      properties: {
        fillStyle: ref("color"),
        strokeStyle: ref("color"),
        lineWidth: ref("aboveZero"),
        globalAlpha: ref("zeroToOne"),
      },
      additionalProperties: false,
    },
    text: {
      type: "object",
      required: ["value", "size", "family"],
      properties: {
        value: { type: "string" },
        size: ref("aboveZero"),
        family: { enum: ["sans-serif", "serif", "monospace"] },
      },
      additionalProperties: false,
    },
    image: {
      type: "object",
      required: ["src", "width", "height"],
      properties: {
        src: {
          description: "The picture itself, as a base64 data: URL. Never an address to load",
          type: "string",
          pattern: "^data:image/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$",
        },
        width: ref("aboveZero"),
        height: ref("aboveZero"),
        grayscale: ref("zeroToOne"),
        sepia: ref("zeroToOne"),
        brightness: ref("zeroOrMore"),
        contrast: ref("zeroOrMore"),
      },
      additionalProperties: false,
    },
    seconds: { description: "In seconds", ...ref("aboveZero") },
    repeat: { enum: ["once", "loop", "alternate"] },
    easing: { enum: ["linear", "ease-in", "ease-out", "ease-in-out"] },
    to: {
      description: "Appears, disappears, or appears, stays and disappears",
      enum: ["in", "out", "in-out"],
    },
    aMorph: {
      description: "Not for the motion of a text, an image or a group",
      type: "object",
      required: ["type"],
      properties: { type: { const: "morph" } },
    },
    filters: {
      description:
        "What is done to the drawn picture while the drawing plays, in this order. Each type at most once",
      type: "array",
      items: ref("filter"),
      minItems: 1,
      allOf: ["glitch", "mosaic"].map((type) => ({
        contains: { type: "object", required: ["type"], properties: { type: { const: type } } },
        minContains: 0,
        maxContains: 1,
      })),
    },
    filter: {
      description: "Every type has the same fields. duration, delay and stay are in seconds",
      type: "object",
      required: ["type", "duration"],
      properties: {
        type: { enum: ["glitch", "mosaic"] },
        amount: {
          description: "How strong it is, in drawing units; 0 leaves the picture as it is",
          ...ref("zeroOrMore"),
        },
        to: {
          description: "in: towards the picture as it is. Left out, it stays as strong as it is",
          ...ref("to"),
        },
        stay: ref("zeroOrMore"),
        duration: ref("seconds"),
        delay: ref("zeroOrMore"),
        repeat: ref("repeat"),
        easing: ref("easing"),
      },
      additionalProperties: false,
    },
    motion: {
      description: "One of seven kinds. duration, delay and stay are in seconds",
      oneOf: [
        motionKind("move", { x: { type: "number" }, y: { type: "number" } }),
        motionKind("rotate", { turns: { type: "number" } }),
        motionKind("scale", { scale: ref("zeroOrMore") }),
        motionKind("fade", { to: ref("to") }, { stay: ref("zeroOrMore") }),
        motionKind("blink", {}),
        motionKind(
          "draw",
          {},
          { to: ref("to"), stay: ref("zeroOrMore"), order: { enum: ["sequence", "together"] } },
        ),
        motionKind(
          "morph",
          { d: { description: "The other form, as SVG path data", type: "string" } },
          {
            style: {
              description:
                "The colors, the line width and the opacity of the other form, as those of a shape. Left out, they do not change",
              ...ref("look"),
            },
            to: {
              description: "out (the default): from the shape to d, in: from d to the shape",
              ...ref("to"),
            },
            stay: ref("zeroOrMore"),
          },
        ),
      ],
    },
  },
} as const;

/**
 * The JSON Schema (draft 2020-12) of a saved drawing, as a plain object.
 *
 * @remarks
 * It describes `JSON.stringify(drawing)` with `schema: 2`. Give it to a validator that reads that
 * draft, and check two rules in your own code: the key of a shape in `shapes` is its `id`, and the
 * keys of `groupMotions` and `groupFilters` are in the `groups` of the shape.
 */
export const drawingSchema: Readonly<Record<string, unknown>> = schema;
