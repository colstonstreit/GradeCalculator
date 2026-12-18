/**
 * Runs before each component test (*.test.tsx, in jsdom; see vite.config.ts). jsdom lacks a few browser
 * features the app uses, so the stubs below stand in for them.
 */
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(cleanup);

// <dialog>: showModal and close just toggle the `open` attribute
HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
  this.open = true;
};
HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
  this.open = false;
};

// Layout never changes size in jsdom, so nothing is ever observed
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// No canvas drawing (the What-if chart skips drawing without a context); avoids jsdom's "not implemented" warning
HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
