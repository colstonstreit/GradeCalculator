import { screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LocalCourseStore } from "../../lib/courseStore";
import { noServer, renderApp } from "../../test/renderApp";

const store = new LocalCourseStore();

beforeEach(async () => {
  localStorage.clear();
  vi.stubGlobal("fetch", noServer());
  // The template: Homework 50%, Midterm 25%, Final 25%, aiming for 90%
  await store.create("CS 101");
});

describe("Course page (offline)", () => {
  it("updates the grade and the average still needed as scores are entered", async () => {
    const user = await renderApp("/courses/CS%20101");
    await screen.findByText("Current grade");
    expect(screen.getByRole("img", { name: "N/A course grade" })).toBeInTheDocument();
    expect(screen.getByText(/you need an average of/)).toHaveTextContent("90.0% on the 3 ungraded items");

    await user.type(screen.getByLabelText("Points earned on Homework"), "100");
    expect(screen.getByRole("img", { name: "100% course grade" })).toBeInTheDocument();
    // (50·100 + 50·x) / 100 = 90 → x = 80
    expect(screen.getByText(/you need an average of/)).toHaveTextContent("80.0% on the 2 ungraded items");

    await user.type(screen.getByLabelText("Points earned on Midterm"), "70");
    // (50·100 + 25·70) / 75 = 90
    expect(screen.getByRole("img", { name: "90% course grade" })).toBeInTheDocument();
    // (5000 + 1750 + 25·x) / 100 = 90 → x = 90
    expect(screen.getByText(/you need an average of/)).toHaveTextContent("90.0% on the 1 ungraded item");
    expect(screen.getByRole("progressbar", { name: "Items graded" })).toHaveAttribute("aria-valuenow", "2");
  });

  it("saves edits to this browser after a short pause", async () => {
    const user = await renderApp("/courses/CS%20101");
    await user.type(await screen.findByLabelText("Points earned on Homework"), "88");
    await waitFor(async () => {
      const homework = (await store.get("CS 101")).root.children.find((c) => c.name === "Homework");
      expect(homework).toMatchObject({ earned: 88 });
    });
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });

  it("deletes a course only after confirming", async () => {
    const user = await renderApp("/courses/CS%20101");
    await screen.findByText("Current grade");

    await user.click(screen.getByRole("button", { name: "More course actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete course" }));
    const dialog = screen.getByRole("dialog", { name: "Delete course?" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog", { name: "Delete course?" })).not.toBeInTheDocument();
    expect(await store.list()).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "More course actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete course" }));
    await user.click(within(screen.getByRole("dialog", { name: "Delete course?" })).getByRole("button", { name: 'Delete "CS 101"' }));

    expect(await screen.findByText('Deleted "CS 101".')).toBeInTheDocument();
    expect(await screen.findByText("No courses yet. Create one to start tracking your grade.")).toBeInTheDocument();
    expect(await store.list()).toEqual([]);
  });

  it("puts the cursor in a new row's name, which takes names in any language", async () => {
    const user = await renderApp("/courses/CS%20101");
    await user.click(await screen.findByRole("button", { name: "+ Item" }));

    // The new row is the 4th, after the template's Homework, Midterm and Final
    const name = screen.getAllByRole("textbox", { name: "Name" })[3];
    expect(name).toHaveValue("");
    expect(name).toHaveFocus();
    await user.keyboard("Übung 1 – #2");
    // The dash isn't allowed, so only that keystroke is dropped
    expect(name).toHaveValue("Übung 1  #2");
  });
});
