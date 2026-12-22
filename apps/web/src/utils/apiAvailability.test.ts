import { QueryClient, QueryObserver } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";

import { getApiUnavailableChange } from "./apiAvailability";

const apiError = (code: string, status: number) =>
  Object.assign(new Error("Request failed"), { status, code });

/** The changes the banner gets from the events of one query client. */
const watch = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const changes: boolean[] = [];
  queryClient.getQueryCache().subscribe((event) => {
    const change = getApiUnavailableChange(event);
    if (change !== undefined) changes.push(change);
  });
  return { queryClient, changes };
};

const fail = (queryClient: QueryClient, error: Error) =>
  queryClient
    .fetchQuery({ queryKey: ["boards"], queryFn: () => Promise.reject(error) })
    .catch(() => undefined);

describe("getApiUnavailableChange", () => {
  it("reports that the API is unavailable when a query fails with api_unavailable", async () => {
    const { queryClient, changes } = watch();

    await fail(queryClient, apiError("api_unavailable", 502));

    expect(changes).toEqual([true]);
  });

  it("reports nothing when a query fails for another reason", async () => {
    const { queryClient, changes } = watch();

    await fail(queryClient, apiError("not_found", 404));

    expect(changes).toEqual([]);
  });

  it("reports that the API is available again when a query succeeds", async () => {
    const { queryClient, changes } = watch();

    await fail(queryClient, apiError("api_unavailable", 502));
    await queryClient.fetchQuery({
      queryKey: ["workspaces"],
      queryFn: () => Promise.resolve([]),
    });

    expect(changes.at(-1)).toBe(false);
  });

  it("reports nothing when a component starts to observe a query that has data", () => {
    const { queryClient, changes } = watch();
    queryClient.setQueryData(["boards"], []);
    changes.length = 0;

    // useQuery makes its observer while the component renders.
    const observer = new QueryObserver(queryClient, { queryKey: ["boards"] });
    observer.getOptimisticResult(
      queryClient.defaultQueryOptions({ queryKey: ["boards"] }),
    );

    expect(changes).toEqual([]);
  });

  it("reports nothing when a component starts to observe a query that failed with api_unavailable", async () => {
    const { queryClient, changes } = watch();
    await fail(queryClient, apiError("api_unavailable", 502));
    changes.length = 0;

    new QueryObserver(queryClient, { queryKey: ["boards"], enabled: false });

    expect(changes).toEqual([]);
  });
});
