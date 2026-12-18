import { type Drawing, draw, eraserTool, moveTool, penTool, shapeAt } from "path2draw";
import { createRoom, type Room, type RoomMessage } from "path2draw/room";

const status = document.querySelector<HTMLElement>("#status")!;
const live = document.querySelector<HTMLInputElement>("#live")!;
const robotSwitch = document.querySelector<HTMLInputElement>("#robot")!;
const robotNote = document.querySelector<HTMLElement>("#bo-robot-note")!;
let stopRobot: (() => void) | undefined;

type ToolName = "pen" | "eraser" | "move";

interface Copy {
  readonly name: string;
  readonly color: string;
  readonly drawing: Drawing;
  readonly canvas: HTMLCanvasElement;
  pick(tool: ToolName): void;
  lock(locked: boolean): void;
  room?: Room;
}

function copy(name: string, color: string): Copy {
  const id = name.toLowerCase();
  const $ = <E extends HTMLElement>(part: string) => document.querySelector<E>(`#${id}-${part}`)!;
  const tools = { pen: penTool(), eraser: eraserTool(), move: moveTool() };
  const canvas = $<HTMLCanvasElement>("board");
  const drawing = draw(canvas, {
    width: 800,
    height: 600,
    background: "#fff",
    color,
    lineWidth: 4,
    tool: tools.pen,
  });
  $("name").style.setProperty("--pen", color);

  const pick = (tool: ToolName) => {
    drawing.tool = tools[tool];
    for (const other of Object.keys(tools)) {
      $(other).setAttribute("aria-pressed", String(other === tool));
    }
  };
  for (const tool of Object.keys(tools) as ToolName[]) {
    $(tool).addEventListener("click", () => pick(tool));
  }
  const buttons = ["pen", "eraser", "move", "undo", "redo"].map((part) =>
    $<HTMLButtonElement>(part),
  );
  let locked = false;
  const sync = () => {
    $<HTMLButtonElement>("undo").disabled = locked || !drawing.canUndo;
    $<HTMLButtonElement>("redo").disabled = locked || !drawing.canRedo;
  };
  sync();
  // onChange is called for your own changes only: what the room writes is not one of them. It is
  // also called while a tool is pressed, once a frame, with the line as it grows.
  drawing.onChange(sync);
  $("undo").addEventListener("click", () => {
    drawing.undo();
    sync();
  });
  $("redo").addEventListener("click", () => {
    drawing.redo();
    sync();
  });
  const lock = (to: boolean) => {
    locked = to;
    for (const button of buttons) button.disabled = to;
    document.querySelector(`#${id}`)?.toggleAttribute("data-robot", to);
    sync();
  };
  return { name, color, drawing, canvas, pick, lock };
}

const ann = copy("Ann", "#1971c2");
const bo = copy("Bo", "#e8590c");

// A message is plain JSON. Here it goes straight to the other copy, through JSON as a WebSocket
// would carry it; a server would pass it on to everyone else in the room.
const carry =
  (to: Copy) =>
  (message: RoomMessage): void => {
    const byRobot = message.type === "edit" && message.member?.id === "bo" && stopRobot;
    if (message.type === "edit" && !byRobot) {
      const count = Object.keys(message.shapes).length;
      status.textContent = `${message.member?.name} sent ${count === 1 ? "1 shape" : `${count} shapes`}.`;
    }
    to.room?.receive(JSON.parse(JSON.stringify(message)) as RoomMessage);
  };

// syncThrottle is set when a room is made: to change it, leave the rooms and make new ones. The
// drawings keep their shapes, undo, tools and the press going on.
function openRooms(): void {
  for (const one of [ann, bo]) one.room?.destroy();
  for (const [one, other] of [
    [ann, bo],
    [bo, ann],
  ] as const) {
    one.room = createRoom(one.drawing, {
      id: one.name.toLowerCase(),
      name: one.name,
      color: one.color,
      ...(live.checked && { syncThrottle: 50 }),
      send: carry(other),
    });
  }
  // Tell the others you are here once the connection is open (here, at once).
  ann.room?.join();
  bo.room?.join();
}
openRooms();
live.addEventListener("change", openRooms);

