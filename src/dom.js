export function getDomRefs() {
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");

  const hud = {
    pieces: document.getElementById("pieces"),
    stamina: document.getElementById("stamina"),
    floor: document.getElementById("floor"),
    room: document.getElementById("room"),
    shape: document.getElementById("shape"),
    bias: document.getElementById("bias"),
    atk: document.getElementById("atk"),
    def: document.getElementById("def"),
    spd: document.getElementById("spd"),
    stance: document.getElementById("stance"),
    combo: document.getElementById("combo"),
  };

  const choiceUI = {
    overlay: document.getElementById("choiceOverlay"),
    choices: [...document.querySelectorAll(".choice")],
  };

  return { canvas, ctx, hud, choiceUI };
}
