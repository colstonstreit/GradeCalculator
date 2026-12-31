import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LocalCourseStore } from "../../lib/courseStore";
import { noServer, renderApp } from "../../test/renderApp";

const store = new LocalCourseStore();
/** The id of the course each test starts with, "CS 101". */
let id: string;

beforeEach(async () => {
  localStorage.clear();
  vi.stubGlobal("fetch", noServer());
  // The template: Homework 50%, Midterm 25%, Final 25%, aiming for 90%
  ({ id } = await store.create("CS 101"));
});

describe("Course page (offline)", () => {
  it("updates the grade and the average still needed as scores are entered", async () => {
    const user = await renderApp(`/courses/${id}`);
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
    const user = await renderApp(`/courses/${id}`);
    await user.type(await screen.findByLabelText("Points earned on Homework"), "88");
    await waitFor(async () => {
      const homework = (await store.get(id)).root.children.find((c) => c.name === "Homework");
      expect(homework).toMatchObject({ earned: 88 });
    });
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });

  it("deletes a course only after confirming", async () => {
    const user = await renderApp(`/courses/${id}`);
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
    const user = await renderApp(`/courses/${id}`);
    await user.click(await screen.findByRole("button", { name: "+ Item" }));

    // The new row is the 4th, after the template's Homework, Midterm and Final
    const name = screen.getAllByRole("textbox", { name: "Name" })[3];
    expect(name).toHaveValue("");
    expect(name).toHaveFocus();
    await user.keyboard("Übung 1 – #2");
    // The dash isn't allowed, so only that keystroke is dropped
    expect(name).toHaveValue("Übung 1  #2");
  });

  it("explains a name that's in use, and puts the old one back", async () => {
    const user = await renderApp(`/courses/${id}`);
    await screen.findByText("Current grade");
    const midterm = screen.getAllByRole("textbox", { name: "Name" })[1];

    await user.clear(midterm);
    await user.type(midterm, "final");
    expect(midterm).toHaveValue("final");
    expect(midterm).toBeInvalid();
    expect(midterm).toHaveAccessibleDescription('"final" is already used in this course.');

    await user.tab();
    expect(midterm).toHaveValue("Midterm");
    expect(midterm).toBeValid();
    expect(midterm).toHaveAccessibleDescription(/The previous name was kept/);
    // Not a half-typed one, like "fina"
    expect(screen.getByLabelText("Points earned on Midterm")).toBeInTheDocument();
  });

  it("allows a name that starts with one in use", async () => {
    const user = await renderApp(`/courses/${id}`);
    await screen.findByText("Current grade");
    const midterm = screen.getAllByRole("textbox", { name: "Name" })[1];
    await user.clear(midterm);
    await user.type(midterm, "Final 2");
    await user.tab();
    expect(midterm).toHaveValue("Final 2");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps an item's What-if score when it's renamed", async () => {
    const user = await renderApp(`/courses/${id}`);
    // Homework and Midterm are on the axes, so Final has a slider
    fireEvent.change(await screen.findByRole("slider", { name: /Final/ }), { target: { value: "65" } });
    await user.type(screen.getAllByRole("textbox", { name: "Name" })[2], " exam");
    expect(screen.getByRole("slider", { name: /Final exam/ })).toHaveValue("65");
  });

  it("keeps the selected row and folded categories when the course is renamed", async () => {
    const user = await renderApp(`/courses/${id}`);
    await user.click(await screen.findByRole("button", { name: "+ Category" }));
    await user.type(screen.getAllByRole("textbox", { name: "Name" })[3], "Labs");
    await user.click(screen.getByRole("button", { name: "Collapse Labs" }));
    await user.click(screen.getByLabelText("Points earned on Midterm"));

    const title = within(screen.getByRole("main")).getByLabelText("Course name");
    await user.clear(title);
    await user.type(title, "CS 102{Enter}");
    await waitFor(async () => expect((await store.get(id)).title).toBe("CS 102"), { timeout: 3000 });

    expect(await screen.findByRole("link", { name: /^CS 102/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Expand Labs" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Midterm settings" })).toBeInTheDocument();
  });

  it("goes to the course list when the course doesn't exist", async () => {
    await renderApp("/courses/CS%20101");
    expect(await screen.findByText("That course doesn't exist.")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Your courses" })).toBeInTheDocument();
  });
});
