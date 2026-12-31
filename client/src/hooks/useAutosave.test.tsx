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

describe("when the course is changed somewhere else", () => {
  const CHANGED = "Course changed elsewhere";
  const changeElsewhere = (earned = 50) =>
    server.saveElsewhere(id, (course) => {
      const midterm = course.root.children[1];
      if (midterm.kind === "item") midterm.earned = earned;
    });
  const comeBack = () => {
    window.dispatchEvent(new Event("focus"));
  };
  const homework = () => screen.getByLabelText("Points earned on Homework");
  const midterm = () => screen.getByLabelText("Points earned on Midterm");
  const copyOf = (title: string) => server.courses.get(server.idOf(title))!;

  /** Opens the course, changes it elsewhere, and makes an edit here that then can't be saved. */
  async function conflict() {
    const user = await renderApp(`/courses/${id}`);
    await screen.findByText("Current grade");
    changeElsewhere();
    await user.type(homework(), "95");
    const dialog = await screen.findByRole("dialog", { name: CHANGED }, SAVE_WAIT);
    expect(earnedOn("Homework")).toBe(null);
    expect(screen.getByText("Not saved")).toBeInTheDocument();
    return { user, choose: (name: string) => user.click(within(dialog).getByRole("button", { name })) };
  }
  const dialogGone = () => waitFor(() => expect(screen.queryByRole("dialog", { name: CHANGED })).not.toBeInTheDocument());

  it("can use the latest version, and keeps saving after that", async () => {
    const { user, choose } = await conflict();
    await choose("Use the latest");
    await dialogGone();
    expect(homework()).toHaveValue("");
    expect(midterm()).toHaveValue("50");

    await user.type(homework(), "80");
    await waitFor(() => expect(earnedOn("Homework")).toBe(80), SAVE_WAIT);
    expect(earnedOn("Midterm")).toBe(50);
  });

  it("can replace it with the version here, and asks again if it has changed once more", async () => {
    const { choose } = await conflict();
    changeElsewhere(60);
    await choose("Replace with mine");
    await waitFor(() => expect(server.saves()).toHaveLength(2));
    expect(earnedOn("Midterm")).toBe(60);
    await choose("Replace with mine");

    await waitFor(() => expect(earnedOn("Homework")).toBe(95));
    expect(earnedOn("Midterm")).toBe(null);
    await dialogGone();
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });

  it("can keep both, by saving the version here as a copy", async () => {
    const { choose } = await conflict();
    await choose("Save mine as a copy");
    await dialogGone();
    expect(copyOf("CS 101 (2)").root.children[0]).toMatchObject({ earned: 95 });
    expect(earnedOn("Midterm")).toBe(50);
    // This page now shows the latest version
    expect(homework()).toHaveValue("");
    expect(midterm()).toHaveValue("50");
    expect(await screen.findByRole("link", { name: /^CS 101 \(2\)/ })).toBeInTheDocument();
  });

  it("makes only one copy, even if the first try fails partway", async () => {
    const { choose } = await conflict();
    server.failSavesWith = 500;
    await choose("Save mine as a copy");
    expect(await screen.findByText(/Couldn't save a copy/)).toBeInTheDocument();
    server.failSavesWith = null;
    await choose("Save mine as a copy");
    await dialogGone();
    expect([...server.courses.values()].map((c) => c.title)).toEqual(["CS 101", "Physics", "CS 101 (2)"]);
    expect(copyOf("CS 101 (2)").root.children[0]).toMatchObject({ earned: 95 });
  });

  it("isn't confused by its own save whose answer got lost", async () => {
    const user = await renderApp(`/courses/${id}`);
    await screen.findByText("Current grade");
    server.loseSaveAnswers = true;
    await user.type(homework(), "95");
    await screen.findByText(/Lost connection/, {}, SAVE_WAIT);
    expect(earnedOn("Homework")).toBe(95);

    server.loseSaveAnswers = false;
    await user.type(midterm(), "80");
    await waitFor(() => expect(earnedOn("Midterm")).toBe(80), SAVE_WAIT);
    expect(screen.queryByRole("dialog", { name: CHANGED })).not.toBeInTheDocument();
    expect(earnedOn("Homework")).toBe(95);
  });

  it("shows the latest version on coming back to the tab", async () => {
    await renderApp(`/courses/${id}`);
    await screen.findByText("Current grade");
    server.saveElsewhere(id, (course) => (course.title = "CS 102"));
    changeElsewhere();
    comeBack();
    await waitFor(() => expect(midterm()).toHaveValue("50"));
    expect(await courseTitleInput()).toHaveValue("CS 102");
    await pause(1200);
    expect(server.saves()).toEqual([]);
  });

  it("doesn't drop an unsaved edit on coming back to the tab", async () => {
    const user = await renderApp(`/courses/${id}`);
    await screen.findByText("Current grade");
    changeElsewhere();
    await user.type(homework(), "95");
    comeBack();
    expect(await screen.findByRole("dialog", { name: CHANGED }, SAVE_WAIT)).toBeInTheDocument();
    expect(homework()).toHaveValue("95");
  });

  it("keeps an edit as a copy when the page has been left", async () => {
    const user = await renderApp(`/courses/${id}`);
    await screen.findByText("Current grade");
    changeElsewhere();
    await user.type(homework(), "95");
    await user.click(screen.getByRole("link", { name: "Grade Calculator" }));
    expect(await screen.findByText(/your edits were saved as "CS 101 \(2\)"/)).toBeInTheDocument();
    expect(copyOf("CS 101 (2)").root.children[0]).toMatchObject({ earned: 95 });
    expect(earnedOn("Midterm")).toBe(50);
  });

  it("goes to the course list on coming back if the course was deleted", async () => {
    await renderApp(`/courses/${id}`);
    await screen.findByText("Current grade");
    server.courses.delete(id);
    comeBack();
    expect(await screen.findByRole("heading", { name: "Your courses" })).toBeInTheDocument();
    expect(screen.getByText("This course was deleted in another tab or on another device.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /CS 101/ })).not.toBeInTheDocument();
  });

  it("offers to save edits to a deleted course as a new one", async () => {
    const user = await renderApp(`/courses/${id}`);
    await screen.findByText("Current grade");
    server.courses.delete(id);
    await user.type(homework(), "95");
    const dialog = await screen.findByRole("dialog", { name: "Course deleted elsewhere" }, SAVE_WAIT);
    expect(within(dialog).queryByRole("button", { name: "Replace with mine" })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Save as a new course" }));

    await waitFor(() => expect(copyOf("CS 101").root.children[0]).toMatchObject({ earned: 95 }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Course deleted elsewhere" })).not.toBeInTheDocument());
    // The new course's page is open, and saves as usual
    await user.type(await screen.findByLabelText("Points earned on Midterm"), "70");
    await waitFor(() => expect(copyOf("CS 101").root.children[1]).toMatchObject({ earned: 70 }), SAVE_WAIT);
  });

  it("can discard edits to a deleted course", async () => {
    const user = await renderApp(`/courses/${id}`);
    await screen.findByText("Current grade");
    server.courses.delete(id);
    await user.type(homework(), "95");
    await user.click(await screen.findByRole("button", { name: "Discard my edits" }, SAVE_WAIT));
    expect(await screen.findByRole("heading", { name: "Your courses" })).toBeInTheDocument();
    expect([...server.courses.values()].map((c) => c.title)).toEqual(["Physics"]);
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
