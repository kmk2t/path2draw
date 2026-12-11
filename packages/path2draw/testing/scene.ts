export function sampleScene() {
  return {
    schema: 1 as const,
    width: 200,
    height: 100,
    background: "#ffffff",
    shapes: {
      a: {
        type: "path" as const,
        id: "a",
        z: "G",
        d: "M 0 0 L 10 10 Z",
        transform: [1, 0, 0, 1, 5, 5] as const,
        style: {
          fillStyle: "#f00",
          fillRule: "evenodd" as const,
          lineDash: [2, 3],
          globalAlpha: 0.5,
        },
      },
      b: {
        type: "stroke" as const,
        id: "b",
        z: "V",
        points: [0, 0, 1, 1, 2, 1],
        pressures: [0.5, 0.6, 0.7],
        style: {
          strokeStyle: "#00f",
          lineWidth: 4,
          lineCap: "round" as const,
          lineJoin: "round" as const,
        },
      },
    },
  };
}
