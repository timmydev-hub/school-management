'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { use, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, Undo2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { PageHeader } from '@/components/shared/page-header';
import { FormSection } from '@/components/shared/form-section';
import { Field } from '@/components/shared/field';
import { StatusBadge } from '@/components/shared/status-badge';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { ErrorStateWithRetry, LoadingPage } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/components/auth-provider';
import { lessonNotesApi, academicsApi, type LessonNoteRow } from '@/lib/api/academics';
import { ApiClientError } from '@/lib/api/client';
import { qk } from '@/lib/query-keys';

const noteSchema = z.object({
  weekNumber: z.coerce.number().int().min(1, 'Week must be at least 1').max(20, 'Week looks too high'),
  topic: z.string().trim().min(1, 'Topic is required').max(300),
  objectivesText: z.string().min(1, 'At least one objective is required'),
  content: z.string().optional(),
  behaviouralOutcome: z.string().optional(),
});
type NoteForm = z.infer<typeof noteSchema>;

export default function LessonNoteDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const canManage = hasPermission('lesson_notes.manage');

  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnNote, setReturnNote] = useState('');

  const noteQuery = useQuery({ queryKey: qk.lessonNote(id), queryFn: () => lessonNotesApi.get(id) });
  const note = noteQuery.data;

  const terms = useQuery({ queryKey: qk.terms(), queryFn: () => academicsApi.listTerms() });

  const editable = note?.status === 'DRAFT' || note?.status === 'RETURNED';

  const form = useForm<NoteForm>({
    resolver: zodResolver(noteSchema),
    defaultValues: { weekNumber: 1, topic: '', objectivesText: '', content: '', behaviouralOutcome: '' },
  });

  // Seed the form once the note loads (and re-seed when the note changes identity).
  useEffect(() => {
    if (note && editable) {
      form.reset({
        weekNumber: note.weekNumber,
        topic: note.topic,
        objectivesText: (note.objectives ?? []).join('\n'),
        content: note.content ?? '',
        behaviouralOutcome: note.behaviouralOutcome ?? '',
      });
    }
  }, [note, editable, form]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: qk.lessonNote(id) });
    queryClient.invalidateQueries({ queryKey: ['lesson-notes'] });
  };

  const toPayload = (v: NoteForm) => ({
    weekNumber: v.weekNumber,
    topic: v.topic,
    objectives: v.objectivesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean),
    content: v.content || undefined,
    behaviouralOutcome: v.behaviouralOutcome || undefined,
  });

  const updateMutation = useMutation({
    mutationFn: (v: NoteForm) => lessonNotesApi.update(id, toPayload(v)),
    onSuccess: () => {
      toast.success('Lesson note saved');
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not save the lesson note.'),
  });

  const finalizeMutation = useMutation({
    mutationFn: () => lessonNotesApi.finalize(id),
    onSuccess: () => {
      toast.success('Lesson note finalized');
      setFinalizeOpen(false);
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not finalize the lesson note.'),
  });

  const returnMutation = useMutation({
    mutationFn: () => lessonNotesApi.return_(id, returnNote || undefined),
    onSuccess: () => {
      toast.success('Lesson note returned for correction');
      setReturnOpen(false);
      setReturnNote('');
      invalidate();
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not return the lesson note.'),
  });

  if (noteQuery.isLoading) return <LoadingPage />;
  if (noteQuery.isError || !note) return <ErrorStateWithRetry onRetry={() => noteQuery.refetch()} />;

  const termName = (terms.data ?? []).find((t) => t.id === note.termId)?.name;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title={note.topic}
        description={`${note.className ?? 'Class'} · ${note.subjectName ?? 'Subject'}${termName ? ` · ${termName}` : ''} · Week ${note.weekNumber}`}
        secondaryActions={<StatusBadge status={note.status} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {editable ? (
              <>
                <Button variant="outline" onClick={() => setFinalizeOpen(true)} type="button">
                  <CheckCircle2 className="mr-1.5 h-4 w-4" aria-hidden /> Finalize
                </Button>
              </>
            ) : null}
            {note.status === 'FINALIZED' && canManage ? (
              <Button variant="outline" onClick={() => setReturnOpen(true)}>
                <Undo2 className="mr-1.5 h-4 w-4" aria-hidden /> Return for correction
              </Button>
            ) : null}
          </div>
        }
      />

      <p className="text-sm text-muted-foreground">
        Part of the teacher&apos;s notes for this class — see{' '}
        <Link href="/staff/lesson-notes" className="text-primary hover:underline">
          all lesson notes
        </Link>
        .
      </p>

      {editable ? (
        <form className="space-y-6" onSubmit={form.handleSubmit((v) => updateMutation.mutate(v))}>
          <FormSection
            title={note.status === 'RETURNED' ? 'Edit note (returned for correction)' : 'Edit note'}
            description="One objective per line. Save your draft, then finalize when the note is complete."
          >
            <Field label="Week number" required error={form.formState.errors.weekNumber?.message}>
              <Input type="number" min={1} {...form.register('weekNumber')} />
            </Field>
            <Field label="Topic" required error={form.formState.errors.topic?.message}>
              <Input {...form.register('topic')} />
            </Field>
            <Field
              label="Objectives"
              required
              hint="One objective per line"
              error={form.formState.errors.objectivesText?.message}
            >
              <Textarea rows={5} {...form.register('objectivesText')} />
            </Field>
            <Field label="Content" hint="Lesson content, activities and materials">
              <Textarea rows={6} {...form.register('content')} />
            </Field>
            <Field label="Behavioural outcome">
              <Textarea rows={4} {...form.register('behaviouralOutcome')} />
            </Field>
          </FormSection>

          <div className="flex justify-end gap-2">
            <Button type="submit" disabled={updateMutation.isPending}>
              {updateMutation.isPending ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <FormSection title="Objectives">
            {(note.objectives ?? []).length > 0 ? (
              <ul className="list-disc space-y-1.5 pl-5 text-sm">
                {(note.objectives ?? []).map((o, i) => (
                  <li key={i}>{o}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No objectives recorded.</p>
            )}
          </FormSection>
          <FormSection title="Content">
            <p className="whitespace-pre-wrap text-sm">{note.content || <span className="text-muted-foreground">No content recorded.</span>}</p>
          </FormSection>
          <FormSection title="Behavioural outcome">
            <p className="whitespace-pre-wrap text-sm">
              {note.behaviouralOutcome || <span className="text-muted-foreground">Not provided.</span>}
            </p>
          </FormSection>
        </div>
      )}

      <ConfirmDialog
        open={finalizeOpen}
        onClose={() => setFinalizeOpen(false)}
        onConfirm={() => finalizeMutation.mutate()}
        title="Finalize this lesson note?"
        description="A finalized note is read-only. It can only be returned for correction by an administrator."
        confirmLabel="Finalize"
        loading={finalizeMutation.isPending}
      >
        {form.formState.isDirty ? (
          <p className="text-xs text-amber-700">You have unsaved edits — they will not be included. Save first if you want them kept.</p>
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={returnOpen}
        onClose={() => setReturnOpen(false)}
        onConfirm={() => returnMutation.mutate()}
        title="Return this note for correction?"
        description="The teacher will be able to edit and re-finalize this note."
        confirmLabel="Return note"
        loading={returnMutation.isPending}
      >
        <Field label="Note to the teacher" hint="Optional">
          <Textarea
            rows={3}
            value={returnNote}
            onChange={(ev) => setReturnNote(ev.target.value)}
            placeholder="What needs to be corrected?"
          />
        </Field>
      </ConfirmDialog>
    </div>
  );
}
