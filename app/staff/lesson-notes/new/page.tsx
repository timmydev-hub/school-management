'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import { useFieldArray, useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { PageHeader } from '@/components/shared/page-header';
import { FormSection } from '@/components/shared/form-section';
import { Field } from '@/components/shared/field';
import { ErrorStateWithRetry } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { lessonNotesApi, academicsApi, type ClassSubjectTeacherRow } from '@/lib/api/academics';
import { ApiClientError } from '@/lib/api/client';
import { qk } from '@/lib/query-keys';

const lessonNoteSchema = z.object({
  classSubjectTeacherId: z.string().min(1, 'Select a class and subject'),
  termId: z.string().min(1, 'Term is required'),
  weekNumber: z.coerce.number().int().min(1, 'Week must be at least 1').max(20, 'Week looks too high'),
  topic: z.string().trim().min(1, 'Topic is required').max(300),
  objectives: z.array(
    z.object({
      text: z.string().trim().min(1, 'Objective cannot be empty'),
    }),
  ),
  content: z.string().optional(),
  behaviouralOutcome: z.string().optional(),
});
type LessonNoteForm = z.infer<typeof lessonNoteSchema>;

export default function NewLessonNotePage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const assignments = useQuery({
    queryKey: ['lesson-notes', 'my-assignments'],
    queryFn: () => lessonNotesApi.myAssignments(),
  });

  const terms = useQuery({ queryKey: qk.terms(), queryFn: () => academicsApi.listTerms() });

  const form = useForm<LessonNoteForm>({
    resolver: zodResolver(lessonNoteSchema),
    defaultValues: {
      classSubjectTeacherId: '',
      termId: '',
      weekNumber: 1,
      topic: '',
      objectives: [{ text: '' }],
      content: '',
      behaviouralOutcome: '',
    },
  });

  const objectives = useFieldArray({ control: form.control, name: 'objectives' });

  const createMutation = useMutation({
    mutationFn: (v: LessonNoteForm) =>
      lessonNotesApi.create({
        classSubjectTeacherId: v.classSubjectTeacherId,
        termId: v.termId,
        weekNumber: v.weekNumber,
        topic: v.topic,
        objectives: v.objectives.map((o) => o.text),
        content: v.content || undefined,
        behaviouralOutcome: v.behaviouralOutcome || undefined,
      }),
    onSuccess: (created) => {
      toast.success('Lesson note created');
      queryClient.invalidateQueries({ queryKey: ['lesson-notes'] });
      router.push(`/staff/lesson-notes/${created.id}`);
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not create the lesson note.'),
  });

  const assignmentLabel = (a: ClassSubjectTeacherRow) =>
    [a.subjectName, a.className].filter(Boolean).join(' · ') || a.id;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="New lesson note"
        description="Prepare a weekly lesson note for one of your class-subject assignments."
        actions={
          <Button variant="outline" onClick={() => router.push('/staff/lesson-notes')}>
            Cancel
          </Button>
        }
      />

      {assignments.isLoading ? (
        <div className="space-y-3">
          <div className="h-10 w-full animate-pulse rounded-md bg-muted" />
          <div className="h-10 w-full animate-pulse rounded-md bg-muted" />
        </div>
      ) : assignments.isError ? (
        <ErrorStateWithRetry onRetry={() => assignments.refetch()} />
      ) : (
        <form
          className="space-y-6"
          onSubmit={form.handleSubmit((v) => createMutation.mutate(v))}
        >
          <FormSection title="Assignment" description="Which class and subject this lesson note covers.">
            <Field label="Class · subject" required error={form.formState.errors.classSubjectTeacherId?.message}>
              <select
                className="h-9 w-full rounded-md border bg-background px-3 text-sm"
                {...form.register('classSubjectTeacherId')}
              >
                <option value="">Select assignment…</option>
                {(assignments.data ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {assignmentLabel(a)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Term" required error={form.formState.errors.termId?.message}>
              <select className="h-9 w-full rounded-md border bg-background px-3 text-sm" {...form.register('termId')}>
                <option value="">Select term…</option>
                {(terms.data ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Week number" required error={form.formState.errors.weekNumber?.message}>
              <Input type="number" min={1} {...form.register('weekNumber')} />
            </Field>
          </FormSection>

          <FormSection title="Lesson details" description="Topic, objectives and content of the lesson.">
            <Field label="Topic" required error={form.formState.errors.topic?.message}>
              <Input placeholder="e.g. Fractions — addition and subtraction" {...form.register('topic')} />
            </Field>

            <div className="space-y-2">
              <label className="text-sm font-medium">
                Objectives <span className="text-destructive" aria-hidden>*</span>
              </label>
              {form.formState.errors.objectives?.root ? (
                <p className="text-xs font-medium text-destructive">
                  {form.formState.errors.objectives.root.message}
                </p>
              ) : null}
              {form.formState.errors.objectives?.message ? (
                <p className="text-xs font-medium text-destructive">
                  {form.formState.errors.objectives.message}
                </p>
              ) : null}
              {objectives.fields.map((field, idx) => (
                <div key={field.id} className="flex items-start gap-2">
                  <div className="flex-1">
                    <Field label={`Objective ${idx + 1}`} error={form.formState.errors.objectives?.[idx]?.text?.message}>
                      <Input placeholder="By the end of the lesson, students should be able to…" {...form.register(`objectives.${idx}.text`)} />
                    </Field>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="mt-1 text-muted-foreground"
                    aria-label={`Remove objective ${idx + 1}`}
                    onClick={() => objectives.remove(idx)}
                    disabled={objectives.fields.length <= 1}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => objectives.append({ text: '' })}>
                <Plus className="mr-1.5 h-4 w-4" aria-hidden /> Add objective
              </Button>
            </div>

            <Field label="Content" hint="Lesson content, activities and materials">
              <Textarea rows={6} placeholder="Describe the lesson content and activities…" {...form.register('content')} />
            </Field>
            <Field label="Behavioural outcome" hint="Expected change in learner behaviour">
              <Textarea rows={4} placeholder="e.g. Students work cooperatively in groups during problem-solving." {...form.register('behaviouralOutcome')} />
            </Field>
          </FormSection>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => router.push('/staff/lesson-notes')}>
              Cancel
            </Button>
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Creating…' : 'Create lesson note'}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
