export function createInput() {
  const input = {
    keys: new Set(),
    pressed: new Set(),
  };

  addEventListener("keydown", (e) => {
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
    if (!input.keys.has(e.code)) input.pressed.add(e.code);
    input.keys.add(e.code);
  });

  addEventListener("keyup", (e) => {
    input.keys.delete(e.code);
  });

  function consumePressed(code) {
    const ok = input.pressed.has(code);
    if (ok) input.pressed.delete(code);
    return ok;
  }

  return { input, consumePressed };
}
