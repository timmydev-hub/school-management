'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { Plus } from 'lucide-react';

import { PageHeader } from '@/components/shared/page-header';
import { FormSection } from '@/components/shared/form-section';
import { Field } from '@/components/shared/field';
import { LoadingPage, LoadingRows, ErrorStateWithRetry, EmptyState } from '@/components/shared/states';
import { StatusBadge } from '@/components/shared/status-badge';
import { FilterBar, FilterSelect } from '@/components/shared/filter-bar';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '@/components/auth-provider';
import { communicationsApi, type CommunicationRow, type RecipientRow } from '@/lib/api/resources';
import { ApiClientError } from '@/lib/api/client';
import { qk } from '@/lib/query-keys';
import { formatDateTime } from '@/lib/format';

const createSchema = z.object({
  title: z.string().min(3, 'Title is required'),
  message: z.string().min(10, 'Write the message content'),
  type: z.enum(['ALERT', 'ANNOUNCEMENT', 'REMINDER']),
  targetType: z.enum(['INDIVIDUAL', 'CLASS', 'ALL_GUARDIANS']),
  studentId: z.string().optional(),
  classId: z.string().optional(),
  scheduledFor: z.string().optional(),
});
type CreateForm = z.infer<typeof createSchema>;

export default function CommunicationsPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('communications.manage');
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('__all__');
  const [createOpen, setCreateOpen] = useState(false);
  const [recipientsTarget, setRecipientsTarget] = useState<CommunicationRow | null>(null);
  const [sendTarget, setSendTarget] = useState<CommunicationRow | null>(null);
  const [cancelTarget, setCancelTarget] = useState<CommunicationRow | null>(null);

  const listQuery = useQuery({
    queryKey: qk.communications({ status: statusFilter }),
    queryFn: () => communicationsApi.list(statusFilter === '__all__' ? {} : { status: statusFilter }),
  });

  const recipientsQuery = useQuery({
    queryKey: qk.communicationRecipients(recipientsTarget?.id ?? ''),
    queryFn: () => communicationsApi.recipients(recipientsTarget!.id),
    enabled: Boolean(recipientsTarget),
  });

  const createMutation = useMutation({
    mutationFn: (values: CreateForm) =>
      communicationsApi.create({
        title: values.title,
        message: values.message,
        type: values.type,
        targetType: values.targetType,
        studentId: values.targetType === 'INDIVIDUAL' ? values.studentId : undefined,
        classId: values.targetType === 'CLASS' ? values.classId : undefined,
        scheduledFor: values.scheduledFor || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['communications'] });
      setCreateOpen(false);
      toast.success('Message saved as a draft.');
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not save the message.'),
  });

  const actionMutation = useMutation({
    mutationFn: (input: { id: string; action: 'send' | 'cancel' }) =>
      input.action === 'send' ? communicationsApi.send(input.id) : communicationsApi.cancel(input.id),
    onSuccess: (_d, input) => {
      queryClient.invalidateQueries({ queryKey: ['communications'] });
      setSendTarget(null);
      setCancelTarget(null);
      toast.success(input.action === 'send' ? 'Message sent.' : 'Message cancelled.');
    },
    onError: (e) => {
      setSendTarget(null);
      setCancelTarget(null);
      toast.error(e instanceof ApiClientError ? e.message : 'Action failed.');
    },
  });

  const form = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
    defaultValues: { title: '', message: '', type: 'ANNOUNCEMENT', targetType: 'ALL_GUARDIANS', studentId: '', classId: '', scheduledFor: '' },
  });
  const targetType = form.watch('targetType');

  const rows = listQuery.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Communications"
        description="Draft, schedule and send announcements to guardians — individually, per class or school-wide."
        actions={
          canManage ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> New message
            </Button>
          ) : undefined
        }
      />

      <FilterBar>
        <FilterSelect
          label="Status"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: '__all__', label: 'All' },
            { value: 'DRAFT', label: 'Drafts' },
            { value: 'SCHEDULED', label: 'Scheduled' },
            { value: 'SENT', label: 'Sent' },
            { value: 'CANCELLED', label: 'Cancelled' },
            { value: 'FAILED', label: 'Failed' },
          ]}
        />
      </FilterBar>

      {listQuery.isLoading ? (
        <LoadingPage />
      ) : listQuery.isError ? (
        <ErrorStateWithRetry onRetry={() => listQuery.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No messages found"
          description={statusFilter === '__all__' ? 'Create your first announcement to keep guardians informed.' : 'No messages with this status.'}
        />
      ) : (
        <div className="space-y-3">
          {rows.map((c) => (
            <div key={c.id} className="rounded-lg border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-medium">{c.title}</h3>
                    <StatusBadge status={c.status ?? 'DRAFT'} />
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                      {c.type.replaceAll('_', ' ').toLowerCase()}
                    </span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                      {c.targetType === 'ALL_GUARDIANS' ? 'all guardians' : c.targetType === 'CLASS' ? 'class' : 'individual'}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{c.message}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {c.recipientCount != null ? `${c.recipientCount} recipient(s) · ` : ''}
                    {c.sentAt ? `Sent ${formatDateTime(c.sentAt)}` : c.scheduledFor ? `Scheduled for ${formatDateTime(c.scheduledFor)}` : `Created ${formatDateTime(c.createdAt ?? '')}`}
                  </p>
                </div>
                {canManage ? (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => setRecipientsTarget(c)}>
                      Recipients
                    </Button>
                    {c.status === 'DRAFT' || c.status === 'SCHEDULED' ? (
                      <>
                        <Button size="sm" onClick={() => setSendTarget(c)}>Send now</Button>
                        {c.status === 'DRAFT' ? (
                          <Button variant="outline" size="sm" className="text-destructive" onClick={() => setCancelTarget(c)}>
                            Cancel
                          </Button>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>New message</DialogTitle>
          </DialogHeader>
          <form id="comm-create-form" onSubmit={form.handleSubmit((v) => createMutation.mutate(v))} className="space-y-4">
            <Field label="Title" required error={form.formState.errors.title?.message} htmlFor="comm-title">
              <Input id="comm-title" placeholder="e.g. Mid-term break notice" {...form.register('title')} />
            </Field>
            <Field label="Message" required error={form.formState.errors.message?.message} htmlFor="comm-message">
              <Textarea id="comm-message" rows={5} placeholder="Write the announcement…" {...form.register('message')} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Type" required htmlFor="comm-type">
                <select id="comm-type" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" {...form.register('type')}>
                  <option value="ANNOUNCEMENT">Announcement</option>
                  <option value="ALERT">Alert</option>
                  <option value="REMINDER">Reminder</option>
                </select>
              </Field>
              <Field label="Audience" required htmlFor="comm-target">
                <select id="comm-target" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" {...form.register('targetType')}>
                  <option value="ALL_GUARDIANS">All guardians</option>
                  <option value="CLASS">A class</option>
                  <option value="INDIVIDUAL">An individual student&apos;s guardian</option>
                </select>
              </Field>
            </div>
            {targetType === 'CLASS' ? (
              <Field label="Class ID" required hint="Pick the class to receive this message." htmlFor="comm-class" error={form.formState.errors.classId?.message}>
                <Input id="comm-class" placeholder="Class identifier" {...form.register('classId')} />
              </Field>
            ) : null}
            {targetType === 'INDIVIDUAL' ? (
              <Field label="Student ID" required hint="The student whose guardian should receive this message." htmlFor="comm-student" error={form.formState.errors.studentId?.message}>
                <Input id="comm-student" placeholder="Student identifier" {...form.register('studentId')} />
              </Field>
            ) : null}
            <Field label="Schedule for (optional)" hint="Leave empty to save as a draft and send manually." htmlFor="comm-schedule">
              <Input id="comm-schedule" type="datetime-local" {...form.register('scheduledFor')} />
            </Field>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit" form="comm-create-form" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Saving…' : 'Save draft'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Recipients dialog */}
      <Dialog open={Boolean(recipientsTarget)} onOpenChange={(o) => { if (!o) setRecipientsTarget(null); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Recipients — {recipientsTarget?.title}</DialogTitle>
          </DialogHeader>
          {recipientsQuery.isLoading ? (
            <LoadingRows rows={4} />
          ) : recipientsQuery.isError ? (
            <ErrorStateWithRetry onRetry={() => recipientsQuery.refetch()} />
          ) : (recipientsQuery.data ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No recipient records for this message.</p>
          ) : (
            <div className="max-h-80 overflow-y-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
                    <th className="px-3 py-2 font-medium">Recipient</th>
                    <th className="px-3 py-2 font-medium">Channel</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(recipientsQuery.data ?? []).map((r: RecipientRow) => (
                    <tr key={r.id} className="border-b last:border-b-0">
                      <td className="px-3 py-2">{r.name ?? '—'}</td>
                      <td className="px-3 py-2 text-muted-foreground">{r.channel ?? '—'}</td>
                      <td className="px-3 py-2">{r.status ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(sendTarget)}
        onClose={() => setSendTarget(null)}
        onConfirm={() => sendTarget && actionMutation.mutate({ id: sendTarget.id, action: 'send' })}
        title={`Send "${sendTarget?.title}"?`}
        description="Guardians will receive this message by email and in-app, based on available channels. This cannot be undone."
        confirmLabel="Send now"
        loading={actionMutation.isPending}
      />
      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={() => cancelTarget && actionMutation.mutate({ id: cancelTarget.id, action: 'cancel' })}
        title="Cancel this draft?"
        description="The message will be marked as cancelled and will not be sent."
        confirmLabel="Cancel message"
        destructive
        loading={actionMutation.isPending}
      />
    </div>
  );
}
