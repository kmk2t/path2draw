import { expectTypeOf } from "vitest";
import { en, type Labels } from "./labels.ts";

expectTypeOf<Labels["shapesSelected"]>().toEqualTypeOf<string>();
expectTypeOf<Labels["mixed"]>().toEqualTypeOf<string>();
expectTypeOf(en).toEqualTypeOf<Labels>();

const own: Partial<Labels> = { lineColor: "Stroke" };
expectTypeOf(own).toMatchTypeOf<Partial<Labels>>();

// @ts-expect-error
const withoutThem: Labels = { ...en, shapesSelected: undefined };
void withoutThem;
