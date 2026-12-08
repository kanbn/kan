import { useQuery } from "@tanstack/react-query";

export function useTrialEligible(
  workspacePublicId?: string | null,
  enabled = true,
) {
  const { data, isError } = useQuery({
    queryKey: ["billing", "trial", workspacePublicId ?? null],
    queryFn: async () => {
      const qs = workspacePublicId
        ? `?workspacePublicId=${encodeURIComponent(workspacePublicId)}`
        : "";
      const response = await fetch(`/api/v1/billing/trial${qs}`);
      if (!response.ok) throw new Error("Trial check failed");
      return (await response.json()) as { eligible: boolean };
    },
    enabled,
    staleTime: Infinity,
    retry: false,
  });
  return !isError && (data?.eligible ?? true);
}
