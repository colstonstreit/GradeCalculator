import { act, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FakeServer, PASSWORD } from "../test/fakeServer";
import { renderApp } from "../test/renderApp";

// Autosave waits 900 ms after the last change, so these run in real time with room to spare
const SAVE_WAIT = { timeout: 3000 };

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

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

  it("doesn't keep retrying a title that's taken", async () => {
    const user = await renderApp(`/courses/${id}`);
    const title = await courseTitleInput();
    // Taken since the page loaded, e.g. in another tab, so only the server knows
    server.courses.get(server.idOf("Physics"))!.title = "Chemistry";
    await user.clear(title);
    await user.type(title, "Chemistry{Enter}");

    expect(await screen.findByText("You already have a course with this name.", {}, SAVE_WAIT)).toBeInTheDocument();
    await pause(2500);
    expect(server.saves()).toHaveLength(1);
  }, 10_000);
});

describe("when the session expires", () => {
  async function logInAgain(user: Awaited<ReturnType<typeof renderApp>>, password: string) {
    const dialog = await screen.findByRole("dialog", { name: "Please log in again" }, SAVE_WAIT);
    await user.clear(within(dialog).getByLabelText("Username"));
    await user.type(within(dialog).getByLabelText("Username"), "alice");
    await user.clear(within(dialog).getByLabelText("Password"));
    await user.type(within(dialog).getByLabelText("Password"), password);
    await user.click(within(dialog).getByRole("button", { name: "Log in" }));
  }
  const dialogGone = () => expect(screen.queryByRole("dialog", { name: "Please log in again" })).not.toBeInTheDocument();

  it("asks to log in again at the next save, then saves the edit", async () => {
    const user = await renderApp(`/courses/${id}`);
    await screen.findByText("Current grade");
    server.loggedIn = false;
    await user.type(screen.getByLabelText("Points earned on Homework"), "95");

    await logInAgain(user, "wrong");
    expect(await screen.findByText("Invalid username or password.")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Please log in again" })).toBeInTheDocument();
    await pause(1500);
    expect(server.saves()).toHaveLength(1);

    await logInAgain(user, PASSWORD);
    await waitFor(() => expect(earnedOn("Homework")).toBe(95));
    await waitFor(dialogGone);
    expect(server.saves()).toHaveLength(2);
    expect(screen.getByLabelText("Points earned on Homework")).toHaveValue("95");
  }, 10_000);

  it("opens a course after logging in again, if that's when it was noticed", async () => {
    const user = await renderApp("/courses");
    const card = await within(await screen.findByRole("main")).findByRole("link", { name: /CS 101/ });
    server.loggedIn = false;
    await user.click(card);
    await logInAgain(user, PASSWORD);
    expect(await screen.findByText("Current grade")).toBeInTheDocument();
    dialogGone();
    expect(screen.queryByText("You are not logged in.")).not.toBeInTheDocument();
  });
});

describe("when the server can't be reached", () => {
  const LOST = "Lost connection to the server. Changes will save once it's back.";
  const BACK = "Back online. Changes are saving again.";

  it("says so once, waits longer between tries, and saves when it's back", async () => {
    const user = await renderApp(`/courses/${id}`);
    await screen.findByText("Current grade");
    server.unreachable = true;
    await user.type(screen.getByLabelText("Points earned on Homework"), "95");
    expect(await screen.findByText(LOST, {}, SAVE_WAIT)).toBeInTheDocument();
    await pause(1500);
    expect(server.saves()).toHaveLength(1);

    server.unreachable = false;
    expect(await screen.findByText(BACK, {}, SAVE_WAIT)).toBeInTheDocument();
    expect(earnedOn("Homework")).toBe(95);
    expect(server.saves()).toHaveLength(2);
  }, 10_000);

  it("tries again at once when the browser says it's back online", async () => {
    const user = await renderApp(`/courses/${id}`);
    await screen.findByText("Current grade");
    server.unreachable = true;
    await user.type(screen.getByLabelText("Points earned on Homework"), "95");
    await screen.findByText(LOST, {}, SAVE_WAIT);
    server.unreachable = false;
    window.dispatchEvent(new Event("online"));
    await waitFor(() => expect(earnedOn("Homework")).toBe(95), { timeout: 500 });
  });

  it("keeps an edit when the page is left, and has it when the course is opened again", async () => {
    const user = await renderApp(`/courses/${id}`);
    await screen.findByText("Current grade");
    server.unreachable = true;
    await user.type(screen.getByLabelText("Points earned on Homework"), "95");
    await user.click(screen.getByRole("link", { name: "Grade Calculator" }));
    await screen.findByText(LOST);

    server.unreachable = false;
    await user.click(await within(await screen.findByRole("main")).findByRole("link", { name: /CS 101/ }));
    expect(await screen.findByLabelText("Points earned on Homework")).toHaveValue("95");
    expect(earnedOn("Homework")).toBe(95);
  });
});

describe("an idle page", () => {
  it("sends no requests", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await renderApp(`/courses/${id}`);
      await screen.findByText("Current grade");
      const before = server.calls.length;
      await act(() => vi.advanceTimersByTimeAsync(5 * 60 * 1000));
      expect(server.calls).toHaveLength(before);
    } finally {
      vi.useRealTimers();
    }
  });
});
