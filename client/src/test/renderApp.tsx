import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { App } from "../App";

/**
 * Renders the whole app at `path`, as index.tsx does but with an in-memory router, and waits until it has
 * checked whether it's logged in. Returns a user-event instance to drive it with.
 */
export async function renderApp(path = "/") {
  const user = userEvent.setup();
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  );
  // The header appears once the session check is done
  await screen.findByRole("banner");
  return user;
}

/** Makes `fetch` fail the way it does with no server at all, so the app runs offline. */
export function noServer() {
  return () => Promise.reject(new TypeError("Failed to fetch"));
}