// The robot makes real presses: it sends pointer events to Bo's canvas as a mouse would, so Bo's
// drawing and room handle them as yours. Returns the function that stops it.
function robot(bo: Copy): () => void {
  const { drawing, canvas } = bo;
  const box = { left: 80, top: 80, right: 720, bottom: 520 };
  const SPEED = 0.3;
  const lines: { id: string; at: { x: number; y: number } }[] = [];
  let lastChange: string[] = [];
  const stopListening = drawing.onChange((change) => {
    lastChange = Object.keys(change.shapes).filter((id) => change.shapes[id]);
  });

  const send = (type: string, x: number, y: number) => {
    const rect = canvas.getBoundingClientRect();
    canvas.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 7,
        isPrimary: true,
        pointerType: "mouse",
        button: 0,
        buttons: type === "pointerdown" || type === "pointermove" ? 1 : 0,
        clientX: rect.left + (x * rect.width) / drawing.width,
        clientY: rect.top + (y * rect.height) / drawing.height,
      }),
    );
  };

  type Step = (time: number) => boolean;
  let actions = 0;
  let step: Step = () => false;
  let pressing: { x: number; y: number } | null = null;

  function rest(from: number): Step {
    const ms = 400 + Math.random() * 600;
    return (time) => time - from < ms;
  }
  function line(from: number): Step {
    bo.pick("pen");
    const at = {
      x: box.left + Math.random() * (box.right - box.left),
      y: box.top + Math.random() * (box.bottom - box.top),
    };
    let heading = Math.random() * 2 * Math.PI;
    const ms = 1000 + Math.random() * 1000;
    const turn = (Math.random() - 0.5) * 0.004;
    const points = [{ ...at }];
    let last = from;
    send("pointerdown", at.x, at.y);
    pressing = at;
    return (time) => {
      // No frames come while the tab is hidden: go on from where it was, not with a long jump
      const dt = Math.min(time - last, 50);
      last = time;
      const off = at.x < box.left || at.x > box.right || at.y < box.top || at.y > box.bottom;
      if (off) {
        const back = Math.atan2(300 - at.y, 400 - at.x) - heading;
        const by = Math.atan2(Math.sin(back), Math.cos(back));
        heading += Math.max(-0.008 * dt, Math.min(0.008 * dt, by));
      } else {
        heading += turn * dt;
      }
      at.x += Math.cos(heading) * SPEED * dt;
      at.y += Math.sin(heading) * SPEED * dt;
      points.push({ ...at });
      if (time - from < ms) {
        send("pointermove", at.x, at.y);
        return true;
      }
      send("pointerup", at.x, at.y);
      pressing = null;
      const [id] = lastChange;
      const middle = points[Math.floor(points.length / 2)];
      if (id && middle) lines.push({ id, at: middle });
      const oldest = lines.length > 6 ? lines.shift() : undefined;
      if (oldest) drawing.remove([oldest.id]);
      return false;
    };
  }
  function move(from: number): Step {
    const shown = lines.filter((one) => drawing.getByIds([one.id]).length > 0);
    const one = shown[Math.floor(Math.random() * shown.length)];
    if (!one) return line(from);
    bo.pick("move");
    const start = { ...one.at };
    const to = {
      x: Math.min(box.right, Math.max(box.left, start.x + (Math.random() - 0.5) * 300)),
      y: Math.min(box.bottom, Math.max(box.top, start.y + (Math.random() - 0.5) * 200)),
    };
    const ms = 800 + Math.random() * 400;
    // Grab the line only: not a shape of Ann's drawn over it, nor the line while Ann holds it
    if (shapeAt(drawing.shapes, start.x, start.y)?.id !== one.id) return () => false;
    send("pointerdown", start.x, start.y);
    pressing = start;
    if (drawing.selection.ids.join() !== one.id) {
      send("pointercancel", start.x, start.y);
      pressing = null;
      drawing.select([]);
      bo.pick("pen");
      return () => false;
    }
    return (time) => {
      const t = Math.min(1, (time - from) / ms);
      const x = start.x + (to.x - start.x) * t;
      const y = start.y + (to.y - start.y) * t;
      pressing = { x, y };
      if (t < 1) {
        send("pointermove", x, y);
        return true;
      }
      send("pointerup", x, y);
      pressing = null;
      if (drawing.getByIds([one.id]).length > 0) one.at = { x, y };
      drawing.select([]);
      bo.pick("pen");
      return false;
    };
  }

  let frame = requestAnimationFrame(function tick(time) {
    if (!step(time)) {
      const next = actions % 2 === 0 ? (actions % 6 === 4 ? move : line) : rest;
      actions++;
      step = next(time);
    }
    frame = requestAnimationFrame(tick);
  });

  return () => {
    cancelAnimationFrame(frame);
    stopListening();
    if (pressing) {
      send("pointercancel", pressing.x, pressing.y);
      drawing.select([]);
    }
    bo.pick("pen");
  };
}

function setRobot(): void {
  stopRobot?.();
  stopRobot = robotSwitch.checked ? robot(bo) : undefined;
  bo.lock(robotSwitch.checked);
  robotNote.hidden = !robotSwitch.checked;
  if (robotSwitch.checked) bo.canvas.setAttribute("aria-describedby", robotNote.id);
  else bo.canvas.removeAttribute("aria-describedby");
}
if (matchMedia("(prefers-reduced-motion: reduce)").matches) robotSwitch.checked = false;
setRobot();
robotSwitch.addEventListener("change", setRobot);

export { ann, bo };
