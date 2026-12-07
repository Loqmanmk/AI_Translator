import { useDeleteHistoryItem } from "@/api/queries";
import { useToast } from "@/components/ui/toast-context";

export const REMOVED_MESSAGE = "Removed from history";
export const REMOVE_FAILED_MESSAGE = "Couldn't remove it. Please try again.";

/** Delete a history entry and confirm the outcome with a toast. */
export function useHistoryActions() {
  const deletion = useDeleteHistoryItem();
  const toast = useToast();

  const remove = (id: number) => {
    deletion.mutate(id, {
      onSuccess: () => {
        toast.show(REMOVED_MESSAGE, "success");
      },
      onError: () => {
        toast.show(REMOVE_FAILED_MESSAGE, "error");
      },
    });
  };

  return {
    remove,
    /** Id of the entry being deleted, so only its button is disabled. */
    deletingId: deletion.isPending ? deletion.variables : undefined,
  };
}
