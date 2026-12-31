import { element, textOf } from "./markup.ts";

element("a", {}, textOf("b"));
element("a", {}, [element("b", {}), textOf("c")]);
// @ts-expect-error: a string that nothing has escaped
element("a", {}, "b");
// @ts-expect-error: a string that nothing has escaped
element("a", {}, ["b"]);
// @ts-expect-error: markup put together by hand
element("a", {}, `${textOf("b")}<c/>`);
