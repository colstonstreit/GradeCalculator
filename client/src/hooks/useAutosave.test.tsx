import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeServer } from "../test/fakeServer";
import { renderApp } from "../test/renderApp";

// Autosave waits 900 ms after the last change, so these run in real time with room to spare
const SAVE_WAIT = { timeout: 3000 };

let server: FakeServer;
/** The id of "CS 101". */
let id: string;

beforeEach(() => {
  server = new FakeServer("CS 101", "Physics");
  id = server.idOf("CS 101");
  vi.stubGlobal("fetch", server.fetch);
});

/** The points saved for an item of "CS 101". */
const earnedOn = (item: string) => {
  const node = server.courses.get(id)?.root.children.find((c) => c.name === item);
  return node?.kind === "item" ? node.earned : undefined;
};

/** The title field on the course page (the "New course" dialog has a field with the same label). */
async function courseTitleInput() {
  await screen.findByText("Current grade");
  return within(screen.getByRole("main")).getByLabelText("Course name");
}

describe("autosave (logged in)", () => {
  it("waits for typing to stop, then sends one save with the final value", async () => {
    const user = await renderApp(`/courses/${id}`);
    await user.type(await screen.findByLabelText("Points earned on Homework"), "95");

    await waitFor(() => expect(earnedOn("Homework")).toBe(95), SAVE_WAIT);
    expect(server.saves()).toHaveLength(1);
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });

  it("saves an edit made while a slow save is in progress, once that one finishes", async () => {
    let finishSave!: () => void;
    server.holdSaves = new Promise((resolve) => (finishSave = resolve));
    const user = await renderApp(`/courses/${id}`);

    await user.type(await screen.findByLabelText("Points earned on Homework"), "90");
    await waitFor(() => expect(server.saves()).toHaveLength(1), SAVE_WAIT);
    // The first save is still waiting on the server when this edit comes in
    await user.type(screen.getByLabelText("Points earned on Midterm"), "80");
    server.holdSaves = null;
    finishSave();

    await waitFor(() => expect(earnedOn("Midterm")).toBe(80), SAVE_WAIT);
    expect(earnedOn("Homework")).toBe(90);
    expect(server.saves()).toHaveLength(2);
  });

  it("renames the course in place, keeping what's typed meanwhile", async () => {
    let finishSave!: () => void;
    server.holdSaves = new Promise((resolve) => (finishSave = resolve));
    const user = await renderApp(`/courses/${id}`);
    const title = await courseTitleInput();
    await user.clear(title);
    await user.type(title, "CS 102{Enter}");
    await waitFor(() => expect(server.saves()).toHaveLength(1), SAVE_WAIT);

    // The page stays as it is while the rename is saved, and after
    const homework = screen.getByLabelText("Points earned on Homework");
    await user.type(homework, "7");
    server.holdSaves = null;
    finishSave();
    // The header's tab follows the rename
    expect(await screen.findByRole("link", { name: /^CS 102/ })).toBeInTheDocument();
    await user.type(homework, "0");
    expect(homework).toBeInTheDocument();
    expect(homework).toHaveValue("70");

    await waitFor(() => expect(earnedOn("Homework")).toBe(70), SAVE_WAIT);
    expect(server.courses.get(id)?.title).toBe("CS 102");
    expect(new Set(server.saves().map((s) => s.path))).toEqual(new Set([`/api/courses/${id}`]));
    expect(server.calls.filter((c) => c.method === "GET" && c.path === `/api/courses/${id}`)).toHaveLength(1);
  });

  it("won't rename onto another course's title", async () => {
    const user = await renderApp(`/courses/${id}`);
    const title = await courseTitleInput();
    await user.clear(title);
    await user.type(title, "Physics{Enter}");

    expect(await screen.findByText("You already have a course with this name.")).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 1200));
    expect(server.saves()).toEqual([]);
  });

  it("shows a failed save, and saves again on the next edit", async () => {
    server.failSavesWith = 500;
    const user = await renderApp(`/courses/${id}`);
    await user.type(await screen.findByLabelText("Points earned on Homework"), "60");
    expect(await screen.findByText("Not saved", {}, SAVE_WAIT)).toBeInTheDocument();
    expect(earnedOn("Homework")).toBe(null);

    server.failSavesWith = null;
    await user.type(screen.getByLabelText("Points earned on Midterm"), "50");
    await waitFor(() => expect(earnedOn("Midterm")).toBe(50), SAVE_WAIT);
    // The edit that failed goes along with it
    expect(earnedOn("Homework")).toBe(60);
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });
});
