'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Award, Plus } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';

import { PageHeader } from '@/components/shared/page-header';
import { DataTable, type Column } from '@/components/shared/data-table';
import { FormSection } from '@/components/shared/form-section';
import { Field } from '@/components/shared/field';
import { StatusBadge } from '@/components/shared/status-badge';
import { ErrorStateWithRetry, LoadingPage } from '@/components/shared/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '@/components/auth-provider';
import { gradingApi, type BehaviourTrait, type GradingScheme } from '@/lib/api/academics';
import { ApiClientError } from '@/lib/api/client';
import { qk } from '@/lib/query-keys';

const SECTIONS = [
  { label: 'Kindergarten', value: 'KINDERGARTEN' },
  { label: 'Nursery', value: 'NURSERY' },
  { label: 'Primary', value: 'PRIMARY' },
  { label: 'Junior secondary', value: 'JUNIOR_SECONDARY' },
  { label: 'Senior secondary', value: 'SENIOR_SECONDARY' },
];

const schemeSchema = z.object({
  name: z.string().min(2, 'Scheme name is required'),
  section: z.string().optional(),
  passMark: z
    .string()
    .min(1, 'Pass mark is required')
    .refine((v) => !Number.isNaN(Number(v)) && Number(v) >= 0 && Number(v) <= 100, 'Pass mark must be 0–100'),
});
type SchemeForm = z.infer<typeof schemeSchema>;

