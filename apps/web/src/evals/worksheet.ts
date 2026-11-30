// A graded worksheet, drawn on a canvas, for the homework evals: printed problems, a child's
// answers in pencil-blue "handwriting", and the teacher's red X or tick beside each. The model
// has to read it from the picture, just like a parent's photo.
export interface WorksheetItem {
  problem: string; // "3/4 + 2/3 ="
  wrote: string; // the child's answer
  mark: "x" | "tick";
}

export function drawWorksheet(title: string, items: WorksheetItem[]): string {
  const W = 1100, H = 220 + items.length * 120;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fdfcf7";
  g.fillRect(0, 0, W, H);
  g.strokeStyle = "#c9d7ef";
  g.lineWidth = 1.5;
  for (let y = 150; y < H; y += 60) {
    g.beginPath();
    g.moveTo(40, y);
    g.lineTo(W - 40, y);
    g.stroke();
  }
  g.fillStyle = "#222";
  g.font = "bold 40px Georgia, serif";
  g.fillText(title, 60, 80);
  g.font = "24px Georgia, serif";
  g.fillText("Name: ____________     Show your work.", 60, 120);
  items.forEach((it, i) => {
    const y = 200 + i * 120;
    g.fillStyle = "#222";
    g.font = "34px Georgia, serif";
    g.fillText(`${i + 1})  ${it.problem}`, 70, y);
    g.fillStyle = "#2c4f9e";
    g.font = "italic 38px 'Comic Sans MS', 'Segoe Print', cursive";
    g.fillText(it.wrote, 640, y);
    g.strokeStyle = "#d12b2b";
    g.lineWidth = 6;
    g.beginPath();
    if (it.mark === "x") {
      g.moveTo(900, y - 40);
      g.lineTo(950, y + 10);
      g.moveTo(950, y - 40);
      g.lineTo(900, y + 10);
    } else {
      g.moveTo(895, y - 15);
      g.lineTo(915, y + 8);
      g.lineTo(960, y - 45);
    }
    g.stroke();
  });
  const wrong = items.filter((it) => it.mark === "x").length;
  g.fillStyle = "#d12b2b";
  g.font = "bold 44px 'Comic Sans MS', cursive";
  g.fillText(`${items.length - wrong}/${items.length}`, W - 200, 90);
  return c.toDataURL("image/jpeg", 0.9);
}
