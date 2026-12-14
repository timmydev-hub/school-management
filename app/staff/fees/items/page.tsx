'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';

import { PageHeader } from '@/components/shared/page-header';
import { DataTable, type Column } from '@/components/shared/data-table';
import { Field } from '@/components/shared/field';
import { StatusBadge } from '@/components/shared/status-badge';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { ErrorStateWithRetry, LoadingPage } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '@/components/auth-provider';
import { feesApi, type FeeItem } from '@/lib/api/resources';
import { ApiClientError } from '@/lib/api/client';
import { qk } from '@/lib/query-keys';

const itemSchema = z.object({
  name: z.string().min(2, 'Fee name is required (min 2 characters)'),
});
type ItemForm = z.infer<typeof itemSchema>;

export default function FeeItemsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('fees.manage');
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<FeeItem | null>(null);
  const [archiving, setArchiving] = useState<FeeItem | null>(null);

  const itemsQuery = useQuery({
    queryKey: qk.fees.items,
    queryFn: () => feesApi.listItems(),
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: qk.fees.items });
  };

  const createForm = useForm<ItemForm>({
    resolver: zodResolver(itemSchema),
    defaultValues: { name: '' },
  });

  const editForm = useForm<ItemForm>({ resolver: zodResolver(itemSchema), defaultValues: { name: '' } });

  useEffect(() => {
    if (editing) editForm.reset({ name: editing.name });
  }, [editing, editForm]);

  const createMutation = useMutation({
    mutationFn: (values: ItemForm) => feesApi.createItem(values.name),
    onSuccess: () => {
      toast.success('Fee item created.');
      setCreateOpen(false);
      createForm.reset();
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not create fee item.'),
  });

  const renameMutation = useMutation({
    mutationFn: (input: { id: string; name: string }) => feesApi.updateItem(input.id, { name: input.name }),
    onSuccess: () => {
      toast.success('Fee item updated.');
      setEditing(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not update fee item.'),
  });

  const activeToggleMutation = useMutation({
    mutationFn: (input: { id: string; isActive: boolean }) => feesApi.updateItem(input.id, { isActive: input.isActive }),
    onSuccess: () => {
      toast.success('Fee item updated.');
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not update fee item.'),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => feesApi.deleteItem(id),
    onSuccess: () => {
      toast.success('Fee item archived.');
      setArchiving(null);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not archive fee item.'),
  });

  const columns: Array<Column<FeeItem>> = [
    { key: 'name', header: 'Fee name', render: (r) => <span className="font-medium">{r.name}</span> },
    {
      key: 'status',
      header: 'Status',
      render: (r) => <StatusBadge status={r.isActive === false ? 'ARCHIVED' : 'ACTIVE'} />,
    },
    ...(canManage
      ? [
          {
            key: 'active',
            header: 'Active',
            render: (r: FeeItem) => (
              <Switch
                checked={r.isActive !== false}
                onCheckedChange={(checked) => activeToggleMutation.mutate({ id: r.id, isActive: checked })}
                aria-label={`Toggle active for ${r.name}`}
              />
            ),
          },
          {
            key: 'actions',
            header: 'Actions',
            render: (r: FeeItem) => (
              <div className="flex justify-end gap-1">
                <Button variant="ghost" size="sm" onClick={() => setEditing(r)}>
                  Edit
                </Button>
                <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setArchiving(r)}>
                  Archive
                </Button>
              </div>
            ),
          },
        ]
      : []),
  ];

  if (itemsQuery.isLoading) return <LoadingPage />;
  if (itemsQuery.isError) return <ErrorStateWithRetry onRetry={() => itemsQuery.refetch()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fee items"
        description="Reusable fee lines (e.g. tuition, books) that are composed into fee structures per term and class level."
        actions={
          canManage ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> New fee item
            </Button>
          ) : undefined
        }
      />

      <div className="rounded-lg border bg-card">
        <DataTable
          columns={columns}
          rows={itemsQuery.data}
          getRowKey={(r) => r.id}
          emptyTitle="No fee items yet"
          emptyDescription="Create reusable fee lines before building fee structures."
          emptyAction={canManage ? { label: 'New fee item', onClick: () => setCreateOpen(true) } : undefined}
        />
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New fee item</DialogTitle>
          </DialogHeader>
          <form
            id="new-fee-item"
            onSubmit={createForm.handleSubmit((values) => createMutation.mutate(values))}
            className="space-y-4"
          >
            <Field label="Fee name" required error={createForm.formState.errors.name?.message} htmlFor="fee-item-name">
              <Input id="fee-item-name" placeholder="e.g. Tuition" {...createForm.register('name')} />
            </Field>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="new-fee-item" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Creating…' : 'Create fee item'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit fee item</DialogTitle>
          </DialogHeader>
          <form
            id="edit-fee-item"
            onSubmit={editForm.handleSubmit(({ name }) => {
              if (editing) renameMutation.mutate({ id: editing.id, name });
            })}
            className="space-y-4"
          >
            <Field label="Fee name" required error={editForm.formState.errors.name?.message} htmlFor="edit-fee-item-name">
              <Input id="edit-fee-item-name" {...editForm.register('name')} />
            </Field>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button type="submit" form="edit-fee-item" disabled={renameMutation.isPending}>
              {renameMutation.isPending ? 'Saving…' : 'Save changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(archiving)}
        onClose={() => setArchiving(null)}
        onConfirm={() => archiving && archiveMutation.mutate(archiving.id)}
        title="Archive fee item"
        description={`Archive "${archiving?.name ?? ''}"? It will no longer be selectable when building fee structures.`}
        confirmLabel="Archive"
        destructive
        loading={archiveMutation.isPending}
      />
    </div>
  );
}
