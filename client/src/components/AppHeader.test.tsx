import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { templateCourse } from "../../../common/course";
import { LocalCourseStore } from "../lib/courseStore";
import { FakeServer } from "../test/fakeServer";
import { noServer, renderApp } from "../test/renderApp";

const store = new LocalCourseStore();

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", noServer());
});

/** Opens the course switcher and picks `file` with its "Import file" button. */
async function importFile(user: Awaited<ReturnType<typeof renderApp>>, file: File) {
  await user.click(screen.getByRole("button", { name: /courses/i, expanded: false }));
  const switcher = screen.getByRole("dialog", { name: "All courses" });
  expect(within(switcher).getByRole("button", { name: "Import file" })).toBeInTheDocument();
  // The button opens the hidden file input; picking a file is the same as uploading to it
  await user.upload(switcher.querySelector<HTMLInputElement>("input[type=file]")!, file);
}

const exportFile = (contents: unknown, name = "CS 101.txt") => new File([JSON.stringify(contents)], name, { type: "text/plain" });

describe("importing a course (offline)", () => {
  it("adds an exported course and opens it", async () => {
    const exported = templateCourse("CS 101");
    exported.root.children[0] = { kind: "item", id: 2, name: "Homework", weight: 50, isBonus: false, earned: 95, possible: 100 };
    const user = await renderApp("/courses");

    await importFile(user, exportFile(exported));

    expect(await screen.findByText('Imported "CS 101".')).toBeInTheDocument();
    expect(await screen.findByLabelText("Points earned on Homework")).toHaveValue("95");
    expect((await store.list())[0].root.children[0]).toMatchObject({ earned: 95 });
  });

  it("makes a separate course when the title is taken", async () => {
    const { id } = await store.create("CS 101");
    const user = await renderApp("/courses");

    await importFile(user, exportFile(templateCourse("CS 101")));

    expect(await screen.findByText('Imported "CS 101 (2)".')).toBeInTheDocument();
    const courses = await store.list();
    expect(courses.map((c) => c.title)).toEqual(["CS 101", "CS 101 (2)"]);
    expect(courses[0].id).toBe(id);
    expect(courses[1].id).not.toBe(id);
  });

  it("numbers repeated names from an older export", async () => {
    const child = { kind: "item", name: "Item 1", weight: 1, isBonus: false, earned: 80, possible: 100 };
    const exported = { version: 2, title: "Old", root: { ...templateCourse("Old").root, children: [child, child] } };
    const user = await renderApp("/courses");

    await importFile(user, exportFile(exported));

    expect(await screen.findByLabelText("Points earned on Item 1")).toHaveValue("80");
    expect(screen.getByLabelText("Points earned on Item 1 (2)")).toHaveValue("80");
  });

  it("says so when the file isn't a course", async () => {
    const user = await renderApp("/courses");

    await importFile(user, new File(["not json at all"], "notes.txt", { type: "text/plain" }));

    expect(await screen.findByText("That file isn't a course export.")).toBeInTheDocument();
    expect(await store.list()).toEqual([]);
  });
});

describe("the course switcher", () => {
  it("finds a course by part of its title and opens it", async () => {
    await store.create("CS 101");
    await store.create("Biology");
    const user = await renderApp("/courses");

    await user.click(screen.getByRole("button", { name: /courses/i, expanded: false }));
    const switcher = screen.getByRole("dialog", { name: "All courses" });
    await user.type(within(switcher).getByLabelText("Find a course"), "bio");
    expect(within(switcher).getAllByRole("link")).toHaveLength(1);

    await user.click(within(switcher).getByRole("link", { name: /Biology/ }));
    expect(await screen.findByLabelText("Points earned on Homework")).toBeInTheDocument();
    expect(switcher).not.toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Courses" })).getByRole("link", { current: "page" })).toHaveTextContent("Biology");
  });

  it("closes with Escape", async () => {
    const user = await renderApp("/courses");
    await user.click(screen.getByRole("button", { name: /courses/i, expanded: false }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "All courses" })).not.toBeInTheDocument();
  });
});

describe("the account menu", () => {
  it("saves the last edit before logging out", async () => {
    const server = new FakeServer("CS 101");
    vi.stubGlobal("fetch", server.fetch);
    const user = await renderApp("/courses/id-1");

    await user.type(await screen.findByLabelText("Points earned on Homework"), "95");
    await user.click(screen.getByRole("button", { name: "Account" }));
    await user.click(screen.getByRole("button", { name: "Log out" }));

    expect(await within(screen.getByRole("banner")).findByRole("link", { name: "Log in" })).toBeInTheDocument();
    // The fake server refuses saves once logged out, so this only holds if the save came first
    expect(server.courses.get("id-1")!.root.children[0]).toMatchObject({ earned: 95 });
    expect(server.loggedIn).toBe(false);
  });

  it("keeps the last edit as a copy if the course was changed elsewhere", async () => {
    const server = new FakeServer("CS 101");
    vi.stubGlobal("fetch", server.fetch);
    const user = await renderApp("/courses/id-1");

    await user.type(await screen.findByLabelText("Points earned on Homework"), "95");
    server.saveElsewhere("id-1", (course) => (course.target = 70));
    await user.click(screen.getByRole("button", { name: "Account" }));
    await user.click(screen.getByRole("button", { name: "Log out" }));

    expect(await within(screen.getByRole("banner")).findByRole("link", { name: "Log in" })).toBeInTheDocument();
    expect(screen.getByText(/your edits were saved as "CS 101 \(2\)"/)).toBeInTheDocument();
    expect(server.courses.get("id-1")).toMatchObject({ target: 70, root: { children: [{ earned: null }, {}, {}] } });
    // It was all saved before the session ended
    expect(server.courses.get(server.idOf("CS 101 (2)"))!.root.children[0]).toMatchObject({ earned: 95 });
  });
});
