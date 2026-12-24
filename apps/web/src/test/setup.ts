import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { clearPrintMode } from "../lib/print";

afterEach(() => {
  clearPrintMode();
  cleanup();
});
