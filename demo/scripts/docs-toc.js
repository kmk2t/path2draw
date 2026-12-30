// The list of the documents beside the page (on a wide screen) and in the menu of the bar: both open
// with the open page in sight, and the menu closes when a link to a place on this page is pressed.
const menu = document.querySelector("#site-menu");
const toc = document.querySelector("#docs-toc");

function showCurrent(list) {
  const current = list.querySelector('[aria-current="page"]');
  if (!current) return;
  list.scrollTop += current.getBoundingClientRect().top - list.getBoundingClientRect().top - 60;
}

menu.addEventListener("click", (event) => {
  if (event.target.closest("a") && menu.matches(":popover-open")) menu.hidePopover();
});
menu.addEventListener("toggle", (event) => {
  if (event.newState === "open") showCurrent(menu);
});
showCurrent(toc);
