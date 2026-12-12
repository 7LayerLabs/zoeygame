// The tool is separate from the doll texture, so it never appears in a photo.
export function applicator(zone, tool, color) {
  const tip =
    tool === "eraser"
      ? '<rect x="-12" y="-7" width="24" height="32" rx="9" fill="#ffb1bd"/><path d="M-12 11h24v14h-24" fill="url(#ferrule)"/>'
      : zone === "lips"
        ? '<path d="M-8 24V3Q-8-9 8 6V24" fill="currentColor"/><ellipse cy="3" rx="8" ry="4" transform="rotate(24)" fill="#fff6"/><rect x="-10" y="17" width="20" height="16" rx="2" fill="url(#ferrule)"/>'
        : '<path d="M-8 25C-12 14 -21 -3 -8 -7Q0 -11 8 -7C21 -3 12 14 8 25Z" fill="url(#bristles)"/><path d="M-6 22L-11 1M-3 20L-5 -3M3 22L5 -2M6 21L11 0" stroke="#fff5" fill="none"/>';
  return `<svg aria-hidden="true" viewBox="0 0 94 94" style="color:${color.startsWith("#") ? color : "#cb63ff"}">
    <defs>
      <linearGradient id="ferrule"><stop stop-color="#9d5b48"/><stop offset=".28" stop-color="#ffe9ba"/><stop offset=".54" stop-color="#f5b267"/><stop offset=".8" stop-color="#ffe5aa"/><stop offset="1" stop-color="#ae614d"/></linearGradient>
      <linearGradient id="bristles" x1="0" x2="0" y1="0" y2="1"><stop stop-color="currentColor"/><stop offset=".26" stop-color="currentColor"/><stop offset=".8" stop-color="#814449"/><stop offset="1" stop-color="#4e2b36"/></linearGradient>
      <linearGradient id="handle"><stop stop-color="#bd4679"/><stop offset=".45" stop-color="#ffafd3"/><stop offset="1" stop-color="#cd417e"/></linearGradient>
    </defs>
    <g transform="translate(12 12) rotate(-43)">
      <path d="M-6 36H6L4 94Q0 106 -4 94Z" fill="url(#handle)"/>
      ${tip}<path d="M-9 21H9L7 42H-7Z" fill="url(#ferrule)"/>
    </g></svg>`;
}

export function moveApplicator(node, event, point) {
  const bounds = node.parentNode.getBoundingClientRect();
  node.style.left = event.clientX - bounds.left + "px";
  node.style.top = event.clientY - bounds.top + "px";
  node.classList.toggle("left", point.x < 417);
  node.classList.add("active");
}

export function choiceRow(parent, options, current, select, label) {
  const row = document.createElement("div");
  row.className = "brushRow";
  row.setAttribute("role", "group");
  row.setAttribute("aria-label", label);
  for (const [id, text] of options) {
    const b = document.createElement("button");
    b.textContent = text;
    b.className = "miniPill" + (current === id ? " on" : "");
    b.setAttribute("aria-pressed", current === id);
    b.onclick = () => select(id);
    row.append(b);
  }
  parent.append(row);
  return row;
}
