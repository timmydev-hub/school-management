'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Plus, Lock, Archive } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';

import { PageHeader } from '@/components/shared/page-header';
import { FormSection } from '@/components/shared/form-section';
import { Field } from '@/components/shared/field';
import { StatusBadge } from '@/components/shared/status-badge';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { ErrorStateWithRetry, LoadingPage } from '@/components/shared/states';
import { CurrencyDisplay } from '@/components/shared/currency-display';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '@/components/auth-provider';
import { feesApi, type FeeStructureItemRow } from '@/lib/api/resources';
import { ApiClientError } from '@/lib/api/client';
import { qk } from '@/lib/query-keys';

const lineSchema = z.object({
  feeItemId: z.string().min(1, 'Fee item is required'),
  description: z.string().min(2, 'Description is required'),
  amountNaira: z
    .string()
    .min(1, 'Amount is required')
    .refine((v) => !Number.isNaN(Number(v)) && Number(v) > 0, 'Enter a valid amount'),
  isRequired: z.boolean(),
});
type LineForm = z.infer<typeof lineSchema>;

export default function FeeStructureDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('fees.manage');
  const queryClient = useQueryClient();

  const [addOpen, setAddOpen] = useState(false);
  const [editingLine, setEditingLine] = useState<FeeStructureItemRow | null>(null);
  const [deletingLine, setDeletingLine] = useState<FeeStructureItemRow | null>(null);
  const [publishOpen, setPublishOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);

  const structureQuery = useQuery({
    queryKey: qk.feeStructure(id),
    queryFn: () => feesApi.getStructure(id),
  });

  const itemsQuery = useQuery({ queryKey: qk.fees.items, queryFn: () => feesApi.listItems() });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: qk.feeStructure(id) });
    queryClient.invalidateQueries({ queryKey: qk.fees.structures });
  };

  const addForm = useForm<LineForm>({
    resolver: zodResolver(lineSchema),
    defaultValues: { feeItemId: '', description: '', amountNaira: '', isRequired: true },
  });

  const editForm = useForm<LineForm>({ resolver: zodResolver(lineSchema) });

  const resetEditForm = (line: FeeStructureItemRow) => {
    editForm.reset({
      feeItemId: line.feeItemId,
      description: line.description,
      amountNaira: String(line.amountKobo / 100),
      isRequired: line.isRequired,
    });
  };

  const addMutation = useMutation({
    mutationFn: (values: LineForm) =>
      feesApi.addItem(id, {
        feeItemId: values.feeItemId,
        description: values.description,
        amountKobo: Math.round(Number(values.amountNaira) * 100),
        isRequired: values.isRequired,
      }),
    onSuccess: () => {
      toast.success('Fee line added.');
      setAddOpen(false);
      addForm.reset();
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not add fee line.'),
  });

  const editMutation = useMutation({
    mutationFn: (input: { itemId: string; values: LineForm }) =>
      feesApi.updateItemRow(id, input.itemId, {
        feeItemId: input.values.feeItemId,
        description: input.values.description,
        amountKobo: Math.round(Number(input.values.amountNaira) * 100),
        isRequired: input.values.isRequired,
      }),
    onSuccess: () => {
      toast.success('Fee line updated.');
      setEditingLine(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not update fee line.'),
  });

  const deleteMutation = useMutation({
    mutationFn: (itemId: string) => feesApi.deleteItemRow(id, itemId),
    onSuccess: () => {
      toast.success('Fee line removed.');
      setDeletingLine(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not remove fee line.'),
  });

  const publishMutation = useMutation({
    mutationFn: () => feesApi.publish(id),
    onSuccess: () => {
      toast.success('Fee structure published. It is now read-only and ready for invoice generation.');
      setPublishOpen(false);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not publish fee structure.'),
  });

  const archiveMutation = useMutation({
    mutationFn: () => feesApi.archive(id),
    onSuccess: () => {
      toast.success('Fee structure archived.');
      setArchiveOpen(false);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not archive fee structure.'),
  });

  if (structureQuery.isLoading) return <LoadingPage />;
  if (structureQuery.isError || !structureQuery.data) {
    return <ErrorStateWithRetry onRetry={() => structureQuery.refetch()} />;
  }

  const structure = structureQuery.data;
  const isDraft = structure.status === 'DRAFT';
  const isArchived = structure.status === 'ARCHIVED';
  const items = structure.items ?? [];
  const requiredTotal = items.filter((i) => i.isRequired).reduce((sum, i) => sum + i.amountKobo, 0);
  const optionalTotal = items.filter((i) => !i.isRequired).reduce((sum, i) => sum + i.amountKobo, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title={structure.title || `Fee structure — ${structure.levelName ?? ''}`}
        description={`${structure.sessionName ?? ''} · ${structure.termName ?? ''}${structure.revision ? ` · revision ${structure.revision}` : ''}`}
        secondaryActions={<StatusBadge status={structure.status} />}
        actions={
          canManage && isDraft ? (
            <>
              <Button variant="outline" onClick={() => setArchiveOpen(true)}>
                <Archive className="mr-2 h-4 w-4" /> Archive
              </Button>
              <Button onClick={() => setPublishOpen(true)} disabled={items.length === 0}>
                <Lock className="mr-2 h-4 w-4" /> Publish
              </Button>
            </>
          ) : undefined
        }
      />

      {isArchived ? (
        <p className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
          This structure is archived and read-only.
        </p>
      ) : null}
      {!isDraft && !isArchived ? (
        <p className="rounded-md border bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          Published structures are immutable. To change fees, create a new structure (revision) for the same term and class level.
        </p>
      ) : null}

      <FormSection
        title="Fee lines"
        description="Required lines are charged to every student invoice. Optional lines are only charged when selected for a student."
        action={
          canManage && isDraft ? (
            <Button size="sm" onClick={() => setAddOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> Add line
            </Button>
          ) : undefined
        }
      >
        {items.length === 0 ? (
          <p className="rounded-lg border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
            No fee lines yet. Add at least one line before publishing.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                  <th className="px-3 py-2 font-medium">Fee item</th>
                  <th className="px-3 py-2 font-medium">Description</th>
                  <th className="px-3 py-2 text-right font-medium">Amount</th>
                  <th className="px-3 py-2 font-medium">Type</th>
                  {canManage && isDraft ? <th className="px-3 py-2 text-right font-medium">Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {items.map((line) => (
                  <tr key={line.id} className="border-b last:border-b-0">
                    <td className="px-3 py-2.5 font-medium">{line.feeItemName ?? '—'}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{line.description}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      <CurrencyDisplay kobo={line.amountKobo} />
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={
                          line.isRequired
                            ? 'rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800'
                            : 'rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800'
                        }
                      >
                        {line.isRequired ? 'Required' : 'Optional'}
                      </span>
                    </td>
                    {canManage && isDraft ? (
                      <td className="px-3 py-2.5 text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditingLine(line);
                              resetEditForm(line);
                            }}
                          >
                            Edit
                          </Button>
                          <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setDeletingLine(line)}>
                            Remove
                          </Button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t bg-muted/30 text-sm font-medium">
                  <td className="px-3 py-2.5" colSpan={2}>
                    Required total
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    <CurrencyDisplay kobo={requiredTotal} />
                  </td>
                  <td colSpan={canManage && isDraft ? 2 : 1} />
                </tr>
                <tr className="text-sm text-muted-foreground">
                  <td className="px-3 py-2.5" colSpan={2}>
                    If all optional lines are selected
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    <CurrencyDisplay kobo={requiredTotal + optionalTotal} />
                  </td>
                  <td colSpan={canManage && isDraft ? 2 : 1} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </FormSection>

      {/* Add line dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add fee line</DialogTitle>
          </DialogHeader>
          <form
            id="add-line"
            onSubmit={addForm.handleSubmit((values) => addMutation.mutate(values))}
            className="space-y-4"
          >
            <Field label="Fee item" required error={addForm.formState.errors.feeItemId?.message} htmlFor="add-line-item">
              <select
                id="add-line-item"
                {...addForm.register('feeItemId')}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
              >
                <option value="">Select fee item…</option>
                {(itemsQuery.data ?? []).map((fi) => (
                  <option key={fi.id} value={fi.id}>
                    {fi.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Description" required error={addForm.formState.errors.description?.message} htmlFor="add-line-desc">
              <Input id="add-line-desc" placeholder="e.g. Tuition — first term" {...addForm.register('description')} />
            </Field>
            <Field
              label="Amount (₦)"
              required
              error={addForm.formState.errors.amountNaira?.message}
              hint="Stored precisely in kobo."
              htmlFor="add-line-amount"
            >
              <Input id="add-line-amount" type="number" step="0.01" min="0" {...addForm.register('amountNaira')} />
            </Field>
            <div className="flex items-center justify-between rounded-md border p-3">
              <span className="text-sm">
                Required line
                <span className="block text-xs text-muted-foreground">Required lines appear on every student invoice.</span>
              </span>
              <Switch checked={addForm.watch('isRequired')} onCheckedChange={(c) => addForm.setValue('isRequired', c)} />
            </div>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="add-line" disabled={addMutation.isPending}>
              {addMutation.isPending ? 'Adding…' : 'Add line'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit line dialog */}
      <Dialog open={Boolean(editingLine)} onOpenChange={(o) => !o && setEditingLine(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit fee line</DialogTitle>
          </DialogHeader>
          <form
            id="edit-line"
            onSubmit={editForm.handleSubmit((values) => {
              if (editingLine) editMutation.mutate({ itemId: editingLine.id, values });
            })}
            className="space-y-4"
          >
            <Field label="Fee item" required error={editForm.formState.errors.feeItemId?.message} htmlFor="edit-line-item">
              <select
                id="edit-line-item"
                {...editForm.register('feeItemId')}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
              >
                <option value="">Select fee item…</option>
                {(itemsQuery.data ?? []).map((fi) => (
                  <option key={fi.id} value={fi.id}>
                    {fi.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Description" required error={editForm.formState.errors.description?.message} htmlFor="edit-line-desc">
              <Input id="edit-line-desc" {...editForm.register('description')} />
            </Field>
            <Field label="Amount (₦)" required error={editForm.formState.errors.amountNaira?.message} htmlFor="edit-line-amount">
              <Input id="edit-line-amount" type="number" step="0.01" min="0" {...editForm.register('amountNaira')} />
            </Field>
            <div className="flex items-center justify-between rounded-md border p-3">
              <span className="text-sm">Required line</span>
              <Switch checked={editForm.watch('isRequired')} onCheckedChange={(c) => editForm.setValue('isRequired', c)} />
            </div>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditingLine(null)}>
              Cancel
            </Button>
            <Button type="submit" form="edit-line" disabled={editMutation.isPending}>
              {editMutation.isPending ? 'Saving…' : 'Save changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deletingLine)}
        onClose={() => setDeletingLine(null)}
        onConfirm={() => deletingLine && deleteMutation.mutate(deletingLine.id)}
        title="Remove fee line"
        description={`Remove "${deletingLine?.description ?? ''}" from this draft structure?`}
        confirmLabel="Remove"
        destructive
        loading={deleteMutation.isPending}
      />

      <ConfirmDialog
        open={publishOpen}
        onClose={() => setPublishOpen(false)}
        onConfirm={() => publishMutation.mutate()}
        title="Publish fee structure"
        description="Publishing locks this structure. It becomes read-only and will be used for invoice generation. This cannot be undone."
        confirmLabel="Publish structure"
        loading={publishMutation.isPending}
      />

      <ConfirmDialog
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        onConfirm={() => archiveMutation.mutate()}
        title="Archive fee structure"
        description="Archived structures are hidden from active use and can no longer be published."
        confirmLabel="Archive"
        destructive
        loading={archiveMutation.isPending}
      />
    </div>
  );
}
