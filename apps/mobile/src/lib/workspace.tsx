import type { ReactNode } from "react";
import * as SecureStore from "expo-secure-store";
import { createContext, use, useState } from "react";

import { useGetWorkspaces } from "@kan/api-client/hooks";

const WORKSPACE_KEY = "kan_workspace";

interface Selection {
  selectedId: string | null;
  select: (publicId: string) => void;
}

const WorkspaceContext = createContext<Selection | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [selectedId, setSelectedId] = useState(() =>
    SecureStore.getItem(WORKSPACE_KEY),
  );
  const select = (publicId: string) => {
    setSelectedId(publicId);
    void SecureStore.setItemAsync(WORKSPACE_KEY, publicId);
  };
  return (
    <WorkspaceContext value={{ selectedId, select }}>
      {children}
    </WorkspaceContext>
  );
}

// The last workspace picked on this device, or the first one if that's gone
// (another account or server, or the user left it).
export function useCurrentWorkspace() {
  const selection = use(WorkspaceContext);
  if (!selection) throw new Error("Must be used in WorkspaceProvider");
  const query = useGetWorkspaces();
  const workspaces = (query.data?.data.results ?? []).map((r) => r.workspace);
  const current =
    workspaces.find((w) => w.publicId === selection.selectedId) ??
    workspaces[0];
  return { ...query, workspaces, current, select: selection.select };
}
