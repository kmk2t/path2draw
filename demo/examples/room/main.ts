import { type Drawing, draw, moveTool, penTool } from "path2draw";
import { createRoom, type Room, type RoomMessage } from "path2draw/room";

const status = document.querySelector<HTMLElement>("#status")!;

function copy(
  name: string,
  send: (message: RoomMessage) => void,
): { drawing: Drawing; room: Room } {
  const id = name.toLowerCase();
  const $ = <E extends HTMLElement>(part: string) => document.querySelector<E>(`#${id}-${part}`)!;
  const drawing = draw($<HTMLCanvasElement>("board"), {
    width: 800,
    height: 600,
    background: "#fff",
    tool: penTool({ lineWidth: 4 }),
  });
  const room = createRoom(drawing, { id, name, send });

  const tools = { pen: penTool({ lineWidth: 4 }), move: moveTool() };
  for (const [tool, made] of Object.entries(tools)) {
    $(tool).addEventListener("click", () => {
      drawing.tool = made;
      for (const other of Object.keys(tools)) {
        $(other).setAttribute("aria-pressed", String(other === tool));
      }
    });
  }
  $("undo").addEventListener("click", () => drawing.undo());
  $("redo").addEventListener("click", () => drawing.redo());
  // onChange is called for your own changes only: what the room writes is not one of them.
  const sync = () => {
    $<HTMLButtonElement>("undo").disabled = !drawing.canUndo;
    $<HTMLButtonElement>("redo").disabled = !drawing.canRedo;
  };
  sync();
  drawing.onChange(sync);
  return { drawing, room };
}

// A message is plain JSON. Here it goes straight to the other copy, through JSON as a WebSocket
// would carry it; a server would pass it on to everyone else in the room.
const carry =
  (to: () => Room) =>
  (message: RoomMessage): void => {
    if (message.type === "edit") {
      const count = Object.keys(message.shapes).length;
      status.textContent = `${message.member?.name} sent ${count === 1 ? "1 shape" : `${count} shapes`}.`;
    }
    to().receive(JSON.parse(JSON.stringify(message)) as RoomMessage);
  };

const ann = copy(
  "Ann",
  carry(() => bo.room),
);
const bo = copy(
  "Bo",
  carry(() => ann.room),
);

// Tell the others you are here once the connection is open (here, at once).
ann.room.join();
bo.room.join();
