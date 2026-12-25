import { expect, test } from "vitest";
import type { Layout } from "../model/workspace";
import { renderPaneLayout } from "./pane-layout";

function setup() {
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  const els = new Map<string, HTMLElement>();
  for (const id of ["a", "b"]) {
    const el = document.createElement("div");
    el.className = "pane";
    const input = document.createElement("textarea"); // stands in for xterm's input
    el.appendChild(input);
    els.set(id, el);
  }
  return { host, els };
}

const twoPanes: Layout = { split: "row", children: [{ pane: "a" }, { pane: "b" }] };

test("re-rendering an unchanged layout keeps the typing focus (e.g. after cd)", () => {
  const { host, els } = setup();
  renderPaneLayout(host, twoPanes, els, 1200);
  const input = els.get("b")!.querySelector("textarea")!;
  input.focus();
  renderPaneLayout(host, twoPanes, els, 1200);
  expect(document.activeElement).toBe(input);
});

test("a changed layout is rebuilt and still keeps the focus", () => {
  const { host, els } = setup();
  renderPaneLayout(host, twoPanes, els, 1200);
  const input = els.get("a")!.querySelector("textarea")!;
  input.focus();
  renderPaneLayout(host, { ...twoPanes, ratio: 0.3 }, els, 1200);
  expect(els.get("a")!.style.flex).toMatch(/^0\.3 1 0/);
  expect(document.activeElement).toBe(input);
});