export default function GradingPage() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission('grading.manage');
  const router = useRouter();
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [traitOpen, setTraitOpen] = useState(false);

  const schemesQuery = useQuery({ queryKey: qk.gradingSchemes, queryFn: () => gradingApi.listSchemes() });
  const traitsQuery = useQuery({ queryKey: qk.behaviourTraits, queryFn: () => gradingApi.behaviourTraits() });

  const schemeForm = useForm<SchemeForm>({
    resolver: zodResolver(schemeSchema),
    defaultValues: { name: '', section: '', passMark: '45' },
  });

  const createSchemeMutation = useMutation({
    mutationFn: (values: SchemeForm) =>
      gradingApi.createScheme({
        name: values.name,
        section: values.section || undefined,
        passMark: Number(values.passMark),
      }),
    onSuccess: (scheme: GradingScheme) => {
      toast.success('Grading scheme created. Add assessment components and grade boundaries.');
      setCreateOpen(false);
      schemeForm.reset();
      queryClient.invalidateQueries({ queryKey: qk.gradingSchemes });
      router.push(`/staff/grading/schemes/${scheme.id}`);
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not create scheme.'),
  });

  const traitForm = useForm<{ name: string; category: string; position: string }>({
    defaultValues: { name: '', category: 'AFFECTIVE', position: '1' },
  });

  const createTraitMutation = useMutation({
    mutationFn: (values: { name: string; category: string; position: string }) =>
      gradingApi.createBehaviourTrait({ name: values.name, category: values.category, position: Number(values.position) }),
    onSuccess: () => {
      toast.success('Behaviour trait added.');
      setTraitOpen(false);
      traitForm.reset();
      queryClient.invalidateQueries({ queryKey: qk.behaviourTraits });
    },
    onError: (e) => toast.error(e instanceof ApiClientError ? e.message : 'Could not add trait.'),
  });

  const columns: Array<Column<GradingScheme>> = [
    {
      key: 'name',
      header: 'Scheme',
      render: (r) => (
        <button
          className="text-left font-medium text-primary hover:underline"
          onClick={() => router.push(`/staff/grading/schemes/${r.id}`)}
        >
          {r.name}
        </button>
      ),
    },
    { key: 'section', header: 'Section', render: (r) => (r.section ? r.section.replaceAll('_', ' ').toLowerCase() : 'All sections') },
    { key: 'passMark', header: 'Pass mark', render: (r) => `${r.passMark}%` },
    { key: 'components', header: 'Components', align: 'center', render: (r) => r.componentCount ?? 0 },
    { key: 'boundaries', header: 'Grades', align: 'center', render: (r) => r.boundaryCount ?? 0 },
    { key: 'total', header: 'Total score', align: 'center', render: (r) => (r.componentTotal !== undefined ? r.componentTotal : '—') },
    { key: 'default', header: 'Default', render: (r) => (r.isDefault ? <StatusBadge status="ACTIVE" label="Default" /> : <span className="text-muted-foreground">—</span>) },
  ];

  if (schemesQuery.isLoading) return <LoadingPage />;
  if (schemesQuery.isError) return <ErrorStateWithRetry onRetry={() => schemesQuery.refetch()} />;

  const traits = traitsQuery.data ?? [];
  const affective = traits.filter((t) => t.category === 'AFFECTIVE');
  const psychomotor = traits.filter((t) => t.category === 'PSYCHOMOTOR');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Grading"
        description="Assessment components, grade boundaries and behaviour traits used to build report cards."
        actions={
          canManage ? (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="mr-2 h-4 w-4" /> New scheme
            </Button>
          ) : undefined
        }
      />

      <Tabs defaultValue="schemes">
        <TabsList>
          <TabsTrigger value="schemes">Grading schemes</TabsTrigger>
          <TabsTrigger value="traits">Behaviour traits</TabsTrigger>
        </TabsList>

        <TabsContent value="schemes" className="mt-4 space-y-4">
          <div className="rounded-lg border bg-card">
            <DataTable
              columns={columns}
              rows={schemesQuery.data}
              getRowKey={(r) => r.id}
              emptyTitle="No grading schemes yet"
              emptyDescription="A grading scheme defines assessment components (e.g. test 40 + exam 60) and letter grades."
              emptyAction={canManage ? { label: 'New scheme', onClick: () => setCreateOpen(true) } : undefined}
            />
          </div>
        </TabsContent>

        <TabsContent value="traits" className="mt-4 space-y-4">
          <div className="flex justify-end">
            {canManage ? (
              <Button size="sm" onClick={() => setTraitOpen(true)}>
                <Plus className="mr-2 h-4 w-4" /> Add trait
              </Button>
            ) : null}
          </div>
          {traitsQuery.isLoading ? (
            <LoadingPage />
          ) : traits.length === 0 ? (
            <p className="rounded-lg border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
              <Award className="mx-auto mb-2 h-6 w-6" aria-hidden />
              No behaviour traits configured yet.
            </p>
          ) : (
            <div className="grid gap-6 md:grid-cols-2">
              {(['AFFECTIVE', 'PSYCHOMOTOR'] as const).map((category) => (
                <FormSection key={category} title={category === 'AFFECTIVE' ? 'Affective domain' : 'Psychomotor domain'}>
                  <ul className="space-y-2">
                    {(category === 'AFFECTIVE' ? affective : psychomotor).map((t: BehaviourTrait) => (
                      <li key={t.id} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                        <span>{t.name}</span>
                        <span className="text-xs text-muted-foreground">#{t.position}</span>
                      </li>
                    ))}
                    {(category === 'AFFECTIVE' ? affective : psychomotor).length === 0 ? (
                      <li className="text-sm text-muted-foreground">None configured.</li>
                    ) : null}
                  </ul>
                </FormSection>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New grading scheme</DialogTitle>
          </DialogHeader>
          <form
            id="new-scheme"
            onSubmit={schemeForm.handleSubmit((values) => createSchemeMutation.mutate(values))}
            className="space-y-4"
          >
            <Field label="Scheme name" required error={schemeForm.formState.errors.name?.message} htmlFor="scheme-name">
              <Input id="scheme-name" placeholder="e.g. Primary school grading" {...schemeForm.register('name')} />
            </Field>
            <Field label="Section" hint="Restrict this scheme to one section, or leave blank for all." htmlFor="scheme-section">
              <select
                id="scheme-section"
                {...schemeForm.register('section')}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
              >
                <option value="">All sections</option>
                {SECTIONS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Pass mark (%)" required error={schemeForm.formState.errors.passMark?.message} htmlFor="scheme-pass">
              <Input id="scheme-pass" type="number" min="0" max="100" {...schemeForm.register('passMark')} />
            </Field>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="new-scheme" disabled={createSchemeMutation.isPending}>
              {createSchemeMutation.isPending ? 'Creating…' : 'Create scheme'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={traitOpen} onOpenChange={setTraitOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add behaviour trait</DialogTitle>
          </DialogHeader>
          <form
            id="new-trait"
            onSubmit={traitForm.handleSubmit((values) => createTraitMutation.mutate(values))}
            className="space-y-4"
          >
            <Field label="Trait name" required htmlFor="trait-name">
              <Input id="trait-name" placeholder="e.g. Punctuality" {...traitForm.register('name')} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Category" required htmlFor="trait-cat">
                <select id="trait-cat" {...traitForm.register('category')} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm">
                  <option value="AFFECTIVE">Affective</option>
                  <option value="PSYCHOMOTOR">Psychomotor</option>
                </select>
              </Field>
              <Field label="Position" required htmlFor="trait-pos">
                <Input id="trait-pos" type="number" min="1" {...traitForm.register('position')} />
              </Field>
            </div>
          </form>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setTraitOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="new-trait" disabled={createTraitMutation.isPending}>
              {createTraitMutation.isPending ? 'Adding…' : 'Add trait'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
