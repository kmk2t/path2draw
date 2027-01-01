// The name "path2draw" as a hand writes it (`d`), and in print letters, which each line comes from in a
// morph (`from`), one letter after the other (`step`). The line the letters stand on is at 98, and a small
// letter is 40 high. The written letters of a word meet where one line ends and the next starts. A print
// letter is one open line too, and goes the way the written one does, also where that takes it back over
// itself: then each part of it turns into the same part of the written letter.
export const NAME_LINES = [
  {
    id: "p",
    d: "M8 72C14 68 18 63 20 58C20 85 20 112 20 138C20 116 20 96 20 80C20 66 29 57 41 57C54 57 61 66 61 78C61 90 53 98 41 98C32 98 25 94 20 87",
    from: "M20 58L20 138L20 78C20 66 29 57 41 57C53 57 62 66 62 78C62 90 53 98 41 98C29 98 20 90 20 78",
    step: 0,
  },
  {
    id: "a",
    d: "M117 65C112 59 106 57 100 57C87 57 79 66 79 78C79 90 87 98 97 98C109 98 117 88 117 74L117 58C117 68 117 76 117 84C117 94 121 98 127 98",
    from: "M115 78L99 78C86 78 79 81 79 88C79 94 85 98 93 98C106 98 115 91 115 82L115 74C115 63 110 57 99 57C90 57 84 61 82 67C84 61 90 57 99 57C110 57 115 63 115 74L115 98",
    step: 1,
  },
  {
    id: "t",
    d: "M127 98C139 98 148 66 150 26C150 46 150 66 150 84C150 94 155 98 162 98",
    from: "M150 84L150 30L150 84C150 94 154 98 164 98",
    step: 2,
  },
  {
    id: "crossbar",
    d: "M135 58L168 58",
    from: "M136 58L166 58",
    step: 2,
  },
  {
    id: "h",
    d: "M162 98C178 98 200 50 202 22C203 5 189 3 189 22C189 50 189 80 189 98C189 80 199 58 210 58C221 58 221 75 221 86C221 94 225 98 231 96",
    from: "M189 98L189 5L189 98L189 78C189 65 196 57 206 57C216 57 222 64 222 76L222 98",
    step: 3,
  },
  {
    id: "two",
    d: "M251 27C251 12 262 3 276 3C291 3 301 13 301 27C301 50 270 70 250 98L306 98",
    from: "M252 25C252 12 262 3 277 3C292 3 302 12 302 26C302 38 295 47 286 57L250 98L306 98",
    step: 4,
  },
  {
    id: "d",
    d: "M361 65C356 59 350 57 344 57C331 57 323 66 323 78C323 90 331 98 341 98C353 98 361 88 361 74L361 3C361 30 361 60 361 84C361 94 365 98 371 98",
    from: "M361 78C361 66 353 57 342 57C331 57 323 66 323 78C323 90 331 98 342 98C353 98 361 90 361 78L361 5L361 98",
    step: 5,
  },
  {
    id: "r",
    d: "M371 98C381 98 388 78 389 58C389 72 389 86 389 98C389 76 395 58 411 59",
    from: "M389 98L389 58L389 98L389 80C389 66 396 58 411 58",
    step: 6,
  },
  {
    id: "a-2",
    d: "M464 65C459 59 453 57 447 57C434 57 426 66 426 78C426 90 434 98 444 98C456 98 464 88 464 74L464 58C464 68 464 76 464 84C464 94 468 98 474 98",
    from: "M462 78L446 78C433 78 426 81 426 88C426 94 432 98 440 98C453 98 462 91 462 82L462 74C462 63 457 57 446 57C437 57 431 61 429 67C431 61 437 57 446 57C457 57 462 63 462 74L462 98",
    step: 7,
  },
  {
    id: "w",
    d: "M474 98C484 98 490 78 491 58C491 80 493 98 505 98C517 98 521 80 521 60C521 80 523 98 535 98C550 98 555 76 550 58C553 67 562 68 570 63",
    from: "M484 58L500 98L518 58L536 98L552 58",
    step: 8,
  },
];

/** In seconds: how much later each letter starts to change, and how long one takes */
export const NAME_STEP = 0.09;
export const NAME_SECONDS = 0.85;

/**
 * The glitch of the name, for the group of its lines: first the print letters break up, just
 * before the first of them starts to change, and then the name in the middle of the change. `delay` counts from when the
 * first letter starts, and `amount` is in the units of NAME_LINES.
 */
export const NAME_GLITCH = { type: "glitch", amount: 18, delay: -0.35, duration: 1.7 };
