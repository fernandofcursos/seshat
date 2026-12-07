import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Router } from "wouter";
import { memoryLocation } from "wouter/memory-location";
import { Marca } from "./marca";

describe("Marca", () => {
  it("é um link com nome acessível e o href dado", () => {
    const { hook } = memoryLocation({ path: "/" });
    render(<Router hook={hook}><Marca href="/portal-professor" /></Router>);
    const link = screen.getByRole("link", { name: "Seshat — início" });
    expect(link).toHaveAttribute("href", "/portal-professor");
    expect(link.querySelector("img")).toHaveAttribute("aria-hidden", "true");
  });
});

describe("Marca sem href", () => {
  it("renderiza um elemento sem link, mantendo o nome visível", () => {
    const { container } = render(<Marca />);
    expect(container.querySelector("a")).toBeNull();
    expect(screen.queryByLabelText("Seshat — início")).toBeNull();
    expect(screen.getByText("Seshat")).toBeInTheDocument();
  });
});
