"use strict";
if (new URLSearchParams(window.location.search).get("embed") === "1") {
  document.documentElement.classList.add("workbench-embedded");
}
