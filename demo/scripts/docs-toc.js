const toc = document.querySelector("#docs-toc");
const wide = matchMedia("(min-width: 860px)");

function showCurrent() {
  const current = toc.querySelector('[aria-current="page"]');
  if (!current) return;
  toc.scrollTop += current.getBoundingClientRect().top - toc.getBoundingClientRect().top - 40;
}

function close() {
  if (toc.matches(":popover-open")) toc.hidePopover();
}

toc.addEventListener("click", (event) => {
  if (event.target.closest("a")) close();
});
toc.addEventListener("toggle", (event) => {
  if (event.newState === "open") showCurrent();
});
wide.addEventListener("change", close);
if (wide.matches) showCurrent();
